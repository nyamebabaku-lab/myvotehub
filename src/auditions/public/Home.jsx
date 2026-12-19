import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Mic, CalendarClock, MapPin, Video, QrCode } from 'lucide-react';
import { openAuditions } from '../api';
import { Cover } from '../../components/event';
import { fmtDate } from '../../lib/format';
import { EmptyState, Card } from '../../components/ui';

export const MODE_LABEL = { online: 'Online (video)', in_person: 'In person', both: 'Online or in person' };

export default function Home() {
  const [list, setList] = useState(null);
  useEffect(() => { openAuditions().then(setList).catch(() => setList([])); }, []);
  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="rounded-3xl bg-gradient-to-br from-brand-700 via-brand-600 to-accent-600 p-6 text-white sm:p-10">
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-brand-100"><Mic className="h-4 w-4" /> MyVoteHub Auditions</p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">Your stage starts here</h1>
        <p className="mt-2 max-w-xl text-brand-50">Register for open auditions in minutes. Scan the QR code on an audition poster, or pick one below.</p>
        <p className="mt-4 inline-flex items-center gap-2 rounded-xl bg-white/15 px-3 py-2 text-sm font-semibold"><QrCode className="h-4 w-4" /> Registered already? Open the link in your WhatsApp message.</p>
      </div>
      <h2 className="mb-3 mt-8 text-lg font-extrabold text-slate-900 dark:text-white">Open auditions</h2>
      {list === null ? <p className="text-sm text-slate-500">Loading…</p> : !list.length ? (
        <Card><EmptyState icon={Mic} title="No open auditions right now" text="Check back soon, or scan the QR code on an audition poster." /></Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((a) => (
            <Link key={a.id} to={`/join/${a.code}`} className="card group overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg">
              <Cover event={{ ...a, type: 'audition' }} className="h-28" iconSize="h-10 w-10" />
              <div className="p-4">
                <p className="font-extrabold text-slate-900 group-hover:text-brand-600 dark:text-white">{a.title}</p>
                {a.tagline && <p className="mt-0.5 line-clamp-2 text-sm text-slate-500">{a.tagline}</p>}
                <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                  <span className="flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" /> Closes {fmtDate(a.closesAt)}</span>
                  <span className="flex items-center gap-1">{a.mode === 'online' ? <Video className="h-3.5 w-3.5" /> : <MapPin className="h-3.5 w-3.5" />} {MODE_LABEL[a.mode]}</span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
