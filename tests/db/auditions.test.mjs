// Real-payment database rules (PGlite, all migrations): pending → confirmed, idempotency, amounts, USSD queue, payouts.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'fs';
const M = new URL('../../supabase/migrations/', import.meta.url).pathname;
const db = new PGlite();
await db.exec(`create schema auth; create table auth.users (id uuid primary key, email text, encrypted_password text, updated_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
create function auth.email() returns text language sql stable as $$ select nullif(current_setting('request.email', true), '') $$;
create publication supabase_realtime; create role anon; create role authenticated; create role service_role;`);
for (const f of readdirSync(M).filter((x) => x.endsWith('.sql')).sort()) {
  try { await db.exec(readFileSync(M + f, 'utf8').replace('create extension if not exists pgcrypto;', '')); }
  catch (e) { console.log('MIGRATION ERROR', f, e.message); process.exit(1); }
}
await db.exec(`grant usage on schema public, auth to anon, authenticated, service_role; grant all on all tables in schema public to anon, authenticated, service_role;
grant execute on all functions in schema auth to anon, authenticated, service_role;`);
const CO = '10000000-0000-0000-0000-000000000001', CO2 = '10000000-0000-0000-0000-000000000002';
const ADM = '00000000-0000-0000-0000-0000000000aa', ORG = '00000000-0000-0000-0000-00000000000b', J1 = '00000000-0000-0000-0000-0000000000c1', J2 = '00000000-0000-0000-0000-0000000000c2', OTHER = '00000000-0000-0000-0000-00000000000d';
await db.exec(`
insert into auth.users (id, email) values ('${ADM}', 'a@x.com'), ('${ORG}', 'o@co.com'), ('${J1}', 'j1@co.com'), ('${J2}', 'j2@co.com'), ('${OTHER}', 'x@other.com');
insert into companies (id, name, status) values ('${CO}', 'Star Search Ltd', 'active'), ('${CO2}', 'Other Co', 'active');
insert into profiles (id, role, name, email, status, super) values ('${ADM}', 'admin', 'A', 'a@x.com', 'active', true);
insert into profiles (id, role, company_id, name, email, status) values ('${ORG}', 'organiser', '${CO}', 'O', 'o@co.com', 'active'),
  ('${J1}', 'judge', '${CO}', 'Judge One', 'j1@co.com', 'active'), ('${J2}', 'judge', '${CO}', 'Judge Two', 'j2@co.com', 'active'), ('${OTHER}', 'organiser', '${CO2}', 'X', 'x@other.com', 'active');
`);
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? '✓' : '✗', m); };
const as = async (uid, q, p) => {
  await db.exec(`select set_config('request.uid', '${uid || ''}', false); set role ${uid ? 'authenticated' : 'anon'};`);
  try { return (await db.query(q, p)).rows; } finally { await db.exec(`reset role; select set_config('request.uid', '', false);`); }
};
const err = async (uid, q, p) => { try { await as(uid, q, p); return ''; } catch (e) { return e.message; } };
const one = async (q, p) => (await db.query(q, p)).rows[0];

// 1. Organiser creates an audition: draft, default rounds, cannot open it alone
const [aud] = await as(ORG, `insert into auditions (company_id, title, closes_at, mode, min_age, max_age, categories, questions, need_photo)
  values ($1, 'Ghana Star Search 2027', now() + interval '20 days', 'both', 16, 35, '["Singing","Dancing"]', '[{"id":"q1","label":"What song will you perform?","type":"text","required":true}]', true) returning *`, [CO]);
