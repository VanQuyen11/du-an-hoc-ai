begin;

insert into auth.users(id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'rls-a@example.invalid', '{"display_name":"A","role":"admin"}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'rls-b@example.invalid', '{"display_name":"B"}'),
  ('cccccccc-0000-0000-0000-000000000003', 'rls-admin@example.invalid', '{}');

do $$
begin
  if (select role from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001') <> 'student' then
    raise exception 'Metadata must not assign the admin role';
  end if;
end;
$$;

update public.profiles set role = 'admin' where id = 'cccccccc-0000-0000-0000-000000000003';
insert into public.courses(id, slug, title) values ('11111111-0000-0000-0000-000000000001', 'rls-course', 'RLS course');
insert into public.modules(id, course_id, slug, title) values
  ('22222222-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000001', 'rls-module', 'RLS module');
insert into public.lessons(id, module_id, slug, title) values
  ('33333333-0000-0000-0000-000000000003', '22222222-0000-0000-0000-000000000002', 'rls-lesson', 'RLS lesson');
insert into public.documents(id, title, storage_path, sha256, mime_type, size_bytes, page_count, shareable) values
  ('44444444-0000-0000-0000-000000000004', 'RLS private document', 'rls-private.pdf', repeat('1', 64), 'application/pdf', 1, 2, false),
  ('44444444-0000-0000-0000-000000000009', 'RLS shareable document', 'rls-shareable.pdf', repeat('9', 64), 'application/pdf', 1, 2, true);
insert into public.lesson_sources values
  ('33333333-0000-0000-0000-000000000003', '44444444-0000-0000-0000-000000000004', 1, 2);
insert into public.videos(id, youtube_id, title) values
  ('55555555-0000-0000-0000-000000000005', 'rlstest0001', 'RLS video');
insert into public.lesson_videos(lesson_id, video_id, role) values
  ('33333333-0000-0000-0000-000000000003', '55555555-0000-0000-0000-000000000005', 'primary');
insert into storage.objects(bucket_id, name) values
  ('documents', 'rls-private.pdf'),
  ('documents', 'rls-shareable.pdf');
insert into public.learning_progress(user_id, lesson_id, status) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '33333333-0000-0000-0000-000000000003', 'in_progress'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '33333333-0000-0000-0000-000000000003', 'completed');
insert into public.invitations(id, code_hash, created_by, expires_at) values
  ('66666666-0000-0000-0000-000000000006', repeat('2', 64), 'cccccccc-0000-0000-0000-000000000003', now() + interval '1 day'),
  ('66666666-0000-0000-0000-000000000007', repeat('3', 64), 'cccccccc-0000-0000-0000-000000000003', now() - interval '1 day'),
  ('66666666-0000-0000-0000-000000000008', repeat('4', 64), 'cccccccc-0000-0000-0000-000000000003', now() + interval '1 day');
update public.invitations set revoked_at = now() where code_hash = repeat('4', 64);

do $$
begin
  if (select public from storage.buckets where id = 'documents') then
    raise exception 'Documents bucket is public';
  end if;
  begin
    insert into public.lesson_sources values
      ('33333333-0000-0000-0000-000000000003', '44444444-0000-0000-0000-000000000004', 2, 3);
    raise exception 'Out-of-bounds citation accepted';
  exception when check_violation then null;
  end;
  begin
    update public.documents set page_count = 1 where id = '44444444-0000-0000-0000-000000000004';
    raise exception 'Document update invalidated citations';
  exception when check_violation then null;
  end;
end;
$$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);

do $$
declare changed integer;
begin
  if exists (select 1 from public.learning_progress where user_id = 'bbbbbbbb-0000-0000-0000-000000000002') then
    raise exception 'Student A read student B progress';
  end if;
  update public.learning_progress set status = 'not_started' where user_id = 'bbbbbbbb-0000-0000-0000-000000000002';
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Student A updated student B progress'; end if;
  update public.learning_progress set status = 'completed' where user_id = auth.uid();
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Owner progress update failed'; end if;
  begin
    insert into public.learning_progress(user_id, lesson_id) values ('cccccccc-0000-0000-0000-000000000003', '33333333-0000-0000-0000-000000000003');
    raise exception 'Student wrote another user progress';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.profiles set role = 'admin' where id = auth.uid();
    raise exception 'Student escalated their role';
  exception when insufficient_privilege then null;
  end;
  update public.profiles set display_name = 'Allowed' where id = auth.uid();
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Owner name update failed'; end if;
  if exists (select 1 from public.invitations) then raise exception 'Student read invitation hashes'; end if;
  if exists (select 1 from storage.objects where bucket_id = 'documents' and name = 'rls-private.pdf') then
    raise exception 'Student read a document that is not shareable';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'documents' and name = 'rls-shareable.pdf') then
    raise exception 'Student cannot read a shareable document';
  end if;
  begin
    insert into storage.objects(bucket_id, name) values ('documents', 'forbidden.pdf');
    raise exception 'Student uploaded private document';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.courses(slug, title) values ('forbidden', 'Forbidden');
    raise exception 'Student inserted course content';
  exception when insufficient_privilege then null;
  end;
