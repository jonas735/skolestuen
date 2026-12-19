-- 0003: Skolens egne værktøjer ind i Skolestuen.
-- 1) Links (Google Drive, Sheets, Dropbox, OneDrive …) og PDF'er kan hænge på en aftale.
-- 2) Grupper fra Excel/Google Sheets (fx værelser på lejrtur) importeres som data; forældre ser kun deres eget barns gruppe.
-- 3) Ture og lejrskoler: pakkeliste, samtykke ved tilmelding, vedhæftninger og et album bagefter.

-- 1) Vedhæftninger på en aftale -----------------------------------------------------------
alter table public.documents add column event_id uuid references public.events(id) on delete cascade;
create index documents_event on public.documents(event_id) where event_id is not null;

-- Skolens dokumenter: kontor/leder. Vedhæftninger på en aftale: alt personale, og samme målgruppe som aftalen.
drop policy do_write on public.documents;
create policy do_write on public.documents for all
  using (public.is_school_admin(school_id) or (event_id is not null and public.is_staff(school_id)))
  with check (
    (public.is_school_admin(school_id) or (event_id is not null and public.is_staff(school_id)))
    and (event_id is null or exists (select 1 from public.events e where e.id = event_id
          and e.school_id = documents.school_id and e.group_id is not distinct from documents.group_id))
    -- en PDF på en aftale skal ligge i aftale-mappen, så ingen kan pege på skolens andre filer
    and (event_id is null or path is null or path like school_id::text || '/aftaler/%'));

-- PDF'er på aftaler: <school_id>/aftaler/<uuid>-navn.pdf. Alt personale må lægge op og fjerne dem.
create policy docs_write_event on storage.objects for insert to authenticated with check (
  bucket_id = 'documents' and (storage.foldername(name))[2] = 'aftaler'
  and public.is_staff(((storage.foldername(name))[1])::uuid));
create policy docs_delete on storage.objects for delete to authenticated using (
  bucket_id = 'documents' and (public.is_school_admin(((storage.foldername(name))[1])::uuid)
    or ((storage.foldername(name))[2] = 'aftaler' and public.is_staff(((storage.foldername(name))[1])::uuid))));

-- 2) Album til en aftale ("Billeder fra turen") --------------------------------------------
alter table public.albums add column event_id uuid references public.events(id) on delete set null;

-- 3) Tur: pakkeliste og samtykke ---------------------------------------------------------
alter table public.events
  add column packing text check (char_length(packing) <= 2000),          -- én ting pr. linje
  add column consent_text text check (char_length(consent_text) <= 300);  -- fx "Mit barn må bade under opsyn"
alter table public.event_responses add column consent boolean;            -- svar på consent_text (null = ikke spurgt)

-- Samtykker skal kunne dokumenteres: svar logges.
create trigger audit_event_responses after insert or update or delete on public.event_responses
  for each row execute function public.trg_audit();

drop function public.respond_event(uuid, uuid, text, text);
create function public.respond_event(p_event uuid, p_child uuid, p_answer text, p_note text default null, p_consent boolean default null)
returns void language plpgsql security definer set search_path = public as $$
declare e events;
begin
  select * into e from events where id = p_event;
  if e.id is null or not e.rsvp or not public.is_guardian(p_child) or public.child_school(p_child) <> e.school_id
     or not (e.group_id is null or exists (select 1 from child_groups where child_id = p_child and group_id = e.group_id)) then
    raise exception 'forbidden'; end if;
  if e.rsvp_by is not null and e.rsvp_by < (now() at time zone 'Europe/Copenhagen')::date then raise exception 'too_late'; end if;
  if e.consent_text is not null and p_answer = 'ja' and p_consent is null then raise exception 'consent_required'; end if;
  insert into event_responses(event_id, child_id, answer, note, answered_by, consent)
  values (p_event, p_child, p_answer, left(p_note, 200), auth.uid(), case when e.consent_text is null then null else p_consent end)
  on conflict (event_id, child_id) do update set answer = excluded.answer, note = excluded.note, consent = excluded.consent,
    answered_by = auth.uid(), answered_at = now();
end; $$;
revoke all on function public.respond_event(uuid, uuid, text, text, boolean) from public, anon;
grant execute on function public.respond_event(uuid, uuid, text, text, boolean) to authenticated;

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
      'uden_samtykke', coalesce(jsonb_agg(k.first_name order by k.first_name) filter (where r.answer = 'ja' and r.consent is false), '[]'),
      'noter', coalesce(jsonb_agg(jsonb_build_object('barn', k.first_name, 'note', r.note)) filter (where r.note is not null), '[]'))
    from kids k left join event_responses r on r.event_id = e.id and r.child_id = k.id);
