begin;

insert into auth.users(id, email, raw_user_meta_data) values
  ('e6000000-0000-4000-8000-000000000001', 'round6-owner@example.invalid', '{"display_name":"Owner"}'),
  ('e6000000-0000-4000-8000-000000000002', 'round6-member@example.invalid', '{"display_name":"Member"}'),
  ('e6000000-0000-4000-8000-000000000003', 'round6-outsider@example.invalid', '{}'),
  ('e6000000-0000-4000-8000-000000000004', 'round6-admin@example.invalid', '{}');
update public.profiles set role = 'admin' where id = 'e6000000-0000-4000-8000-000000000004';
insert into public.courses(id, slug, title) values ('e6100000-0000-4000-8000-000000000001', 'round6', 'Round 6');
insert into public.modules(id, course_id, slug, title) values
  ('e6200000-0000-4000-8000-000000000001', 'e6100000-0000-4000-8000-000000000001', 'round6', 'Round 6');
insert into public.lessons(id, module_id, slug, title) values
  ('e6300000-0000-4000-8000-000000000001', 'e6200000-0000-4000-8000-000000000001', 'round6', 'Round 6');
insert into public.notes(id, user_id, lesson_id, body_md) values
  ('e6400000-0000-4000-8000-000000000001', 'e6000000-0000-4000-8000-000000000001', 'e6300000-0000-4000-8000-000000000001', 'Shared explicitly'),
  ('e6400000-0000-4000-8000-000000000002', 'e6000000-0000-4000-8000-000000000001', 'e6300000-0000-4000-8000-000000000001', 'Always private');
insert into public.learning_progress(user_id, lesson_id, status) values
  ('e6000000-0000-4000-8000-000000000001', 'e6300000-0000-4000-8000-000000000001', 'completed');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e6000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
create temporary table round6_group as select * from public.create_study_group('Nhóm vòng 6', 'Riêng tư');
grant select on round6_group to authenticated;
insert into public.group_threads(group_id, lesson_id, title, body_md)
  select group_id, 'e6300000-0000-4000-8000-000000000001', 'Question round6', 'Markdown **question**' from round6_group;
create temporary table round6_thread as select id from public.group_threads where group_id = (select group_id from round6_group);
grant select on round6_thread to authenticated;
insert into public.group_comments(thread_id, body_md) select id, 'Answer round6' from round6_thread;
create temporary table round6_comment as select id from public.group_comments where thread_id = (select id from round6_thread);
grant select on round6_comment to authenticated;
insert into public.group_note_shares(group_id, note_id) select group_id, 'e6400000-0000-4000-8000-000000000001' from round6_group;
insert into public.group_goals(group_id, title, module_id, due_date)
  select group_id, 'Finish module', 'e6200000-0000-4000-8000-000000000001', current_date + 7 from round6_group;

do $$
begin
  if not exists (select 1 from public.group_members where group_id = (select group_id from round6_group) and user_id = auth.uid() and not progress_shared) then
    raise exception 'Owner membership or default opt-out failed';
  end if;
  if exists (select 1 from public.get_group_goal_progress((select group_id from round6_group))) then raise exception 'Opt-out progress leaked'; end if;
  begin
    perform invite_code_hash from public.study_groups;
    raise exception 'Invite hash exposed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.remove_group_member((select group_id from round6_group), auth.uid());
    raise exception 'Owner left without transfer';
  exception when invalid_parameter_value then null;
  end;
  perform public.mark_group_answer((select id from round6_thread), (select id from round6_comment));
end;
$$;

