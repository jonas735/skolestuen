-- Test af adgangsregler med to skoler. Kør i TEST-projektet (SQL Editor) efter migrationerne.
-- Opretter testdata i en transaktion og ruller alt tilbage til sidst. Slutter med "ALLE SKOLESTUEN-TEST BESTÅET".
begin;

create or replace function pg_temp.as_user(u uuid, mail text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(u::text, ''), true);
  perform set_config('request.jwt.claim.email', coalesce(mail, ''), true);
  perform set_config('role', case when u is null then 'anon' else 'authenticated' end, true);
end $$;
create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'TEST FEJLEDE: %', what; end if; end $$;
create or replace function pg_temp.fails(sql text, what text) returns void language plpgsql as $$
begin
  begin execute sql; exception when others then return; end;
  raise exception 'TEST FEJLEDE (skulle afvises): %', what;
end $$;

-- Brugere
insert into auth.users(id, email) values
 ('00000000-0000-0000-0000-0000000000a1','platform@test.dk'),
 ('00000000-0000-0000-0000-0000000000b1','leder@klit.test'),
 ('00000000-0000-0000-0000-0000000000b2','laerer@klit.test'),
 ('00000000-0000-0000-0000-0000000000c1','mor@klit.test'),
 ('00000000-0000-0000-0000-0000000000c2','far@anden.test'),
 ('00000000-0000-0000-0000-0000000000c3','nabo@klit.test'),
 ('00000000-0000-0000-0000-0000000000d1','leder@anden.test');
insert into public.platform_admins values ('00000000-0000-0000-0000-0000000000a1');

do $$
declare r jsonb; s1 uuid; s2 uuid; tok text; g3 uuid; gsp uuid; g_other uuid;
  ella uuid; bo uuid; nabobarn uuid; fremmed uuid; m_all uuid; m_3 uuid; m_sp uuid; m_ella uuid; e1 uuid; e2 uuid; al uuid; p1 uuid; p2 uuid; n int; j jsonb; e3 uuid; gs1 uuid; gs2 uuid; htok text; htok2 text;
