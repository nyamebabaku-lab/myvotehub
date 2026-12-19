// One audition, for its organiser: contestants, rounds, schedule, QR poster and the final cast.
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Pencil, Send, Lock, Unlock, Loader2, Trash2, Users, Layers, CalendarDays, QrCode, Trophy, ScanLine, MessageCircle } from 'lucide-react';
import { useAudition, setAuditionStatus, deleteAudition } from '../api';
import { STATUS } from './Home';
import Contestants from './Contestants';
import Rounds from './Rounds';
import Schedule from './Schedule';
import Share from './Share';
import Cast from './Cast';
import Messages from './Messages';
import { Badge, Button, Card, EmptyState, PageHeader, StatCard, Tabs, confirmDialog, toast } from '../../components/ui';
import { fmtDateTime } from '../../lib/format';

export default function Manage() {
  const { id } = useParams();
  const nav = useNavigate();
  const { data, error, reload } = useAudition(id);
  const [tab, setTab] = useState('contestants');
  if (error) return <Card><EmptyState title="Could not open this audition" text={error} /></Card>;
  if (!data?.audition) return <div className="flex justify-center py-20"><Loader2 className="h-7 w-7 animate-spin text-brand-600" /></div>;
  const { audition: a, contestants, rounds } = data;
  const active = rounds.find((r) => r.status === 'active');
  const status = async (s, msg) => {
    try { await setAuditionStatus(a.id, s); toast.success(msg); reload(); } catch (e) { toast.error('Could not change it', e.message); }
  };
  const remove = async () => {
    if (!(await confirmDialog('Delete this draft?', 'The audition and its settings are removed.', { confirmLabel: 'Delete' }))) return;
    try { await deleteAudition(a.id); nav('/app'); } catch (e) { toast.error('Could not delete', e.message); }
  };
  const live = contestants.filter((c) => ['registered', 'in_progress', 'selected'].includes(c.status));
  return (
    <>
      <PageHeader title={a.title} subtitle={<span className="flex flex-wrap items-center gap-2"><Badge tone={STATUS[a.status].tone}>{STATUS[a.status].label}</Badge> Registration closes {fmtDateTime(a.closesAt)}</span>}
        actions={<>
          <Link to={`/app/a/${a.id}/edit`}><Button variant="secondary" icon={Pencil}>Edit</Button></Link>
          {['draft', 'rejected'].includes(a.status) && <Button variant="danger" icon={Send} onClick={() => status('review', 'Sent for approval')}>Send for approval</Button>}
          {a.status === 'open' && <Button variant="secondary" icon={Lock} onClick={() => status('closed', 'Registration closed')}>Close registration</Button>}
          {a.status === 'closed' && <Button variant="secondary" icon={Unlock} onClick={() => status('open', 'Registration reopened')}>Reopen</Button>}
          {['draft', 'rejected'].includes(a.status) && <Button variant="soft-red" icon={Trash2} onClick={remove}>Delete</Button>}
        </>} />
      {a.status === 'rejected' && a.reviewNote && <p className="mb-4 rounded-2xl bg-accent-50 p-4 text-sm text-accent-800 dark:bg-accent-500/10 dark:text-accent-200"><b>MyVoteHub asked for changes:</b> {a.reviewNote}</p>}
      {a.status === 'review' && <p className="mb-4 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">MyVoteHub is reviewing this audition. The QR form opens once it is approved.</p>}
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Registered" value={contestants.length} icon={Users} sub={`${contestants.filter((c) => c.status === 'withdrawn').length} withdrew`} />
        <StatCard label="Still in" value={live.length} icon={Layers} tone="green" />
        <StatCard label="Current round" value={active?.name || (rounds.every((r) => r.status === 'done') ? 'Finished' : '—')} icon={Trophy} tone="red" sub={active ? `Round ${active.n} of ${rounds.length}` : undefined} />
        <StatCard label="Checked in" value={contestants.filter((c) => c.checkedInAt).length} icon={ScanLine} tone="amber" onClick={() => nav(`/app/checkin?a=${a.id}`)} sub="Open the scanner" />
      </div>
      <Tabs className="mb-5" value={tab} onChange={setTab} tabs={[
        { value: 'contestants', label: 'Contestants', icon: Users },
        { value: 'rounds', label: 'Rounds', icon: Layers },
        ...(a.mode !== 'online' ? [{ value: 'schedule', label: 'Schedule', icon: CalendarDays }] : []),
        { value: 'share', label: 'QR poster', icon: QrCode },
        { value: 'cast', label: 'Final cast', icon: Trophy },
        { value: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
      ]} />
      {tab === 'contestants' && <Contestants data={data} reload={reload} />}
      {tab === 'rounds' && <Rounds data={data} reload={reload} />}
      {tab === 'schedule' && <Schedule data={data} />}
      {tab === 'share' && <Share audition={a} />}
      {tab === 'cast' && <Cast data={data} reload={reload} />}
      {tab === 'whatsapp' && <Messages data={data} />}
    </>
  );
}
