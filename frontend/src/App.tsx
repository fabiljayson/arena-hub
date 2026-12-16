import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import { ToastProvider } from './components/primitives';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { Navbar, Footer } from './components/chrome';
import { Spinner } from './components/ui';
import Landing from './pages/Landing';
import Catalogue from './pages/Catalogue';
import TournamentDetail from './pages/TournamentDetail';
import Login from './pages/Login';
import Register from './pages/Register';
import ForgotPassword from './pages/ForgotPassword';
import VerifyEmail from './pages/VerifyEmail';
import ResetPassword from './pages/ResetPassword';
import TeamInvite from './pages/TeamInvite';
import Legal from './pages/Legal';
import Faq from './pages/Faq';
import Contact from './pages/Contact';
import PlayerDashboard from './pages/dashboard/PlayerDashboard';
import OrganizerDashboard from './pages/dashboard/OrganizerDashboard';
import TournamentManage from './pages/dashboard/TournamentManage';
import AdminDashboard from './pages/dashboard/AdminDashboard';
import NotFound from './pages/NotFound';

// Pool de fonds d'ambiance : un visuel est tiré au sort à chaque chargement.
const PAGE_BACKGROUNDS = [
  '/assets/bg/arena-bg.webp',
  '/assets/bg/gta-6-rooftop.webp',
  '/assets/bg/nba-2k27-vice-city.webp',
  '/assets/bg/playstation-blue.webp',
];

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }); }, [pathname]);
  return null;
}

function Layout() {
  const { pathname } = useLocation();
  return (
    <div className="min-h-screen flex flex-col">
      <a href="#contenu" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[80] focus:px-4 focus:py-2 focus:rounded-lg focus:bg-indigo-600 focus:text-white focus:text-sm focus:font-semibold">
        Aller au contenu
      </a>
      <Navbar />
      <main id="contenu" tabIndex={-1} className="flex-1 outline-none">
        <div key={pathname} className="page-enter min-h-[50vh]">
          <Outlet />
        </div>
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

function RequireRole({ roles, children }: { roles: string[]; children: JSX.Element }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="py-24"><Spinner /></div>;
  if (!user) return <Navigate to="/connexion" replace />;
  if (!roles.some((r) => user.roles.includes(r))) return <Navigate to="/tableau-de-bord" replace />;
  return children;
}

function GuestOnly({ children }: { children: JSX.Element }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="py-24"><Spinner /></div>;
  if (user) return <Navigate to="/tableau-de-bord" replace />;
  return children;
}

export default function App() {
  useEffect(() => {
    const pick = PAGE_BACKGROUNDS[Math.floor(Math.random() * PAGE_BACKGROUNDS.length)];
    document.body.style.setProperty('--arena-bg', `url('${pick}')`);
  }, []);
  return (
    <AuthProvider>
      <ToastProvider>
        <ScrollToTop />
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
            <Route path="/verify-email" element={<VerifyEmail />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/teams/invite" element={<TeamInvite />} />
            <Route path="/tableau-de-bord" element={<RequireAuth><PlayerDashboard /></RequireAuth>} />
            <Route path="/organisateur" element={<RequireRole roles={['organizer', 'admin']}><OrganizerDashboard /></RequireRole>} />
            <Route path="/organisateur/tournois/:id" element={<RequireRole roles={['organizer', 'admin']}><TournamentManage /></RequireRole>} />
            <Route path="/admin" element={<RequireRole roles={['admin']}><AdminDashboard /></RequireRole>} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </ToastProvider>
    </AuthProvider>
  );
}
