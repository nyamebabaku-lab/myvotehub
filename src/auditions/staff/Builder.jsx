// Create or edit an audition: details, form questions, venues and time slots, judging, judges, rounds.
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Plus, Trash2, Save, Send, Loader2, ArrowUp, ArrowDown } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useDB } from '../../data/store';
import { useCurrentUser } from '../../data/selectors';
import { auditionBundle, saveAudition, setAuditionStatus } from '../api';
import { Button, Card, CardHeader, Field, Input, PageHeader, Select, Textarea, cx, toast } from '../../components/ui';

const toLocal = (iso) => { if (!iso) return ''; const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const fromLocal = (s) => (s ? new Date(s).toISOString() : null);
const qid = () => `q${Math.random().toString(36).slice(2, 7)}`;
const COVERS = ['blue', 'red', 'night', 'gold', 'teal', 'violet'];
const plusDays = (n) => new Date(Date.now() + n * 864e5).toISOString();

const BLANK = {
  title: '', tagline: '', description: '', cover: 'night', mode: 'both', opensAt: new Date().toISOString(), closesAt: plusDays(21),
  minAge: 16, maxAge: 35, maxEntries: '', categories: [], questions: [],
  needPhoto: false, needVideo: false, criteria: [{ id: 'c1', name: 'Talent', max: 10 }, { id: 'c2', name: 'Stage presence', max: 10 }, { id: 'c3', name: 'Originality', max: 10 }], rules: '',
};
const DEFAULT_ROUNDS = [{ name: 'Screening', kind: 'screening', fixed: true }, { name: 'Auditions', kind: 'judging' }];

function Row({ children, onRemove }) {
  return (
    <div className="flex items-start gap-2 rounded-2xl border border-slate-200 p-3 dark:border-white/10">
      <div className="grid min-w-0 flex-1 gap-2">{children}</div>
      {onRemove && <button type="button" onClick={onRemove} className="rounded-lg p-2 text-slate-400 hover:bg-accent-50 hover:text-accent-600" aria-label="Remove"><Trash2 className="h-4 w-4" /></button>}
    </div>
  );
}

export default function Builder() {
  const { id } = useParams();
  const nav = useNavigate();
  const me = useCurrentUser();
  const judges = useDB(useShallow((s) => s.users.filter((u) => u.role === 'judge' && u.companyId === me?.companyId && u.status === 'active')));
  const [a, setA] = useState(id ? null : { ...BLANK, companyId: me?.companyId });
  const [venues, setVenues] = useState([]);
  const [judgeIds, setJudgeIds] = useState([]);
  const [rounds, setRounds] = useState(DEFAULT_ROUNDS);
  const [cats, setCats] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    auditionBundle(id).then((b) => {
      setA(b.audition);
      setCats(b.audition.categories.join(', '));
      setVenues(b.venues.map((v) => ({ ...v, starts: v.starts.slice(0, 5), ends: v.ends.slice(0, 5) })));
      setJudgeIds(b.judgeIds);
      setRounds(b.rounds.map((r) => ({ ...r, fixed: r.status !== 'pending' })));
    }).catch((e) => toast.error('Could not load', e.message));
  }, [id]);

  if (!a) return <div className="flex justify-center py-20"><Loader2 className="h-7 w-7 animate-spin text-brand-600" /></div>;
  const set = (k, num) => (e) => setA({ ...a, [k]: num ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value });
  const setQ = (i, patch) => setA({ ...a, questions: a.questions.map((q, j) => (j === i ? { ...q, ...patch } : q)) });
  const setC = (i, patch) => setA({ ...a, criteria: a.criteria.map((q, j) => (j === i ? { ...q, ...patch } : q)) });
  const setV = (i, patch) => setVenues(venues.map((v, j) => (j === i ? { ...v, ...patch } : v)));
  const setR = (i, patch) => setRounds(rounds.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const moveR = (i, d) => { const r = [...rounds]; [r[i], r[i + d]] = [r[i + d], r[i]]; setRounds(r); };
  const firstFree = rounds.findIndex((r) => !r.fixed);

  const save = async (submit) => {
    if (a.title.trim().length < 3) return toast.error('Give the audition a title');
    if (new Date(a.closesAt) <= new Date(a.opensAt)) return toast.error('Registration must close after it opens');
    if (a.mode !== 'online' && !venues.length) return toast.error('Add at least one venue', 'Or choose "Online (video)" only');
    if (venues.some((v) => !v.name || !v.day || !v.starts || !v.ends || v.ends <= v.starts)) return toast.error('Check each venue', 'Name, day and a finish time after the start');
    if (!a.criteria.length || a.criteria.some((c) => !c.name || !(c.max > 0))) return toast.error('Check the judging criteria');
    if (a.questions.some((q) => !q.label.trim())) return toast.error('Every question needs text');
    if (rounds.filter((r) => r.kind === 'public').some((r, i, arr) => arr.length > 1 && i > 0)) return toast.error('Only one fan vote round');
    setBusy(true);
    try {
      const categories = cats.split(',').map((x) => x.trim()).filter(Boolean);
      const questions = a.questions.map((q) => ({ ...q, options: q.type === 'choice' ? (typeof q.options === 'string' ? q.options.split(',') : q.options || []).map((x) => x.trim()).filter(Boolean) : undefined }));
      const newId = await saveAudition({ ...a, categories, questions }, venues, judgeIds, rounds);
      if (submit) await setAuditionStatus(newId, 'review');
      toast.success(submit ? 'Sent for approval' : 'Saved', submit ? 'MyVoteHub reviews it, then registration opens.' : undefined);
      nav(`/app/a/${newId}`);
    } catch (e) {
      toast.error('Could not save', e.message);
    }
    setBusy(false);
  };

  return (
    <>
      <PageHeader title={id ? 'Edit audition' : 'New audition'} subtitle="Contestants scan a QR code to open this registration form."
        actions={<>
          <Button variant="secondary" icon={Save} disabled={busy} onClick={() => save(false)}>Save draft</Button>
          {(!id || ['draft', 'rejected'].includes(a.status)) && <Button variant="danger" icon={Send} disabled={busy} onClick={() => save(true)}>Save &amp; send for approval</Button>}
        </>} />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="The audition" />
          <div className="grid gap-4 p-5 pt-3 sm:grid-cols-2">
            <Field label="Title" className="sm:col-span-2"><Input id="title" value={a.title} onChange={set('title')} placeholder="e.g. Ghana Star Search 2027 Auditions" /></Field>
            <Field label="Tagline" className="sm:col-span-2"><Input id="tagline" value={a.tagline || ''} onChange={set('tagline')} placeholder="e.g. Can you sing? Show us!" /></Field>
            <Field label="Description" className="sm:col-span-2"><Textarea id="desc" value={a.description || ''} onChange={set('description')} /></Field>
            <Field label="How contestants audition"><Select id="mode" value={a.mode} onChange={set('mode')} options={[{ value: 'both', label: 'Online video or in person' }, { value: 'online', label: 'Online video only' }, { value: 'in_person', label: 'In person only' }]} /></Field>
            <Field label="Colour"><Select id="cover" value={a.cover} onChange={set('cover')} options={COVERS} /></Field>
            <Field label="Registration opens"><Input id="opens" type="datetime-local" value={toLocal(a.opensAt)} onChange={(e) => setA({ ...a, opensAt: fromLocal(e.target.value) })} /></Field>
            <Field label="Registration closes"><Input id="closes" type="datetime-local" value={toLocal(a.closesAt)} onChange={(e) => setA({ ...a, closesAt: fromLocal(e.target.value) })} /></Field>
            <Field label="Minimum age"><Input id="minage" type="number" min={0} value={a.minAge ?? ''} onChange={set('minAge', true)} /></Field>
            <Field label="Maximum age"><Input id="maxage" type="number" min={0} value={a.maxAge ?? ''} onChange={set('maxAge', true)} /></Field>
            <Field label="Categories" hint="Comma separated, e.g. Singing, Dancing, Comedy. Leave empty for none." className="sm:col-span-2"><Input id="cats" value={cats} onChange={(e) => setCats(e.target.value)} /></Field>
            <Field label="Maximum entries" hint="Leave empty for no limit"><Input id="max" type="number" min={1} value={a.maxEntries ?? ''} onChange={set('maxEntries', true)} /></Field>
            <div className="flex flex-col justify-end gap-2 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={a.needPhoto} onChange={(e) => setA({ ...a, needPhoto: e.target.checked })} /> Make the photo required</label>
              {a.mode !== 'in_person' && <label className="flex items-center gap-2"><input type="checkbox" checked={a.needVideo} onChange={(e) => setA({ ...a, needVideo: e.target.checked })} /> Make the video required for online entries</label>}
            </div>
            <Field label="Rules contestants agree to" className="sm:col-span-2"><Textarea id="rules" value={a.rules || ''} onChange={set('rules')} placeholder="e.g. Original songs or covers allowed. No backing vocals. Bring your Ghana Card." /></Field>
          </div>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Form questions" subtitle="Name, phone, WhatsApp, age and photo are always asked." action={<Button size="sm" variant="soft" icon={Plus} onClick={() => setA({ ...a, questions: [...a.questions, { id: qid(), label: '', type: 'text', required: false }] })}>Question</Button>} />
            <div className="space-y-2 p-5 pt-3">
              {a.questions.map((q, i) => (
                <Row key={q.id} onRemove={() => setA({ ...a, questions: a.questions.filter((_, j) => j !== i) })}>
                  <Input value={q.label} onChange={(e) => setQ(i, { label: e.target.value })} placeholder="Question" />
                  <div className="flex flex-wrap items-center gap-2">
                    <Select className="w-auto" value={q.type} onChange={(e) => setQ(i, { type: e.target.value })} options={[{ value: 'text', label: 'Short answer' }, { value: 'long', label: 'Long answer' }, { value: 'choice', label: 'Pick one' }, { value: 'yesno', label: 'Yes / No' }]} />
                    <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={!!q.required} onChange={(e) => setQ(i, { required: e.target.checked })} /> Required</label>
                  </div>
                  {q.type === 'choice' && <Input value={Array.isArray(q.options) ? q.options.join(', ') : q.options || ''} onChange={(e) => setQ(i, { options: e.target.value })} placeholder="Choices, comma separated" />}
                </Row>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader title="Judging criteria" subtitle="Each judge scores every contestant on these." action={<Button size="sm" variant="soft" icon={Plus} onClick={() => setA({ ...a, criteria: [...a.criteria, { id: `c${Date.now()}`, name: '', max: 10 }] })}>Criterion</Button>} />
            <div className="space-y-2 p-5 pt-3">
              {a.criteria.map((c, i) => (
                <Row key={c.id} onRemove={a.criteria.length > 1 ? () => setA({ ...a, criteria: a.criteria.filter((_, j) => j !== i) }) : null}>
                  <div className="grid grid-cols-[1fr_90px] gap-2"><Input value={c.name} onChange={(e) => setC(i, { name: e.target.value })} placeholder="e.g. Vocals" /><Input type="number" min={1} value={c.max} onChange={(e) => setC(i, { max: Number(e.target.value) })} aria-label="Out of" /></div>
                </Row>
              ))}
            </div>
          </Card>
        </div>

        {a.mode !== 'online' && (
          <Card className="xl:col-span-2">
            <CardHeader title="Venues & time slots" subtitle="Contestants book a time. Add one line per venue per day." action={<Button size="sm" variant="soft" icon={Plus} onClick={() => setVenues([...venues, { name: '', address: '', day: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10), starts: '09:00', ends: '16:00', slotMinutes: 15, perSlot: 5 }])}>Venue day</Button>} />
            <div className="space-y-2 p-5 pt-3">
              {!venues.length && <p className="text-sm text-slate-500">No venues yet.</p>}
              {venues.map((v, i) => {
                const n = v.starts && v.ends && v.ends > v.starts ? Math.floor(((+v.ends.slice(0, 2) * 60 + +v.ends.slice(3, 5)) - (+v.starts.slice(0, 2) * 60 + +v.starts.slice(3, 5))) / (v.slotMinutes || 15)) : 0;
                return (
                  <Row key={v.id || i} onRemove={() => setVenues(venues.filter((_, j) => j !== i))}>
                    <div className="grid gap-2 sm:grid-cols-2"><Input value={v.name} onChange={(e) => setV(i, { name: e.target.value })} placeholder="e.g. Accra — National Theatre" /><Input value={v.address || ''} onChange={(e) => setV(i, { address: e.target.value })} placeholder="Address / directions" /></div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                      <Field label="Day"><Input type="date" value={v.day} onChange={(e) => setV(i, { day: e.target.value })} /></Field>
                      <Field label="From"><Input type="time" value={v.starts} onChange={(e) => setV(i, { starts: e.target.value })} /></Field>
                      <Field label="To"><Input type="time" value={v.ends} onChange={(e) => setV(i, { ends: e.target.value })} /></Field>
                      <Field label="Slot (min)"><Input type="number" min={5} value={v.slotMinutes} onChange={(e) => setV(i, { slotMinutes: Number(e.target.value) })} /></Field>
                      <Field label="People per slot"><Input type="number" min={1} value={v.perSlot} onChange={(e) => setV(i, { perSlot: Number(e.target.value) })} /></Field>
                    </div>
                    <p className="text-xs text-slate-500">{n} slots · up to {n * (v.perSlot || 0)} contestants</p>
                  </Row>
                );
              })}
            </div>
          </Card>
        )}

        <Card>
          <CardHeader title="Judges" subtitle="Judges join your company with its code (MyVoteHub → Team & judges)." />
          <div className="space-y-2 p-5 pt-3">
            {!judges.length && <p className="text-sm text-slate-500">No approved judges in your company yet.</p>}
            {judges.map((j) => (
              <label key={j.id} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 text-sm dark:border-white/10">
                <input type="checkbox" checked={judgeIds.includes(j.id)} onChange={(e) => setJudgeIds(e.target.checked ? [...judgeIds, j.id] : judgeIds.filter((x) => x !== j.id))} />
                <span className="font-semibold">{j.name}</span><span className="text-slate-500">{j.title}</span>
              </label>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="Selection rounds" subtitle="Screening is always first. Add callbacks or a fan vote." action={<div className="flex gap-2">
            <Button size="sm" variant="soft" icon={Plus} onClick={() => setRounds([...rounds, { name: 'Callback', kind: 'judging' }])}>Callback</Button>
            {!rounds.some((r) => r.kind === 'public') && <Button size="sm" variant="soft" icon={Plus} onClick={() => setRounds([...rounds, { name: 'Fan vote', kind: 'public', judgeWeight: 50 }])}>Fan vote</Button>}
          </div>} />
          <div className="space-y-2 p-5 pt-3">
            {rounds.map((r, i) => (
              <div key={i} className={cx('flex flex-wrap items-center gap-2 rounded-2xl border p-3', r.fixed ? 'border-slate-100 bg-slate-50 dark:border-white/5 dark:bg-white/5' : 'border-slate-200 dark:border-white/10')}>
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">{i + 1}</span>
                {r.fixed ? <span className="flex-1 font-semibold">{r.name} <span className="text-xs font-normal text-slate-500">· {r.status === 'pending' || !r.status ? 'set' : r.status}</span></span> : <Input className="min-w-0 flex-1" value={r.name} onChange={(e) => setR(i, { name: e.target.value })} />}
                <span className="text-xs text-slate-500">{r.kind === 'screening' ? 'Approve forms' : r.kind === 'public' ? 'Fans vote + judges' : 'Judges score'}</span>
                {r.kind === 'public' && !r.fixed && <Select className="w-auto" value={r.judgeWeight ?? 50} onChange={(e) => setR(i, { judgeWeight: Number(e.target.value) })} options={[70, 60, 50, 40, 30].map((w) => ({ value: w, label: `Judges ${w}% / Fans ${100 - w}%` }))} />}
                {!r.fixed && (
                  <span className="flex">
                    <button type="button" disabled={i <= firstFree} onClick={() => moveR(i, -1)} className="p-1.5 text-slate-400 disabled:opacity-30" aria-label="Move up"><ArrowUp className="h-4 w-4" /></button>
                    <button type="button" disabled={i === rounds.length - 1} onClick={() => moveR(i, 1)} className="p-1.5 text-slate-400 disabled:opacity-30" aria-label="Move down"><ArrowDown className="h-4 w-4" /></button>
                    {rounds.filter((x) => x.kind !== 'screening').length > 1 && <button type="button" onClick={() => setRounds(rounds.filter((_, j) => j !== i))} className="p-1.5 text-slate-400 hover:text-accent-600" aria-label="Remove"><Trash2 className="h-4 w-4" /></button>}
                  </span>
                )}
              </div>
            ))}
            <p className="text-xs text-slate-500">Whoever passes the last round becomes your final cast. You can then move them into a MyVoteHub voting event as nominees.</p>
          </div>
        </Card>
      </div>
    </>
  );
}