begin
  -- Platformen opretter to skoler
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000a1','platform@test.dk');
  r := public.create_school('Klitmøller Friskole og Børnehus','Klitmøller','klitmoller','leder@klit.test','Andreas');
  s1 := (r->>'school_id')::uuid; tok := r->>'admin_token';
  -- Forkert mail kan ikke indløse lederens kode
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000c1','mor@klit.test');
  perform pg_temp.fails(format('select public.accept_invite(%L)', tok), 'invitation indløst med forkert mail');
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000b1','leder@klit.test');
  perform public.accept_invite(tok);
  perform pg_temp.fails(format('select public.accept_invite(%L)', tok), 'invitation brugt to gange');
  perform pg_temp.ok(public.is_school_admin(s1), 'leder er admin');

  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000a1','platform@test.dk');
  r := public.create_school('Anden Friskole','Anden','anden','leder@anden.test','Birgit');
  s2 := (r->>'school_id')::uuid;
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000d1','leder@anden.test');
  perform public.accept_invite(r->>'admin_token');
  n := public.import_children(s2, '[{"first_name":"Fremmed","last_name":"Barn","group":"2. klasse"}]');
  select id into fremmed from public.children where school_id = s2;
  select id into g_other from public.groups where school_id = s2;

  -- Leder i skole 1 importerer børn og inviterer
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000b1','leder@klit.test');
  n := public.import_children(s1, '[{"first_name":"Ella","last_name":"Test","group":"3. klasse"},{"first_name":"Bo","last_name":"Test","group":"Søpindsvin"},{"first_name":"Nabo","last_name":"Barn","group":"3. klasse"}]');
  perform pg_temp.ok(n = 3, 'import af 3 børn');
  select id into g3 from public.groups where school_id = s1 and name = '3. klasse';
  select id into gsp from public.groups where school_id = s1 and name = 'Søpindsvin';
  perform pg_temp.ok((select kind from public.groups where id = gsp) = 'stue', 'stue genkendt');
  insert into public.lessons(school_id, group_id, weekday, starts, ends, subject, bring) values (s1, g3, 1, '08:00', '08:45', 'Dansk', null), (s1, g3, 2, '08:00', '09:30', 'Idræt', 'Idrætstøj');
  perform pg_temp.fails(format('insert into public.lessons(school_id, group_id, weekday, starts, ends, subject) values (%L, %L, 1, ''08:00'', ''09:00'', ''X'')', s1, g_other), 'skema til gruppe på anden skole');
  select id into ella from public.children where first_name = 'Ella';
  select id into bo from public.children where first_name = 'Bo';
  select id into nabobarn from public.children where first_name = 'Nabo';
  perform pg_temp.ok((select count(*) from public.children) = 3, 'leder ser kun egne skoles børn');
  perform pg_temp.fails(format('select public.import_children(%L, %L)', s2, '[{"first_name":"X"}]'), 'import til anden skole');
  perform pg_temp.fails(format('select public.create_invite(%L,''guardian'',''x@y.dk'',''X'',%L)', s1, fremmed), 'invitation til barn på anden skole');

  tok := public.create_invite(s1, 'guardian', 'mor@klit.test', 'Mor Test', ella, 'Mor');
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000c1','mor@klit.test');
  perform public.accept_invite(tok);
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000b1','leder@klit.test');
  tok := public.create_invite(s1, 'guardian', 'mor@klit.test', 'Mor Test', bo, 'Mor');
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000c1','mor@klit.test');
  perform public.accept_invite(tok);
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000b1','leder@klit.test');
  tok := public.create_invite(s1, 'guardian', 'nabo@klit.test', 'Nabo Forælder', nabobarn, 'Far');
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000c3','nabo@klit.test');
  perform public.accept_invite(tok);
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000b1','leder@klit.test');
  tok := public.create_invite(s1, 'staff', 'laerer@klit.test', 'Mette', null, null, 'laerer');
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000b2','laerer@klit.test');
  perform public.accept_invite(tok);
  -- Lærer kan ikke gøre sig selv til admin
  execute format('update public.staff set role = ''admin'' where school_id = %L and user_id = auth.uid()', s1);
  perform pg_temp.ok((select role from public.staff where user_id = auth.uid()) = 'laerer', 'lærer stadig lærer');

  -- Beskeder: lærer sender til alle, til 3. klasse og til Søpindsvin
  insert into public.messages(school_id, group_id, author_id, author_name, subject, body, remember_text)
    values (s1, null, auth.uid(), 'Mette', 'Juleafslutning', 'Kl. 10 i kirken', 'Fri kl. 12') returning id into m_all;
  insert into public.messages(school_id, group_id, author_id, author_name, subject, body)
    values (s1, g3, auth.uid(), 'Mette', 'Haw', 'Våddragt') returning id into m_3;
  insert into public.messages(school_id, group_id, author_id, author_name, subject, body)
    values (s1, gsp, auth.uid(), 'Mette', 'Tur', 'Madpakke') returning id into m_sp;
  insert into public.messages(school_id, child_id, author_id, author_name, subject, body, sensitive, remember_text, remember_on)
    values (s1, ella, auth.uid(), 'Mette', 'Om Ella', 'Personligt', true, 'HEMMELIG HUSK', current_date + 1) returning id into m_ella;
  perform pg_temp.fails(format('insert into public.messages(school_id, child_id, author_id, author_name, subject, body) values (%L, %L, auth.uid(), ''X'', ''X'', ''X'')', s1, fremmed), 'besked til barn på anden skole');
  perform pg_temp.fails(format('insert into public.messages(school_id, author_id, author_name, subject, body) values (%L, auth.uid(), ''X'', ''X'', ''X'')', s2), 'lærer skriver til anden skole');
  perform pg_temp.fails(format('insert into public.messages(school_id, group_id, author_id, author_name, subject, body) values (%L, %L, auth.uid(), ''X'', ''X'', ''X'')', s1, g_other), 'besked til gruppe på anden skole');
  insert into public.events(school_id, group_id, title, starts_on) values (s1, gsp, 'Kolonihavehus', current_date + 5) returning id into e1;
  insert into public.events(school_id, group_id, title, starts_on) values (s1, g3, 'Haw i vandet', current_date + 7);
  insert into public.events(school_id, group_id, title, starts_on, rsvp) values (s1, g3, 'Juleklip med forældre', current_date + 3, true) returning id into e2;
  perform pg_temp.fails(format('insert into public.lessons(school_id, group_id, weekday, starts, ends, subject) values (%L, %L, 3, ''08:00'', ''09:00'', ''X'')', s1, g3), 'lærer uden klassen retter skema');
  insert into public.albums(school_id, group_id, title) values (s1, g3, 'Juleklip') returning id into al;
  insert into public.photos(album_id, school_id, path) values (al, s1, s1 || '/' || al || '/a.jpg') returning id into p1;
  insert into public.photos(album_id, school_id, path) values (al, s1, s1 || '/' || al || '/b.jpg') returning id into p2;
  insert into public.photo_children values (p1, ella), (p2, ella), (p2, nabobarn);
  perform pg_temp.fails(format('insert into public.photos(album_id, school_id, path) values (%L, %L, ''forkert/sti.jpg'')', al, s1), 'billedsti uden skole-mappe');
  -- Lejrtur: samtykke, vedhæftet link, album og grupper fra Excel
  insert into public.events(school_id, group_id, title, starts_on, rsvp, packing, consent_text)
    values (s1, g3, 'Lejrtur', current_date + 20, true, E'Sovepose\nGummistøvler', 'Mit barn må bade under opsyn') returning id into e3;
  insert into public.documents(school_id, group_id, title, url, event_id) values (s1, g3, 'Pakkeliste (Drive)', 'https://docs.google.com/document/d/x', e3);
  perform pg_temp.fails(format('insert into public.documents(school_id, group_id, title, url) values (%L, %L, ''X'', ''https://x.dk'')', s1, g3), 'lærer lægger skoledokument op uden aftale');
  perform pg_temp.fails(format('insert into public.documents(school_id, group_id, title, url, event_id) values (%L, null, ''X'', ''https://x.dk'', %L)', s1, e3), 'vedhæftning med anden målgruppe end aftalen');
  perform pg_temp.fails(format('insert into public.documents(school_id, group_id, title, url, event_id) values (%L, %L, ''X'', ''http://x.dk'', %L)', s1, g3, e3), 'link uden https');
  perform pg_temp.fails(format('insert into public.documents(school_id, group_id, title, path, event_id) values (%L, %L, ''X'', %L, %L)', s1, g3, s1 || '/hemmelig.pdf', e3), 'vedhæftning peger på skolens andre filer');
  insert into public.documents(school_id, group_id, title, path, event_id) values (s1, g3, 'Program (PDF)', s1 || '/aftaler/program.pdf', e3);
  insert into public.albums(school_id, group_id, title, event_id) values (s1, g3, 'Lejrtur', e3);
  gs1 := public.save_group_set(s1, 'Værelser', e3, false, jsonb_build_array(jsonb_build_object('child_id', ella, 'label', 'Værelse 1'), jsonb_build_object('child_id', nabobarn, 'label', 'Værelse 2')));
  gs2 := public.save_group_set(s1, 'Bålhold', e3, true, jsonb_build_array(jsonb_build_object('child_id', ella, 'label', 'Hold A'), jsonb_build_object('child_id', nabobarn, 'label', 'Hold A')));
  perform pg_temp.fails(format('select public.save_group_set(%L, ''X'', null, false, %L)', s1, jsonb_build_array(jsonb_build_object('child_id', fremmed, 'label', 'A'))), 'gruppe med barn fra anden skole');
  perform pg_temp.fails(format('select public.save_group_set(%L, ''X'', null, false, ''[]'')', s1), 'tom gruppeopdeling');
  perform public.check_in(bo, true);
  perform pg_temp.ok((select in_at is not null from public.checkins where child_id = bo), 'krydset ind');
  perform public.check_in(bo, false, 'Mormor');
  perform pg_temp.ok((select picked_up_by from public.checkins where child_id = bo) = 'Mormor', 'krydset ud');

  -- Mor ser sine to børn, og kun beskeder til dem
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000c1','mor@klit.test');
  perform pg_temp.ok((select count(*) from public.children) = 2, 'mor ser 2 børn, ikke nabobarnet');
  perform pg_temp.ok((select count(*) from public.messages) = 4, 'mor ser 4 beskeder (inkl. besked om Ella)');
  perform public.mark_read(m_ella);
  perform pg_temp.ok((select count(*) from public.events) = 4, 'mor ser 4 aftaler');
  perform public.respond_event(e2, ella, 'ja', 'Far kommer også');
  perform public.respond_event(e2, ella, 'maaske');
  perform pg_temp.ok((select answer from public.event_responses where child_id = ella) = 'maaske', 'svar kan ændres');
  perform pg_temp.fails(format('select public.respond_event(%L, %L, ''ja'')', e2, nabobarn), 'svar for fremmed barn');
  perform pg_temp.fails(format('select public.respond_event(%L, %L, ''ja'')', e2, bo), 'svar for barn uden for gruppen');
  perform pg_temp.fails(format('select public.respond_event(%L, %L, ''ja'')', e1, bo), 'svar på aftale uden tilmelding');
  perform pg_temp.fails(format('select public.event_summary(%L)', e2), 'forælder ser tilmeldingsoversigt');
  perform pg_temp.fails(format('insert into public.event_responses(event_id, child_id, answer) values (%L, %L, ''ja'')', e2, nabobarn), 'direkte svar i tabellen');
  perform pg_temp.ok((select count(*) from public.lessons) = 2, 'mor ser Ellas skema');
  perform pg_temp.fails(format('select public.respond_event(%L, %L, ''ja'')', e3, ella), 'tilmelding til tur uden samtykkesvar');
  perform public.respond_event(e3, ella, 'ja', null, false);
  perform pg_temp.ok((select consent from public.event_responses where event_id = e3) is false, 'samtykke gemt');
  perform pg_temp.ok(exists (select 1 from public.audit_log where entity = 'event_responses' and child_id = ella), 'tilmelding logget');
  perform pg_temp.ok((select count(*) from public.documents where event_id = e3) = 2, 'mor ser turens link og PDF');
  perform pg_temp.ok((select count(*) from public.group_set_members where set_id = gs1) = 1, 'mor ser kun Ellas værelse');
  perform pg_temp.ok((select label from public.group_set_members where set_id = gs1) = 'Værelse 1', 'Ella er på værelse 1');
  perform pg_temp.ok((select count(*) from public.group_set_members where set_id = gs2) = 2, 'mor ser de andre på Ellas hold, når skolen tillader det');
  perform pg_temp.ok((select count(*) from public.group_sets) = 2, 'mor ser to gruppeopdelinger');
  j := public.group_sets_for(s1);
  perform pg_temp.ok(jsonb_array_length(j) = 2 and jsonb_array_length(j->0->'group_set_members') = 1 and j->1->'group_set_members' @> '[{"first_name":"Nabo"}]', 'mor ser navne kun, hvor skolen tillader det');
  perform pg_temp.fails(format('insert into public.group_set_members values (%L, %L, ''Værelse 1'')', gs1, nabobarn), 'forælder flytter barn i gruppe');
  perform pg_temp.fails(format('select public.save_group_set(%L, ''X'', null, false, %L)', s1, jsonb_build_array(jsonb_build_object('child_id', ella, 'label', 'A'))), 'forælder laver grupper');
  -- Forbind til Hverdag
  htok := public.new_hverdag_link(s1);
  perform pg_temp.ok(length(htok) = 48, 'hverdag-kode laves');
  perform pg_temp.ok((select count(*) from public.hverdag_links) = 1, 'mor ser sin forbindelse');
  perform pg_temp.fails(format('select public.new_hverdag_link(%L)', s2), 'forbind til skole uden eget barn');
  perform pg_temp.fails('insert into public.hverdag_links(user_id, school_id, token_hash) values (auth.uid(), ''' || s1 || ''', ''x'')', 'direkte indsæt af forbindelse');
  perform public.set_child_color(ella, 'lavendel');
  perform pg_temp.fails(format('select public.set_child_color(%L, ''safran'')', nabobarn), 'farve på fremmed barn');
  perform pg_temp.ok((select count(*) from public.checkins) = 1, 'mor ser Bos komme/gå');
  perform pg_temp.fails(format('select public.check_in(%L, true)', bo), 'forælder krydser selv ind');
  perform pg_temp.fails(format('insert into public.messages(school_id, author_id, author_name, subject, body) values (%L, auth.uid(), ''X'', ''X'', ''X'')', s1), 'forælder sender til alle');
  perform public.mark_read(m_all);
  perform pg_temp.fails(format('select public.message_stats(%L)', m_all), 'forælder ser læsestatistik');
  -- Sygemelding: eget barn ja, nabobarn nej
  insert into public.absences(child_id, school_id, kind, from_date, to_date, created_by) values (ella, s1, 'syg', current_date, current_date, auth.uid());
  perform pg_temp.fails(format('insert into public.absences(child_id, school_id, kind, from_date, to_date, created_by) values (%L, %L, ''syg'', current_date, current_date, auth.uid())', nabobarn, s1), 'sygemeld fremmed barn');
  -- Følsomme oplysninger kun via child_card, og det logges
  perform pg_temp.fails('select * from public.child_details', 'direkte læsning af child_details');
  perform public.save_child_details(ella, 'Nødder', null, '200 m', '[{"name":"Mormor","relation":"Mormor"}]');
  j := public.child_card(ella);
  perform pg_temp.ok(j->'details'->>'allergies' = 'Nødder', 'child_card viser allergi');
  perform pg_temp.fails(format('select public.child_card(%L)', nabobarn), 'child_card for fremmed barn');
  -- Svar er private
  insert into public.message_replies(message_id, parent_user_id, author_id, author_name, body) values (m_3, auth.uid(), auth.uid(), 'Mor', 'Tak!');
  perform pg_temp.fails(format('insert into public.message_replies(message_id, parent_user_id, author_id, author_name, body) values (%L, ''00000000-0000-0000-0000-0000000000c3'', auth.uid(), ''Mor'', ''X'')', m_3), 'svar i en andens tråd');
  -- Mor ser billede a, og billede b fordi nabobarnet har... nej: nabobarnet har ikke samtykke, så b er skjult
  perform pg_temp.ok((select count(*) from public.photos) = 1, 'billede med barn uden samtykke er skjult for andre forældre');
  perform pg_temp.ok(not exists (select 1 from public.schools where id = s2), 'mor ser ikke anden skole');
  perform pg_temp.ok((select count(*) from public.audit_log where child_id = ella) >= 2, 'mor ser log om Ella');
  perform pg_temp.ok(not exists (select 1 from public.audit_log where child_id = nabobarn), 'mor ser ikke log om nabobarn');
  perform pg_temp.fails(format('insert into public.audit_log(school_id, action, entity) values (%L, ''x'', ''x'')', s1), 'skriv direkte i loggen');
  update public.children set photo_consent = true;
  perform pg_temp.ok(not exists (select 1 from public.children where photo_consent), 'forælder kan ikke rette barn direkte');
  perform public.set_photo_consent(ella, true);
  perform pg_temp.ok((select photo_consent from public.children where id = ella), 'samtykke givet via funktion');
  perform pg_temp.fails(format('select public.set_photo_consent(%L, true)', nabobarn), 'samtykke for fremmed barn');
  perform pg_temp.ok((select count(*) from public.staff) = 2, 'mor ser personalets navne');
  perform pg_temp.ok((select count(*) from public.invites) = 0, 'mor ser ikke invitationer');

  j := public.whoami();
  perform pg_temp.ok(jsonb_array_length(j->'children') = 2, 'whoami viser mors 2 børn');
  tok := public.new_ical_token();
  perform pg_temp.as_user(null, null);
  perform pg_temp.ok((select count(*) from public.ical_feed(tok)) = 4, 'kalenderlink giver 4 aftaler');
  perform pg_temp.ok((select count(*) from public.ical_feed('forkert')) = 0, 'forkert kalenderlink giver intet');
  perform pg_temp.fails('select count(*) from public.messages', 'anonym læser beskeder');
  perform pg_temp.fails('select public.whoami()', 'anonym kalder whoami');
  j := public.hverdag_feed(htok);
  perform pg_temp.ok(jsonb_array_length(j->'children') = 2, 'hverdag-feed: mors 2 børn');
  perform pg_temp.ok(not (j::text like '%Nabo%'), 'hverdag-feed: intet om nabobarnet');
  perform pg_temp.ok(jsonb_array_length(j->'lessons') = 2, 'hverdag-feed: Ellas skema');
  perform pg_temp.ok(jsonb_array_length(j->'events') = 4, 'hverdag-feed: 4 aftaler');
  perform pg_temp.ok((select count(*) from jsonb_array_elements(j->'huske') x where x->>'text' = 'Fri kl. 12') = 1, 'hverdag-feed: husk fra besked');
  perform pg_temp.ok(not (j::text like '%Personligt%') and not (j::text like '%Om Ella%') and not (j::text like '%HEMMELIG%'), 'hverdag-feed: ingen beskedtekster eller følsomme emner');
  perform pg_temp.ok((j->>'unread')::int >= 1, 'hverdag-feed: antal ulæste');
  perform pg_temp.ok((select x->'groups'->0->>'label' from jsonb_array_elements(j->'events') x where x->>'id' = e3::text) = 'Værelse 1', 'hverdag-feed: Ellas værelse på turen');
  perform pg_temp.ok(public.hverdag_feed('forkert') is null, 'hverdag-feed: forkert kode giver intet');
  perform pg_temp.fails('select count(*) from public.hverdag_links', 'anonym læser forbindelser');
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000c1','mor@klit.test');
  htok2 := public.new_hverdag_link(s1);
  perform pg_temp.as_user(null, null);
  perform pg_temp.ok(public.hverdag_feed(htok) is null, 'gammel hverdag-kode lukkes ved ny');
  perform pg_temp.ok(public.hverdag_feed(htok2) is not null, 'ny hverdag-kode virker');
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000c1','mor@klit.test');
  perform public.revoke_hverdag_link(s1);
  perform pg_temp.as_user(null, null);
  perform pg_temp.ok(public.hverdag_feed(htok2) is null, 'afbrudt forbindelse giver intet');

  -- Nabo-forælder: kun 3. klasse og alle, ikke Søpindsvin. Ser begge billeder (eget barn uden samtykke)
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000c3','nabo@klit.test');
  perform pg_temp.ok((select count(*) from public.messages) = 2, 'nabo ser 2 beskeder');
  perform pg_temp.ok(not exists (select 1 from public.messages where id = m_sp), 'nabo ser ikke stuens besked');
  perform pg_temp.ok(not exists (select 1 from public.messages where id = m_ella), 'nabo ser ikke besked om Ella');
  perform pg_temp.fails(format('select public.mark_read(%L)', m_ella), 'nabo markerer besked om Ella læst');
  perform pg_temp.ok((select count(*) from public.photos) = 2, 'nabo ser billede med eget barn');
  perform pg_temp.ok((select count(*) from public.message_replies) = 0, 'nabo ser ikke mors svar');
  perform pg_temp.ok((select count(*) from public.absences) = 0, 'nabo ser ikke Ellas fravær');
  perform pg_temp.ok((select count(*) from public.guardians) = 1, 'nabo ser kun egne forældre-rækker');
  perform pg_temp.ok((select count(*) from public.lessons) = 2, 'nabo ser 3. klasses skema');
  perform pg_temp.ok((select count(*) from public.event_responses) = 0, 'nabo ser ikke mors svar');
  perform pg_temp.ok((select label from public.group_set_members where set_id = gs1) = 'Værelse 2' and (select count(*) from public.group_set_members where set_id = gs1) = 1, 'nabo ser kun eget værelse');

  -- Far på anden skole ser intet fra skole 1
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000c2','far@anden.test');
  perform pg_temp.ok((select count(*) from public.children) = 0, 'fremmed ser ingen børn');
  perform pg_temp.ok((select count(*) from public.messages) = 0, 'fremmed ser ingen beskeder');
  perform pg_temp.ok((select count(*) from public.schools) = 0, 'fremmed ser ingen skoler');
  perform pg_temp.ok((select count(*) from public.lessons) = 0, 'fremmed ser intet skema');
  perform pg_temp.fails(format('select public.mark_read(%L)', m_all), 'fremmed markerer læst');

  -- Leder i anden skole ser intet fra skole 1
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000d1','leder@anden.test');
  perform pg_temp.ok((select count(*) from public.children) = 1, 'anden leder ser kun eget barn');
  perform pg_temp.ok((select count(*) from public.audit_log where school_id = s1) = 0, 'anden leder ser ikke skole 1s log');
  perform pg_temp.fails(format('select public.child_card(%L)', ella), 'anden leder åbner Ellas kort');
  perform pg_temp.fails(format('select public.check_in(%L, true)', bo), 'anden leder krydser Bo ind');
  perform pg_temp.fails(format('select public.event_summary(%L)', e2), 'anden leder ser tilmeldinger');
  perform pg_temp.ok((select count(*) from public.group_sets) = 0, 'anden leder ser ingen grupper fra skole 1');
  perform pg_temp.ok((select count(*) from public.hverdag_links) = 0, 'anden leder ser ingen hverdag-forbindelser');
  perform pg_temp.ok(jsonb_array_length(public.group_sets_for(s1)) = 0, 'anden leder får ingen grupper via funktionen');
  perform pg_temp.fails(format('select public.save_group_set(%L, ''X'', null, false, %L)', s1, jsonb_build_array(jsonb_build_object('child_id', ella, 'label', 'A'))), 'anden leder laver grupper på skole 1');
  perform pg_temp.ok((select count(*) from public.documents where school_id = s1) = 0, 'anden leder ser ikke skole 1s links');

  -- Lærer ser læsestatistik og svar
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000b2','laerer@klit.test');
  j := public.message_stats(m_all);
  perform pg_temp.ok((j->>'parents')::int = 2 and (j->>'read')::int = 1, 'læst af 1 af 2 familier');
  j := public.message_stats(m_ella);
  perform pg_temp.ok((j->>'parents')::int = 1 and (j->>'read')::int = 1, 'besked om Ella: 1 af 1 læst');
  perform pg_temp.ok((select count(*) from public.message_replies) = 1, 'lærer ser svar');
  perform pg_temp.ok((select count(*) from public.photos) = 2, 'lærer ser alle billeder');
  perform pg_temp.ok((select count(*) from public.invites) = 0, 'lærer ser ikke invitationer');
  j := public.event_summary(e2);
  perform pg_temp.ok((j->>'maaske')::int = 1 and (j->>'mangler')::int = 1 and j->'mangler_navne'->>0 = 'Nabo', 'tilmelding: 1 måske, 1 mangler (Nabo)');
  j := public.event_summary(e3);
  perform pg_temp.ok((j->>'ja')::int = 1 and j->'uden_samtykke'->>0 = 'Ella', 'tur: Ella tilmeldt uden badesamtykke');
end $$;
rollback;
-- Nåede vi hertil, gik alt godt (rollback sker kun, hvis ingen fejl).
select 'ALLE SKOLESTUEN-TEST BESTÅET' as resultat;
