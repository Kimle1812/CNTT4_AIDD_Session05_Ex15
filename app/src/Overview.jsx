import {useEffect, useState} from 'react';

const WEEKDAYS = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

function formatDate(isoDate) {
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  const weekday = WEEKDAYS[date.getDay()];
  const dd = String(day).padStart(2, '0');
  const mm = String(month).padStart(2, '0');
  return `${weekday}, ${dd}/${mm}`;
}

function formatCancelledAt(isoTimestamp) {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return isoTimestamp;
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${hh}:${min} ${dd}/${mm}/${yyyy}`;
}

export default function Overview({onBookRoom}) {
  const [selectedDate, setSelectedDate] = useState('');
  const [showCancelled, setShowCancelled] = useState(true);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    const endpoint = selectedDate
      ? `/api/overview?date=${encodeURIComponent(selectedDate)}`
      : '/api/overview';

    fetch(endpoint)
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(payload.error || 'Không tải được dữ liệu tổng quan');
        }
        return payload;
      })
      .then((payload) => {
        if (active) {
          setData(payload);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err.message);
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [selectedDate]);

  if (loading && !data) {
    return <p className="status-text">Đang tải dữ liệu tổng quan...</p>;
  }

  if (error && !data) {
    return <p className="error-text">{error}</p>;
  }

  const availableDates = data?.availableDates ?? [];
  const summary = data?.summary ?? {
    totalRooms: 0,
    retiredRoomsCount: 0,
    activeBookingsCount: 0,
    cancelledBookingsCount: 0,
    totalBookedMinutes: 0,
    busiestRoom: null,
  };
  const rooms = data?.rooms ?? [];
  const bookings = data?.bookings ?? [];
  const visibleBookings = showCancelled
    ? bookings
    : bookings.filter((booking) => booking.cancelledAt === null);

  return (
    <section className="overview" aria-label="Tổng quan đặt phòng họp">
      <div className="overview-toolbar">
        <div className="overview-date-filters" role="group" aria-label="Lọc theo ngày">
          <button
            type="button"
            className={selectedDate === '' ? 'filter-btn active' : 'filter-btn'}
            onClick={() => setSelectedDate('')}
          >
            Tất cả ngày
          </button>
          {availableDates.map((date) => (
            <button
              key={date}
              type="button"
              className={selectedDate === date ? 'filter-btn active' : 'filter-btn'}
              onClick={() => setSelectedDate(date)}
            >
              {formatDate(date)}
            </button>
          ))}
          <input
            type="date"
            className="overview-date-input"
            aria-label="Chọn ngày cụ thể"
            value={selectedDate}
            onChange={(event) => setSelectedDate(event.target.value)}
          />
        </div>
        <label className="overview-checkbox">
          <input
            type="checkbox"
            checked={showCancelled}
            onChange={(event) => setShowCancelled(event.target.checked)}
          />
          <span>Hiện lịch đã hủy</span>
        </label>
      </div>

      {loading && <p className="status-text">Đang tải...</p>}
      {error && <p className="error-text">{error}</p>}

      <div className="kpi-grid" aria-label="Chỉ số tổng quan">
        <article className="kpi-card">
          <p className="kpi-label">Tổng số phòng</p>
          <p className="kpi-value">{summary.totalRooms}</p>
          {summary.retiredRoomsCount > 0 && (
            <p className="kpi-sub">Đã ngừng sử dụng: {summary.retiredRoomsCount}</p>
          )}
        </article>
        <article className="kpi-card">
          <p className="kpi-label">Lịch đang hoạt động</p>
          <p className="kpi-value">{summary.activeBookingsCount}</p>
          <p className="kpi-sub">Tổng thời lượng: {summary.totalBookedMinutes} phút</p>
        </article>
        <article className="kpi-card">
          <p className="kpi-label">Lịch đã hủy / đổi</p>
          <p className="kpi-value">{summary.cancelledBookingsCount}</p>
        </article>
        <article className="kpi-card">
          <p className="kpi-label">Phòng bận nhất</p>
          <p className="kpi-value kpi-value-text">
            {summary.busiestRoom ? summary.busiestRoom.name : 'Chưa có'}
          </p>
        </article>
      </div>

      <section className="overview-section" aria-label="Tình trạng theo phòng">
        <h2 className="overview-section-title">Tình trạng theo phòng</h2>
        <div className="room-grid">
          {rooms.map((room) => {
            const isRetired = room.status === 'retired' || room.retiredAt !== null;
            const badgeClass = isRetired
              ? 'status-badge status-retired'
              : room.status === 'busy'
                ? 'status-badge status-busy'
                : 'status-badge status-free';
            const badgeLabel = isRetired
              ? 'Đã ngừng sử dụng'
              : room.status === 'busy'
                ? 'Có lịch'
                : 'Đang trống';

            return (
              <article
                key={room.id}
                className={
                  isRetired
                    ? 'room-card overview-room-card room-card-retired'
                    : 'room-card overview-room-card'
                }
              >
                <div className="room-card-info">
                  <div className="room-card-header">
                    <h3 className="room-name">{room.name}</h3>
                    <span className={badgeClass}>{badgeLabel}</span>
                  </div>
                  <p className="room-capacity">Sức chứa: {room.capacity} người</p>
                  {isRetired && room.retiredAt && (
                    <p className="room-retired-time">
                      Ngừng dùng lúc {formatCancelledAt(room.retiredAt)}
                    </p>
                  )}
                  <p className="room-summary">
                    {room.activeCount} lịch · {room.bookedMinutes} phút
                  </p>
                  <div className="room-schedule">
                    {room.activeBookings.length > 0 ? (
                      <ul className="room-booking-list">
                        {room.activeBookings.map((booking) => (
                          <li key={booking.id} className="room-booking-item">
                            {formatDate(booking.date)} · {booking.startTime}–{booking.endTime} ·{' '}
                            {booking.title} ({booking.owner})
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="room-empty-text">Chưa có lịch trong phạm vi này</p>
                    )}
                  </div>
                </div>
                {!isRetired && (
                  <button
                    type="button"
                    className="btn-primary room-book-btn"
                    onClick={() => onBookRoom(room.id, selectedDate || null)}
                  >
                    Đặt phòng này
                  </button>
                )}
              </article>
            );
          })}
        </div>
      </section>

      <section className="overview-section" aria-label="Toàn bộ lịch đặt phòng">
        <h2 className="overview-section-title">Toàn bộ lịch đặt phòng</h2>
        {visibleBookings.length === 0 ? (
          <div className="empty-state">
            {bookings.length > 0 && !showCancelled ? (
              <>
                <p>
                  Đang ẩn {bookings.length} lịch đã hủy trong phạm vi này. Bật &ldquo;Hiện lịch đã
                  hủy&rdquo; để xem đầy đủ.
                </p>
                <div className="empty-state-actions">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setShowCancelled(true)}
                  >
                    Hiện lịch đã hủy
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => onBookRoom(null, selectedDate || null)}
                  >
                    Đặt phòng
                  </button>
                </div>
              </>
            ) : (
              <>
                <p>Không có lịch đặt phòng nào trong phạm vi đã chọn.</p>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => onBookRoom(null, selectedDate || null)}
                >
                  Đặt phòng
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="booking-list">
            {visibleBookings.map((booking) => {
              const isCancelled = booking.cancelledAt !== null;
              return (
                <article
                  key={booking.id}
                  className={isCancelled ? 'booking-card booking-card-cancelled' : 'booking-card'}
                >
                  <div className="booking-card-main">
                    <div className="booking-info">
                      <h3 className="booking-title">{booking.title}</h3>
                      <p className="booking-room">
                        {booking.roomName}
                        {booking.roomRetiredAt ? ' (Đã ngừng)' : ''} · Người đặt: {booking.owner}
                      </p>
                      <p className="booking-time">
                        {formatDate(booking.date)} · {booking.startTime}–{booking.endTime}
                      </p>
                      {isCancelled && (
                        <p className="booking-cancelled-at">
                          Đã hủy lúc {formatCancelledAt(booking.cancelledAt)}
                        </p>
                      )}
                    </div>
                    <span
                      className={
                        isCancelled
                          ? 'status-badge status-cancelled'
                          : 'status-badge status-active'
                      }
                    >
                      {isCancelled ? 'Đã hủy' : 'Đang hoạt động'}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </section>
  );
}
