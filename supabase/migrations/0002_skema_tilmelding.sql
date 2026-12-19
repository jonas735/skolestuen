-- Skolestuen 0002: skema pr. klasse, tilmelding til aftaler, følsomme beskeder og farve pr. barn.
-- Inspireret af hvad forældre bruger mest i Aula (skema i kalenderen, svar på invitationer, følsomme beskeder),
-- men holdt enkelt. Kør efter 0001, derefter supabase/tests/rls_skolestuen.sql.

-- Farve pr. barn (samme fire farver som i Hverdag), så søskende kan skelnes overalt.
alter table public.children add column color text not null default 'koral'
  check (color in ('koral','safran','lavendel','salvie'));

-- Følsom besked: vises med lås, og indholdet vises ikke i notifikationer eller forhåndsvisning.
alter table public.messages add column sensitive boolean not null default false;

-- Besked til ét barns forældre (som en kontaktbog/1:1-besked i Aula). Ellers til en gruppe eller hele skolen.
alter table public.messages add column child_id uuid references public.children(id) on delete cascade;
alter table public.messages add constraint messages_one_audience check (child_id is null or group_id is null);
drop policy me_read on public.messages;
create policy me_read on public.messages for select using (
  case when child_id is not null then public.is_guardian(child_id) or public.is_staff(school_id)
       else public.can_see_audience(school_id, group_id) end);
drop policy me_insert on public.messages;
create policy me_insert on public.messages for insert with check (
  public.is_staff(school_id) and author_id = auth.uid()
  and (group_id is null or exists (select 1 from groups g where g.id = group_id and g.school_id = messages.school_id))
  and (child_id is null or public.child_school(child_id) = school_id));

create or replace function public.can_see_message(p_message uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from messages m where m.id = p_message and
    case when m.child_id is not null then public.is_guardian(m.child_id) or public.is_staff(m.school_id)
         else public.can_see_audience(m.school_id, m.group_id) end);
$$;

