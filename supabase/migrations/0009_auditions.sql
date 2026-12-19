-- MyVoteHub Auditions: contestants register (scan a QR → form), organisers screen them, judges score
-- them in rounds (online videos or in-person slots), the public can vote, and the final cast moves into
-- a MyVoteHub voting event as nominees. Contestants never have accounts: they get a reference and a
-- private status link (token).

-- ---------------------------------------------------------------- tables
create table auditions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies on delete cascade,
  code text not null unique default upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6)),
  title text not null,
  tagline text,
  description text,
  cover text default 'blue',
  mode text not null default 'both' check (mode in ('online', 'in_person', 'both')),
  status text not null default 'draft' check (status in ('draft', 'review', 'rejected', 'open', 'closed', 'done')),
  review_note text,
  opens_at timestamptz not null default now(),
  closes_at timestamptz not null,
  min_age int, max_age int,
  max_entries int,
  categories jsonb not null default '[]',      -- ["Singing", "Dancing"]
  questions jsonb not null default '[]',       -- [{id, label, type: text|long|choice|yesno, options[], required}]
  need_photo boolean not null default false,
  need_video boolean not null default false,   -- online: a short video is required
  criteria jsonb not null default '[{"id":"c1","name":"Talent","max":10},{"id":"c2","name":"Stage presence","max":10},{"id":"c3","name":"Originality","max":10}]',
  rules text,
  event_id uuid references events on delete set null, -- the MyVoteHub show the final cast goes to
  created_by uuid references profiles on delete set null,
  created_at timestamptz not null default now(),
  check (closes_at > opens_at)
);
create index on auditions (company_id);

create table audition_venues (
  id uuid primary key default gen_random_uuid(),
  audition_id uuid not null references auditions on delete cascade,
  name text not null,           -- "Accra — National Theatre"
  address text,
  day date not null,
  starts time not null,
  ends time not null,
  slot_minutes int not null default 15 check (slot_minutes between 5 and 240),
  per_slot int not null default 5 check (per_slot between 1 and 500),
  check (ends > starts)
);

create table audition_judges (
  audition_id uuid references auditions on delete cascade,
  judge_id uuid references profiles on delete cascade,
  primary key (audition_id, judge_id)
);

create table audition_rounds (
  id uuid primary key default gen_random_uuid(),
  audition_id uuid not null references auditions on delete cascade,
  n int not null,
  name text not null,
  kind text not null check (kind in ('screening', 'judging', 'public')),
  status text not null default 'pending' check (status in ('pending', 'active', 'done')),
  judge_weight int not null default 100 check (judge_weight between 0 and 100), -- public vote rounds: the rest is public votes
  vote_event_id uuid references events on delete set null,
  created_at timestamptz not null default now(),
  unique (audition_id, n)
);

create table contestants (
  id uuid primary key default gen_random_uuid(),
  audition_id uuid not null references auditions on delete cascade,
  ref text not null unique,
  token text not null unique default (md5(random()::text || clock_timestamp()::text) || substr(md5(random()::text), 1, 8)),
  name text not null,
  stage_name text,
  phone text not null,
  whatsapp text,              -- where the audition code is sent (defaults to the phone)
  email text,
  dob date,
  gender text,
  city text,
  category text,
  bio text,
  answers jsonb not null default '{}',
  photo_url text,
  video_url text,
  venue_id uuid references audition_venues on delete set null,
  slot_at timestamptz,
  status text not null default 'registered' check (status in ('registered', 'in_progress', 'selected', 'eliminated', 'withdrawn')),
  round int not null default 1,
  note text,                  -- message to the contestant (e.g. why not shortlisted)
  checked_in_at timestamptz,
  nominee_id uuid references nominees on delete set null,
  created_at timestamptz not null default now(),
  unique (audition_id, phone)
);
create index on contestants (audition_id, status);

create table round_entries (
  round_id uuid references audition_rounds on delete cascade,
  contestant_id uuid references contestants on delete cascade,
  result text not null default 'pending' check (result in ('pending', 'pass', 'fail')),
  nominee_id uuid references nominees on delete set null, -- public vote rounds: the contestant's nominee in the vote event
  decided_at timestamptz,
  primary key (round_id, contestant_id)
);

