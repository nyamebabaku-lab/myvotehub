// MyVoteHub Auditions: public registration (QR → form → code by WhatsApp) and the organiser/judge workspace.
import { useEffect, lazy, Suspense } from 'react';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useSession } from '../data/store';
import { useCurrentUser } from '../data/selectors';
import AccountGate from '../components/AccountGate';
import AppShell from '../components/layout/AppShell';
import { Toaster } from '../components/ui';
import Layout from './public/Layout';
import Home from './public/Home';

const Register = lazy(() => import('./public/Register'));
const Status = lazy(() => import('./public/Status'));
const Login = lazy(() => import('../modules/auth/LiveLogin'));
const Signup = lazy(() => import('../modules/auth/Signup'));
const Onboard = lazy(() => import('../modules/public/Onboard'));
const Privacy = lazy(() => import('../modules/public/Legal').then((m) => ({ default: m.Privacy })));
const Terms = lazy(() => import('../modules/public/Legal').then((m) => ({ default: m.Terms })));
const Notifications = lazy(() => import('../modules/dashboard/Notifications'));
const StaffHome = lazy(() => import('./staff/Home'));
const Builder = lazy(() => import('./staff/Builder'));
const Manage = lazy(() => import('./staff/Manage'));
const CheckIn = lazy(() => import('./staff/CheckIn'));
const JudgeScore = lazy(() => import('./staff/JudgeScore'));

const Loading = () => <div className="flex min-h-[50vh] items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-brand-600" /></div>;

function OrganiserOnly({ children }) {
  const me = useCurrentUser();
  return me?.role === 'organiser' ? children : <Navigate to="/app" replace />;
}

export default function AuditionsApp() {
  const dark = useSession((s) => s.dark);
  useEffect(() => { document.documentElement.classList.toggle('dark', dark); }, [dark]);
  useEffect(() => {
    import('../lib/accounts').then(async ({ fetchProfile, enter }) => {
      try { await enter(await fetchProfile()); } catch { await enter(null); }
    });
  }, []);
  return (
    <HashRouter>
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<Home />} />
            <Route path="/join/:code" element={<Register />} />
            <Route path="/me/:token" element={<Status />} />
            <Route path="/onboard" element={<Onboard />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/terms" element={<Terms />} />
          </Route>
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/app" element={<AccountGate><AppShell /></AccountGate>}>
            <Route index element={<StaffHome />} />
            <Route path="new" element={<OrganiserOnly><Builder /></OrganiserOnly>} />
            <Route path="a/:id" element={<OrganiserOnly><Manage /></OrganiserOnly>} />
            <Route path="a/:id/edit" element={<OrganiserOnly><Builder /></OrganiserOnly>} />
            <Route path="checkin" element={<OrganiserOnly><CheckIn /></OrganiserOnly>} />
            <Route path="judge/:id" element={<JudgeScore />} />
            <Route path="notifications" element={<Notifications />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      <Toaster />
    </HashRouter>
  );
}
