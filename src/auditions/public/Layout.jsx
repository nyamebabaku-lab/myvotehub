import { Link, Outlet } from 'react-router-dom';
import Logo from '../../components/layout/Logo';
import { PUBLIC_SITE } from '../../config';

export default function AuditionsLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 dark:bg-navy-950">
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/90 backdrop-blur dark:border-white/10 dark:bg-navy-950/90">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <Link to="/"><Logo /></Link>
          <Link to="/login" className="rounded-xl px-3 py-2 text-sm font-bold text-brand-600 hover:bg-brand-50 dark:hover:bg-white/10">Organisers &amp; judges</Link>
        </div>
      </header>
      <main className="flex-1"><Outlet /></main>
      <footer className="border-t border-slate-200 py-6 text-center text-xs text-slate-500 dark:border-white/10">
        MyVoteHub Auditions · <a href={PUBLIC_SITE} className="font-semibold hover:text-brand-600">Vote on MyVoteHub</a> · <a href={`${PUBLIC_SITE}#/privacy`} className="hover:text-brand-600">Privacy</a>
      </footer>
    </div>
  );
}
