import { Suspense, lazy, useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { startScroll } from './lib/scroll';
import { useStore } from './lib/store';
import { useAuth } from './lib/auth';
import { Nav } from './ui/Nav';
import { Home } from './pages/Home';
import { Login } from './pages/Login';
import { Book } from './pages/Book';
import { Boot } from './ui/Boot';
import { CustomerOnly, RequireAuth } from './ui/RequireAuth';
import { NotFound } from './pages/NotFound';
import { RoomRent } from './pages/RoomRent';
import { Events } from './pages/Events';
import { Services } from './pages/Services';
import { Tour } from './pages/Tour';
import { Bookings } from './pages/Bookings';
import { Profile } from './pages/Profile';
import { Admin } from './pages/Admin';
import { Venue } from './pages/Venue';
import { Updates } from './pages/Updates';
import { HackathonDetail } from './pages/HackathonDetail';
import { HackathonDashboard } from './pages/HackathonDashboard';
import { FloatingBookingTimer } from './ui/FloatingBookingTimer';

const World = lazy(() => import('./scene/World'));

function hasWebgl(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

/** The 3D room lives here once and stays mounted while pages change, so the camera can fly between them. */
export function App() {
  const webgl = useStore((s) => s.webgl);
  const isAdmin = useAuth((s) => s.user?.role === 'admin');

  useEffect(() => {
    const gl = hasWebgl();
    useStore.getState().setWebgl(gl);
    if (!gl) useStore.getState().setReady(true);
    useAuth.getState().init();
    return startScroll();
  }, []);

  return (
    <>
      <Boot />
      <div className="backdrop" aria-hidden />
      {webgl && (
        <Suspense fallback={null}>
          <World />
        </Suspense>
      )}
      <Nav />
      <Routes>
        <Route path="/" element={<CustomerOnly><Home /></CustomerOnly>} />
        <Route path="/login" element={<Login />} />
        <Route path="/book" element={<CustomerOnly><RequireAuth><Book /></RequireAuth></CustomerOnly>} />
        <Route path="/room" element={<CustomerOnly><RequireAuth><RoomRent /></RequireAuth></CustomerOnly>} />
        <Route path="/events" element={<CustomerOnly><Events /></CustomerOnly>} />
        <Route path="/hackathons/:id" element={<HackathonDetail />} />
        <Route path="/hackathons/:id/manage" element={<RequireAuth><HackathonDashboard /></RequireAuth>} />
        <Route path="/services" element={<CustomerOnly><Services /></CustomerOnly>} />
        <Route path="/venue" element={<CustomerOnly><Venue /></CustomerOnly>} />
        <Route path="/tour" element={<CustomerOnly><Tour /></CustomerOnly>} />
        <Route path="/bookings" element={<CustomerOnly><RequireAuth><Bookings /></RequireAuth></CustomerOnly>} />
        <Route path="/profile" element={<RequireAuth><Profile /></RequireAuth>} />
        <Route path="/updates" element={<RequireAuth admin><Updates /></RequireAuth>} />
        <Route path="/admin" element={<RequireAuth admin><Admin /></RequireAuth>} />
        <Route path="*" element={isAdmin ? <Navigate to="/admin" replace /> : <NotFound />} />
      </Routes>
      <FloatingBookingTimer />
      {!webgl && (
        <p className="nogl" role="status">
          Your browser can't draw the 3D room, so the seat picker is off. You can still book from the buttons.
        </p>
      )}
    </>
  );
}