end;
$$;

do $$
declare target text; changed integer; visible integer;
begin
  foreach target in array array['courses', 'modules', 'lessons', 'documents', 'lesson_sources', 'videos', 'lesson_videos'] loop
    execute format('select count(*) from public.%I', target) into visible;
    if visible < 1 then raise exception 'Student cannot read content: %', target; end if;
    execute format('delete from public.%I', target);
    get diagnostics changed = row_count;
    if changed <> 0 then raise exception 'Student deleted content: %', target; end if;
  end loop;
  update public.courses set title = 'Forbidden';
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Student updated course content'; end if;
  begin
    perform public.claim_invitation(repeat('2', 64));
    raise exception 'Student called service-only claim function';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;
grant update(role) on public.profiles to authenticated;
set local role authenticated;
do $$
begin
  begin
    update public.profiles set role = 'admin' where id = auth.uid();
    raise exception 'Role trigger failed when broader column grant exists';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare target text; visible integer;
begin
  foreach target in array array['profiles', 'courses', 'modules', 'lessons', 'documents', 'lesson_sources', 'videos', 'lesson_videos', 'learning_progress', 'invitations'] loop
    begin
      execute format('select count(*) from public.%I', target) into visible;
      if visible <> 0 then raise exception 'Anonymous read private table: %', target; end if;
    exception when insufficient_privilege then null;
    end;
  end loop;
  if exists (select 1 from storage.objects where bucket_id = 'documents' and name in ('rls-private.pdf', 'rls-shareable.pdf')) then
    raise exception 'Anonymous read private storage';
  end if;
end;
$$;

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","role":"authenticated"}', true);
do $$
declare changed integer;
begin
  update public.courses set title = 'Admin allowed';
  get diagnostics changed = row_count;
  if changed < 1 then raise exception 'Admin content update failed'; end if;
  if not exists (select 1 from public.invitations) then raise exception 'Admin invitation read failed'; end if;
  if exists (select 1 from public.learning_progress) then raise exception 'Admin read private student progress'; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'documents' and name = 'rls-private.pdf') then
    raise exception 'Admin cannot read a document that is not shareable';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'documents' and name = 'rls-shareable.pdf') then
    raise exception 'Admin cannot read a shareable document';
  end if;
  insert into storage.objects(bucket_id, name) values ('documents', 'rls-admin.pdf');
end;
$$;

reset role;
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
do $$
declare claim record; claimed_count integer;
begin
  select * into claim from public.claim_invitation(repeat('2', 64));
  if claim.invitation_id is null then raise exception 'Valid invitation claim failed'; end if;
  select count(*) into claimed_count from public.claim_invitation(repeat('2', 64));
  if claimed_count <> 0 then raise exception 'Invitation claimed twice'; end if;
  if not public.finish_invitation(claim.invitation_id, claim.claimed_at, 'aaaaaaaa-0000-0000-0000-000000000001') then
    raise exception 'Invitation finish failed';
  end if;
  if public.release_invitation(claim.invitation_id, claim.claimed_at) then raise exception 'Used invitation released'; end if;
  select count(*) into claimed_count from public.claim_invitation(repeat('2', 64));
  if claimed_count <> 0 then raise exception 'Consumed invitation accepted'; end if;
  select count(*) into claimed_count from public.claim_invitation(repeat('3', 64));
  if claimed_count <> 0 then raise exception 'Expired invitation accepted'; end if;
  select count(*) into claimed_count from public.claim_invitation(repeat('4', 64));
  if claimed_count <> 0 then raise exception 'Revoked invitation accepted'; end if;
  select count(*) into claimed_count from public.claim_invitation(repeat('5', 64));
  if claimed_count <> 0 then raise exception 'Unknown invitation accepted'; end if;
end;
$$;

reset role;
\ir round2.sql
rollback;
