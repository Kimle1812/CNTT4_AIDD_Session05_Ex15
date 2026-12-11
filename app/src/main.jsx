import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import BookingForm from './BookingForm.jsx';
import MyBookings from './MyBookings.jsx';
import Overview from './Overview.jsx';
import Rooms from './Rooms.jsx';
import './styles.css';

const TITLES = {
  overview: 'Tổng quan',
  rooms: 'Phòng họp',
  book: 'Đặt phòng họp',
  my: 'Lịch của tôi',
};

const VALID_TABS = new Set(Object.keys(TITLES));

function getInitialTab() {
  const tab = new URLSearchParams(window.location.search).get('tab');
  return tab && VALID_TABS.has(tab) ? tab : 'overview';
}

function App() {
  const [screen, setScreen] = useState(getInitialTab);
  const [selectedRoomId, setSelectedRoomId] = useState(null);
  const [selectedDate, setSelectedDate] = useState(null);

  const handleBookRoom = (roomId, date = null) => {
    setSelectedRoomId(roomId ?? null);
    setSelectedDate(date ?? null);
    setScreen('book');
  };

  return (
    <main className="app-container">
      <header className="app-header">
        <h1>{TITLES[screen]}</h1>
        <nav className="app-nav" aria-label="Điều hướng chính">
          <button
            type="button"
            className={screen === 'overview' ? 'nav-btn active' : 'nav-btn'}
            onClick={() => setScreen('overview')}
          >
            Tổng quan
          </button>
          <button
            type="button"
            className={screen === 'rooms' ? 'nav-btn active' : 'nav-btn'}
            onClick={() => setScreen('rooms')}
          >
            Phòng họp
          </button>
          <button
            type="button"
            className={screen === 'book' ? 'nav-btn active' : 'nav-btn'}
            onClick={() => setScreen('book')}
          >
            Đặt phòng
          </button>
          <button
            type="button"
            className={screen === 'my' ? 'nav-btn active' : 'nav-btn'}
            onClick={() => setScreen('my')}
          >
            Lịch của tôi
          </button>
        </nav>
      </header>
      {screen === 'overview' && <Overview onBookRoom={handleBookRoom} />}
      {screen === 'rooms' && <Rooms onBookRoom={handleBookRoom} />}
      {screen === 'book' && (
        <BookingForm initialRoomId={selectedRoomId} initialDate={selectedDate} />
      )}
      {screen === 'my' && <MyBookings onBookRoom={() => handleBookRoom()} />}
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
