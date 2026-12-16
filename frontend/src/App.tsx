import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { Navbar, Footer } from './components/chrome';
import { Spinner } from './components/ui';
import Landing from './pages/Landing';
import Catalogue from './pages/Catalogue';
import TournamentDetail from './pages/TournamentDetail';
import Login from './pages/Login';
import Register from './pages/Register';
import ForgotPassword from './pages/ForgotPassword';
import Legal from './pages/Legal';
import Faq from './pages/Faq';
import Contact from './pages/Contact';
import Dashboard from './pages/Dashboard';
import NotFound from './pages/NotFound';

function Layout() {
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}

function RequireAuth({ children }: { children: JSX.Element }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="py-24"><Spinner label="Chargement…" /></div>;
  if (!user) return <Navigate to="/connexion" state={{ from: location }} replace />;
  return children;
}

function GuestOnly({ children }: { children: JSX.Element }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="py-24"><Spinner /></div>;
  if (user) return <Navigate to="/tableau-de-bord" replace />;
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Landing />} />
          <Route path="/tournois" element={<Catalogue />} />
          <Route path="/tournois/:slug" element={<TournamentDetail />} />
          <Route path="/faq" element={<Faq />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/legal/:docType" element={<Legal />} />
          <Route path="/connexion" element={<GuestOnly><Login /></GuestOnly>} />
          <Route path="/inscription" element={<GuestOnly><Register /></GuestOnly>} />
          <Route path="/mot-de-passe-oublie" element={<GuestOnly><ForgotPassword /></GuestOnly>} />
          <Route path="/tableau-de-bord" element={<RequireAuth><Dashboard /></RequireAuth>} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </AuthProvider>
  );
}