create or replace function public.mark_read(p_message uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_see_message(p_message) then raise exception 'forbidden'; end if;
  insert into message_reads(message_id, user_id) values (p_message, auth.uid()) on conflict do nothing;
end; $$;

drop policy rp_insert on public.message_replies;
create policy rp_insert on public.message_replies for insert with check (
  author_id = auth.uid() and exists (select 1 from messages m where m.id = message_id and (
    (parent_user_id = auth.uid() and public.can_see_message(m.id) and not public.is_staff(m.school_id))
    or public.is_staff(m.school_id))));

create or replace function public.message_stats(p_message uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m messages;
begin
  select * into m from messages where id = p_message;
  if m.id is null or not public.is_staff(m.school_id) then raise exception 'forbidden'; end if;
  return (with fam as (
      select distinct g.user_id, g.name from guardians g join children c on c.id = g.child_id
      where c.school_id = m.school_id and c.active
        and (m.child_id is null or c.id = m.child_id)
        and (m.group_id is null or exists (select 1 from child_groups cg where cg.child_id = c.id and cg.group_id = m.group_id)))
    select jsonb_build_object('parents', count(distinct fam.user_id),
      'read', count(distinct fam.user_id) filter (where exists (select 1 from message_reads r where r.message_id = m.id and r.user_id = fam.user_id)),
      'unread_names', coalesce(jsonb_agg(distinct fam.name) filter (where not exists (select 1 from message_reads r where r.message_id = m.id and r.user_id = fam.user_id)), '[]'))
    from fam);
end; $$;

-- Tilmelding: aftalen beder forældrene svare Deltager / Deltager ikke / Måske, evt. inden en frist.
alter table public.events add column rsvp boolean not null default false;
alter table public.events add column rsvp_by date;

create table public.event_responses (
  event_id uuid not null references public.events(id) on delete cascade,
  child_id uuid not null references public.children(id) on delete cascade,
  answer text not null check (answer in ('ja','nej','maaske')),
  note text check (char_length(note) <= 200),
  answered_by uuid references auth.users(id) on delete set null,
  answered_at timestamptz not null default now(),
  primary key (event_id, child_id)
);
alter table public.event_responses enable row level security;
create policy er_read on public.event_responses for select using (
  public.is_guardian(child_id) or public.is_staff(public.child_school(child_id)));
revoke insert, update, delete on public.event_responses from anon, authenticated;

-- Svar for ét barn. Kun barnets forældre, kun aftaler der beder om svar, og kun til barnets egne aftaler.
create or replace function public.respond_event(p_event uuid, p_child uuid, p_answer text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare e events;
begin
  select * into e from events where id = p_event;
  if e.id is null or not e.rsvp or not public.is_guardian(p_child) or public.child_school(p_child) <> e.school_id
     or not (e.group_id is null or exists (select 1 from child_groups where child_id = p_child and group_id = e.group_id)) then
    raise exception 'forbidden'; end if;
  if e.rsvp_by is not null and e.rsvp_by < (now() at time zone 'Europe/Copenhagen')::date then raise exception 'too_late'; end if;
  insert into event_responses(event_id, child_id, answer, note, answered_by) values (p_event, p_child, p_answer, left(p_note, 200), auth.uid())
  on conflict (event_id, child_id) do update set answer = excluded.answer, note = excluded.note, answered_by = auth.uid(), answered_at = now();
end; $$;

-- Overblik for personalet: hvor mange har svaret hvad, og hvem mangler.
create or replace function public.event_summary(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e events;
begin
  select * into e from events where id = p_event;
  if e.id is null or not public.is_staff(e.school_id) then raise exception 'forbidden'; end if;
  return (with kids as (
      select c.id, c.first_name from children c where c.school_id = e.school_id and c.active
        and (e.group_id is null or exists (select 1 from child_groups cg where cg.child_id = c.id and cg.group_id = e.group_id)))
    select jsonb_build_object(
      'ja', count(*) filter (where r.answer = 'ja'), 'nej', count(*) filter (where r.answer = 'nej'),
      'maaske', count(*) filter (where r.answer = 'maaske'), 'mangler', count(*) filter (where r.answer is null),
      'mangler_navne', coalesce(jsonb_agg(k.first_name order by k.first_name) filter (where r.answer is null), '[]'),
      'noter', coalesce(jsonb_agg(jsonb_build_object('barn', k.first_name, 'note', r.note)) filter (where r.note is not null), '[]'))
    from kids k left join event_responses r on r.event_id = e.id and r.child_id = k.id);
end; $$;

-- Skema: faste lektioner pr. gruppe (klasse eller hold). A/B-uger understøttes (A = lige ugenumre).
create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  group_id uuid not null references public.groups(id) on delete cascade,
  weekday smallint not null check (weekday between 1 and 5),     -- 1 = mandag
  week text not null default '' check (week in ('', 'A', 'B')),
  starts time not null,
  ends time not null,
  subject text not null check (char_length(subject) between 1 and 40),
  bring text check (char_length(bring) <= 80),                    -- fx "Idrætstøj"
  check (ends > starts)
);
create index lessons_group on public.lessons(group_id, weekday);
alter table public.lessons enable row level security;
create policy le_read on public.lessons for select using (public.can_see_audience(school_id, group_id));
create policy le_write on public.lessons for all using (public.is_school_admin(school_id) or (public.is_staff(school_id) and exists (
    select 1 from staff_groups sg where sg.user_id = auth.uid() and sg.group_id = lessons.group_id)))
  with check ((public.is_school_admin(school_id) or (public.is_staff(school_id) and exists (
    select 1 from staff_groups sg where sg.user_id = auth.uid() and sg.group_id = lessons.group_id)))
    and exists (select 1 from groups g where g.id = group_id and g.school_id = lessons.school_id));

-- Forældre vælger farve til deres barn
create or replace function public.set_child_color(p_child uuid, p_color text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_guardian(p_child) then raise exception 'forbidden'; end if;
  update children set color = p_color where id = p_child;
end; $$;

-- whoami med farve
create or replace function public.whoami() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'user_id', auth.uid(),
    'platform_admin', public.is_platform_admin(),
    'guardian_name', (select name from guardians where user_id = auth.uid() limit 1),
    'staff', coalesce((select jsonb_agg(jsonb_build_object('school_id', s.school_id, 'role', s.role, 'name', s.name, 'title', s.title,
                 'groups', coalesce((select jsonb_agg(sg.group_id) from staff_groups sg where sg.user_id = s.user_id and sg.school_id = s.school_id), '[]')))
               from staff s where s.user_id = auth.uid() and s.active), '[]'),
    'children', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'school_id', c.school_id, 'first_name', c.first_name,
                 'last_name', c.last_name, 'photo_consent', c.photo_consent, 'color', c.color,
                 'groups', coalesce((select jsonb_agg(cg.group_id) from child_groups cg where cg.child_id = c.id), '[]')) order by c.first_name)
               from guardians g join children c on c.id = g.child_id where g.user_id = auth.uid() and c.active), '[]'));
$$;

do $$ declare f text; begin
  foreach f in array array['can_see_message(uuid)','mark_read(uuid)','message_stats(uuid)','respond_event(uuid,uuid,text,text)','event_summary(uuid)','set_child_color(uuid,text)','whoami()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
