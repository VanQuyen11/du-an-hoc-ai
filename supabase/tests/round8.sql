begin;

insert into auth.users(id, email, raw_user_meta_data) values
  ('e8000000-0000-4000-8000-000000000001', 'round8-student1@example.invalid', '{}'),
  ('e8000000-0000-4000-8000-000000000002', 'round8-student2@example.invalid', '{}'),
  ('e8000000-0000-4000-8000-000000000003', 'round8-admin@example.invalid', '{}'),
  ('e8000000-0000-4000-8000-000000000004', 'round8-locked@example.invalid', '{}');
update public.profiles set role = 'admin' where id = 'e8000000-0000-4000-8000-000000000003';
update public.profiles set locked_at = now() where id = 'e8000000-0000-4000-8000-000000000004';
insert into public.courses(id, slug, title) values ('e8100000-0000-4000-8000-000000000001', 'round8', 'Round 8');
insert into public.modules(id, course_id, slug, title) values
  ('e8200000-0000-4000-8000-000000000001', 'e8100000-0000-4000-8000-000000000001', 'round8', 'Round 8');
insert into public.lessons(id, module_id, slug, title) values
  ('e8300000-0000-4000-8000-000000000001', 'e8200000-0000-4000-8000-000000000001', 'round8-one', 'Round 8 one'),
  ('e8300000-0000-4000-8000-000000000002', 'e8200000-0000-4000-8000-000000000001', 'round8-two', 'Round 8 two');
insert into public.videos(id, youtube_id, title, status, verified_at) values
  ('e8400000-0000-4000-8000-000000000001', 'round8vid01', 'Round 8 one', 'verified', now()),
  ('e8400000-0000-4000-8000-000000000002', 'round8vid02', 'Round 8 two', 'verified', now());
insert into public.lesson_videos(lesson_id, video_id, role) values
  ('e8300000-0000-4000-8000-000000000001', 'e8400000-0000-4000-8000-000000000001', 'primary'),
  ('e8300000-0000-4000-8000-000000000001', 'e8400000-0000-4000-8000-000000000002', 'supplementary'),
  ('e8300000-0000-4000-8000-000000000002', 'e8400000-0000-4000-8000-000000000001', 'primary');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e8000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
insert into public.video_reports(video_id, lesson_id, reason, comment) values
  ('e8400000-0000-4000-8000-000000000001', 'e8300000-0000-4000-8000-000000000001', 'unplayable', 'Không nhúng được');
