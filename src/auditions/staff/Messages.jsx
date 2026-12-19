// WhatsApp messages to contestants: sent automatically when WhatsApp is connected, otherwise one tap each.
import { useEffect, useState } from 'react';
import { MessageCircle, CheckCircle2, RotateCcw, Zap } from 'lucide-react';
import { waMessages, markWhatsApp, whatsAppHealth, flushWhatsApp, statusUrl } from '../api';
import { waLink } from '../whatsapp';
import { fmtDateTime } from '../../lib/format';
import { Badge, Button, Card, CardHeader, EmptyState, Select, toast } from '../../components/ui';

const KIND = { code: 'Audition code', through: 'Through', selected: 'Selected', not_selected: 'Not selected', custom: 'Message' };
const LOOK = { queued: ['amber', 'Waiting'], sending: ['blue', 'Sending'], sent: ['green', 'Sent automatically'], manual: ['green', 'Sent by you'], failed: ['red', 'Failed'] };

export default function Messages({ data }) {
  const { audition: a, contestants } = data;
  const [list, setList] = useState(null);
  const [auto, setAuto] = useState(null);
  const [filter, setFilter] = useState('todo');
  const load = () => waMessages(a.id).then(setList).catch(() => setList([]));
  useEffect(() => { load(); whatsAppHealth().then((h) => setAuto(!!h.connected)); const t = setInterval(load, 15000); return () => clearInterval(t); }, [a.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const text = (m) => { const c = contestants.find((x) => x.id === m.contestantId); return m.body.replaceAll('{status_link}', c ? statusUrl(c.token) : ''); };
  const tap = async (m) => { window.open(waLink(m.phone, text(m)), '_blank'); try { await markWhatsApp(m.id, true); load(); } catch (e) { toast.error('Could not update', e.message); } };
  const retry = async (m) => { await markWhatsApp(m.id, false); await flushWhatsApp(); load(); };
  const rows = (list || []).filter((m) => (filter === 'todo' ? ['queued', 'failed'].includes(m.status) : filter === 'all' || m.kind === filter));
  const name = (m) => contestants.find((c) => c.id === m.contestantId)?.name || m.phone;
  return (
    <Card>
      <CardHeader title="WhatsApp messages" icon={MessageCircle}
        subtitle={auto ? 'WhatsApp is connected: codes and results are sent automatically.' : 'Automatic sending is not connected yet. Tap Send on each message. WhatsApp opens with the text ready.'}
        action={<Select className="w-auto" value={filter} onChange={(e) => setFilter(e.target.value)} options={[{ value: 'todo', label: 'To send' }, { value: 'all', label: 'All' }, ...Object.entries(KIND).map(([value, label]) => ({ value, label }))]} />} />
      {auto === false && <p className="mx-5 mb-3 flex items-center gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-200"><Zap className="h-4 w-4" /> MyVoteHub turns on automatic WhatsApp once its WhatsApp Business account is approved.</p>}
      {list === null ? <p className="p-5 text-sm text-slate-500">Loading…</p> : !rows.length ? <EmptyState icon={CheckCircle2} title={filter === 'todo' ? 'Nothing waiting' : 'No messages'} text="Messages are created when someone registers and when you close a round." /> : (
        <div className="divide-y divide-slate-100 dark:divide-white/5">
          {rows.map((m) => (
            <div key={m.id} className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">{name(m)} <Badge tone="slate">{KIND[m.kind]}</Badge> <Badge tone={LOOK[m.status][0]}>{LOOK[m.status][1]}</Badge></p>
                <p className="mt-1 line-clamp-2 whitespace-pre-line text-xs text-slate-500">{text(m)}</p>
                {m.error && <p className="text-xs text-accent-600">{m.error}</p>}
                <p className="text-[11px] text-slate-400">{fmtDateTime(m.createdAt)} · {m.phone}</p>
              </div>
              <div className="flex gap-2">
                {m.status === 'failed' && auto && <Button size="sm" variant="secondary" icon={RotateCcw} onClick={() => retry(m)}>Retry</Button>}
                {['queued', 'failed', 'manual'].includes(m.status) && <Button size="sm" className="bg-[#1f8f4e] text-white hover:bg-[#187a42]" icon={MessageCircle} onClick={() => tap(m)}>{m.status === 'manual' ? 'Send again' : 'Send'}</Button>}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
