// Auditions app data: direct Supabase calls (row-level security decides what each person sees).
import { useCallback, useEffect, useState } from 'react';
import { supabase, must } from '../lib/supabase';
import { AUDITIONS_SITE } from '../config';

const camel = (k) => k.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
const snake = (k) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
export const fromRow = (r) => (r ? Object.fromEntries(Object.entries(r).map(([k, v]) => [camel(k), v])) : r);
const toRow = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [snake(k), v === '' ? null : v]));
const list = async (q) => must(await q).map(fromRow);

// ---------------------------------------------------------------- public (contestants)
export const joinUrl = (code) => `${AUDITIONS_SITE}#/join/${code}`;
export const statusUrl = (token) => `${AUDITIONS_SITE}#/me/${token}`;
export const openAuditions = () => list(supabase.from('auditions').select('*').eq('status', 'open').order('closes_at'));
export const auditionByCode = async (code) => fromRow(must(await supabase.from('auditions').select('*, companies(name)').eq('code', code.toUpperCase()).maybeSingle()));
export const slots = async (code) => must(await supabase.rpc('audition_slots', { acode: code })).map(fromRow);
export const register = async (code, info) => { const r = must(await supabase.rpc('register_contestant', { acode: code, info }))[0]; flushWhatsApp(); return r; };
export const contestantView = async (token) => must(await supabase.rpc('contestant_view', { t: token }));
export const withdraw = async (token) => must(await supabase.rpc('withdraw_contestant', { t: token }));

// ---------------------------------------------------------------- staff
export const myAuditions = () => list(supabase.from('auditions').select('*').order('created_at', { ascending: false }));
export async function auditionBundle(id) {
  const [a, venues, rounds, judges, contestants, entries] = await Promise.all([
    supabase.from('auditions').select('*').eq('id', id).maybeSingle(),
    supabase.from('audition_venues').select('*').eq('audition_id', id).order('day').order('starts'),
    supabase.from('audition_rounds').select('*').eq('audition_id', id).order('n'),
    supabase.from('audition_judges').select('judge_id').eq('audition_id', id),
    supabase.from('contestants').select('*').eq('audition_id', id).order('created_at'),
    supabase.from('round_entries').select('*, audition_rounds!inner(audition_id)').eq('audition_rounds.audition_id', id),
  ]);
  return {
    audition: fromRow(must(a)),
    venues: must(venues).map(fromRow),
    rounds: must(rounds).map(fromRow),
    judgeIds: must(judges).map((j) => j.judge_id),
    contestants: must(contestants).map(fromRow),
    entries: must(entries).map(({ audition_rounds: _r, ...e }) => fromRow(e)),
  };
}