ok(aud.status === 'draft' && /^[A-F0-9]{6}$/.test(aud.code), `audition created as draft with QR code ${aud.code}`);
const rounds = await as(ORG, `select n, name, kind, status from audition_rounds where audition_id = $1 order by n`, [aud.id]);
ok(rounds.length === 2 && rounds[0].kind === 'screening' && rounds[0].status === 'active' && rounds[1].kind === 'judging', 'starts with Screening (active) → Auditions');
ok((await as(OTHER, `select id from auditions where id = $1`, [aud.id])).length === 0, 'another company cannot see the draft');
ok(/approval/.test(await err(ORG, `update auditions set status = 'open' where id = $1`, [aud.id])), 'organiser cannot open registration without approval');
await as(ORG, `insert into audition_rounds (audition_id, n, name, kind) values ($1, 3, 'Callback', 'judging'), ($1, 4, 'Fan vote', 'public')`, [aud.id]);
await as(ORG, `insert into audition_venues (audition_id, name, address, day, starts, ends, slot_minutes, per_slot) values ($1, 'Accra — National Theatre', 'Liberia Rd', current_date + 3, '09:00', '10:00', 30, 2)`, [aud.id]);
await as(ORG, `insert into audition_judges values ($1, $2), ($1, $3)`, [aud.id, J1, J2]);
ok(/row-level security|violates/.test(await err(ORG, `insert into audition_judges values ($1, $2)`, [aud.id, OTHER])), 'cannot put another company\'s person on the panel');

// 2. Not open yet → registration refused; review → admin approves
ok(/not open/.test(await err(null, `select * from register_contestant($1, '{}')`, [aud.code])), 'QR form refuses entries before approval');
await as(ORG, `update auditions set status = 'review' where id = $1`, [aud.id]);
await as(ADM, `select * from review_audition($1, true)`, [aud.id]);
ok((await as(null, `select status from auditions where code = $1`, [aud.code]))[0]?.status === 'open', 'admin approves → anyone with the QR sees it open');

// 3. Registration by scanning the QR (no account)
const slots = await as(null, `select * from audition_slots($1)`, [aud.code]);
ok(slots.length === 2 && slots[0].left_places === 2, `in-person slots listed (${slots.length} × ${slots[0]?.places} places)`);
const base = { name: 'Ama Owusu', phone: '0244111222', dob: '2004-05-01', category: 'Singing', answers: { q1: 'Nkansa' }, photo_url: 'entries/x/ama.jpg' };
ok(/Answer: What song/.test(await err(null, `select * from register_contestant($1, $2)`, [aud.code, { ...base, answers: {} }])), 'required question enforced');
ok(/at least 16/.test(await err(null, `select * from register_contestant($1, $2)`, [aud.code, { ...base, dob: '2015-01-01' }])), 'age limit enforced');
ok(/photo/.test(await err(null, `select * from register_contestant($1, $2)`, [aud.code, { ...base, photo_url: '' }])), 'photo required');
const [r1] = await as(null, `select * from register_contestant($1, $2)`, [aud.code, { ...base, venue_id: slots[0].venue_id, slot_at: slots[0].slot_at }]);
ok(/^AUD-[A-F0-9]{5}$/.test(r1.ref) && r1.token.length >= 32, `registered in person: ${r1.ref} + private status link`);
ok(/already registered/.test(await err(null, `select * from register_contestant($1, $2)`, [aud.code, { ...base, phone: '233244111222' }])), 'same phone (any format) cannot register twice');
const [r2] = await as(null, `select * from register_contestant($1, $2)`, [aud.code, { ...base, name: 'Kofi Mensah', phone: '0201000001', venue_id: slots[0].venue_id, slot_at: slots[0].slot_at }]);
ok(/filled up/.test(await err(null, `select * from register_contestant($1, $2)`, [aud.code, { ...base, name: 'Yaw Late', phone: '0201000002', venue_id: slots[0].venue_id, slot_at: slots[0].slot_at }])), 'full time slot refused');
const [r3] = await as(null, `select * from register_contestant($1, $2)`, [aud.code, { ...base, name: 'Esi Dancer', phone: '0201000003', category: 'Dancing', video_url: 'entries/y/esi.mp4' }]);
const [r4] = await as(null, `select * from register_contestant($1, $2)`, [aud.code, { ...base, name: 'Kwame Late', phone: '0551000004', dob: '' }]).catch(() => [null]);
ok(!r4, 'date of birth needed when there is an age limit');
const [r5] = await as(null, `select * from register_contestant($1, $2)`, [aud.code, { ...base, name: 'Abena Online', phone: '0551000005' }]);
ok(r3 && r5, 'online entries registered (with video, and without slot)');
ok((await as(null, `select left_places from audition_slots($1) where slot_at = $2`, [aud.code, slots[0].slot_at]))[0].left_places === 0, 'slot now shows 0 places');
ok((await as(null, `select * from contestants`)).length === 0, 'the public cannot list contestants');
const v1 = (await as(null, `select contestant_view($1) v`, [r1.token]))[0].v;
ok(v1.name === 'Ama Owusu' && v1.phone === '024****222' && v1.round.name === 'Screening' && v1.venue.startsWith('Accra'), 'status page: masked phone, round, venue');
{
  const m = await one(`select body, kind, status from wa_messages where phone = '0244111222'`);
  ok(m.kind === 'code' && m.status === 'queued' && /Ghana Star Search/.test(m.body) && m.body.includes(r1.ref) && m.body.includes('{status_link}'), 'audition code queued for WhatsApp');
  ok((await as(null, `select count(*)::int n from wa_messages`))[0].n === 0, 'the public cannot read WhatsApp messages');
  ok((await as(ORG, `select count(*)::int n from wa_messages`))[0].n > 0, 'organiser sees their WhatsApp outbox');
  ok(/permission denied/.test(await err(null, `select * from claim_wa(5)`)), 'only the server can claim messages to send');
}

