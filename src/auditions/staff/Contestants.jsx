// All contestants of an audition, with filters, their entry (photo, video, answers) and pass/fail.
import { useState } from 'react';
import { CheckCircle2, XCircle, MessageCircle, Phone, Trash2, Video, MapPin, Download } from 'lucide-react';
import { decide, removeContestant, statusUrl } from '../api';
import { waLink } from '../whatsapp';
import { fmtDateTime, age, downloadCSV } from '../../lib/format';
import { Avatar, Badge, Button, DataTable, Field, KeyValue, Modal, Select, Textarea, confirmDialog, toast } from '../../components/ui';

export const C_STATUS = {
  registered: { label: 'Registered', tone: 'blue' }, in_progress: { label: 'Still in', tone: 'green' }, selected: { label: 'Selected', tone: 'violet' },
  eliminated: { label: 'Out', tone: 'red' }, withdrawn: { label: 'Withdrew', tone: 'slate' },
};
export const RESULT = { pending: { label: 'Undecided', tone: 'amber' }, pass: { label: 'Pass', tone: 'green' }, fail: { label: 'Fail', tone: 'red' } };

export function ContestantModal({ c, data, onClose, reload }) {
  const [msg, setMsg] = useState('');
  if (!c) return null;
  const { audition: a, rounds, entries, venues } = data;
  const active = rounds.find((r) => r.status === 'active');
  const entry = active && entries.find((e) => e.roundId === active.id && e.contestantId === c.id);
  const venue = venues.find((v) => v.id === c.venueId);
  const act = async (res) => {
    try { await decide(active.id, [c.id], res, res === 'fail' ? msg : null); toast.success(res === 'pass' ? `${c.name} passes ${active.name}` : res === 'fail' ? `${c.name} is out` : 'Back to undecided'); reload(); onClose(); } catch (e) { toast.error('Could not save', e.message); }
  };
  const del = async () => {
    if (!(await confirmDialog(`Delete ${c.name}'s registration?`, 'Use this for spam or duplicates. It cannot be undone.', { confirmLabel: 'Delete' }))) return;
    try { await removeContestant(c.id); reload(); onClose(); } catch (e) { toast.error('Could not delete', e.message); }
  };
  const q = Object.fromEntries((a.questions || []).map((x) => [x.id, x.label]));
  return (
    <Modal open onClose={onClose} title={c.stageName || c.name} subtitle={`${c.ref} · ${C_STATUS[c.status].label}`} size="lg"
      footer={<>
        <Button variant="ghost" icon={Trash2} onClick={del}>Delete</Button>
        <span className="flex-1" />
        {entry && ['registered', 'in_progress', 'eliminated'].includes(c.status) && <>
          <Button variant="soft-red" icon={XCircle} onClick={() => act('fail')}>Fail</Button>
          <Button icon={CheckCircle2} onClick={() => act('pass')}>Pass {active.name}</Button>
        </>}
      </>}>
      <div className="grid gap-5 sm:grid-cols-[180px_1fr]">
        <div className="space-y-3">
          {c.photoUrl ? <a href={c.photoUrl} target="_blank" rel="noreferrer"><img src={c.photoUrl} alt={c.name} className="aspect-square w-full rounded-2xl object-cover" /></a> : <Avatar name={c.name} size="xl" />}
          <a href={waLink(c.whatsapp || c.phone, `Hello ${c.name.split(' ')[0]}, this is the ${a.title} team. `)} target="_blank" rel="noreferrer" className="block"><Button size="sm" className="w-full bg-[#1f8f4e] text-white hover:bg-[#187a42]" icon={MessageCircle}>WhatsApp</Button></a>
          <a href={`tel:${c.phone}`} className="block"><Button size="sm" variant="secondary" className="w-full" icon={Phone}>{c.phone}</Button></a>
        </div>
        <div className="min-w-0 space-y-4">
          {c.videoUrl && <video src={c.videoUrl} controls playsInline preload="metadata" className="max-h-72 w-full rounded-2xl bg-black" />}
          <KeyValue items={[
            ['Name', c.name], ['Stage name', c.stageName || '—'], ['Age', c.dob ? age(c.dob) : '—'], ['Category', c.category || '—'], ['Town', c.city || '—'], ['Gender', c.gender || '—'],
            ['Audition', venue ? `${fmtDateTime(c.slotAt)} · ${venue.name}` : 'Online video'], ['Checked in', c.checkedInAt ? fmtDateTime(c.checkedInAt) : 'No'],
            ['Registered', fmtDateTime(c.createdAt)], ['Email', c.email || '—'],
          ]} />
          {c.bio && <p className="rounded-2xl bg-slate-50 p-3 text-sm dark:bg-white/5">{c.bio}</p>}
          {Object.entries(c.answers || {}).filter(([, v]) => v).map(([k, v]) => <p key={k} className="text-sm"><span className="font-bold">{q[k] || 'Answer'}:</span> {v}</p>)}
          {c.note && <p className="text-sm text-slate-500">Message to contestant: {c.note}</p>}
          {entry && <p className="text-sm">In <b>{active.name}</b>: <Badge tone={RESULT[entry.result].tone}>{RESULT[entry.result].label}</Badge></p>}
          {entry && entry.result !== 'fail' && <Field label="Message if you fail them (optional)" hint="They see it on their status page"><Textarea value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="e.g. Thank you for coming. Please try again next season." className="min-h-[60px]" /></Field>}
          <a href={statusUrl(c.token)} target="_blank" rel="noreferrer" className="text-xs font-bold text-brand-600 hover:underline">Open their status page</a>
        </div>
      </div>
    </Modal>
  );
}