/** Loads an audition with everything under it and keeps it fresh (live updates when contestants register). */
export function useAudition(id) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(() => auditionBundle(id).then(setData).catch((e) => setError(e.message)), [id]);
  useEffect(() => {
    if (!id) return undefined;
    load();
    const ch = supabase.channel(`aud-${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'contestants', filter: `audition_id=eq.${id}` }, () => load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'round_entries' }, () => load())
      .subscribe();
    const t = setInterval(load, 20000);
    return () => { supabase.removeChannel(ch); clearInterval(t); };
  }, [id, load]);
  return { data, error, reload: load };
}

export async function saveAudition(a, venues, judgeIds, rounds) {
  const row = toRow({
    title: a.title, tagline: a.tagline, description: a.description, cover: a.cover, mode: a.mode, opensAt: a.opensAt, closesAt: a.closesAt,
    minAge: a.minAge || null, maxAge: a.maxAge || null, maxEntries: a.maxEntries || null, categories: a.categories, questions: a.questions,
    needPhoto: a.needPhoto, needVideo: a.needVideo, criteria: a.criteria, rules: a.rules,
  });
  let id = a.id;
  if (id) must(await supabase.from('auditions').update(row).eq('id', id));
  else {
    id = crypto.randomUUID();
    must(await supabase.from('auditions').insert({ ...row, id, company_id: a.companyId }));
  }
  // Venues: replace the set (those with bookings keep their id so bookings stay valid).
  const { data: old } = await supabase.from('audition_venues').select('id').eq('audition_id', id);
  const keep = venues.filter((v) => v.id).map((v) => v.id);
  const gone = (old || []).map((v) => v.id).filter((x) => !keep.includes(x));
  if (gone.length) must(await supabase.from('audition_venues').delete().in('id', gone));
  for (const v of venues) {
    const vr = toRow({ name: v.name, address: v.address, day: v.day, starts: v.starts, ends: v.ends, slotMinutes: Number(v.slotMinutes), perSlot: Number(v.perSlot) });
    if (v.id) must(await supabase.from('audition_venues').update(vr).eq('id', v.id));
    else must(await supabase.from('audition_venues').insert({ ...vr, audition_id: id }));
  }
  must(await supabase.from('audition_judges').delete().eq('audition_id', id));
  if (judgeIds.length) must(await supabase.from('audition_judges').insert(judgeIds.map((judge_id) => ({ audition_id: id, judge_id }))));
  // Extra rounds after the first two (callbacks / fan vote) can be added while nothing has started.
  if (rounds) {
    const { data: cur } = await supabase.from('audition_rounds').select('*').eq('audition_id', id).order('n');
    const pending = (cur || []).filter((r) => r.status === 'pending');
    const fixed = (cur || []).filter((r) => r.status !== 'pending');
    if (pending.length) must(await supabase.from('audition_rounds').delete().in('id', pending.map((r) => r.id)));
    const start = fixed.length;
    const rows = rounds.slice(start).map((r, i) => ({ audition_id: id, n: start + i + 1, name: r.name, kind: r.kind, judge_weight: r.kind === 'public' ? Number(r.judgeWeight ?? 50) : 100 }));
    if (rows.length) must(await supabase.from('audition_rounds').insert(rows));
  }
  return id;
}

export const setAuditionStatus = async (id, status) => must(await supabase.from('auditions').update({ status }).eq('id', id));
export const deleteAudition = async (id) => must(await supabase.from('auditions').delete().eq('id', id));
export const decide = async (roundId, ids, result, msg) => must(await supabase.rpc('decide_entries', { rid: roundId, ids, res: result, msg: msg || null }));
export const advance = async (roundId) => { const n = must(await supabase.rpc('advance_round', { rid: roundId })); flushWhatsApp(); return n; };
export const ranking = async (roundId) => must(await supabase.rpc('round_ranking', { rid: roundId })).map(fromRow);
export const judgeProgress = async (roundId) => must(await supabase.rpc('audition_judge_progress', { rid: roundId })).map(fromRow);
export const checkIn = async (auditionId, code) => fromRow(must(await supabase.rpc('check_in_contestant', { aid: auditionId, code })));
export const openPublicVote = async (roundId, free, ends, price) => must(await supabase.rpc('open_public_vote', { rid: roundId, free, ends, price }));
export const sendCast = async (auditionId, categoryId) => must(await supabase.rpc('send_cast_to_event', { aid: auditionId, cat: categoryId }));
export const removeContestant = async (id) => must(await supabase.from('contestants').delete().eq('id', id));
export const setRoundWeight = async (id, judgeWeight) => must(await supabase.from('audition_rounds').update({ judge_weight: judgeWeight }).eq('id', id));

// ---------------------------------------------------------------- judges
export const myScores = async (roundId) => list(supabase.from('audition_scores').select('*').eq('round_id', roundId));
export async function saveScore({ roundId, contestantId, judgeId, scores, total, comment, submitted }) {
  must(await supabase.from('audition_scores').upsert({ round_id: roundId, contestant_id: contestantId, judge_id: judgeId, scores, total, comment: comment || null, submitted, updated_at: new Date().toISOString() }, { onConflict: 'round_id,contestant_id,judge_id' }));
}
export const reviewAudition = async (id, approve, note) => must(await supabase.rpc('review_audition', { aid: id, approve, note: note || null }));

// WhatsApp outbox: automatic when the Cloud API is connected, one-tap otherwise.
const waFn = (path) => `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/wa/${path}`;
const waHeaders = { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY, Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}` };
export const flushWhatsApp = () => fetch(waFn('flush'), { method: 'POST', headers: waHeaders }).then((r) => r.json()).catch(() => ({}));
export const whatsAppHealth = () => fetch(waFn('health'), { headers: waHeaders }).then((r) => r.json()).catch(() => ({ connected: false }));
export const waMessages = (auditionId) => list(supabase.from('wa_messages').select('*').eq('audition_id', auditionId).order('id', { ascending: false }).limit(500));
export const markWhatsApp = async (id, sent) => must(await supabase.rpc('mark_wa', { mid: id, sent }));
