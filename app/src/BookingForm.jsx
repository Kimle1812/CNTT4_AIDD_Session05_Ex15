import {useEffect, useState} from 'react';

const empty = {roomId: '', owner: 'Nam', title: '', date: '2026-12-16', startTime: '09:00', endTime: '10:00'};

export default function BookingForm({initialRoomId, initialDate}) {
  const [rooms, setRooms] = useState([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [form, setForm] = useState({
    ...empty,
    roomId: initialRoomId ? String(initialRoomId) : '',
    date: initialDate || empty.date,
  });
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/rooms')
      .then((response) => response.json())
      .then((data) => {
        if (!active) return;
        setRooms(data);
        setLoadingRooms(false);
        setForm((prev) => {
          const preferredId = initialRoomId ? String(initialRoomId) : prev.roomId;
          const isValid = data.some((room) => String(room.id) === preferredId);
          return {
            ...prev,
            roomId: isValid ? preferredId : data[0] ? String(data[0].id) : '',
          };
        });
      })
      .catch(() => {
        if (active) {
          setLoadingRooms(false);
        }
      });
    return () => {
      active = false;
    };
  }, [initialRoomId]);

  const field = (name) => ({value: form[name], onChange: (event) => setForm({...form, [name]: event.target.value})});

  const noActiveRooms = !loadingRooms && rooms.length === 0;

  const submit = async (event) => {
    event.preventDefault();
    if (noActiveRooms) return;
    const response = await fetch('/api/bookings', {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify(form),
    });
    const result = await response.json();
    setMessage(response.ok ? 'Đã đặt phòng' : result.error);
  };

  return (
    <form onSubmit={submit}>
      {noActiveRooms && (
        <p className="error-text">Hiện không còn phòng họp nào đang hoạt động để đặt mới.</p>
      )}
      <label>
        Phòng{' '}
        <select {...field('roomId')} disabled={loadingRooms || noActiveRooms}>
          {rooms.map((room) => (
            <option key={room.id} value={room.id}>
              {room.name}
            </option>
          ))}
        </select>
      </label>
      <label>Nội dung <input {...field('title')} disabled={noActiveRooms} /></label>
      <label>Ngày <input type="date" {...field('date')} disabled={noActiveRooms} /></label>
      <label>Từ <input type="time" {...field('startTime')} disabled={noActiveRooms} /></label>
      <label>Đến <input type="time" {...field('endTime')} disabled={noActiveRooms} /></label>
      <button disabled={loadingRooms || noActiveRooms}>Đặt phòng</button>
      {message && <p>{message}</p>}
    </form>
  );
}
