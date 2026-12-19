// Super Admin: approve or send back audition forms before their QR registration opens (live only).
import { useEffect, useState } from 'react';
import { CheckCircle2, XCircle, Mic, ExternalLink } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { fromRow, reviewAudition, joinUrl } from '../../auditions/api';
import { fmtDateTime } from '../../lib/format';
import { Badge, Button, Card, CardHeader, toast } from '../../components/ui';

export default function AuditionApprovals() {
  const [list, setList] = useState([]);
  const load = () => supabase.from('auditions').select('*, companies(name)').eq('status', 'review').order('created_at').then(({ data }) => setList((data || []).map(fromRow)));
  useEffect(() => { load(); }, []);
  if (!list.length) return null;
  const act = async (a, ok) => {
    const note = ok ? null : window.prompt('What should the organiser change?');
    if (!ok && !note) return;
    try { await reviewAudition(a.id, ok, note); toast.success(ok ? 'Audition approved — registration is open' : 'Sent back to the organiser'); load(); } catch (e) { toast.error('Could not save', e.message); }
  };
  return (
    <Card className="mb-6">
      <CardHeader title={`Audition approvals · ${list.length}`} icon={Mic} subtitle="The QR registration form opens when you approve." />
      <div className="divide-y divide-slate-100 dark:divide-white/5">
        {list.map((a) => (
          <div key={a.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <p className="font-bold text-slate-900 dark:text-white">{a.title}</p>
              <p className="text-xs text-slate-500">{a.companies?.name} · registration {fmtDateTime(a.opensAt)} → {fmtDateTime(a.closesAt)}</p>
              <div className="mt-1 flex flex-wrap gap-1.5"><Badge tone="blue">{a.mode === 'both' ? 'Online + in person' : a.mode === 'online' ? 'Online' : 'In person'}</Badge>{a.categories.length > 0 && <Badge tone="slate">{a.categories.join(', ')}</Badge>}</div>
              {a.description && <p className="mt-1 line-clamp-2 text-xs text-slate-500">{a.description}</p>}
            </div>
            <div className="flex gap-2">
              <a href={joinUrl(a.code)} target="_blank" rel="noreferrer"><Button size="sm" variant="ghost" icon={ExternalLink}>Form</Button></a>
              <Button size="sm" variant="soft-red" icon={XCircle} onClick={() => act(a, false)}>Send back</Button>
              <Button size="sm" icon={CheckCircle2} onClick={() => act(a, true)}>Approve</Button>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
