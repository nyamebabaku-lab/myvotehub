// The final cast (passed the last round) and moving them into a MyVoteHub voting event as nominees.
import { useState } from 'react';
import { Trophy, ArrowRight, MessageCircle, ExternalLink } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useDB } from '../../data/store';
import { sendCast } from '../api';
import { waLink } from '../whatsapp';
import { PUBLIC_SITE } from '../../config';
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, Field, Select, confirmDialog, toast } from '../../components/ui';

export default function Cast({ data, reload }) {
  const { audition: a, contestants } = data;
  const cast = contestants.filter((c) => c.status === 'selected');
  const events = useDB(useShallow((s) => s.events.filter((e) => e.companyId === a.companyId && e.type !== 'audition')));
  const categories = useDB(useShallow((s) => s.categories));
  const [eventId, setEventId] = useState(a.eventId || '');
  const [catId, setCatId] = useState('');
  const cats = categories.filter((c) => c.eventId === eventId);
  const waiting = cast.filter((c) => !c.nomineeId);
  const move = async () => {
    if (!catId) return toast.error('Choose the event and category');
    if (!(await confirmDialog(`Add ${waiting.length} contestants as nominees?`, 'They appear in that event with their photo, video and bio. Edit them there afterwards.', { danger: false, confirmLabel: 'Add nominees' }))) return;
    try { const n = await sendCast(a.id, catId); toast.success(`${n} nominees added`); reload(); } catch (e) { toast.error('Could not move them', e.message); }
  };
  if (!cast.length) return <Card><EmptyState icon={Trophy} title="No final cast yet" text="Contestants who pass the last round appear here." /></Card>;
  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_380px]">
      <Card>
        <CardHeader title={`Final cast · ${cast.length}`} icon={Trophy} />
        <div className="grid gap-3 p-5 pt-3 sm:grid-cols-2">
          {cast.map((c) => (
            <div key={c.id} className="flex items-center gap-3 rounded-2xl border border-slate-200 p-3 dark:border-white/10">
              {c.photoUrl ? <img src={c.photoUrl} alt="" className="h-12 w-12 rounded-xl object-cover" /> : <Avatar name={c.name} />}
              <div className="min-w-0 flex-1"><p className="truncate font-bold text-slate-900 dark:text-white">{c.stageName || c.name}</p><p className="truncate text-xs text-slate-500">{c.phone}{c.category && ` · ${c.category}`}</p></div>
              {c.nomineeId ? <Badge tone="green">Nominee</Badge> : (
                <a href={waLink(c.whatsapp || c.phone, `Congratulations ${c.name.split(' ')[0]}! You are in the final cast of ${a.title}. `)} target="_blank" rel="noreferrer" className="rounded-lg p-2 text-[#1f8f4e] hover:bg-emerald-50" aria-label="WhatsApp"><MessageCircle className="h-5 w-5" /></a>
              )}
            </div>
          ))}
        </div>
      </Card>
      <Card className="h-fit">
        <CardHeader title="Move into your show" subtitle="Your MyVoteHub voting event (awards, pageant, reality show)." />
        <div className="space-y-4 p-5 pt-3">
          {!events.length ? (
            <p className="text-sm text-slate-500">Create the voting event in the MyVoteHub app first. <a href={`${PUBLIC_SITE}#/app/events/new`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-bold text-brand-600">Create event <ExternalLink className="h-3.5 w-3.5" /></a></p>
          ) : <>
            <Field label="Event"><Select value={eventId} onChange={(e) => { setEventId(e.target.value); setCatId(''); }} placeholder="Choose" options={events.map((e) => ({ value: e.id, label: e.title }))} /></Field>
            {eventId && (cats.length ? <Field label="Category"><Select value={catId} onChange={(e) => setCatId(e.target.value)} placeholder="Choose" options={cats.map((c) => ({ value: c.id, label: `${c.name} (${c.code})` }))} /></Field> : <p className="text-sm text-slate-500">This event has no categories yet. Add one in MyVoteHub.</p>)}
            <Button className="w-full" icon={ArrowRight} disabled={!waiting.length} onClick={move}>{waiting.length ? `Add ${waiting.length} as nominees` : 'Everyone is already a nominee'}</Button>
          </>}
        </div>
      </Card>
    </div>
  );
}