export default function Contestants({ data, reload }) {
  const { audition: a, contestants, rounds, entries, venues } = data;
  const [status, setStatus] = useState('');
  const [cat, setCat] = useState('');
  const [open, setOpen] = useState(null);
  const active = rounds.find((r) => r.status === 'active');
  const resultOf = (c) => active && entries.find((e) => e.roundId === active.id && e.contestantId === c.id)?.result;
  const rows = contestants.filter((c) => (!status || c.status === status) && (!cat || c.category === cat));
  const exportCsv = () => downloadCSV(`${a.title} contestants`, contestants.map((c) => ({
    Ref: c.ref, Name: c.name, 'Stage name': c.stageName || '', Phone: c.phone, WhatsApp: c.whatsapp || '', Email: c.email || '', Age: c.dob ? age(c.dob) : '', Category: c.category || '', Town: c.city || '',
    Audition: c.venueId ? `${fmtDateTime(c.slotAt)} ${venues.find((v) => v.id === c.venueId)?.name || ''}` : 'Online', Status: C_STATUS[c.status].label, Round: c.round, 'Checked in': c.checkedInAt ? 'Yes' : '',
  })));
  return (
    <>
      <DataTable rows={rows} searchText={(c) => `${c.name} ${c.stageName || ''} ${c.ref} ${c.phone} ${c.city || ''}`} onRowClick={setOpen} initialSort={{ key: 'created', dir: 'desc' }}
        toolbar={<div className="flex flex-wrap gap-2">
          <Select className="w-auto" value={status} onChange={(e) => setStatus(e.target.value)} placeholder="All statuses" options={Object.entries(C_STATUS).map(([value, s]) => ({ value, label: s.label }))} />
          {a.categories.length > 0 && <Select className="w-auto" value={cat} onChange={(e) => setCat(e.target.value)} placeholder="All categories" options={a.categories} />}
          <Button variant="secondary" icon={Download} onClick={exportCsv}>CSV</Button>
        </div>}
        empty="No contestants yet. Share the QR poster to get registrations."
        columns={[
          { key: 'name', label: 'Contestant', sort: (c) => c.name, render: (c) => (
            <div className="flex items-center gap-3">
              {c.photoUrl ? <img src={c.photoUrl} alt="" className="h-10 w-10 rounded-xl object-cover" /> : <Avatar name={c.name} />}
              <div className="min-w-0"><p className="truncate font-bold text-slate-900 dark:text-white">{c.stageName || c.name}</p><p className="font-mono text-xs text-slate-500">{c.ref}</p></div>
            </div>) },
          { key: 'category', label: 'Category', render: (c) => c.category || '—', hideOnMobile: true },
          { key: 'how', label: 'Audition', sort: (c) => c.slotAt || '', hideOnMobile: true, render: (c) => (c.venueId ? <span className="flex items-center gap-1 text-xs"><MapPin className="h-3.5 w-3.5" />{fmtDateTime(c.slotAt)}</span> : <span className="flex items-center gap-1 text-xs"><Video className="h-3.5 w-3.5" />Online</span>) },
          { key: 'status', label: 'Status', sort: (c) => c.status, render: (c) => <Badge tone={C_STATUS[c.status].tone}>{C_STATUS[c.status].label}</Badge> },
          ...(active ? [{ key: 'result', label: active.name, sort: (c) => resultOf(c) || '', render: (c) => (resultOf(c) ? <Badge tone={RESULT[resultOf(c)].tone}>{RESULT[resultOf(c)].label}</Badge> : '—') }] : []),
          { key: 'created', label: 'Registered', sort: (c) => c.createdAt, hideOnMobile: true, render: (c) => <span className="text-xs">{fmtDateTime(c.createdAt)}</span> },
        ]} />
      {open && <ContestantModal c={contestants.find((x) => x.id === open.id) || open} data={data} reload={reload} onClose={() => setOpen(null)} />}
    </>
  );
}