// 4. Screening
const ids = Object.fromEntries((await db.query(`select ref, id from contestants`)).rows.map((x) => [x.ref, x.id]));
const R = Object.fromEntries((await db.query(`select n, id from audition_rounds where audition_id = $1`, [aud.id])).rows.map((x) => [x.n, x.id]));
ok(/every contestant/.test(await err(ORG, `select advance_round($1)`, [R[1]])), 'cannot close screening with undecided forms');
await as(ORG, `select decide_entries($1, $2, 'pass')`, [R[1], [ids[r1.ref], ids[r2.ref], ids[r3.ref]]]);
await as(ORG, `select decide_entries($1, $2, 'fail', 'Your photo did not show your face clearly.')`, [R[1], [ids[r5.ref]]]);
ok((await as(null, `select contestant_view($1) v`, [r5.token]))[0].v.note === 'Your photo did not show your face clearly.', 'rejected contestant sees the reason');
ok(/judges? (cannot|only)|row-level|Only the organiser/.test(await err(J1, `select decide_entries($1, $2, 'pass')`, [R[1], [ids[r5.ref]]])), 'judges cannot pass or fail');
ok((await as(ORG, `select advance_round($1) n`, [R[1]]))[0].n === 3, 'screening closed: 3 through to Auditions');

// 5. Check-in and judging (secret)
ok((await as(ORG, `select name from check_in_contestant($1, $2)`, [aud.id, 'https://x/#/me/' + r1.token]))[0].name === 'Ama Owusu', 'check-in by scanning the ticket QR');
ok((await as(ORG, `select name from check_in_contestant($1, $2)`, [aud.id, r2.ref.toLowerCase()]))[0].name === 'Kofi Mensah', 'check-in by typing the reference');
ok(/eliminated/.test(await err(ORG, `select * from check_in_contestant($1, $2)`, [aud.id, r5.ref])), 'eliminated contestant cannot check in');
const score = (j, c, t) => as(j, `insert into audition_scores (round_id, contestant_id, judge_id, scores, total, submitted) values ($1, $2, $3, '{}', $4, true)`, [R[2], c, j, t]);
await score(J1, ids[r1.ref], 27); await score(J2, ids[r1.ref], 25); await score(J1, ids[r2.ref], 15); await score(J2, ids[r2.ref], 18); await score(J1, ids[r3.ref], 22);
ok(/row-level/.test(await err(J1, `insert into audition_scores (round_id, contestant_id, judge_id, total, submitted) values ($1, $2, $3, 30, true)`, [R[2], ids[r1.ref], J2])), 'a judge cannot score as another judge');
ok((await as(J1, `select * from audition_scores`)).length === 3, 'each judge sees only their own scores');
ok((await as(ORG, `select * from audition_scores`)).length === 0, 'organiser cannot see individual judge scores');
const rank = await as(ORG, `select * from round_ranking($1)`, [R[2]]);
ok(rank[0].contestant_id === ids[r1.ref] && Number(rank[0].judge_avg) === 86.7 && rank[0].judges_in === 2, `ranking: Ama first with 86.7/100 from 2 judges`);
ok((await as(ORG, `select * from audition_judge_progress($1)`, [R[2]])).length === 2, 'organiser sees judge progress');
ok((await as(OTHER, `select * from round_ranking($1)`, [R[2]])).length === 0, 'other companies get no ranking');