do $$
begin
  if not exists (select 1 from public.video_reports where video_id = 'e8400000-0000-4000-8000-000000000001' and reporter_id = auth.uid() and resolved_at is null) then
    raise exception 'Reporter default or own read failed';
  end if;
  begin
    insert into public.video_reports(video_id, lesson_id, reason) values
      ('e8400000-0000-4000-8000-000000000001', 'e8300000-0000-4000-8000-000000000002', 'other');
    raise exception 'Duplicate open report allowed across lessons';
  exception when unique_violation then null;
  end;
  begin
    insert into public.video_reports(reporter_id, video_id, lesson_id, reason) values
      ('e8000000-0000-4000-8000-000000000002', 'e8400000-0000-4000-8000-000000000002', 'e8300000-0000-4000-8000-000000000001', 'other');
    raise exception 'Reporter spoofing allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.video_reports(video_id, lesson_id, reason, resolved_at) values
      ('e8400000-0000-4000-8000-000000000002', 'e8300000-0000-4000-8000-000000000001', 'other', now());
    raise exception 'Student inserted resolution';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.video_reports(video_id, lesson_id, reason, comment) values
      ('e8400000-0000-4000-8000-000000000002', 'e8300000-0000-4000-8000-000000000001', 'other', repeat('x', 501));
    raise exception 'Oversized comment allowed';
  exception when check_violation then null;
  end;
  begin
    insert into public.video_reports(video_id, lesson_id, reason) values
      ('e8400000-0000-4000-8000-000000000002', 'e8300000-0000-4000-8000-000000000001', 'invalid');
    raise exception 'Invalid report reason allowed';
  exception when check_violation then null;
  end;
  begin
    insert into public.video_reports(video_id, lesson_id, reason) values
      ('e8400000-0000-4000-8000-000000000002', 'e8300000-0000-4000-8000-000000000002', 'other');
    raise exception 'Report on unrelated lesson allowed';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('request.jwt.claims', '{"sub":"e8000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
do $$
declare changed int;
begin
  if exists (select 1 from public.video_reports where video_id = 'e8400000-0000-4000-8000-000000000001') then
    raise exception 'Student read another reporter';
  end if;
  update public.video_reports set resolved_at = now() where video_id = 'e8400000-0000-4000-8000-000000000001';
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Student resolved another report'; end if;
end;
$$;
insert into public.video_reports(video_id, lesson_id, reason, comment) values
  ('e8400000-0000-4000-8000-000000000001', 'e8300000-0000-4000-8000-000000000001', 'wrong_content', repeat('x', 500));
do $$
declare changed int;
begin
  if (select count(*) from public.video_reports where video_id = 'e8400000-0000-4000-8000-000000000001') <> 1 then
    raise exception 'Student isolation failed';
  end if;
  update public.video_reports set resolved_at = now() where reporter_id = auth.uid();
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Student resolved own report'; end if;
  begin
    update public.video_reports set comment = 'Changed' where reporter_id = auth.uid();
    raise exception 'Report content changed';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('request.jwt.claims', '{"sub":"e8000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
do $$
declare changed int;
begin
  if (select count(*) from public.video_reports where video_id = 'e8400000-0000-4000-8000-000000000001') <> 2 then
    raise exception 'Admin cannot read all reports';
  end if;
  update public.video_reports set resolved_at = '2000-01-01' where reporter_id = 'e8000000-0000-4000-8000-000000000001';
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Admin could not resolve report'; end if;
  if not exists (select 1 from public.video_reports where reporter_id = 'e8000000-0000-4000-8000-000000000001' and resolved_by = auth.uid() and resolved_at >= now()) then
    raise exception 'Resolution attribution or server timestamp failed';
  end if;
  update public.videos set status = 'unavailable' where id = 'e8400000-0000-4000-8000-000000000001';
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Admin could not mark video unavailable'; end if;
end;
$$;

select set_config('request.jwt.claims', '{"sub":"e8000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
insert into public.video_reports(video_id, lesson_id, reason) values
  ('e8400000-0000-4000-8000-000000000001', 'e8300000-0000-4000-8000-000000000001', 'other');
reset role;
update public.profiles set locked_at = now() where id = 'e8000000-0000-4000-8000-000000000001';
set local role authenticated;
do $$
begin
  if exists (select 1 from public.video_reports where video_id = 'e8400000-0000-4000-8000-000000000001') then
    raise exception 'Locked reporter can still read own reports';
  end if;
end;
$$;
select set_config('request.jwt.claims', '{"sub":"e8000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
do $$
begin
  begin
    insert into public.video_reports(video_id, lesson_id, reason) values
      ('e8400000-0000-4000-8000-000000000002', 'e8300000-0000-4000-8000-000000000001', 'other');
    raise exception 'Locked account reported a video';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;
update public.profiles set locked_at = now() where id = 'e8000000-0000-4000-8000-000000000003';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e8000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
do $$
declare changed int;
begin
  if exists (select 1 from public.video_reports where video_id = 'e8400000-0000-4000-8000-000000000001') then
    raise exception 'Locked admin read reports';
  end if;
  update public.video_reports set resolved_at = now() where video_id = 'e8400000-0000-4000-8000-000000000001';
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Locked admin resolved reports'; end if;
end;
$$;

reset role;
set local role anon;
do $$
begin
  begin
    perform id from public.video_reports;
    raise exception 'Anonymous read reports';
  exception when insufficient_privilege then null;
  end;
end;
$$;

rollback;
