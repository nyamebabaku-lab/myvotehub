// The active round: ranking (judges' average + fan votes), bulk pass/fail, and closing the round.
import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, XCircle, ChevronRight, Vote, ExternalLink, Gavel, Loader2 } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useDB } from '../../data/store';
import { advance, decide, judgeProgress, openPublicVote, ranking } from '../api';
import { RESULT, ContestantModal } from './Contestants';
import { PUBLIC_SITE } from '../../config';
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, Field, Input, Modal, Select, confirmDialog, cx, toast } from '../../components/ui';

function PublicVoteModal({ round, onClose, done }) {
  const [f, setF] = useState({ free: 'paid', price: 1, ends: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 16) });
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      await openPublicVote(round.id, f.free === 'free', new Date(f.ends).toISOString(), Number(f.price) || 1);
      toast.success('Fan vote is live', 'Contestants see their vote link on their status page.');
      done();
      onClose();
    } catch (e) { toast.error('Could not open the vote', e.message); }
    setBusy(false);
  };
  return (
    <Modal open onClose={onClose} title="Open the fan vote" subtitle={`Every contestant in ${round.name} becomes a nominee on MyVoteHub`} size="sm"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="danger" icon={Vote} disabled={busy} onClick={go}>Open voting</Button></>}>
      <div className="space-y-4">
        <Field label="Voting"><Select value={f.free} onChange={(e) => setF({ ...f, free: e.target.value })} options={[{ value: 'paid', label: 'Paid votes (MoMo / card / USSD)' }, { value: 'free', label: 'Free (one vote per phone per day)' }]} /></Field>
        {f.free === 'paid' && <Field label="Price per vote (GH₵)"><Input type="number" min={0.5} step={0.5} value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></Field>}
        <Field label="Voting closes"><Input type="datetime-local" value={f.ends} onChange={(e) => setF({ ...f, ends: e.target.value })} /></Field>
        <p className="text-xs text-slate-500">Result = judges {round.judgeWeight}% + fan votes {100 - round.judgeWeight}% (change it in Edit). Paid votes go to your MyVoteHub wallet.</p>
      </div>
    </Modal>
  );
}