// 6. Callback, then public vote, then the final cast
await as(ORG, `select decide_entries($1, $2, 'pass')`, [R[2], [ids[r1.ref], ids[r3.ref]]]);
await as(ORG, `select decide_entries($1, $2, 'fail')`, [R[2], [ids[r2.ref]]]);
await as(ORG, `select advance_round($1)`, [R[2]]);
ok((await as(null, `select contestant_view($1) v`, [r1.token]))[0].v.round.name === 'Callback', 'Ama is through to the Callback');
await as(ORG, `select decide_entries($1, $2, 'pass')`, [R[3], [ids[r1.ref], ids[r3.ref]]]);
await as(ORG, `select advance_round($1)`, [R[3]]);
await as(ORG, `update audition_rounds set judge_weight = 50 where id = $1`, [R[4]]);
const [{ eid }] = await as(ORG, `select open_public_vote($1, false, now() + interval '3 days', 1) eid`, [R[4]]);
const ev = await one(`select type, status, voting_mode from events where id = $1`, [eid]);
ok(ev.type === 'audition' && ev.status === 'live' && ev.voting_mode === 'paid', 'public vote opens as a live MyVoteHub event');
const noms = (await db.query(`select n.id, n.name, n.code, n.video_url, x.contestant_id from nominees n join round_entries x on x.nominee_id = n.id where n.event_id = $1 order by code`, [eid])).rows;
ok(noms.length === 2 && noms[0].code === 'AUD-01' && noms.some((n) => n.video_url === 'entries/y/esi.mp4'), 'each contestant becomes a nominee with code and video');
// fans vote (test mode simulated payments)
const esiNom = noms.find((n) => n.contestant_id === ids[r3.ref]).id, amaNom = noms.find((n) => n.contestant_id === ids[r1.ref]).id;
await as(null, `select * from cast_test_vote($1, 20, 'mtn', '0244999888')`, [esiNom]);
await as(null, `select * from cast_test_vote($1, 5, 'mtn', '0244999777')`, [amaNom]);
await score(J1, ids[r1.ref], 28).catch(() => {}); // the fan-vote round is also judged
await as(J1, `insert into audition_scores (round_id, contestant_id, judge_id, total, submitted) values ($1, $2, $3, 28, true), ($1, $4, $3, 20, true)`, [R[4], ids[r1.ref], J1, ids[r3.ref]]);
const pr = await as(ORG, `select * from round_ranking($1)`, [R[4]]);
const ama = pr.find((x) => x.contestant_id === ids[r1.ref]), esi = pr.find((x) => x.contestant_id === ids[r3.ref]);
ok(Number(esi.votes) === 20 && Number(esi.vote_share) === 80, 'fan votes counted (Esi 20 votes = 80%)');
ok(Math.abs(Number(ama.final) - (93.3 * 0.5 + 20 * 0.5)) < 0.2 && Math.abs(Number(esi.final) - (66.7 * 0.5 + 80 * 0.5)) < 0.2, `50/50 blend: Ama ${ama.final}, Esi ${esi.final}`);
await as(ORG, `select decide_entries($1, $2, 'pass')`, [R[4], [ids[r1.ref], ids[r3.ref]]]);
await as(ORG, `select advance_round($1)`, [R[4]]);
ok((await one(`select status from events where id = $1`, [eid])).status === 'closed', 'closing the round closes the fan vote');
ok((await as(null, `select contestant_view($1) v`, [r3.token]))[0].v.status === 'selected', 'final cast marked selected');
ok(/Congratulations/.test((await one(`select body from wa_messages where phone = '0201000003' and kind = 'selected'`)).body), 'selection WhatsApp queued');
ok((await one(`select count(*)::int n from wa_messages where kind = 'through' and phone = '0201000003'`)).n >= 1, 'through-to-next-round WhatsApp queued');
ok((await one(`select count(*)::int n from wa_messages where kind = 'not_selected'`)).n >= 1, 'not-selected WhatsApp queued when a round closes');
{
  const [m] = (await db.query(`select * from claim_wa(100)`)).rows;
  ok(m && m.status === 'sending', 'server claims queued messages');
  await db.query(`select finish_wa($1, true)`, [m.id]);
  ok((await one(`select status from wa_messages where id = $1`, [m.id])).status === 'sent', 'marked sent');
  const q = await one(`select id from wa_messages where status = 'sending' limit 1`);
  await as(ORG, `select mark_wa($1, true)`, [q.id]);
  ok((await one(`select status from wa_messages where id = $1`, [q.id])).status === 'manual', 'organiser marks a one-tap message as sent');
}

