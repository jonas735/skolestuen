-- 0004: Forbind til Hverdag (familiens tavle). Se docs/hverdag.md.
-- Forælderen laver et privat link pr. skole. Hverdag henter det hvert 15. min via edge function "hverdag".
-- Kun hash af koden gemmes. Linket kan lukkes fra Skolestuen (her) og slettes i Hverdag.
-- Data går kun Skolestuen → Hverdag. Beskedtekster, billeder, stamkort og følsomme beskeder sendes aldrig.

create table public.hverdag_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  last_fetch timestamptz                       -- vises for forælderen: "Hverdag hentede sidst …"
);
create unique index hverdag_links_active on public.hverdag_links(user_id, school_id) where revoked_at is null;
alter table public.hverdag_links enable row level security;
create policy hl_read on public.hverdag_links for select using (user_id = auth.uid());
revoke all on public.hverdag_links from anon;
revoke insert, update, delete on public.hverdag_links from authenticated;
grant select on public.hverdag_links to authenticated;

-- Kun forældre til et barn på skolen kan forbinde.
create or replace function public.new_hverdag_link(p_school uuid) returns text
language plpgsql security definer set search_path = public as $$
declare tok text := encode(gen_random_bytes(24), 'hex');
begin
  if auth.uid() is null or not exists (select 1 from guardians g join children c on c.id = g.child_id
       where g.user_id = auth.uid() and c.school_id = p_school and c.active) then raise exception 'forbidden'; end if;
  update hverdag_links set revoked_at = now() where user_id = auth.uid() and school_id = p_school and revoked_at is null;
  insert into hverdag_links(user_id, school_id, token_hash) values (auth.uid(), p_school, encode(digest(tok, 'sha256'), 'hex'));
  perform public.audit(p_school, 'forbandt', 'hverdag', auth.uid()::text, null);
  return tok;
end; $$;

create or replace function public.revoke_hverdag_link(p_school uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update hverdag_links set revoked_at = now() where user_id = auth.uid() and school_id = p_school and revoked_at is null;
  if found then perform public.audit(p_school, 'afbrød', 'hverdag', auth.uid()::text, null); end if;
end; $$;

-- Bruges af edge function "hverdag" (uden login). Giver kun data om forælderens egne børn på den skole.
create or replace function public.hverdag_feed(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare l hverdag_links; v_today date := (now() at time zone 'Europe/Copenhagen')::date; r jsonb;
begin
  select * into l from hverdag_links
   where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex') and revoked_at is null;
  if l.id is null then return null; end if;
  update hverdag_links set last_fetch = now() where id = l.id;

  with kids as (
    select c.id, c.first_name, c.color from children c join guardians g on g.child_id = c.id
     where g.user_id = l.user_id and c.school_id = l.school_id and c.active),
  kg as (select k.id as child_id, cg.group_id from kids k join child_groups cg on cg.child_id = k.id),
  ev as (
    select e.*, (select array_agg(k.id order by k.first_name) from kids k
                  where e.group_id is null or exists (select 1 from kg where kg.child_id = k.id and kg.group_id = e.group_id)) as kids
      from events e
     where e.school_id = l.school_id and coalesce(e.ends_on, e.starts_on) >= v_today - 1 and e.starts_on <= v_today + 180)
  select jsonb_build_object(
    'version', 1,
    'generated_at', now(),
    'school', (select jsonb_build_object('id', s.id, 'name', s.name, 'short_name', s.short_name) from schools s where s.id = l.school_id),
    'children', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'first_name', k.first_name, 'color', k.color,
        'groups', coalesce((select jsonb_agg(gr.name order by gr.sort) from kg join groups gr on gr.id = kg.group_id where kg.child_id = k.id), '[]'))
        order by k.first_name) from kids k), '[]'),
    'events', coalesce((select jsonb_agg(jsonb_build_object(
        'id', e.id, 'title', e.title, 'starts_on', e.starts_on, 'ends_on', e.ends_on, 'start_time', to_char(e.start_time, 'HH24:MI'),
        'end_time', to_char(e.end_time, 'HH24:MI'), 'location', e.location, 'tag', e.tag, 'children', to_jsonb(e.kids),
        'rsvp', e.rsvp, 'rsvp_by', e.rsvp_by, 'packing', e.packing,
        'answers', coalesce((select jsonb_object_agg(er.child_id, er.answer) from event_responses er where er.event_id = e.id and er.child_id = any(e.kids)), '{}'),
        'groups', coalesce((select jsonb_agg(jsonb_build_object('child_id', m.child_id, 'title', gs.title, 'label', m.label))
                              from group_sets gs join group_set_members m on m.set_id = gs.id
                             where gs.event_id = e.id and m.child_id = any(e.kids)), '[]'))
        order by e.starts_on, e.start_time nulls first) from ev e where cardinality(e.kids) > 0), '[]'),
    'lessons', coalesce((select jsonb_agg(jsonb_build_object('child_id', kg.child_id, 'weekday', le.weekday, 'week', le.week,
        'starts', to_char(le.starts, 'HH24:MI'), 'ends', to_char(le.ends, 'HH24:MI'), 'subject', le.subject, 'bring', le.bring)
        order by kg.child_id, le.weekday, le.starts) from lessons le join kg on kg.group_id = le.group_id where le.school_id = l.school_id), '[]'),
    -- "Husk" fra beskeder (fx "Fri kl. 12"). Følsomme beskeder er aldrig med.
    'huske', coalesce((select jsonb_agg(jsonb_build_object('message_id', m.id, 'date', m.remember_on, 'text', m.remember_text,  -- date null = uden dato
        'children', to_jsonb(array(select k.id from kids k where (m.child_id is null and (m.group_id is null or exists (select 1 from kg where kg.child_id = k.id and kg.group_id = m.group_id))) or m.child_id = k.id)))
        order by m.remember_on nulls first) from messages m
       where m.school_id = l.school_id and not m.sensitive and m.remember_text is not null
         and (m.remember_on >= v_today - 1 or (m.remember_on is null and m.created_at > now() - interval '14 days'))
         and (m.child_id in (select id from kids) or (m.child_id is null and (m.group_id is null or m.group_id in (select group_id from kg))))), '[]'),
    -- Kun antallet af ulæste beskeder; ingen emner eller tekster.
    'unread', (select count(*) from messages m
       where m.school_id = l.school_id and m.created_at > now() - interval '60 days'
         and (m.child_id in (select id from kids) or (m.child_id is null and (m.group_id is null or m.group_id in (select group_id from kg))))
         and not exists (select 1 from message_reads mr where mr.message_id = m.id and mr.user_id = l.user_id))
  ) into r;
  return r;
end; $$;

revoke all on function public.new_hverdag_link(uuid) from public, anon;
revoke all on function public.revoke_hverdag_link(uuid) from public, anon;
revoke all on function public.hverdag_feed(text) from public, authenticated;
grant execute on function public.new_hverdag_link(uuid) to authenticated;
grant execute on function public.revoke_hverdag_link(uuid) to authenticated;
grant execute on function public.hverdag_feed(text) to anon, service_role;