end; $$;

-- 4) Grupper fra Excel/Google Sheets ------------------------------------------------------
create table public.group_sets (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  event_id uuid references public.events(id) on delete cascade,     -- fx værelser på lejrturen
  title text not null check (char_length(title) between 1 and 100),  -- fx "Værelser", "Grupper i emneugen"
  show_members boolean not null default false,                       -- må forældre se fornavne på de andre i barnets gruppe?
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.group_set_members (
  set_id uuid not null references public.group_sets(id) on delete cascade,
  child_id uuid not null references public.children(id) on delete cascade,
  label text not null check (char_length(label) between 1 and 60),   -- fx "Værelse 3", "Gruppe A"
  primary key (set_id, child_id)
);
create index gsm_child on public.group_set_members(child_id);

create or replace function public.gs_school(p_set uuid) returns uuid
language sql stable security definer set search_path = public as $$ select school_id from group_sets where id = p_set $$;

-- Forælder ser en række, hvis det er eget barn, eller hvis skolen har slået navne til og barnet er i samme gruppe.
create or replace function public.can_see_gsm(p_set uuid, p_child uuid, p_label text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_staff(public.gs_school(p_set)) or public.is_guardian(p_child)
    or (exists (select 1 from group_sets s where s.id = p_set and s.show_members)
        and exists (select 1 from group_set_members m join guardians g on g.child_id = m.child_id
                    where m.set_id = p_set and m.label = p_label and g.user_id = auth.uid()))
$$;

alter table public.group_sets enable row level security;
alter table public.group_set_members enable row level security;
create policy gs_read on public.group_sets for select using (
  public.is_staff(school_id)
  or exists (select 1 from group_set_members m where m.set_id = group_sets.id and public.is_guardian(m.child_id)));
create policy gs_delete on public.group_sets for delete using (public.is_staff(school_id));
create policy gsm_read on public.group_set_members for select using (public.can_see_gsm(set_id, child_id, label));
revoke insert, update on public.group_sets from anon, authenticated;
revoke insert, update, delete on public.group_set_members from anon, authenticated;

create trigger audit_group_set_members after insert or delete on public.group_set_members
  for each row execute function public.trg_audit();

-- Gem en gruppeopdeling i ét hug. p_rows = [{"child_id": "...", "label": "Værelse 1"}, ...]
create or replace function public.save_group_set(p_school uuid, p_title text, p_event uuid, p_show boolean, p_rows jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; r jsonb;
begin
  if not public.is_staff(p_school) then raise exception 'forbidden'; end if;
  if p_event is not null and not exists (select 1 from events where id = p_event and school_id = p_school) then raise exception 'forbidden'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 or jsonb_array_length(p_rows) > 1000 then raise exception 'bad_rows'; end if;
  insert into group_sets(school_id, event_id, title, show_members, created_by)
  values (p_school, p_event, left(trim(p_title), 100), coalesce(p_show, false), auth.uid()) returning id into v_id;
  for r in select * from jsonb_array_elements(p_rows) loop
    if public.child_school((r->>'child_id')::uuid) is distinct from p_school then raise exception 'forbidden'; end if;
    insert into group_set_members(set_id, child_id, label) values (v_id, (r->>'child_id')::uuid, left(trim(r->>'label'), 60))
    on conflict (set_id, child_id) do update set label = excluded.label;
  end loop;
  return v_id;
end; $$;
revoke all on function public.save_group_set(uuid, text, uuid, boolean, jsonb) from public, anon;
grant execute on function public.save_group_set(uuid, text, uuid, boolean, jsonb) to authenticated;

-- Til appen: gruppeopdelinger med fornavne, men kun de rækker man må se (can_see_gsm).
create or replace function public.group_sets_for(p_school uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'event_id', s.event_id, 'title', s.title, 'show_members', s.show_members, 'created_at', s.created_at,
    'group_set_members', (select coalesce(jsonb_agg(jsonb_build_object('child_id', m.child_id, 'label', m.label, 'first_name', c.first_name) order by m.label, c.first_name), '[]')
       from group_set_members m join children c on c.id = m.child_id where m.set_id = s.id and public.can_see_gsm(s.id, m.child_id, m.label)))
    order by s.created_at), '[]')
  from group_sets s where s.school_id = p_school
    and (public.is_staff(p_school) or exists (select 1 from group_set_members m where m.set_id = s.id and public.is_guardian(m.child_id)))
$$;
revoke all on function public.group_sets_for(uuid) from public, anon;
grant execute on function public.group_sets_for(uuid) to authenticated;

grant select, delete on public.group_sets to authenticated;
grant select on public.group_set_members to authenticated;
