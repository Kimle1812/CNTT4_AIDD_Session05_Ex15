import {useEffect, useState} from 'react';

function formatRetiredAt(isoTimestamp) {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return isoTimestamp;
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${hh}:${min} ${dd}/${mm}/${yyyy}`;
}

export default function Rooms({onBookRoom}) {
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirmingId, setConfirmingId] = useState(null);
  const [retiringId, setRetiringId] = useState(null);
  const [retireError, setRetireError] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/rooms?includeRetired=true')
      .then((response) => {
        if (!response.ok) throw new Error('Không tải được danh sách phòng');
        return response.json();
      })
      .then((data) => {
        if (active) {
          setRooms(data);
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
  }, []);

  const startRetire = (id) => {
    setConfirmingId(id);
    setRetireError('');
  };

  const cancelRetire = () => {
    setConfirmingId(null);
    setRetireError('');
  };

  const retireRoom = async (id) => {
    setRetiringId(id);
    setRetireError('');
    try {
      const response = await fetch(`/api/rooms/${id}/retire`, {method: 'PATCH'});
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.error || 'Không thể ngừng sử dụng phòng');
      }
      setRooms((prev) => prev.map((room) => (room.id === id ? result.room : room)));
      setConfirmingId(null);
    } catch (err) {
      setRetireError(err.message);
    } finally {
      setRetiringId(null);
    }
  };

  if (loading) {
    return <p className="status-text">Đang tải danh sách phòng...</p>;
  }

  if (error) {
    return <p className="error-text">{error}</p>;
  }

  if (rooms.length === 0) {
    return (
      <div className="empty-state">
        <p>Chưa có phòng họp nào.</p>
      </div>
    );
  }

  const activeRooms = rooms.filter((room) => room.retiredAt === null);
  const retiredRooms = rooms.filter((room) => room.retiredAt !== null);

  return (
    <section aria-label="Danh sách phòng họp">
      <p className="rooms-subtitle">Chọn phòng họp phù hợp hoặc quản lý trạng thái sử dụng phòng</p>

      {activeRooms.length === 0 ? (
        <div className="empty-state">
          <p>Hiện không có phòng họp nào đang hoạt động.</p>
        </div>
      ) : (
        <div className="room-grid">
          {activeRooms.map((room) => {
            const isConfirming = confirmingId === room.id;
            const isRetiring = retiringId === room.id;

            return (
              <article key={room.id} className="room-card">
                <div className="room-card-info">
                  <h2 className="room-name">{room.name}</h2>
                  <p className="room-capacity">Sức chứa: {room.capacity} người</p>
                </div>
                {isConfirming ? (
                  <div className="retire-confirm-box">
                    <p>
                      Phòng sẽ không thể đặt mới nữa. Toàn bộ lịch sử đặt phòng vẫn được giữ nguyên
                      cho kế toán tra cứu.
                    </p>
                    {retireError && <p className="error-text retire-error">{retireError}</p>}
                    <div className="retire-confirm-actions">
                      <button
                        type="button"
                        className="btn-primary"
                        disabled={isRetiring}
                        onClick={() => retireRoom(room.id)}
                      >
                        Chắc chắn ngừng dùng
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={isRetiring}
                        onClick={cancelRetire}
                      >
                        Giữ lại
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="room-card-actions">
                    <button
                      type="button"
                      className="btn-primary room-book-btn"
                      onClick={() => onBookRoom(room.id)}
                    >
                      Đặt phòng này
                    </button>
                    <button
                      type="button"
                      className="btn-secondary room-retire-btn"
                      onClick={() => startRetire(room.id)}
                    >
                      Ngừng sử dụng
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {retiredRooms.length > 0 && (
        <section className="retired-section" aria-label="Phòng đã ngừng sử dụng">
          <h2 className="retired-section-title">Phòng đã ngừng sử dụng</h2>
          <div className="room-grid">
            {retiredRooms.map((room) => (
              <article key={room.id} className="room-card room-card-retired">
                <div className="room-card-info">
                  <div className="room-card-header">
                    <h3 className="room-name">{room.name}</h3>
                    <span className="status-badge status-retired">Đã ngừng sử dụng</span>
                  </div>
                  <p className="room-capacity">Sức chứa: {room.capacity} người</p>
                  <p className="room-retired-time">
                    Ngừng dùng lúc {formatRetiredAt(room.retiredAt)}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </section>
  );
}
