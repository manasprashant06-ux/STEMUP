import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ChatbotWidget } from './components/ChatbotWidget';
import { Footer } from './components/Footer';
import { Navbar } from './components/Navbar';
import { AuthProvider } from './context/AuthContext';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { BookRoomPage } from './pages/BookRoomPage';
import { BookSeatPage } from './pages/BookSeatPage';
import { EventsPage } from './pages/EventsPage';
import { HomePage } from './pages/HomePage';
import { MyBookingsPage } from './pages/MyBookingsPage';
import { ProfilePage } from './pages/ProfilePage';
import { ServicesPage } from './pages/ServicesPage';
import { VirtualTourPage } from './pages/VirtualTourPage';

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <div className="flex min-h-screen flex-col text-stone-100">
          <Navbar />
          <main className="flex-1 lg:pl-[248px]">
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/book-seat" element={<BookSeatPage />} />
              <Route path="/book-room" element={<BookRoomPage />} />
              <Route path="/events" element={<EventsPage />} />
              <Route path="/services" element={<ServicesPage />} />
              <Route path="/food" element={<Navigate to="/services" replace />} />
              <Route path="/virtual-tour" element={<VirtualTourPage />} />
              <Route path="/my-bookings" element={<MyBookingsPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/admin" element={<AdminDashboardPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
          <div className="lg:pl-[248px]">
            <Footer />
          </div>
          <ChatbotWidget />
        </div>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