// 7. Move the cast into the real show
const show = { id: crypto.randomUUID() }, otherShow = { id: crypto.randomUUID() }, catg = { id: crypto.randomUUID() }, otherCat = { id: crypto.randomUUID() };
await as(ORG, `insert into events (id, company_id, title, start_at, end_at) values ($1, $2, 'Ghana Star Search — Live Shows', now() + interval '30 days', now() + interval '60 days')`, [show.id, CO]);
await as(ORG, `insert into categories (id, event_id, name, code) values ($1, $2, 'Contestants', 'GSS')`, [catg.id, show.id]);
await as(OTHER, `insert into events (id, company_id, title, start_at, end_at) values ($1, $2, 'Theirs', now(), now() + interval '9 days')`, [otherShow.id, CO2]);
await as(OTHER, `insert into categories (id, event_id, name, code) values ($1, $2, 'X', 'X')`, [otherCat.id, otherShow.id]);
ok(/your events/.test(await err(ORG, `select send_cast_to_event($1, $2)`, [aud.id, otherCat.id])), 'cannot move the cast into another company\'s event');
ok((await as(ORG, `select send_cast_to_event($1, $2) n`, [aud.id, catg.id]))[0].n === 2, 'final cast moved into the show as 2 nominees');
ok((await db.query(`select code from nominees where category_id = $1 order by code`, [catg.id])).rows.map((x) => x.code).join() === 'GSS-01,GSS-02', 'nominee codes GSS-01, GSS-02');
ok(/No selected/.test(await err(ORG, `select send_cast_to_event($1, $2)`, [aud.id, catg.id])), 'moving twice does nothing');

// 8. Withdraw
const [r6] = await as(null, `select * from register_contestant($1, $2)`, [aud.code, { ...base, name: 'Late Joiner', phone: '0551000006' }]);
await as(null, `select withdraw_contestant($1)`, [r6.token]);
ok((await as(null, `select contestant_view($1) v`, [r6.token]))[0].v.status === 'withdrawn', 'contestant can withdraw from the status page');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
