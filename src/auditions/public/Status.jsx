// A contestant's private page (from the WhatsApp link): status, current round, ticket QR, fan-vote link.
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Loader2, Ticket, Trophy, XCircle, Clock, Sparkles, Vote, MapPin } from 'lucide-react';
import { contestantView, withdraw, statusUrl } from '../api';
import { QRCode } from '../../components/QR';
import { fmtDateTime } from '../../lib/format';
import { Badge, Button, Card, EmptyState, confirmDialog, toast } from '../../components/ui';
import { PUBLIC_SITE } from '../../config';
import { WhatsAppButton } from './Done';
import { codeMessage } from '../whatsapp';

const LOOK = {
  registered: { label: 'Registered — waiting for screening', tone: 'blue', icon: Clock },
  in_progress: { label: 'Through to the next round', tone: 'green', icon: Sparkles },
  selected: { label: 'Selected!', tone: 'green', icon: Trophy },
  eliminated: { label: 'Not selected this time', tone: 'red', icon: XCircle },
  withdrawn: { label: 'Withdrawn', tone: 'slate', icon: XCircle },
};

export default function Status() {
  const { token } = useParams();
  const [v, setV] = useState(undefined);
  const load = () => contestantView(token).then(setV).catch(() => setV(null));
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
  if (v === undefined) return <div className="flex justify-center py-20"><Loader2 className="h-7 w-7 animate-spin text-brand-600" /></div>;
  if (!v) return <div className="mx-auto max-w-md px-4 py-12"><Card><EmptyState title="Registration not found" text="Check the link in your WhatsApp message." /></Card></div>;
  const look = LOOK[v.status] || LOOK.registered;
  const active = ['registered', 'in_progress'].includes(v.status);
  const voteLink = v.round?.vote_event_id && v.round?.nominee_id ? `${PUBLIC_SITE}#/e/${v.round.vote_event_id}/n/${v.round.nominee_id}` : null;
  const out = async () => {
    if (!(await confirmDialog('Withdraw from the audition?', 'You cannot undo this. Your place goes to someone else.', { confirmLabel: 'Withdraw' }))) return;
    try { await withdraw(token); toast.info('You have withdrawn'); load(); } catch (e) { toast.error('Could not withdraw', e.message); }
  };
  return (
    <div className="mx-auto max-w-md space-y-4 px-4 py-8">
      <Card className="p-5">
        <div className="flex items-center gap-4">
          {v.photo_url ? <img src={v.photo_url} alt="" className="h-16 w-16 rounded-2xl object-cover" /> : <div className="h-16 w-16 rounded-2xl bg-brand-100" />}
          <div className="min-w-0">
            <p className="truncate text-lg font-extrabold text-slate-900 dark:text-white">{v.stage_name || v.name}</p>
            <p className="truncate text-sm text-slate-500">{v.audition.title}</p>
            <p className="font-mono text-sm font-bold text-brand-600">{v.ref}</p>
          </div>
        </div>
        <div className="mt-4 flex items-center gap-2"><look.icon className="h-5 w-5 text-brand-600" /><Badge tone={look.tone}>{look.label}</Badge></div>
        {v.note && <p className="mt-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-700 dark:bg-white/5 dark:text-slate-200">{v.note}</p>}
        {active && v.round && <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">Current stage: <b>{v.round.name}</b> (round {v.round.n} of {v.rounds})</p>}
      </Card>

      {voteLink && active && (
        <Card className="p-5 text-center">
          <Vote className="mx-auto h-8 w-8 text-accent-600" />
          <p className="mt-2 font-extrabold text-slate-900 dark:text-white">Fans can vote for you now</p>
          <p className="text-sm text-slate-500">Share your vote link so friends can support you.</p>
          <a href={voteLink} target="_blank" rel="noreferrer" className="mt-3 block"><Button variant="danger" className="w-full">Open my vote page</Button></a>
        </Card>
      )}

      {active && (
        <Card className="p-5 text-center">
          <p className="flex items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-widest text-slate-400"><Ticket className="h-4 w-4" /> Audition ticket</p>
          {v.slot_at && <p className="mt-2 font-bold text-slate-900 dark:text-white">{fmtDateTime(v.slot_at)}</p>}
          {v.venue && <p className="flex items-center justify-center gap-1 text-sm text-slate-500"><MapPin className="h-3.5 w-3.5" /> {v.venue}{v.address && ` · ${v.address}`}</p>}
          {!v.slot_at && <p className="mt-2 text-sm text-slate-500">Online audition — the judges review your entry.</p>}
          <div className="mt-4 flex justify-center"><QRCode value={statusUrl(token)} size={200} /></div>
          {v.checked_in && <p className="mt-2 text-sm font-bold text-emerald-600">Checked in ✓</p>}
          <WhatsAppButton className="mt-4 block" label="Send this to my WhatsApp" number="" message={codeMessage({ name: v.name, ref: v.ref, token, audition: v.audition.title, venue: v.venue, slotAt: v.slot_at })} />
        </Card>
      )}

      {active && <button type="button" onClick={out} className="mx-auto block text-sm font-semibold text-slate-400 hover:text-accent-600">Withdraw from this audition</button>}
    </div>
  );
}