export default function Rounds({ data, reload }) {
  const { rounds, entries, contestants, judgeIds } = data;
  const active = rounds.find((r) => r.status === 'active');
  const users = useDB(useShallow((s) => s.users));
  const [rank, setRank] = useState([]);
  const [prog, setProg] = useState([]);
  const [picked, setPicked] = useState([]);
  const [topN, setTopN] = useState(10);
  const [open, setOpen] = useState(null);
  const [voteModal, setVoteModal] = useState(false);
  const [busy, setBusy] = useState(false);
  const stamp = JSON.stringify(entries.filter((e) => e.roundId === active?.id));

  useEffect(() => {
    if (!active || active.kind === 'screening') { setRank([]); setProg([]); return undefined; }
    const load = () => { ranking(active.id).then(setRank).catch(() => {}); judgeProgress(active.id).then(setProg).catch(() => {}); };
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [active?.id, active?.kind, stamp]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = useMemo(() => {
    if (!active) return [];
    const list = entries.filter((e) => e.roundId === active.id).map((e) => ({ ...e, c: contestants.find((c) => c.id === e.contestantId), r: rank.find((x) => x.contestantId === e.contestantId) })).filter((x) => x.c && x.c.status !== 'withdrawn');
    return list.sort((x, y) => (active.kind === 'screening' ? new Date(x.c.createdAt) - new Date(y.c.createdAt) : (Number(y.r?.final) || 0) - (Number(x.r?.final) || 0)));
  }, [active, entries, contestants, rank]);

  if (!active) return <Card><EmptyState icon={CheckCircle2} title="All rounds are finished" text="See the Final cast tab." /></Card>;
  const counts = { pass: rows.filter((r) => r.result === 'pass').length, fail: rows.filter((r) => r.result === 'fail').length, pending: rows.filter((r) => r.result === 'pending').length };
  const next = rounds.find((r) => r.n > active.n);
  const bulk = async (res, ids = picked) => {
    if (!ids.length) return toast.error('Tick some contestants first');
    setBusy(true);
    try { await decide(active.id, ids, res); setPicked([]); reload(); toast.success(`${ids.length} marked ${RESULT[res].label.toLowerCase()}`); } catch (e) { toast.error('Could not save', e.message); }
    setBusy(false);
  };
  const passTop = async () => {
    const n = Math.max(1, Number(topN) || 1);
    if (!(await confirmDialog(`Pass the top ${n} and fail the rest?`, `Based on the ranking below. ${rows.length - Math.min(n, rows.length)} contestants will be told they did not go through.`, { danger: false, confirmLabel: 'Apply' }))) return;
    setBusy(true);
    try {
      const top = rows.slice(0, n).map((r) => r.contestantId), rest = rows.slice(n).map((r) => r.contestantId);
      if (top.length) await decide(active.id, top, 'pass');
      if (rest.length) await decide(active.id, rest, 'fail');
      reload();
    } catch (e) { toast.error('Could not save', e.message); }
    setBusy(false);
  };
  const close = async () => {
    if (!(await confirmDialog(`Close ${active.name}?`, next ? `${counts.pass} contestants go through to ${next.name}. Everyone gets a message.` : `${counts.pass} contestants become your final cast.`, { danger: false, confirmLabel: 'Close round' }))) return;
    setBusy(true);
    try { await advance(active.id); toast.success(`${active.name} closed`); reload(); } catch (e) { toast.error('Not yet', e.message); }
    setBusy(false);
  };
  const judgeName = (id) => users.find((u) => u.id === id)?.name || 'Judge';
  const voteUrl = active.voteEventId ? `${PUBLIC_SITE}#/e/${active.voteEventId}` : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        {rounds.map((r, i) => (
          <span key={r.id} className="flex items-center gap-2">
            <span className={cx('rounded-full px-3 py-1.5 text-xs font-bold', r.status === 'active' ? 'bg-brand-600 text-white' : r.status === 'done' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-white/10')}>{r.n}. {r.name}</span>
            {i < rounds.length - 1 && <ChevronRight className="h-4 w-4 text-slate-300" />}
          </span>
        ))}
      </div>

      <Card>
        <CardHeader title={`${active.name} — round ${active.n} of ${rounds.length}`}
          subtitle={active.kind === 'screening' ? 'Check each form. Pass those you want to audition, fail the rest.' : active.kind === 'public' ? `Fans vote, judges score. Final = judges ${active.judgeWeight}% + fans ${100 - active.judgeWeight}%.` : 'Judges score in the Auditions app. Rank, then pass the best.'}
          action={<Button variant="danger" disabled={busy || counts.pending > 0} onClick={close} icon={busy ? Loader2 : CheckCircle2}>{next ? `Close & move ${counts.pass} to ${next.name}` : `Close & select ${counts.pass}`}</Button>} />
        <div className="flex flex-wrap items-center gap-3 px-5 pb-3 text-sm">
          <Badge tone="green">{counts.pass} pass</Badge><Badge tone="red">{counts.fail} fail</Badge><Badge tone="amber">{counts.pending} undecided</Badge>
          {counts.pending > 0 && <span className="text-xs text-slate-500">Decide everyone before closing the round.</span>}
        </div>
        {active.kind === 'public' && (
          <div className="mx-5 mb-4 rounded-2xl bg-accent-50 p-4 dark:bg-accent-500/10">
            {voteUrl ? (
              <p className="flex flex-wrap items-center gap-2 text-sm"><Vote className="h-4 w-4 text-accent-600" /> Fan vote is live on MyVoteHub. <a href={voteUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-bold text-accent-700 hover:underline dark:text-accent-300">Open vote page <ExternalLink className="h-3.5 w-3.5" /></a></p>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm">Fans have not started voting yet.</p><Button variant="danger" icon={Vote} onClick={() => setVoteModal(true)}>Open the fan vote</Button></div>
            )}
          </div>
        )}
        {active.kind !== 'screening' && (
          <div className="mx-5 mb-4 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <Gavel className="h-4 w-4" /> Judges:
            {!judgeIds.length ? <span>none on the panel — add them in Edit.</span> : judgeIds.map((j) => <Badge key={j} tone="slate">{judgeName(j)} · {prog.find((p) => p.judgeId === j)?.scored || 0}/{rows.length}</Badge>)}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-5 py-3 dark:border-white/5">
          <Button size="sm" icon={CheckCircle2} disabled={busy} onClick={() => bulk('pass')}>Pass ticked</Button>
          <Button size="sm" variant="soft-red" icon={XCircle} disabled={busy} onClick={() => bulk('fail')}>Fail ticked</Button>
          {active.kind !== 'screening' && <span className="ml-auto flex items-center gap-2 text-sm">Pass top <Input type="number" min={1} className="w-20" value={topN} onChange={(e) => setTopN(e.target.value)} /><Button size="sm" variant="secondary" disabled={busy || !rows.length} onClick={passTop}>Apply</Button></span>}
        </div>
        <div className="divide-y divide-slate-100 dark:divide-white/5">
          {!rows.length && <p className="p-5 text-sm text-slate-500">No contestants in this round yet.</p>}
          {rows.map((r, i) => (
            <div key={r.contestantId} className="flex items-center gap-3 px-5 py-3">
              <input type="checkbox" aria-label={`Tick ${r.c.name}`} checked={picked.includes(r.contestantId)} onChange={(e) => setPicked(e.target.checked ? [...picked, r.contestantId] : picked.filter((x) => x !== r.contestantId))} />
              {active.kind !== 'screening' && <span className="w-6 text-center text-sm font-black text-slate-400">{i + 1}</span>}
              <button type="button" onClick={() => setOpen(r.c)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                {r.c.photoUrl ? <img src={r.c.photoUrl} alt="" className="h-10 w-10 rounded-xl object-cover" /> : <Avatar name={r.c.name} />}
                <div className="min-w-0"><p className="truncate font-bold text-slate-900 dark:text-white">{r.c.stageName || r.c.name}</p><p className="truncate text-xs text-slate-500">{r.c.ref}{r.c.category && ` · ${r.c.category}`}{r.c.checkedInAt && ' · checked in'}</p></div>
              </button>
              {active.kind !== 'screening' && (
                <div className="hidden text-right text-xs tabular-nums text-slate-500 sm:block">
                  <p><b className="text-base text-slate-900 dark:text-white">{r.r?.final ?? '—'}</b> / 100</p>
                  <p>Judges {r.r?.judgeAvg ?? '—'} ({r.r?.judgesIn || 0}){active.kind === 'public' && ` · ${r.r?.votes || 0} votes`}</p>
                </div>
              )}
              <div className="flex gap-1">
                <button type="button" onClick={() => bulk('pass', [r.contestantId])} className={cx('rounded-lg p-2', r.result === 'pass' ? 'bg-emerald-500 text-white' : 'text-slate-400 hover:bg-emerald-50 hover:text-emerald-600')} aria-label="Pass"><CheckCircle2 className="h-5 w-5" /></button>
                <button type="button" onClick={() => bulk('fail', [r.contestantId])} className={cx('rounded-lg p-2', r.result === 'fail' ? 'bg-accent-600 text-white' : 'text-slate-400 hover:bg-accent-50 hover:text-accent-600')} aria-label="Fail"><XCircle className="h-5 w-5" /></button>
              </div>
            </div>
          ))}
        </div>
      </Card>
      {open && <ContestantModal c={contestants.find((x) => x.id === open.id) || open} data={data} reload={reload} onClose={() => setOpen(null)} />}
      {voteModal && <PublicVoteModal round={active} onClose={() => setVoteModal(false)} done={reload} />}
    </div>
  );
}
