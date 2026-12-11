import {createServer} from 'node:http';
import {db} from './db.js';

const send = (response, status, body) => {
  response.writeHead(status, {'content-type': 'application/json; charset=utf-8'});
  response.end(JSON.stringify(body));
};

const readJson = async (request) => {
  let raw = '';
  for await (const chunk of request) raw += chunk;
  return JSON.parse(raw);
};

const BOOKING_SELECT = `
  SELECT b.id, b.room_id AS roomId, r.name AS roomName, b.owner, b.title,
         b.date, b.start_time AS startTime, b.end_time AS endTime
  FROM bookings b
  JOIN rooms r ON r.id = b.room_id
`;

const BOOKING_OVERVIEW_SELECT = `
  SELECT b.id, b.room_id AS roomId, r.name AS roomName, r.retired_at AS roomRetiredAt,
         b.owner, b.title, b.date, b.start_time AS startTime, b.end_time AS endTime,
         b.cancelled_at AS cancelledAt
  FROM bookings b
  JOIN rooms r ON r.id = b.room_id
`;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const isValidIsoDate = (value) => {
  if (!DATE_PATTERN.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
};

const durationMinutes = (startTime, endTime) => {
  const [sh, sm] = startTime.split(':').map(Number);
  const [eh, em] = endTime.split(':').map(Number);
  return Math.max(0, eh * 60 + em - (sh * 60 + sm));
};

createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  if (request.method === 'GET' && url.pathname === '/api/overview') {
    const rawDate = url.searchParams.get('date');
    const dateFilter = rawDate && rawDate.trim() !== '' ? rawDate.trim() : null;
    if (dateFilter !== null && !isValidIsoDate(dateFilter)) {
      return send(response, 400, {error: 'Ngày lọc không hợp lệ'});
    }

    const rooms = db
      .prepare('SELECT id, name, capacity, retired_at AS retiredAt FROM rooms ORDER BY id ASC')
      .all();
    const availableDates = db
      .prepare('SELECT DISTINCT date FROM bookings ORDER BY date ASC')
      .all()
      .map((row) => row.date);

    const bookings = dateFilter
      ? db
          .prepare(`${BOOKING_OVERVIEW_SELECT} WHERE b.date = ? ORDER BY b.date ASC, b.start_time ASC, b.id ASC`)
          .all(dateFilter)
      : db
          .prepare(`${BOOKING_OVERVIEW_SELECT} ORDER BY b.date ASC, b.start_time ASC, b.id ASC`)
          .all();

    const roomStats = rooms.map((room) => {
      const roomBookings = bookings.filter((booking) => booking.roomId === room.id);
      const activeBookings = roomBookings.filter((booking) => booking.cancelledAt === null);
      const cancelledCount = roomBookings.length - activeBookings.length;
      const bookedMinutes = activeBookings.reduce(
        (sum, booking) => sum + durationMinutes(booking.startTime, booking.endTime),
        0,
      );
      const status =
        room.retiredAt !== null ? 'retired' : activeBookings.length > 0 ? 'busy' : 'free';
      return {
        id: room.id,
        name: room.name,
        capacity: room.capacity,
        retiredAt: room.retiredAt,
        activeCount: activeBookings.length,
        cancelledCount,
        bookedMinutes,
        status,
        activeBookings,
      };
    });

    const activeRoomsCount = rooms.filter((room) => room.retiredAt === null).length;
    const retiredRoomsCount = rooms.length - activeRoomsCount;
    const activeBookingsCount = bookings.filter((booking) => booking.cancelledAt === null).length;
    const cancelledBookingsCount = bookings.length - activeBookingsCount;
    const totalBookedMinutes = roomStats.reduce((sum, room) => sum + room.bookedMinutes, 0);

    const busiestCandidate = roomStats
      .filter((room) => room.activeCount > 0)
      .sort((a, b) => b.activeCount - a.activeCount || b.bookedMinutes - a.bookedMinutes || a.id - b.id)[0];

    const busiestRoom = busiestCandidate
      ? {id: busiestCandidate.id, name: busiestCandidate.name, activeCount: busiestCandidate.activeCount}
      : null;

    return send(response, 200, {
      date: dateFilter,
      availableDates,
      summary: {
        totalRooms: activeRoomsCount,
        retiredRoomsCount,
        activeBookingsCount,
        cancelledBookingsCount,
        totalBookedMinutes,
        busiestRoom,
      },
      rooms: roomStats,
      bookings,
    });
  }
  if (request.method === 'GET' && url.pathname === '/api/rooms') {
    const includeRetired = url.searchParams.get('includeRetired') === 'true';
    const sql = includeRetired
      ? 'SELECT id, name, capacity, retired_at AS retiredAt FROM rooms ORDER BY id ASC'
      : 'SELECT id, name, capacity, retired_at AS retiredAt FROM rooms WHERE retired_at IS NULL ORDER BY id ASC';
    return send(response, 200, db.prepare(sql).all());
  }
  const retireMatch = url.pathname.match(/^\/api\/rooms\/(\d+)\/retire$/);
  if (request.method === 'PATCH' && retireMatch) {
    const id = Number(retireMatch[1]);
    const room = db
      .prepare('SELECT id, name, capacity, retired_at AS retiredAt FROM rooms WHERE id = ?')
      .get(id);
    if (!room) {
      return send(response, 404, {error: 'Không tìm thấy phòng'});
    }
    if (room.retiredAt !== null) {
      return send(response, 409, {error: 'Phòng đã ngừng sử dụng trước đó'});
    }
    const activeCount = db
      .prepare('SELECT COUNT(*) AS total FROM bookings WHERE room_id = ? AND cancelled_at IS NULL')
      .get(id).total;
    if (activeCount > 0) {
      return send(response, 409, {
        error: `Phòng còn ${activeCount} lịch đang hoạt động, vui lòng hủy lịch trước khi ngừng sử dụng`,
        activeBookingsCount: activeCount,
      });
    }
    const retiredAt = new Date().toISOString();
    db.exec('BEGIN');
    try {
      const currentActive = db
        .prepare('SELECT COUNT(*) AS total FROM bookings WHERE room_id = ? AND cancelled_at IS NULL')
        .get(id).total;
      if (currentActive > 0) {
        db.exec('ROLLBACK');
        return send(response, 409, {
          error: `Phòng còn ${currentActive} lịch đang hoạt động, vui lòng hủy lịch trước khi ngừng sử dụng`,
          activeBookingsCount: currentActive,
        });
      }
      const updated = db
        .prepare('UPDATE rooms SET retired_at = ? WHERE id = ? AND retired_at IS NULL')
        .run(retiredAt, id);
      if (updated.changes === 0) {
        db.exec('ROLLBACK');
        return send(response, 409, {error: 'Phòng đã ngừng sử dụng trước đó'});
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    const retiredRoom = db
      .prepare('SELECT id, name, capacity, retired_at AS retiredAt FROM rooms WHERE id = ?')
      .get(id);
    return send(response, 200, {ok: true, room: retiredRoom});
  }
  if (request.method === 'GET' && url.pathname === '/api/bookings') {
    const owner = url.searchParams.get('owner');
    const baseQuery = `${BOOKING_SELECT} WHERE b.cancelled_at IS NULL`;
    const rows = owner
      ? db.prepare(`${baseQuery} AND b.owner = ? ORDER BY b.date ASC, b.start_time ASC`).all(owner)
      : db.prepare(`${baseQuery} ORDER BY b.date ASC, b.start_time ASC`).all();
    return send(response, 200, rows);
  }
  if (request.method === 'POST' && url.pathname === '/api/bookings') {
    let body;
    try {
      body = await readJson(request);
    } catch {
      return send(response, 400, {error: 'Thông tin chưa hợp lệ'});
    }
    const {roomId, owner, title, date, startTime, endTime} = body || {};
    if (!roomId || !owner || !title || !date || !startTime || !endTime || endTime <= startTime) {
      return send(response, 400, {error: 'Thông tin chưa hợp lệ'});
    }
    const room = db.prepare('SELECT id, retired_at FROM rooms WHERE id = ?').get(roomId);
    if (!room) {
      return send(response, 404, {error: 'Không tìm thấy phòng'});
    }
    if (room.retired_at !== null) {
      return send(response, 409, {error: 'Phòng này đã ngừng sử dụng, không thể đặt mới'});
    }
    const clash = db
      .prepare('SELECT id FROM bookings WHERE room_id = ? AND date = ? AND cancelled_at IS NULL AND start_time < ? AND end_time > ?')
      .get(roomId, date, endTime, startTime);
    if (clash) return send(response, 409, {error: 'Phòng đã có người đặt trong giờ này'});
    db.prepare('INSERT INTO bookings (room_id, owner, title, date, start_time, end_time) VALUES (?, ?, ?, ?, ?, ?)').run(
      roomId, owner, title, date, startTime, endTime,
    );
    return send(response, 201, {ok: true});
  }
  const cancelMatch = url.pathname.match(/^\/api\/bookings\/(\d+)\/cancel$/);
  if (request.method === 'PATCH' && cancelMatch) {
    const id = Number(cancelMatch[1]);
    const result = db
      .prepare('UPDATE bookings SET cancelled_at = ? WHERE id = ? AND cancelled_at IS NULL')
      .run(new Date().toISOString(), id);
    if (result.changes === 0) {
      return send(response, 404, {error: 'Không tìm thấy'});
    }
    return send(response, 200, {ok: true});
  }
  const rescheduleMatch = url.pathname.match(/^\/api\/bookings\/(\d+)\/reschedule$/);
  if (request.method === 'PATCH' && rescheduleMatch) {
    const id = Number(rescheduleMatch[1]);
    let body;
    try {
      body = await readJson(request);
    } catch {
      return send(response, 400, {error: 'Thông tin chưa hợp lệ'});
    }
    const {startTime, endTime} = body || {};
    if (!startTime || !endTime || endTime <= startTime) {
      return send(response, 400, {error: 'Thông tin chưa hợp lệ'});
    }
    const existing = db
      .prepare('SELECT id, room_id, owner, title, date FROM bookings WHERE id = ? AND cancelled_at IS NULL')
      .get(id);
    if (!existing) {
      return send(response, 404, {error: 'Không tìm thấy'});
    }
    const room = db.prepare('SELECT retired_at FROM rooms WHERE id = ?').get(existing.room_id);
    if (room && room.retired_at !== null) {
      return send(response, 409, {error: 'Phòng này đã ngừng sử dụng, không thể đổi giờ'});
    }
    const clash = db
      .prepare('SELECT id FROM bookings WHERE room_id = ? AND date = ? AND cancelled_at IS NULL AND id != ? AND start_time < ? AND end_time > ?')
      .get(existing.room_id, existing.date, id, endTime, startTime);
    if (clash) {
      return send(response, 409, {error: 'Phòng đã có người đặt trong giờ này'});
    }
    let newId;
    db.exec('BEGIN');
    try {
      const updated = db
        .prepare('UPDATE bookings SET cancelled_at = ? WHERE id = ? AND cancelled_at IS NULL')
        .run(new Date().toISOString(), id);
      if (updated.changes === 0) {
        db.exec('ROLLBACK');
        return send(response, 404, {error: 'Không tìm thấy'});
      }
      const inserted = db
        .prepare('INSERT INTO bookings (room_id, owner, title, date, start_time, end_time) VALUES (?, ?, ?, ?, ?, ?)')
        .run(existing.room_id, existing.owner, existing.title, existing.date, startTime, endTime);
      newId = Number(inserted.lastInsertRowid);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    const booking = db.prepare(`${BOOKING_SELECT} WHERE b.id = ?`).get(newId);
    return send(response, 200, {ok: true, booking});
  }
  return send(response, 404, {error: 'Không tìm thấy'});
}).listen(5191, () => console.log('API: http://localhost:5191'));