create table audition_scores (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references audition_rounds on delete cascade,
  contestant_id uuid not null references contestants on delete cascade,
  judge_id uuid not null references profiles on delete cascade,
  scores jsonb not null default '{}',
  total numeric(8,2) not null default 0,
  comment text,
  submitted boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (round_id, contestant_id, judge_id)
);

-- Nominees can show an audition video on the public vote page.
alter table nominees add column video_url text;
alter table events drop constraint if exists events_type_check;
alter table events add constraint events_type_check check (type in ('awards', 'pageant', 'reality', 'poll', 'audition'));

-- ---------------------------------------------------------------- access helpers
create or replace function can_manage_audition(aid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select is_admin() or exists (select 1 from auditions where id = aid and company_id = my_company());
$$;
create or replace function judges_audition(aid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select is_active() and exists (select 1 from audition_judges where audition_id = aid and judge_id = auth.uid());
$$;
create or replace function audition_is_public(a auditions) returns boolean language sql stable as $$
  select a.status in ('open', 'closed', 'done');
$$;

alter table auditions enable row level security;
alter table audition_venues enable row level security;
alter table audition_judges enable row level security;
alter table audition_rounds enable row level security;
alter table contestants enable row level security;
alter table round_entries enable row level security;
alter table audition_scores enable row level security;

create policy "see auditions" on auditions for select using (audition_is_public(auditions) or company_id = my_company() or is_admin() or judges_audition(id));
create policy "create auditions" on auditions for insert with check (company_id = my_company());
create policy "edit auditions" on auditions for update using (company_id = my_company() or is_admin()) with check (company_id = my_company() or is_admin());
create policy "delete draft auditions" on auditions for delete using ((company_id = my_company() or is_admin()) and status in ('draft', 'rejected'));

create policy "see venues" on audition_venues for select using (exists (select 1 from auditions a where a.id = audition_id and audition_is_public(a)) or can_manage_audition(audition_id) or judges_audition(audition_id));
create policy "manage venues" on audition_venues for all using (can_manage_audition(audition_id)) with check (can_manage_audition(audition_id));

create policy "see panel" on audition_judges for select using (can_manage_audition(audition_id) or judge_id = auth.uid());
create policy "manage panel" on audition_judges for all using (can_manage_audition(audition_id)) with check (
  can_manage_audition(audition_id) and exists (select 1 from profiles p join auditions a on a.id = audition_id where p.id = judge_id and p.company_id = a.company_id));

create policy "see rounds" on audition_rounds for select using (can_manage_audition(audition_id) or judges_audition(audition_id));
create policy "manage rounds" on audition_rounds for all using (can_manage_audition(audition_id)) with check (can_manage_audition(audition_id));

-- Contestants are only written through the functions below; judges see the contestants of their audition.
create policy "see contestants" on contestants for select using (can_manage_audition(audition_id) or judges_audition(audition_id));
create policy "remove contestants" on contestants for delete using (can_manage_audition(audition_id));

create policy "see entries" on round_entries for select using (exists (select 1 from audition_rounds r where r.id = round_id and (can_manage_audition(r.audition_id) or judges_audition(r.audition_id))));

-- A judge sees and writes only their own scores, only while the round is active; organisers get averages (round_ranking).
create policy "judge reads own" on audition_scores for select using (judge_id = auth.uid() or is_admin());
create policy "judge writes own" on audition_scores for insert with check (judge_id = auth.uid() and exists (
  select 1 from audition_rounds r where r.id = round_id and r.status = 'active' and r.kind <> 'screening' and judges_audition(r.audition_id)));
create policy "judge edits own" on audition_scores for update using (judge_id = auth.uid() and exists (
  select 1 from audition_rounds r where r.id = round_id and r.status = 'active')) with check (judge_id = auth.uid());

-- Organisers move an audition draft → review → (admin) open → closed → done; only admins open or reject.
create or replace function guard_audition_update() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if is_admin() or auth.uid() is null then
    if new.status = 'review' and old.status <> 'review' and not (select require_event_approval from settings) then new.status := 'open'; end if;
    return new;
  end if;
  if new.company_id <> old.company_id then raise exception 'Auditions cannot change company'; end if;
  if new.status <> old.status and not (
       (old.status in ('draft', 'rejected') and new.status = 'review')
    or (old.status = 'open' and new.status = 'closed')
    or (old.status = 'closed' and new.status in ('open', 'done'))
  ) then
    raise exception 'Audition status % → % needs MyVoteHub approval', old.status, new.status;
  end if;
  if new.status = 'review' and old.status <> 'review' then
    if not (select require_event_approval from settings) then new.status := 'open';
    else insert into notifications (to_role, title, body, link) values ('admin', 'Audition awaiting approval', new.title, '/app/approvals'); end if;
  end if;
  return new;
end $$;
create trigger guard_audition_update before update on auditions for each row execute function guard_audition_update();

create or replace function guard_audition_insert() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() and new.status not in ('draft', 'review') then new.status := 'draft'; end if;
  new.created_by := coalesce(new.created_by, auth.uid());
  return new;
end $$;
create trigger guard_audition_insert before insert on auditions for each row execute function guard_audition_insert();

-- Every new audition starts with Screening → Auditions; organisers add callbacks and public vote rounds.
create or replace function audition_default_rounds() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into audition_rounds (audition_id, n, name, kind, status) values (new.id, 1, 'Screening', 'screening', 'active'), (new.id, 2, 'Auditions', 'judging', 'pending');
  return new;
end $$;
create trigger audition_default_rounds after insert on auditions for each row execute function audition_default_rounds();


-- WhatsApp messages to contestants (audition code, results). The "wa" edge function sends queued ones through the
-- WhatsApp Business Cloud API when it is connected; otherwise organisers send them with one tap (wa.me).
create table wa_messages (
  id bigint generated always as identity primary key,
  audition_id uuid not null references auditions on delete cascade,
  contestant_id uuid references contestants on delete cascade,
  phone text not null,
  kind text not null check (kind in ('code', 'through', 'selected', 'not_selected', 'custom')),
  body text not null,
  status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed', 'manual')),
  error text,
  tries int not null default 0,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index on wa_messages (status, created_at);
create index on wa_messages (audition_id, created_at desc);
alter table wa_messages enable row level security;
create policy "organisers read wa" on wa_messages for select using (can_manage_audition(audition_id));

create or replace function queue_wa(c contestants, k text, msg text) returns void language sql security definer set search_path = public as $$
  insert into wa_messages (audition_id, contestant_id, phone, kind, body) values (c.audition_id, c.id, coalesce(nullif(c.whatsapp, ''), c.phone), k, msg);
$$;
revoke all on function queue_wa(contestants, text, text) from public, anon, authenticated;

-- Organiser marks a message as sent by hand (after tapping the WhatsApp button), or re-queues a failed one.
create or replace function mark_wa(mid bigint, sent boolean) returns void language plpgsql security definer set search_path = public as $$
declare m wa_messages;
begin
  select * into m from wa_messages where id = mid;
  if m.id is null or not can_manage_audition(m.audition_id) then raise exception 'Not your audition'; end if;
  update wa_messages set status = case when sent then 'manual' else 'queued' end, sent_at = case when sent then now() end, error = null, tries = case when sent then tries else 0 end where id = mid;
end $$;

-- Edge function (service role): takes a batch of queued messages to send.
create or replace function claim_wa(lim int default 20) returns setof wa_messages language sql security definer set search_path = public as $$
  update wa_messages set status = 'sending', tries = tries + 1 where id in (
    select id from wa_messages where status = 'queued' or (status = 'sending' and created_at < now() - interval '10 minutes' and tries < 3)
    order by id limit lim for update skip locked) returning *;
$$;
create or replace function finish_wa(mid bigint, ok boolean, err text default null) returns void language sql security definer set search_path = public as $$
  update wa_messages set status = case when ok then 'sent' when tries >= 3 then 'failed' else 'queued' end, sent_at = case when ok then now() end, error = err where id = mid;
$$;
revoke all on function claim_wa(int), finish_wa(bigint, boolean, text) from public, anon, authenticated;
grant execute on function claim_wa(int), finish_wa(bigint, boolean, text) to service_role;

create or replace function review_audition(aid uuid, approve boolean, note text default null) returns auditions
language plpgsql security definer set search_path = public as $$
declare a auditions;
begin
  if not is_admin() then raise exception 'Only MyVoteHub admins can do this'; end if;
  update auditions set status = case when approve then 'open' else 'rejected' end, review_note = note where id = aid and status = 'review' returning * into a;
  if a.id is null then raise exception 'This audition is not waiting for review'; end if;
  perform audit(case when approve then 'Audition approved' else 'Audition rejected' end, a.title || coalesce(' — ' || note, ''), a.company_id);
  insert into notifications (company_id, title, body, link) values (a.company_id, case when approve then 'Audition approved — registration is open' else 'Audition needs changes' end, a.title || coalesce(' — ' || note, ''), '/app');
  return a;
end $$;

-- ---------------------------------------------------------------- slots
-- Every bookable time at a venue with the places left.
create or replace function audition_slots(acode text) returns table (venue_id uuid, venue text, address text, slot_at timestamptz, places int, left_places int)
language sql stable security definer set search_path = public as $$
  select v.id, v.name, v.address, s.t, v.per_slot,
    v.per_slot - (select count(*)::int from contestants c where c.venue_id = v.id and c.slot_at = s.t and c.status <> 'withdrawn')
  from auditions a
  join audition_venues v on v.audition_id = a.id
  cross join lateral generate_series(
    (v.day + v.starts) at time zone 'Africa/Accra',
    (v.day + v.ends) at time zone 'Africa/Accra' - make_interval(mins => v.slot_minutes),
    make_interval(mins => v.slot_minutes)) s(t)
  where a.code = upper(acode) and audition_is_public(a) and s.t > now()
  order by v.day, v.name, s.t;
$$;

-- ---------------------------------------------------------------- registration (no account)
create or replace function register_contestant(acode text, info jsonb) returns table (ref text, token text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_variable
declare a auditions; ph text; wa text; nm text; d date; yrs int; vid uuid; slot timestamptz; left_places int; q jsonb; r text; c contestants; first_round uuid;
begin
  select * into a from auditions where code = upper(acode);
  if a.id is null then raise exception 'This audition was not found. Check the QR code or link.'; end if;
  if a.status <> 'open' or now() < a.opens_at then raise exception 'Registration for % is not open yet', a.title; end if;
  if now() >= a.closes_at then raise exception 'Registration for % has closed', a.title; end if;
  if a.max_entries is not null and (select count(*) from contestants where audition_id = a.id and status <> 'withdrawn') >= a.max_entries then
    raise exception 'Registration is full'; end if;
  nm := trim(coalesce(info->>'name', ''));
  if length(nm) < 3 then raise exception 'Enter your full name'; end if;
  ph := regexp_replace(coalesce(info->>'phone', ''), '\D', '', 'g');
  if ph like '233%' and length(ph) = 12 then ph := '0' || substr(ph, 4); end if;
  if ph !~ '^0\d{9}$' then raise exception 'Enter a valid phone number, e.g. 0244123456'; end if;
  wa := regexp_replace(coalesce(nullif(info->>'whatsapp', ''), ph), '\D', '', 'g');
  if wa like '233%' and length(wa) = 12 then wa := '0' || substr(wa, 4); end if;
  if wa !~ '^0\d{9}$' then raise exception 'Enter a valid WhatsApp number, e.g. 0244123456'; end if;
  if exists (select 1 from contestants where audition_id = a.id and phone = ph and status <> 'withdrawn') then
    raise exception 'This phone number is already registered. Use your status link to see your registration.'; end if;
  d := nullif(info->>'dob', '')::date;
  if (a.min_age is not null or a.max_age is not null) then
    if d is null then raise exception 'Enter your date of birth'; end if;
    yrs := extract(year from age(current_date, d))::int;
    if a.min_age is not null and yrs < a.min_age then raise exception 'You must be at least % years old', a.min_age; end if;
    if a.max_age is not null and yrs > a.max_age then raise exception 'The age limit is % years', a.max_age; end if;
  end if;
  if jsonb_array_length(a.categories) > 0 and not (a.categories ? coalesce(info->>'category', '')) then raise exception 'Choose a category'; end if;
  for q in select * from jsonb_array_elements(a.questions) loop
    if coalesce((q->>'required')::boolean, false) and coalesce(trim(info->'answers'->>(q->>'id')), '') = '' then
      raise exception 'Answer: %', q->>'label'; end if;
  end loop;
  if a.need_photo and coalesce(info->>'photo_url', '') = '' then raise exception 'Add a photo of yourself'; end if;
  vid := nullif(info->>'venue_id', '')::uuid;
  if vid is not null then
    if a.mode = 'online' then raise exception 'This audition is online only'; end if;
    slot := (info->>'slot_at')::timestamptz;
    perform 1 from audition_venues where id = vid and audition_id = a.id for update;
    if not found then raise exception 'Choose an audition venue'; end if;
    select s.left_places into left_places from audition_slots(a.code) s where s.venue_id = vid and s.slot_at = slot;
    if left_places is null then raise exception 'That time is not available. Choose another'; end if;
    if left_places < 1 then raise exception 'That time just filled up. Choose another'; end if;
  else
    if a.mode = 'in_person' then raise exception 'Choose an audition venue and time'; end if;
    if a.need_video and coalesce(info->>'video_url', '') = '' then raise exception 'Add your audition video'; end if;
  end if;
  loop
    r := 'AUD-' || upper(substr(md5(random()::text), 1, 5));
    exit when not exists (select 1 from contestants where contestants.ref = r);
  end loop;
  insert into contestants (audition_id, ref, name, stage_name, phone, whatsapp, email, dob, gender, city, category, bio, answers, photo_url, video_url, venue_id, slot_at)
  values (a.id, r, nm, nullif(trim(info->>'stage_name'), ''), ph, wa, nullif(trim(info->>'email'), ''), d, nullif(info->>'gender', ''), nullif(trim(info->>'city'), ''),
          nullif(info->>'category', ''), nullif(trim(info->>'bio'), ''), coalesce(info->'answers', '{}'), nullif(info->>'photo_url', ''), nullif(info->>'video_url', ''), vid, slot)
  returning * into c;
  select id into first_round from audition_rounds where audition_id = a.id order by n limit 1;
  insert into round_entries (round_id, contestant_id) values (first_round, c.id);
  perform queue_wa(c, 'code', 'Hello ' || split_part(nm, ' ', 1) || '! You are registered for *' || a.title || '*.' || chr(10) || chr(10) ||
    'Your audition code: *' || r || '*' ||
    case when slot is not null then chr(10) || 'Audition: ' || to_char(slot at time zone 'Africa/Accra', 'Dy DD Mon, HH24:MI') || ' at ' || (select name from audition_venues where id = vid) else chr(10) || 'Audition: online (the judges review your entry)' end ||
    chr(10) || chr(10) || 'Your ticket and status: {status_link}' || chr(10) || 'Show the ticket QR at the venue. Good luck!');
  return query select c.ref, c.token;
end $$;

-- What a contestant sees on their private status page.
create or replace function contestant_view(t text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'ref', c.ref, 'name', c.name, 'stage_name', c.stage_name, 'phone', left(c.phone, 3) || '****' || right(c.phone, 3), 'category', c.category,
    'photo_url', c.photo_url, 'video_url', c.video_url, 'status', c.status, 'note', c.note, 'checked_in', c.checked_in_at is not null,
    'slot_at', c.slot_at, 'venue', v.name, 'address', v.address, 'registered_at', c.created_at,
    'audition', jsonb_build_object('title', a.title, 'code', a.code, 'cover', a.cover, 'company', co.name, 'status', a.status),
    'round', (select jsonb_build_object('n', r.n, 'name', r.name, 'kind', r.kind, 'status', r.status, 'result', e.result,
                                        'vote_event_id', r.vote_event_id, 'nominee_id', e.nominee_id)
              from round_entries e join audition_rounds r on r.id = e.round_id where e.contestant_id = c.id order by r.n desc limit 1),
    'rounds', (select count(*) from audition_rounds where audition_id = a.id))
  from contestants c join auditions a on a.id = c.audition_id join companies co on co.id = a.company_id
  left join audition_venues v on v.id = c.venue_id
  where c.token = t;
$$;

create or replace function withdraw_contestant(t text) returns void language plpgsql security definer set search_path = public as $$
begin
  update contestants set status = 'withdrawn', note = 'You withdrew' where token = t and status in ('registered', 'in_progress');
  if not found then raise exception 'This registration cannot be withdrawn'; end if;
end $$;

-- ---------------------------------------------------------------- organiser actions
create or replace function check_in_contestant(aid uuid, code text) returns contestants
language plpgsql security definer set search_path = public as $$
declare c contestants; k text := trim(code);
begin
  if not can_manage_audition(aid) then raise exception 'Only the organiser can check people in'; end if;
  -- The ticket QR holds the status link; a typed reference works too.
  k := regexp_replace(k, '^.*/me/', '');
  select * into c from contestants where audition_id = aid and (token = k or ref = upper(k)) for update;
  if c.id is null then raise exception 'No contestant with that ticket in this audition'; end if;
  if c.status in ('withdrawn', 'eliminated') then raise exception '% is %', c.name, c.status; end if;
  if c.checked_in_at is null then update contestants set checked_in_at = now() where id = c.id returning * into c; end if;
  return c;
end $$;

-- Pass or fail contestants in a round. Failing ends their audition (with a message they see).
create or replace function decide_entries(rid uuid, ids uuid[], res text, msg text default null) returns int
language plpgsql security definer set search_path = public as $$
declare r audition_rounds; n int; a auditions;
begin
  select * into r from audition_rounds where id = rid;
  if r.id is null or not can_manage_audition(r.audition_id) then raise exception 'Only the organiser can decide'; end if;
  if r.status <> 'active' then raise exception 'This round is not active'; end if;
  if res not in ('pass', 'fail', 'pending') then raise exception 'Unknown result'; end if;
  select * into a from auditions where id = r.audition_id;
  update round_entries set result = res, decided_at = now() where round_id = rid and contestant_id = any(ids);
  get diagnostics n = row_count;
  update contestants set status = case when res = 'fail' then 'eliminated' when status = 'eliminated' then case when r.n = 1 then 'registered' else 'in_progress' end else status end,
    note = case when res = 'fail' then coalesce(msg, case when r.kind = 'screening' then 'Not shortlisted this time' else 'Not selected in ' || r.name end) else null end
  where id = any(ids) and status not in ('withdrawn', 'selected');
  return n;
end $$;

-- Closes a round: contestants who passed go to the next round (or become the final cast after the last one).
create or replace function advance_round(rid uuid) returns int
language plpgsql security definer set search_path = public as $$
declare r audition_rounds; nxt audition_rounds; a auditions; moved int;
begin
  select * into r from audition_rounds where id = rid for update;
  if r.id is null or not can_manage_audition(r.audition_id) then raise exception 'Only the organiser can do this'; end if;
  if r.status <> 'active' then raise exception 'This round is not active'; end if;
  if exists (select 1 from round_entries e join contestants c on c.id = e.contestant_id where e.round_id = rid and e.result = 'pending' and c.status not in ('withdrawn')) then
    raise exception 'Pass or fail every contestant in % first', r.name; end if;
  select * into a from auditions where id = r.audition_id;
  select * into nxt from audition_rounds x where x.audition_id = r.audition_id and x.n > r.n order by x.n limit 1;
  perform queue_wa(c, 'not_selected', 'Hello ' || split_part(c.name, ' ', 1) || ', thank you for auditioning for *' || a.title || '*. ' ||
      coalesce(c.note, 'You were not selected in ' || r.name || ' this time.') || ' We wish you the very best.')
    from contestants c join round_entries e on e.contestant_id = c.id where e.round_id = rid and e.result = 'fail' and c.status = 'eliminated';
  update audition_rounds set status = 'done' where id = rid;
  if r.vote_event_id is not null then update events set status = 'closed', end_at = least(end_at, now() + interval '1 second') where id = r.vote_event_id and status = 'live'; end if;
  if nxt.id is null then
    update contestants c set status = 'selected', round = r.n, note = 'Selected for the final cast'
    from round_entries e where e.round_id = rid and e.contestant_id = c.id and e.result = 'pass' and c.status <> 'withdrawn';
    get diagnostics moved = row_count;
    perform queue_wa(c, 'selected', 'Congratulations ' || split_part(c.name, ' ', 1) || '! 🎉 You have been *selected* for the final cast of *' || a.title || '*. The organiser will contact you with the next steps.' || chr(10) || 'Status: {status_link}')
    from contestants c join round_entries e on e.contestant_id = c.id where e.round_id = rid and e.result = 'pass' and c.status = 'selected';
  else
    insert into round_entries (round_id, contestant_id) select nxt.id, e.contestant_id from round_entries e join contestants c on c.id = e.contestant_id
      where e.round_id = rid and e.result = 'pass' and c.status <> 'withdrawn' on conflict do nothing;
    get diagnostics moved = row_count;
    update contestants c set status = 'in_progress', round = nxt.n, note = null, checked_in_at = null
    from round_entries e where e.round_id = nxt.id and e.contestant_id = c.id;
    update audition_rounds set status = 'active' where id = nxt.id;
    perform queue_wa(c, 'through', 'Well done ' || split_part(c.name, ' ', 1) || '! ✅ You passed ' || r.name || ' and you are through to *' || nxt.name || '* of *' || a.title || '*.' || chr(10) || 'Details and your ticket: {status_link}')
    from contestants c join round_entries e on e.contestant_id = c.id where e.round_id = nxt.id;
  end if;
  perform audit('Audition round closed', a.title || ' — ' || r.name || ': ' || moved || ' through', a.company_id);
  return moved;
end $$;

-- Ranking for a round: judges' average (out of 100) and public votes, combined by the round's weight.
create or replace function round_ranking(rid uuid) returns table (contestant_id uuid, judge_avg numeric, judges_in int, votes bigint, vote_share numeric, final numeric)
language sql stable security definer set search_path = public as $$
  with r as (select * from audition_rounds where id = rid and (can_manage_audition(audition_id))),
  crit as (select coalesce(sum((c->>'max')::numeric), 0) mx from r join auditions a on a.id = r.audition_id, jsonb_array_elements(a.criteria) c),
  j as (select s.contestant_id, avg(s.total) av, count(*)::int k from audition_scores s join r on s.round_id = r.id where s.submitted group by s.contestant_id),
  v as (select e.contestant_id, coalesce((select sum(x.qty) from votes x where x.nominee_id = e.nominee_id and not x.void and (not x.is_test or test_mode())), 0)::bigint q
        from round_entries e join r on e.round_id = r.id),
  tot as (select greatest(sum(q), 0) t from v)
  select e.contestant_id,
    round(coalesce(j.av, 0) * 100 / nullif((select mx from crit), 0), 1),
    coalesce(j.k, 0), coalesce(v.q, 0),
    round(coalesce(v.q, 0) * 100.0 / nullif((select t from tot), 0), 1),
    round(case when r.kind = 'public'
      then coalesce(j.av, 0) * 100 / nullif((select mx from crit), 0) * r.judge_weight / 100 + coalesce(v.q, 0) * 100.0 / nullif((select t from tot), 0) * (100 - r.judge_weight) / 100
      else coalesce(j.av, 0) * 100 / nullif((select mx from crit), 0) end, 1)
  from round_entries e join r on e.round_id = r.id
  left join j on j.contestant_id = e.contestant_id left join v on v.contestant_id = e.contestant_id
  order by 6 desc nulls last;
$$;

-- Opens fan voting for a public-vote round: creates a MyVoteHub event with each contestant as a nominee.
create or replace function open_public_vote(rid uuid, free boolean, ends timestamptz, price numeric default 1) returns uuid
language plpgsql security definer set search_path = public as $$
declare r audition_rounds; a auditions; eid uuid; cid uuid; nid uuid; e record; i int := 0;
begin
  select * into r from audition_rounds where id = rid for update;
  if r.id is null or not can_manage_audition(r.audition_id) then raise exception 'Only the organiser can do this'; end if;
  if r.kind <> 'public' or r.status <> 'active' then raise exception 'Open the public vote when this round is active'; end if;
  if r.vote_event_id is not null then raise exception 'The public vote is already open'; end if;
  if ends <= now() + interval '1 hour' then raise exception 'Let the vote run at least an hour'; end if;
  select * into a from auditions where id = r.audition_id;
  insert into events (company_id, title, type, tagline, description, cover, start_at, end_at, status, reviewed_at, voting_mode, price_per_vote, bundles, free_votes_per_voter, free_period, public_weight, judge_weight)
  values (a.company_id, a.title || ' — ' || r.name, 'audition', 'Vote for who goes through', 'Fan vote for ' || a.title || '. ' || coalesce(a.tagline, ''), a.cover,
    now(), ends, 'live', now(), case when free then 'free' else 'paid' end, greatest(price, 0.5),
    case when free then '[]'::jsonb else jsonb_build_array(jsonb_build_object('votes', 1, 'price', price), jsonb_build_object('votes', 5, 'price', price * 5), jsonb_build_object('votes', 20, 'price', round(price * 18, 2)), jsonb_build_object('votes', 100, 'price', round(price * 80, 2))) end,
    1, 'daily', 100, 0)
  returning id into eid;
  insert into categories (event_id, name, code, sort) values (eid, r.name, 'AUD', 0) returning id into cid;
  for e in select c.* from round_entries x join contestants c on c.id = x.contestant_id where x.round_id = rid and c.status <> 'withdrawn' order by c.created_at loop
    i := i + 1;
    insert into nominees (event_id, category_id, name, code, bio, photo_url, video_url)
    values (eid, cid, coalesce(e.stage_name, e.name), 'AUD-' || lpad(i::text, 2, '0'), e.bio, e.photo_url, e.video_url)
    returning id into nid;
    update round_entries set nominee_id = nid where round_id = rid and contestant_id = e.id;
  end loop;
  update audition_rounds set vote_event_id = eid where id = rid;
  perform audit('Audition public vote opened', a.title || ' — ' || i || ' contestants', a.company_id, eid);
  return eid;
end $$;

-- Moves the final cast into a MyVoteHub voting event (same company) as nominees.
create or replace function send_cast_to_event(aid uuid, cat uuid) returns int
language plpgsql security definer set search_path = public as $$
declare a auditions; k categories; c contestants; nid uuid; i int := 0; base int;
begin
  select * into a from auditions where id = aid;
  if a.id is null or not can_manage_audition(aid) then raise exception 'Only the organiser can do this'; end if;
  select * into k from categories where id = cat;
  if k.id is null or (select company_id from events where id = k.event_id) <> a.company_id then raise exception 'Choose a category in one of your events'; end if;
  select count(*) into base from nominees where category_id = cat;
  for c in select * from contestants where audition_id = aid and status = 'selected' and nominee_id is null order by created_at loop
    i := i + 1;
    insert into nominees (event_id, category_id, name, code, bio, photo_url, video_url)
    values (k.event_id, cat, coalesce(c.stage_name, c.name), k.code || '-' || lpad((base + i)::text, 2, '0'), c.bio, c.photo_url, c.video_url)
    returning id into nid;
    update contestants set nominee_id = nid where id = c.id;
  end loop;
  if i = 0 then raise exception 'No selected contestants left to move'; end if;
  update auditions set event_id = k.event_id where id = aid;
  perform audit('Audition cast moved to event', a.title || ' — ' || i || ' nominees', a.company_id, k.event_id);
  return i;
end $$;

-- Judge progress for organisers (how many contestants each judge has scored), without the scores.
create or replace function audition_judge_progress(rid uuid) returns table (judge_id uuid, scored int)
language sql stable security definer set search_path = public as $$
  select s.judge_id, count(*)::int from audition_scores s join audition_rounds r on r.id = s.round_id
  where s.round_id = rid and s.submitted and can_manage_audition(r.audition_id) group by s.judge_id;
$$;

revoke execute on function register_contestant(text, jsonb), contestant_view(text), withdraw_contestant(text), audition_slots(text) from public;
grant execute on function register_contestant(text, jsonb), contestant_view(text), withdraw_contestant(text), audition_slots(text) to anon, authenticated;

-- ---------------------------------------------------------------- photos and videos (Supabase Storage)
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('myvotehub-auditions', 'myvotehub-auditions', true, 52428800,
            array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime', 'video/webm', 'video/3gpp'])
    on conflict (id) do nothing;
    execute $p$create policy "auditions: anyone uploads entries" on storage.objects for insert to anon, authenticated
      with check (bucket_id = 'myvotehub-auditions' and (storage.foldername(name))[1] = 'entries')$p$;
    execute $p$create policy "auditions: read" on storage.objects for select using (bucket_id = 'myvotehub-auditions')$p$;
  end if;
end $$;

do $$ begin
  alter publication supabase_realtime add table contestants;
  alter publication supabase_realtime add table round_entries;
exception when others then null; end $$;
