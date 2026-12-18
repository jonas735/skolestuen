-- Skolestuen: forældreintra til skoler og børnehuse uden Aula.
-- Én database, mange skoler. Hver række hører til én skole, og adgangsreglerne (RLS) sikrer,
-- at ingen kan se på tværs af skoler, og at forældre kun ser deres egne børn.
-- Supabase, region EU Central (Frankfurt). Kør i TEST-projektet først, derefter supabase/tests/rls_skolestuen.sql.

create extension if not exists pgcrypto;

-- Platform: hvem der må oprette nye skoler (C H C ApS) -----------------------
create table public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

-- Skoler ---------------------------------------------------------------------
create table public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  short_name text not null check (char_length(short_name) between 2 and 30),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  motto text check (char_length(motto) <= 120),
  color_main text not null default '#0f4a5c' check (color_main ~ '^#[0-9a-fA-F]{6}$'),
  color_accent text not null default '#5ab7cf' check (color_accent ~ '^#[0-9a-fA-F]{6}$'),
  logo_path text,
  -- Hvor længe data gemmes (dage). Skolen vælger; standard svarer til ét skoleår plus lidt.
  keep_messages_days int not null default 400 check (keep_messages_days between 30 and 1825),
  keep_photos_days int not null default 400 check (keep_photos_days between 30 and 1825),
  created_at timestamptz not null default now()
);

-- Klasser, stuer, SFO og hold --------------------------------------------------
create table public.groups (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  kind text not null check (kind in ('klasse','stue','sfo','hold')),
  name text not null check (char_length(name) between 1 and 60),
  sort int not null default 0,
  active boolean not null default true,
  unique (school_id, name)
);
create index groups_school on public.groups(school_id);

-- Personale --------------------------------------------------------------------
create table public.staff (
  school_id uuid not null references public.schools(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  title text check (char_length(title) <= 60),
  role text not null check (role in ('admin','kontor','laerer','paedagog')),
  active boolean not null default true,
  primary key (school_id, user_id)
);
create table public.staff_groups (
  school_id uuid not null,
  user_id uuid not null,
  group_id uuid not null references public.groups(id) on delete cascade,
  primary key (user_id, group_id),
  foreign key (school_id, user_id) references public.staff(school_id, user_id) on delete cascade
);

-- Børn og forældre ------------------------------------------------------------
create table public.children (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  first_name text not null check (char_length(first_name) between 1 and 60),
  last_name text not null default '' check (char_length(last_name) <= 80),
  photo_consent boolean not null default false,   -- standard: nej, indtil en forælder siger ja
  active boolean not null default true,
  left_on date,
  created_at timestamptz not null default now()
);
create index children_school on public.children(school_id);

create table public.child_groups (
  child_id uuid not null references public.children(id) on delete cascade,
  group_id uuid not null references public.groups(id) on delete cascade,
  primary key (child_id, group_id)
);
create index child_groups_group on public.child_groups(group_id);

-- Følsomme oplysninger: kan kun læses via child_card(), som logger opslaget.
create table public.child_details (
  child_id uuid primary key references public.children(id) on delete cascade,
  allergies text check (char_length(allergies) <= 500),
  notes text check (char_length(notes) <= 1000),
  swim text check (char_length(swim) <= 100),
  pickup jsonb not null default '[]'::jsonb,       -- [{name, relation, phone}] der må hente
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);

create table public.guardians (
  child_id uuid not null references public.children(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  relation text check (char_length(relation) <= 30),
  phone text check (char_length(phone) <= 30),
  primary key (child_id, user_id)
);
create index guardians_user on public.guardians(user_id);

-- Invitationer (forældre og personale). Engangskode, kun hash gemmes.
create table public.invites (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  kind text not null check (kind in ('guardian','staff')),
  email text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  name text not null check (char_length(name) between 1 and 80),
  child_id uuid references public.children(id) on delete cascade,
  relation text,
  staff_role text check (staff_role in ('admin','kontor','laerer','paedagog')),
  token_hash text not null unique,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days',
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id),
  check ((kind = 'guardian' and child_id is not null) or (kind = 'staff' and staff_role is not null))
);

-- Hjælpefunktioner til adgangsregler (security definer undgår rekursion i RLS) --
create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from platform_admins where user_id = auth.uid());
$$;

create or replace function public.staff_role(p_school uuid) returns text
language sql stable security definer set search_path = public as $$
  select role from staff where school_id = p_school and user_id = auth.uid() and active;