select set_config('request.jwt.claims', '{"sub":"e6000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
do $$
declare target text; visible int;
begin
  foreach target in array array['group_threads','group_comments','group_note_shares','group_goals','group_members'] loop
    execute format('select count(*) from public.%I', target) into visible;
    if visible <> 0 then raise exception 'Non-member read %', target; end if;
  end loop;
  begin
    perform public.get_group_shared_notes((select group_id from round6_group));
    raise exception 'Non-member read shared note bodies';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.get_group_goal_progress((select group_id from round6_group));
    raise exception 'Non-member read shared progress';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.join_study_group(repeat('0', 64));
    raise exception 'Wrong code accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    insert into public.group_threads(group_id, lesson_id, title, body_md)
      select group_id, 'e6300000-0000-4000-8000-000000000001', 'Intrusion', 'Forbidden' from round6_group;
    raise exception 'Non-member posted';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('request.jwt.claims', '{"sub":"e6000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select public.join_study_group((select code from round6_group));
select public.join_study_group((select code from round6_group));
do $$
declare target text; visible int; changed int;
begin
  foreach target in array array['group_threads','group_comments','group_note_shares','group_goals'] loop
    execute format('select count(*) from public.%I', target) into visible;
    if visible <> 1 then raise exception 'Member cannot read %', target; end if;
  end loop;
  if (select count(*) from public.get_group_members((select group_id from round6_group))) <> 2 then raise exception 'Member list failed'; end if;
  if (select count(*) from public.get_group_shared_notes((select group_id from round6_group))) <> 1 then raise exception 'Shared note missing'; end if;
  if exists (select 1 from public.notes) then raise exception 'Member read another member private notes'; end if;
  if exists (select 1 from public.learning_progress) then raise exception 'Private progress exposed'; end if;
  if exists (select 1 from public.get_group_goal_progress((select group_id from round6_group))) then raise exception 'Opt-out progress exposed to member'; end if;
  begin
    insert into public.group_note_shares(group_id, note_id) select group_id, 'e6400000-0000-4000-8000-000000000002' from round6_group;
    raise exception 'Member shared someone else private note';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.rotate_group_code((select group_id from round6_group));
    raise exception 'Member rotated owner code';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.mark_group_answer((select id from round6_thread), null);
    raise exception 'Non-author member marked answer';
  exception when insufficient_privilege then null;
  end;
  update public.group_threads set body_md = 'Forged' where id = (select id from round6_thread);
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Member edited another author post'; end if;
end;
$$;
insert into public.group_comments(thread_id, parent_id, body_md) select t.id, c.id, 'One-level reply' from round6_thread t, round6_comment c;
do $$
begin
  begin
    insert into public.group_comments(thread_id, parent_id, body_md)
      select thread_id, id, 'Too deep' from public.group_comments where parent_id is not null;
    raise exception 'Deep reply accepted';
  exception when check_violation then null;
  end;
end;
$$;

select set_config('request.jwt.claims', '{"sub":"e6000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
update public.group_members set progress_shared = true where user_id = auth.uid();
do $$
begin
  if not exists (select 1 from public.get_group_goal_progress((select group_id from round6_group))
    where user_id = auth.uid() and completed = 1 and total = 1) then raise exception 'Opt-in progress missing'; end if;
end;
$$;
update public.group_members set progress_shared = false where user_id = auth.uid();
delete from public.group_note_shares where group_id = (select group_id from round6_group);
do $$
begin
  if exists (select 1 from public.get_group_shared_notes((select group_id from round6_group))) then raise exception 'Revoked note remains visible'; end if;
  if exists (select 1 from public.get_group_goal_progress((select group_id from round6_group))) then raise exception 'Opt-out did not revoke progress'; end if;
end;
$$;
insert into public.group_note_shares(group_id, note_id) select group_id, 'e6400000-0000-4000-8000-000000000001' from round6_group;
create temporary table round6_rotated as select public.rotate_group_code((select group_id from round6_group), null) as code;
grant select on round6_rotated to authenticated;
select set_config('request.jwt.claims', '{"sub":"e6000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.join_study_group((select code from round6_group));
    raise exception 'Rotated old code accepted';
  exception when invalid_parameter_value then null;
  end;
end;
$$;
select set_config('request.jwt.claims', '{"sub":"e6000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select public.rotate_group_code((select group_id from round6_group), null, true);
select set_config('request.jwt.claims', '{"sub":"e6000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.join_study_group((select code from round6_rotated));
    raise exception 'Revoked code accepted';
  exception when invalid_parameter_value then null;
  end;
end;
$$;
reset role;
update public.study_groups set invite_code_hash = encode(sha256(convert_to(repeat('e', 64), 'UTF8')), 'hex'), invite_expires_at = now() - interval '1 day'
  where id = (select group_id from round6_group);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e6000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.join_study_group(repeat('e', 64));
    raise exception 'Expired code accepted';
  exception when invalid_parameter_value then null;
  end;
end;
$$;

select set_config('request.jwt.claims', '{"sub":"e6000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
create temporary table round6_remove_code as select public.rotate_group_code((select group_id from round6_group), 1) as code;
grant select on round6_remove_code to authenticated;
select public.remove_group_member((select group_id from round6_group), 'e6000000-0000-4000-8000-000000000002');
select set_config('request.jwt.claims', '{"sub":"e6000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
do $$
begin
  if exists (select 1 from public.group_threads) or exists (select 1 from public.group_comments)
    or exists (select 1 from public.group_note_shares) or exists (select 1 from public.group_goals) then raise exception 'Removed member retained access'; end if;
  begin
    perform public.join_study_group((select code from round6_remove_code));
    raise exception 'Removed member reused old invite code';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.get_group_shared_notes((select group_id from round6_group));
    raise exception 'Removed member retained shared note access';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;
update public.profiles set locked_at = now() where id = 'e6000000-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e6000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
begin
  if exists (select 1 from public.group_threads) then raise exception 'Locked account can read groups'; end if;
  begin
    insert into public.group_threads(group_id, lesson_id, title, body_md)
      select group_id, 'e6300000-0000-4000-8000-000000000001', 'Locked', 'Forbidden' from round6_group;
    raise exception 'Locked account posted';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.group_comments(thread_id, body_md) select id, 'Forbidden' from round6_thread;
    raise exception 'Locked account commented';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.create_study_group('Locked');
    raise exception 'Locked account created group';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('request.jwt.claims', '{"sub":"e6000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
do $$
declare changed int;
begin
  if not exists (select 1 from public.group_threads) or not exists (select 1 from public.group_comments) then raise exception 'Admin cannot list posts'; end if;
  if exists (select 1 from public.notes) or exists (select 1 from public.learning_progress) then raise exception 'Admin moderation exposed private activity'; end if;
  delete from public.group_comments where id = (select id from round6_comment);
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Admin cannot delete comment'; end if;
  delete from public.group_threads where id = (select id from round6_thread);
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Admin cannot delete post'; end if;
  delete from public.study_groups where id = (select group_id from round6_group);
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Admin cannot delete group'; end if;
end;
$$;
reset role;
update public.profiles set locked_at = null where id = 'e6000000-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e6000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
create temporary table round6_transfer as select * from public.create_study_group('Transfer');
grant select on round6_transfer to authenticated;
select set_config('request.jwt.claims', '{"sub":"e6000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select public.join_study_group((select code from round6_transfer));
select set_config('request.jwt.claims', '{"sub":"e6000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select public.transfer_group_ownership((select group_id from round6_transfer), 'e6000000-0000-4000-8000-000000000002');
select public.remove_group_member((select group_id from round6_transfer), auth.uid());
select set_config('request.jwt.claims', '{"sub":"e6000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
do $$
begin
  if not exists (select 1 from public.study_groups where id = (select group_id from round6_transfer) and owner_id = auth.uid())
    or (select count(*) from public.group_members where group_id = (select group_id from round6_transfer)) <> 1 then
    raise exception 'Transfer ownership and former-owner leave failed';
  end if;
  begin
    perform public.join_study_group((select code from round6_transfer));
    raise exception 'Transfer did not revoke code';
  exception when invalid_parameter_value then null;
  end;
  if has_column_privilege('authenticated', 'public.group_threads', 'author_id', 'UPDATE')
    or has_column_privilege('authenticated', 'public.group_threads', 'accepted_comment_id', 'UPDATE')
    or has_column_privilege('authenticated', 'public.group_comments', 'parent_id', 'UPDATE')
    or has_table_privilege('authenticated', 'public.group_members', 'INSERT') then
    raise exception 'Client can bypass membership or post integrity RPCs';
  end if;
end;
$$;
delete from public.study_groups where id = (select group_id from round6_transfer);
reset role;
set local role anon;
do $$
begin
  if has_function_privilege('anon', 'public.join_study_group(text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.get_group_shared_notes(uuid)', 'EXECUTE')
    or has_table_privilege('anon', 'public.group_threads', 'SELECT') then
    raise exception 'Anonymous group access granted';
  end if;
end;
$$;
reset role;
set constraints all immediate;
rollback;
