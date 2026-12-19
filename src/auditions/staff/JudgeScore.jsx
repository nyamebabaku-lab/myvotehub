// A judge scores every contestant in the active round. Scores save as you go; "Submit" locks each one.
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Lock, Send, Loader2, ShieldCheck, Video } from 'lucide-react';
import { useCurrentUser } from '../../data/selectors';
import { useAudition, myScores, saveScore } from '../api';
import { Avatar, Badge, Button, Card, EmptyState, PageHeader, Progress, Textarea, cx, toast } from '../../components/ui';

export default function JudgeScore() {
  const { id } = useParams();
  const me = useCurrentUser();
  const { data, error } = useAudition(id);
  const [mine, setMine] = useState({});
  const [only, setOnly] = useState('todo');
  const round = data?.rounds.find((r) => r.status === 'active');
  useEffect(() => {
    if (!round || round.kind === 'screening') return;
    myScores(round.id).then((l) => setMine(Object.fromEntries(l.map((s) => [s.contestantId, s]))));
  }, [round?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const people = useMemo(() => {
    if (!data || !round) return [];
    const ids = new Set(data.entries.filter((e) => e.roundId === round.id).map((e) => e.contestantId));
    return data.contestants.filter((c) => ids.has(c.id) && c.status !== 'withdrawn');
  }, [data, round]);
  if (error) return <Card><EmptyState title="Could not open" text={error} /></Card>;
  if (!data) return <div className="flex justify-center py-20"><Loader2 className="h-7 w-7 animate-spin text-brand-600" /></div>;
  const a = data.audition;
  if (!data.judgeIds.includes(me.id)) return <Card><EmptyState title="You are not on this panel" /></Card>;
  if (!round || round.kind === 'screening') return <Card><EmptyState icon={ShieldCheck} title={round ? 'Screening in progress' : 'No round to score'} text="The organiser is checking forms. Scoring opens in the audition round." action={<Link to="/app"><Button variant="secondary">Back</Button></Link>} /></Card>;
  const criteria = a.criteria || [];
  const max = criteria.reduce((s, c) => s + Number(c.max), 0);
  const done = people.filter((p) => mine[p.id]?.submitted).length;
  const put = async (c, patch) => {
    const cur = mine[c.id] || { scores: {}, comment: '', submitted: false };
    if (cur.submitted) return;
    const next = { ...cur, ...patch };
    next.total = Object.values(next.scores).reduce((s, x) => s + Number(x || 0), 0);
    setMine((m) => ({ ...m, [c.id]: next }));
    try { await saveScore({ roundId: round.id, contestantId: c.id, judgeId: me.id, scores: next.scores, total: next.total, comment: next.comment, submitted: next.submitted }); }
    catch (e) { toast.error('Not saved', e.message); }
  };
  const submit = (c) => {
    const s = mine[c.id];
    if (!s || criteria.some((k) => s.scores[k.id] === undefined)) return toast.error('Score every criterion first');
    put(c, { submitted: true });
    toast.success(`${c.stageName || c.name} submitted`);
  };
  const list = people.filter((p) => (only === 'todo' ? !mine[p.id]?.submitted : true)).sort((x, y) => (x.slotAt || x.createdAt).localeCompare(y.slotAt || y.createdAt));
  return (
    <>
      <PageHeader title={a.title} subtitle={`${round.name} · your scores are private`} actions={<Link to="/app"><Button variant="secondary" icon={ArrowLeft}>Back</Button></Link>} />
      <Card className="mb-5 p-4">
        <div className="flex items-center justify-between text-sm"><span className="font-bold">{done} of {people.length} submitted</span>
          <div className="flex gap-1">{[['todo', 'To score'], ['all', 'All']].map(([k, l]) => <button key={k} type="button" onClick={() => setOnly(k)} className={cx('rounded-lg px-3 py-1 text-xs font-bold', only === k ? 'bg-brand-600 text-white' : 'text-slate-500')}>{l}</button>)}</div></div>
        <Progress className="mt-2" value={people.length ? (done / people.length) * 100 : 0} tone="green" />
      </Card>
      {!list.length && <Card><EmptyState icon={ShieldCheck} title="All scored" text="Thank you! The organiser sees the averages." /></Card>}
      <div className="grid gap-4 xl:grid-cols-2">
        {list.map((c) => {
          const s = mine[c.id] || { scores: {}, comment: '' };
          return (
            <Card key={c.id} className="p-4">
              <div className="flex items-center gap-3">
                {c.photoUrl ? <img src={c.photoUrl} alt="" className="h-14 w-14 rounded-xl object-cover" /> : <Avatar name={c.name} size="lg" />}
                <div className="min-w-0 flex-1"><p className="truncate font-extrabold text-slate-900 dark:text-white">{c.stageName || c.name}</p><p className="text-xs text-slate-500">{c.ref}{c.category && ` · ${c.category}`}{c.checkedInAt && ' · here'}</p></div>
                <span className="text-right"><b className="text-xl tabular-nums">{s.total || 0}</b><span className="text-xs text-slate-400">/{max}</span></span>
              </div>
              {c.videoUrl && <details className="mt-3"><summary className="flex cursor-pointer items-center gap-1.5 text-sm font-bold text-brand-600"><Video className="h-4 w-4" /> Watch video</summary><video src={c.videoUrl} controls playsInline preload="none" className="mt-2 max-h-64 w-full rounded-xl bg-black" /></details>}
              {c.bio && <p className="mt-2 line-clamp-3 text-xs text-slate-500">{c.bio}</p>}
              <div className="mt-3 space-y-2">
                {criteria.map((k) => (
                  <div key={k.id}>
                    <p className="mb-1 flex justify-between text-xs font-semibold"><span>{k.name}</span><span className="text-slate-400">{s.scores[k.id] ?? '–'}/{k.max}</span></p>
                    <div className="flex flex-wrap gap-1">
                      {Array.from({ length: Number(k.max) + 1 }, (_, v) => (
                        <button key={v} type="button" disabled={s.submitted} onClick={() => put(c, { scores: { ...s.scores, [k.id]: v } })}
                          className={cx('h-8 min-w-8 rounded-lg px-1 text-xs font-bold transition disabled:cursor-not-allowed', s.scores[k.id] === v ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-brand-50 dark:bg-white/10 dark:text-slate-200')}>{v}</button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <Textarea className="mt-3 min-h-[56px]" placeholder="Private note (optional)" defaultValue={s.comment || ''} disabled={s.submitted} onBlur={(e) => e.target.value !== (s.comment || '') && put(c, { comment: e.target.value })} />
              <div className="mt-3 flex justify-end">{s.submitted ? <Badge tone="green"><Lock className="mr-1 inline h-3 w-3" />Submitted</Badge> : <Button size="sm" icon={Send} onClick={() => submit(c)}>Submit score</Button>}</div>
            </Card>
          );
        })}
      </div>
    </>
  );
}
