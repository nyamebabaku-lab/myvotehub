// /app: organisers see their auditions; judges see the auditions they score.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Mic, Users, CalendarClock, Gavel } from 'lucide-react';
import { useCurrentUser } from '../../data/selectors';
import { myAuditions } from '../api';
import { supabase } from '../../lib/supabase';
import { Cover } from '../../components/event';
import { fmtDate } from '../../lib/format';
import { Badge, Button, Card, EmptyState, PageHeader } from '../../components/ui';

export const STATUS = {
  draft: { label: 'Draft', tone: 'slate' }, review: { label: 'Waiting for approval', tone: 'amber' }, rejected: { label: 'Needs changes', tone: 'red' },
  open: { label: 'Registration open', tone: 'green' }, closed: { label: 'Registration closed', tone: 'blue' }, done: { label: 'Finished', tone: 'slate' },
};

export default function StaffHome() {
  const me = useCurrentUser();
  const judge = me?.role === 'judge';
  const [list, setList] = useState(null);
  const [counts, setCounts] = useState({});
  useEffect(() => {
    myAuditions().then(async (l) => {
      setList(l);
      const { data } = await supabase.from('contestants').select('audition_id, status');
      const c = {};
      (data || []).forEach((x) => { c[x.audition_id] ||= { all: 0, live: 0 }; c[x.audition_id].all++; if (['registered', 'in_progress', 'selected'].includes(x.status)) c[x.audition_id].live++; });
      setCounts(c);
    }).catch(() => setList([]));
  }, []);
  // Judges only see auditions they are on (row-level security); hide public ones from other companies.
  const mine = (list || []).filter((a) => a.companyId === me?.companyId);
  return (
    <>
      <PageHeader title={judge ? 'Auditions to score' : 'My auditions'} subtitle={judge ? 'Score contestants in the active round. Your scores are private.' : 'Registration forms, screening, judging and your final cast.'}
        actions={!judge && <Link to="/app/new"><Button variant="danger" icon={Plus}>New audition</Button></Link>} />
      {list === null ? <p className="text-sm text-slate-500">Loading…</p> : !mine.length ? (
        <Card><EmptyState icon={judge ? Gavel : Mic} title={judge ? 'No auditions yet' : 'No auditions yet'} text={judge ? 'When an organiser puts you on an audition panel it shows here.' : 'Create one, get it approved, then print the QR poster.'}
          action={!judge && <Link to="/app/new"><Button icon={Plus}>New audition</Button></Link>} /></Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {mine.map((a) => (
            <Link key={a.id} to={judge ? `/app/judge/${a.id}` : `/app/a/${a.id}`} className="card group overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg">
              <Cover event={{ ...a, type: 'audition' }} className="h-24" iconSize="h-9 w-9" />
              <div className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-extrabold text-slate-900 group-hover:text-brand-600 dark:text-white">{a.title}</p>
                  <Badge tone={STATUS[a.status].tone}>{STATUS[a.status].label}</Badge>
                </div>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                  <span className="flex items-center gap-1"><Users className="h-3.5 w-3.5" /> {counts[a.id]?.all || 0} registered · {counts[a.id]?.live || 0} still in</span>
                  <span className="flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" /> Closes {fmtDate(a.closesAt)}</span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