$$;

create or replace function public.is_staff(p_school uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.staff_role(p_school) is not null;
$$;

create or replace function public.is_school_admin(p_school uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.staff_role(p_school) in ('admin','kontor'), false);
$$;

create or replace function public.is_guardian(p_child uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from guardians where child_id = p_child and user_id = auth.uid());
$$;

-- Skoler, hvor brugeren er forælder til et aktivt barn
create or replace function public.guardian_school(p_school uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from guardians g join children c on c.id = g.child_id
                 where g.user_id = auth.uid() and c.school_id = p_school and c.active);
$$;

create or replace function public.is_member(p_school uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_staff(p_school) or public.guardian_school(p_school);
$$;

create or replace function public.child_school(p_child uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select school_id from children where id = p_child;
$$;

create or replace function public.can_see_child(p_child uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_guardian(p_child) or public.is_staff(public.child_school(p_child));
$$;

-- Ser brugeren en gruppe (eller hele skolen, når p_group er null)?
create or replace function public.can_see_audience(p_school uuid, p_group uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_staff(p_school)
      or (p_group is null and public.guardian_school(p_school))
      or (p_group is not null and exists (
            select 1 from child_groups cg join guardians g on g.child_id = cg.child_id
            join children c on c.id = cg.child_id
            where cg.group_id = p_group and g.user_id = auth.uid() and c.active and c.school_id = p_school));
$$;

-- Adgangslog ------------------------------------------------------------------
-- Hvem gjorde eller så hvad i et barns data. Kan ikke skrives direkte; kun via audit().
create table public.audit_log (
  id bigint generated always as identity primary key,
  school_id uuid not null references public.schools(id) on delete cascade,
  user_id uuid,
  actor_name text,
  action text not null,
  entity text not null,
  entity_id text,
  child_id uuid references public.children(id) on delete set null,
  at timestamptz not null default now()
);
create index audit_school_at on public.audit_log(school_id, at desc);
create index audit_child_at on public.audit_log(child_id, at desc);

create or replace function public.actor_name(p_school uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select name || ' (' || coalesce(title, role) || ')' from staff where school_id = p_school and user_id = auth.uid()),
    (select g.name || ' (forælder)' from guardians g join children c on c.id = g.child_id
      where g.user_id = auth.uid() and c.school_id = p_school limit 1),
    case when auth.uid() is null then 'System' else 'Ukendt bruger' end);
$$;

create or replace function public.audit(p_school uuid, p_action text, p_entity text, p_entity_id text, p_child uuid)
returns void language sql security definer set search_path = public as $$
  insert into audit_log(school_id, user_id, actor_name, action, entity, entity_id, child_id)
  values (p_school, auth.uid(), public.actor_name(p_school), p_action, p_entity, p_entity_id, p_child);
$$;
revoke all on function public.audit(uuid, text, text, text, uuid) from public, anon, authenticated;

-- Beskeder ----------------------------------------------------------------------
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  group_id uuid references public.groups(id) on delete cascade,   -- null = alle forældre på skolen
  author_id uuid references auth.users(id) on delete set null,
  author_name text not null,
  subject text not null check (char_length(subject) between 1 and 140),
  body text not null check (char_length(body) between 1 and 8000),
  remember_text text check (char_length(remember_text) <= 140),  -- "husk"-punkt, fx "Våddragt med tirsdag"
  remember_on date,
  receipt boolean not null default true,
  created_at timestamptz not null default now()
);
create index messages_school_at on public.messages(school_id, created_at desc);

create table public.message_reads (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

-- Svar er private mellem én forælder og skolen
create table public.message_replies (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  parent_user_id uuid not null references auth.users(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index replies_msg on public.message_replies(message_id, parent_user_id);

-- Kalender ----------------------------------------------------------------------
create table public.events (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  group_id uuid references public.groups(id) on delete cascade,   -- null = hele skolen
  title text not null check (char_length(title) between 1 and 140),
  starts_on date not null,
  ends_on date,
  start_time time,
  end_time time,
  location text check (char_length(location) <= 120),
  note text check (char_length(note) <= 1000),
  tag text check (char_length(tag) <= 30),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on)
);
create index events_school_day on public.events(school_id, starts_on);

-- Fravær ------------------------------------------------------------------------
create table public.absences (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references public.children(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  kind text not null check (kind in ('syg','fri','senere')),
  from_date date not null,
  to_date date not null,
  note text check (char_length(note) <= 300),   -- ingen diagnoser: appen beder om det
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (to_date >= from_date)
);
create index absences_school_day on public.absences(school_id, from_date);

-- Komme/gå (børnehus og SFO) ------------------------------------------------------
create table public.checkins (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references public.children(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  day date not null default (now() at time zone 'Europe/Copenhagen')::date,
  in_at timestamptz,
  out_at timestamptz,
  picked_up_by text check (char_length(picked_up_by) <= 80),
  updated_by uuid references auth.users(id) on delete set null,
  unique (child_id, day)
);

-- Billeder ----------------------------------------------------------------------
create table public.albums (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  group_id uuid references public.groups(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 100),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.photos (
  id uuid primary key default gen_random_uuid(),
  album_id uuid not null references public.albums(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  path text not null unique,          -- <school_id>/<album_id>/<uuid>.jpg i bucket "photos"
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.photo_children (
  photo_id uuid not null references public.photos(id) on delete cascade,
  child_id uuid not null references public.children(id) on delete cascade,
  primary key (photo_id, child_id)
);

-- Et billede vises for forældre i albummets gruppe, MEN hvis et barn uden samtykke er med,
-- ser kun det barns egne forældre (og personalet) billedet.
create or replace function public.can_view_photo(p_photo uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from photos p join albums a on a.id = p.album_id
    where p.id = p_photo
      and (public.is_staff(p.school_id)
           or (public.can_see_audience(a.school_id, a.group_id)
               and not exists (select 1 from photo_children pc join children c on c.id = pc.child_id
                               where pc.photo_id = p.id and not c.photo_consent
                                 and not public.is_guardian(c.id)))));
$$;

-- Dokumenter --------------------------------------------------------------------
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  group_id uuid references public.groups(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 140),
  path text,                 -- fil i bucket "documents" (<school_id>/<uuid>.pdf)
  url text check (url ~ '^https://'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (path is not null or url is not null)
);

-- Kalenderlink til Hverdag og andre kalendere (kun hash gemmes) ------------------
create table public.ical_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_used timestamptz,
  revoked_at timestamptz
);

-- ============================ ADGANGSREGLER ============================
alter table public.platform_admins enable row level security;
alter table public.schools enable row level security;
alter table public.groups enable row level security;
alter table public.staff enable row level security;
alter table public.staff_groups enable row level security;
alter table public.children enable row level security;
alter table public.child_groups enable row level security;
alter table public.child_details enable row level security;
alter table public.guardians enable row level security;
alter table public.invites enable row level security;
alter table public.audit_log enable row level security;
alter table public.messages enable row level security;
alter table public.message_reads enable row level security;
alter table public.message_replies enable row level security;
alter table public.events enable row level security;
alter table public.absences enable row level security;
alter table public.checkins enable row level security;
alter table public.albums enable row level security;
alter table public.photos enable row level security;
alter table public.photo_children enable row level security;
alter table public.documents enable row level security;
alter table public.ical_tokens enable row level security;

-- Anonyme brugere må intet i tabellerne.
revoke all on all tables in schema public from anon;

create policy pa_self on public.platform_admins for select using (user_id = auth.uid());

create policy sc_read on public.schools for select using (public.is_member(id) or public.is_platform_admin());
create policy sc_update on public.schools for update using (public.is_school_admin(id)) with check (public.is_school_admin(id));

create policy gr_read on public.groups for select using (public.is_member(school_id));
create policy gr_write on public.groups for all using (public.is_school_admin(school_id)) with check (public.is_school_admin(school_id));

create policy st_read on public.staff for select using (public.is_member(school_id));
create policy st_write on public.staff for all using (public.is_school_admin(school_id)) with check (public.is_school_admin(school_id));
create policy sg_read on public.staff_groups for select using (public.is_member(school_id));
create policy sg_write on public.staff_groups for all using (public.is_school_admin(school_id)) with check (public.is_school_admin(school_id));

create policy ch_read on public.children for select using (public.can_see_child(id));
create policy ch_admin on public.children for all using (public.is_school_admin(school_id)) with check (public.is_school_admin(school_id));
-- Forældre ændrer billedsamtykke via set_photo_consent(), ikke direkte.

create policy cg_read on public.child_groups for select using (public.can_see_child(child_id));
create policy cg_admin on public.child_groups for all
  using (public.is_school_admin(public.child_school(child_id)))
  with check (public.is_school_admin(public.child_school(child_id))
              and exists (select 1 from groups g where g.id = group_id and g.school_id = public.child_school(child_id)));

-- child_details: ingen direkte adgang. Kun child_card() og save_child_details().
revoke all on public.child_details from anon, authenticated;
revoke insert, update, delete on public.audit_log from anon, authenticated;
revoke insert, update, delete on public.message_reads, public.checkins from anon, authenticated;

create policy gu_read on public.guardians for select using (public.can_see_child(child_id));
create policy gu_self on public.guardians for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy gu_admin on public.guardians for delete using (public.is_school_admin(public.child_school(child_id)));

create policy in_admin on public.invites for select using (public.is_school_admin(school_id));
create policy in_delete on public.invites for delete using (public.is_school_admin(school_id));

create policy au_read on public.audit_log for select using (
  public.is_school_admin(school_id) or (child_id is not null and public.is_guardian(child_id)) or user_id = auth.uid());

create policy me_read on public.messages for select using (public.can_see_audience(school_id, group_id));
create policy me_insert on public.messages for insert with check (
  public.is_staff(school_id) and author_id = auth.uid()
  and (group_id is null or exists (select 1 from groups g where g.id = group_id and g.school_id = messages.school_id)));
create policy me_update on public.messages for update using (author_id = auth.uid() or public.is_school_admin(school_id))
  with check (author_id = auth.uid() or public.is_school_admin(school_id));
create policy me_delete on public.messages for delete using (author_id = auth.uid() or public.is_school_admin(school_id));

create policy mr_read on public.message_reads for select using (
  user_id = auth.uid() or public.is_staff((select school_id from messages m where m.id = message_id)));
-- Kvitteringer skrives via mark_read().

create policy rp_read on public.message_replies for select using (
  parent_user_id = auth.uid() or public.is_staff((select school_id from messages m where m.id = message_id)));
create policy rp_insert on public.message_replies for insert with check (
  author_id = auth.uid() and exists (select 1 from messages m where m.id = message_id and (
    (parent_user_id = auth.uid() and public.can_see_audience(m.school_id, m.group_id) and not public.is_staff(m.school_id))
    or public.is_staff(m.school_id))));

create policy ev_read on public.events for select using (public.can_see_audience(school_id, group_id));
create policy ev_write on public.events for all using (public.is_staff(school_id))
  with check (public.is_staff(school_id) and (group_id is null or exists (select 1 from groups g where g.id = group_id and g.school_id = events.school_id)));

create policy ab_read on public.absences for select using (public.is_guardian(child_id) or public.is_staff(school_id));
create policy ab_insert on public.absences for insert with check (
  school_id = public.child_school(child_id) and created_by = auth.uid()
  and (public.is_guardian(child_id) or public.is_staff(school_id)));
create policy ab_delete on public.absences for delete using (
  (created_by = auth.uid() and from_date >= (now() at time zone 'Europe/Copenhagen')::date) or public.is_school_admin(school_id));

create policy ci_read on public.checkins for select using (public.is_guardian(child_id) or public.is_staff(school_id));
-- Skrives via check_in()/check_out().

create policy al_read on public.albums for select using (public.can_see_audience(school_id, group_id));
create policy al_write on public.albums for all using (public.is_staff(school_id))
  with check (public.is_staff(school_id) and (group_id is null or exists (select 1 from groups g where g.id = group_id and g.school_id = albums.school_id)));
create policy ph_read on public.photos for select using (public.can_view_photo(id));
create policy ph_write on public.photos for all using (public.is_staff(school_id))
  with check (public.is_staff(school_id) and exists (select 1 from albums a where a.id = album_id and a.school_id = photos.school_id)
              and path like school_id::text || '/' || album_id::text || '/%');
create policy pc_read on public.photo_children for select using (
  public.is_staff((select school_id from photos p where p.id = photo_id)) or public.is_guardian(child_id));
create policy pc_write on public.photo_children for all
  using (public.is_staff((select school_id from photos p where p.id = photo_id)))
  with check (public.is_staff((select school_id from photos p where p.id = photo_id))
              and public.child_school(child_id) = (select school_id from photos p where p.id = photo_id));

create policy do_read on public.documents for select using (public.can_see_audience(school_id, group_id));
create policy do_write on public.documents for all using (public.is_school_admin(school_id))
  with check (public.is_school_admin(school_id));

create policy it_read on public.ical_tokens for select using (user_id = auth.uid());
create policy it_revoke on public.ical_tokens for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ============================ LOGNING (triggere) ============================
create or replace function public.trg_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record; v_school uuid; v_child uuid; v_action text;
begin
  r := case when tg_op = 'DELETE' then old else new end;
  v_action := case tg_op when 'INSERT' then 'oprettede' when 'UPDATE' then 'ændrede' else 'slettede' end;
  v_child := case when tg_table_name in ('children') then (to_jsonb(r)->>'id')::uuid
                  when to_jsonb(r) ? 'child_id' then (to_jsonb(r)->>'child_id')::uuid end;
  if v_child is not null and not exists (select 1 from children where id = v_child) then v_child := null; end if;
  v_school := coalesce((to_jsonb(r)->>'school_id')::uuid, public.child_school(v_child));
  -- Slettes hele skolen eller barnet (kaskade), er der intet at logge på.
  if v_school is null or not exists (select 1 from schools where id = v_school) then return r; end if;
  perform public.audit(v_school, v_action, tg_table_name,
    coalesce(to_jsonb(r)->>'id', to_jsonb(r)->>'user_id', v_child::text),
    v_child);
  return r;
end; $$;

create trigger audit_children after insert or update or delete on public.children for each row execute function public.trg_audit();
create trigger audit_child_groups after insert or delete on public.child_groups for each row execute function public.trg_audit();
create trigger audit_guardians after insert or update or delete on public.guardians for each row execute function public.trg_audit();
create trigger audit_absences after insert or delete on public.absences for each row execute function public.trg_audit();
create trigger audit_checkins after insert or update on public.checkins for each row execute function public.trg_audit();
create trigger audit_photo_children after insert or delete on public.photo_children for each row execute function public.trg_audit();
create trigger audit_staff after insert or update or delete on public.staff for each row execute function public.trg_audit();
create trigger audit_messages after insert or delete on public.messages for each row execute function public.trg_audit();

-- ============================ FUNKTIONER (RPC) ============================

-- Hvem er jeg? Skoler, roller og børn i ét kald.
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
                 'last_name', c.last_name, 'photo_consent', c.photo_consent,
                 'groups', coalesce((select jsonb_agg(cg.group_id) from child_groups cg where cg.child_id = c.id), '[]')) order by c.first_name)
               from guardians g join children c on c.id = g.child_id where g.user_id = auth.uid() and c.active), '[]'));
$$;

-- Barnets kort med følsomme oplysninger. Hvert opslag logges.
create or replace function public.child_card(p_child uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb; s uuid := public.child_school(p_child);
begin
  if not public.can_see_child(p_child) then raise exception 'forbidden'; end if;
  perform public.audit(s, 'så', 'child_details', p_child::text, p_child);
  select jsonb_build_object(
    'child', to_jsonb(c) - 'school_id',
    'details', coalesce((select to_jsonb(d) - 'child_id' - 'updated_by' from child_details d where d.child_id = c.id), '{}'),
    'guardians', coalesce((select jsonb_agg(jsonb_build_object('name', g.name, 'relation', g.relation, 'phone', g.phone)) from guardians g where g.child_id = c.id), '[]'),
    'groups', coalesce((select jsonb_agg(gr.name order by gr.sort) from child_groups cg join groups gr on gr.id = cg.group_id where cg.child_id = c.id), '[]'))
  into v from children c where c.id = p_child;
  return v;
end; $$;

create or replace function public.save_child_details(p_child uuid, p_allergies text, p_notes text, p_swim text, p_pickup jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare s uuid := public.child_school(p_child);
begin
  if not (public.is_guardian(p_child) or public.is_school_admin(s)) then raise exception 'forbidden'; end if;
  if jsonb_typeof(coalesce(p_pickup, '[]')) <> 'array' or jsonb_array_length(coalesce(p_pickup, '[]')) > 10 then raise exception 'bad_pickup'; end if;
  insert into child_details(child_id, allergies, notes, swim, pickup, updated_at, updated_by)
  values (p_child, nullif(btrim(p_allergies), ''), nullif(btrim(p_notes), ''), nullif(btrim(p_swim), ''), coalesce(p_pickup, '[]'), now(), auth.uid())
  on conflict (child_id) do update set allergies = excluded.allergies, notes = excluded.notes, swim = excluded.swim,
    pickup = excluded.pickup, updated_at = now(), updated_by = auth.uid();
  perform public.audit(s, 'ændrede', 'child_details', p_child::text, p_child);
end; $$;

create or replace function public.set_photo_consent(p_child uuid, p_consent boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_guardian(p_child) then raise exception 'forbidden'; end if;
  update children set photo_consent = p_consent where id = p_child;
  perform public.audit(public.child_school(p_child), case when p_consent then 'gav billedsamtykke' else 'trak billedsamtykke tilbage' end,
                       'photo_consent', p_child::text, p_child);
end; $$;

create or replace function public.mark_read(p_message uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from messages m where m.id = p_message and public.can_see_audience(m.school_id, m.group_id)) then
    raise exception 'forbidden'; end if;
  insert into message_reads(message_id, user_id) values (p_message, auth.uid()) on conflict do nothing;
end; $$;

-- Hvor mange familier har læst? Kun personale. Familie = forældre til mindst ét barn i målgruppen.
create or replace function public.message_stats(p_message uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m messages; v_total int; v_read int;
begin
  select * into m from messages where id = p_message;
  if m.id is null or not public.is_staff(m.school_id) then raise exception 'forbidden'; end if;
  with parents as (
    select distinct g.user_id from guardians g join children c on c.id = g.child_id
    where c.school_id = m.school_id and c.active
      and (m.group_id is null or exists (select 1 from child_groups cg where cg.child_id = c.id and cg.group_id = m.group_id)))
  select count(*), count(*) filter (where exists (select 1 from message_reads r where r.message_id = m.id and r.user_id = parents.user_id))
  into v_total, v_read from parents;
  return jsonb_build_object('parents', v_total, 'read', v_read,
    'unread_names', (select coalesce(jsonb_agg(distinct g.name), '[]') from guardians g join children c on c.id = g.child_id
       where c.school_id = m.school_id and c.active
         and (m.group_id is null or exists (select 1 from child_groups cg where cg.child_id = c.id and cg.group_id = m.group_id))
         and not exists (select 1 from message_reads r where r.message_id = m.id and r.user_id = g.user_id)));
end; $$;

-- Komme/gå
create or replace function public.check_in(p_child uuid, p_in boolean, p_picked_up_by text default null) returns void
language plpgsql security definer set search_path = public as $$
declare s uuid := public.child_school(p_child); d date := (now() at time zone 'Europe/Copenhagen')::date;
begin
  if not public.is_staff(s) then raise exception 'forbidden'; end if;
  insert into checkins(child_id, school_id, day, in_at, out_at, picked_up_by, updated_by)
  values (p_child, s, d, case when p_in then now() end, case when not p_in then now() end, case when not p_in then left(p_picked_up_by, 80) end, auth.uid())
  on conflict (child_id, day) do update set
    in_at = case when p_in then now() else checkins.in_at end,
    out_at = case when p_in then null else now() end,
    picked_up_by = case when p_in then null else left(p_picked_up_by, 80) end,
    updated_by = auth.uid();
end; $$;

-- Invitationer: skolens admin opretter, får engangskoden tilbage én gang.
create or replace function public.create_invite(p_school uuid, p_kind text, p_email text, p_name text,
  p_child uuid default null, p_relation text default null, p_staff_role text default null) returns text
language plpgsql security definer set search_path = public as $$
declare tok text := encode(gen_random_bytes(24), 'hex');
begin
  if not public.is_school_admin(p_school) then raise exception 'forbidden'; end if;
  if p_kind = 'staff' and p_staff_role = 'admin' and public.staff_role(p_school) <> 'admin' then raise exception 'forbidden'; end if;
  if p_child is not null and public.child_school(p_child) <> p_school then raise exception 'forbidden'; end if;
  insert into invites(school_id, kind, email, name, child_id, relation, staff_role, token_hash, created_by)
  values (p_school, p_kind, lower(btrim(p_email)), btrim(p_name), p_child, p_relation, p_staff_role,
          encode(digest(tok, 'sha256'), 'hex'), auth.uid());
  return tok;
end; $$;

-- Den inviterede logger ind og indløser koden. Mailen skal passe, så en lækket kode ikke kan bruges af andre.
create or replace function public.accept_invite(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare i invites;
begin
  if auth.uid() is null then raise exception 'not_logged_in'; end if;
  select * into i from invites where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex') for update;
  if i.id is null then raise exception 'invalid_invite'; end if;
  if i.accepted_at is not null then raise exception 'invite_used'; end if;
  if i.expires_at < now() then raise exception 'invite_expired'; end if;
  if lower(coalesce(auth.email(), '')) <> i.email then raise exception 'wrong_email'; end if;
  if i.kind = 'guardian' then
    insert into guardians(child_id, user_id, name, relation) values (i.child_id, auth.uid(), i.name, i.relation)
    on conflict (child_id, user_id) do nothing;
  else
    insert into staff(school_id, user_id, name, role) values (i.school_id, auth.uid(), i.name, i.staff_role)
    on conflict (school_id, user_id) do update set role = excluded.role, active = true;
  end if;
  update invites set accepted_at = now(), accepted_by = auth.uid() where id = i.id;
  return jsonb_build_object('school_id', i.school_id, 'kind', i.kind);
end; $$;

-- Platformen opretter en ny skole og dens første admin-invitation.
create or replace function public.create_school(p_name text, p_short text, p_slug text, p_admin_email text, p_admin_name text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare sid uuid; tok text := encode(gen_random_bytes(24), 'hex');
begin
  if not public.is_platform_admin() then raise exception 'forbidden'; end if;
  insert into schools(name, short_name, slug) values (btrim(p_name), btrim(p_short), lower(btrim(p_slug))) returning id into sid;
  insert into invites(school_id, kind, email, name, staff_role, token_hash, created_by)
  values (sid, 'staff', lower(btrim(p_admin_email)), btrim(p_admin_name), 'admin', encode(digest(tok, 'sha256'), 'hex'), auth.uid());
  return jsonb_build_object('school_id', sid, 'admin_token', tok);
end; $$;

-- Import af børn fra regneark: [{first_name,last_name,group}] → børn i grupper (grupper oprettes efter behov).
create or replace function public.import_children(p_school uuid, p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare r jsonb; cid uuid; gid uuid; n int := 0; gname text;
begin
  if not public.is_school_admin(p_school) then raise exception 'forbidden'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then raise exception 'bad_rows'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    if coalesce(btrim(r->>'first_name'), '') = '' then continue; end if;
    insert into children(school_id, first_name, last_name) values (p_school, btrim(r->>'first_name'), coalesce(btrim(r->>'last_name'), ''))
    returning id into cid;
    gname := nullif(btrim(r->>'group'), '');
    if gname is not null then
      select id into gid from groups where school_id = p_school and name = gname;
      if gid is null then
        insert into groups(school_id, kind, name) values (p_school,
          case when gname ~* 'klasse|^\d' then 'klasse' when gname ~* 'sfo' then 'sfo' else 'stue' end, gname) returning id into gid;
      end if;
      insert into child_groups(child_id, group_id) values (cid, gid) on conflict do nothing;
    end if;
    n := n + 1;
  end loop;
  return n;
end; $$;

-- Kalenderlink til Hverdag mv. Koden vises kun én gang; et nyt link lukker det gamle.
create or replace function public.new_ical_token() returns text
language plpgsql security definer set search_path = public as $$
declare tok text := encode(gen_random_bytes(24), 'hex');
begin
  if auth.uid() is null then raise exception 'not_logged_in'; end if;
  update ical_tokens set revoked_at = now() where user_id = auth.uid() and revoked_at is null;
  insert into ical_tokens(user_id, token_hash) values (auth.uid(), encode(digest(tok, 'sha256'), 'hex'));
  return tok;
end; $$;

-- Bruges af edge function "ical" (uden login). Returnerer kun aftaler for brugerens egne børns grupper,
-- med barnets fornavn. Højst 1 år frem og 30 dage tilbage.
create or replace function public.ical_feed(p_token text) returns table(id uuid, title text, starts_on date, ends_on date,
  start_time time, end_time time, location text, note text, child_names text, school_name text, updated_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  select t.user_id into uid from ical_tokens t
  where t.token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex') and t.revoked_at is null;
  if uid is null then return; end if;
  update ical_tokens set last_used = now() where token_hash = encode(digest(p_token, 'sha256'), 'hex');
  return query
    select e.id, e.title, e.starts_on, e.ends_on, e.start_time, e.end_time, e.location, e.note,
           string_agg(distinct c.first_name, ', ') as child_names, s.short_name, e.updated_at
    from events e
    join schools s on s.id = e.school_id
    join children c on c.school_id = e.school_id and c.active
    join guardians g on g.child_id = c.id and g.user_id = uid
    where (e.group_id is null or exists (select 1 from child_groups cg where cg.child_id = c.id and cg.group_id = e.group_id))
      and e.starts_on between current_date - 30 and current_date + 365
    group by e.id, s.short_name;
end; $$;
revoke all on function public.ical_feed(text) from public, authenticated;
grant execute on function public.ical_feed(text) to anon, service_role;

-- Indsigt (GDPR art. 15): alt om mig og mine børn som JSON.
create or replace function public.my_data() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'exported_at', now(),
    'guardian_of', coalesce((select jsonb_agg(to_jsonb(g)) from guardians g where g.user_id = auth.uid()), '[]'),
    'children', coalesce((select jsonb_agg(to_jsonb(c)) from children c where public.is_guardian(c.id)), '[]'),
    'child_details', coalesce((select jsonb_agg(to_jsonb(d)) from child_details d where public.is_guardian(d.child_id)), '[]'),
    'absences', coalesce((select jsonb_agg(to_jsonb(a)) from absences a where public.is_guardian(a.child_id)), '[]'),
    'checkins', coalesce((select jsonb_agg(to_jsonb(k)) from checkins k where public.is_guardian(k.child_id)), '[]'),
    'my_replies', coalesce((select jsonb_agg(to_jsonb(r)) from message_replies r where r.parent_user_id = auth.uid()), '[]'),
    'message_reads', coalesce((select jsonb_agg(to_jsonb(r)) from message_reads r where r.user_id = auth.uid()), '[]'),
    'access_log', coalesce((select jsonb_agg(to_jsonb(l) - 'user_id') from audit_log l where l.child_id is not null and public.is_guardian(l.child_id)), '[]'));
$$;

-- Oprydning hver nat (pg_cron): slet efter skolens frister og fjern data om børn, der er stoppet.
create or replace function public.purge_old() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from messages m using schools s where s.id = m.school_id and m.created_at < now() - make_interval(days => s.keep_messages_days);
  delete from photos p using schools s where s.id = p.school_id and p.created_at < now() - make_interval(days => s.keep_photos_days);
  delete from checkins where day < current_date - 400;
  delete from absences where to_date < current_date - 400;
  delete from audit_log where at < now() - interval '13 months';
  delete from invites where accepted_at is null and expires_at < now() - interval '30 days';
  delete from ical_tokens where revoked_at < now() - interval '30 days';
  -- Barn stoppet for mere end 90 dage siden: barnets data slettes (logrækker beholder intet barn-id).
  delete from children where not active and left_on < current_date - 90;
end; $$;
revoke all on function public.purge_old() from public, anon, authenticated;
-- select cron.schedule('skolestuen-purge', '23 3 * * *', 'select public.purge_old()');

-- Rettigheder på funktioner: kun loggede ind (ikke anonyme) må kalde RPC'erne.
do $$ declare f text; begin
  foreach f in array array['whoami()','child_card(uuid)','save_child_details(uuid,text,text,text,jsonb)','set_photo_consent(uuid,boolean)',
    'mark_read(uuid)','message_stats(uuid)','check_in(uuid,boolean,text)','create_invite(uuid,text,text,text,uuid,text,text)',
    'accept_invite(text)','create_school(text,text,text,text,text)','import_children(uuid,jsonb)','new_ical_token()','my_data()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ============================ FILER (Supabase Storage) ============================
insert into storage.buckets(id, name, public) values ('photos', 'photos', false), ('documents', 'documents', false), ('logos', 'logos', true)
on conflict (id) do nothing;

create policy photos_read on storage.objects for select to authenticated using (
  bucket_id = 'photos' and exists (select 1 from public.photos p where p.path = name and public.can_view_photo(p.id)));
create policy photos_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'photos' and public.is_staff(((storage.foldername(name))[1])::uuid));
create policy photos_delete on storage.objects for delete to authenticated using (
  bucket_id = 'photos' and public.is_staff(((storage.foldername(name))[1])::uuid));
create policy docs_read on storage.objects for select to authenticated using (
  bucket_id = 'documents' and exists (select 1 from public.documents d where d.path = name and public.can_see_audience(d.school_id, d.group_id)));
create policy docs_write on storage.objects for insert to authenticated with check (
  bucket_id = 'documents' and public.is_school_admin(((storage.foldername(name))[1])::uuid));
create policy logos_write on storage.objects for insert to authenticated with check (
  bucket_id = 'logos' and public.is_school_admin(((storage.foldername(name))[1])::uuid));
