begin;

insert into auth.users(id, email, raw_user_meta_data) values
  ('e4000000-0000-0000-0000-000000000001', 'round4-a@example.invalid', '{}'),
  ('e4000000-0000-0000-0000-000000000002', 'round4-b@example.invalid', '{}'),
  ('e4000000-0000-0000-0000-000000000003', 'round4-admin@example.invalid', '{}');
update public.profiles set role = 'admin' where id = 'e4000000-0000-0000-0000-000000000003';
insert into public.courses(id, slug, title) values
  ('e4100000-0000-0000-0000-000000000001', 'round4-course', 'Học máy roundfour');
insert into public.modules(id, course_id, slug, title) values
  ('e4200000-0000-0000-0000-000000000001', 'e4100000-0000-0000-0000-000000000001', 'round4-module', 'Học máy roundfour');
insert into public.lessons(id, module_id, slug, title, content_md) values
  ('e4300000-0000-0000-0000-000000000001', 'e4200000-0000-0000-0000-000000000001', 'round4-lesson', 'Học máy roundfour',
    E'## Giới thiệu **Học Máy** cơ bản\n[Đặc trưng](https://example.invalid/noise-url)\nNội dung học máy.');
insert into public.notes(id, user_id, lesson_id, body_md) values
  ('e4400000-0000-0000-0000-000000000001', 'e4000000-0000-0000-0000-000000000001', 'e4300000-0000-0000-0000-000000000001', 'roundfour ghi chú của A'),
  ('e4400000-0000-0000-0000-000000000002', 'e4000000-0000-0000-0000-000000000002', 'e4300000-0000-0000-0000-000000000001', 'roundfour ghi chú của B');
insert into public.flashcards(id, owner_id, lesson_id, front, back) values
  ('e4500000-0000-0000-0000-000000000001', 'e4000000-0000-0000-0000-000000000001', 'e4300000-0000-0000-0000-000000000001', 'roundfour riêng A', 'A'),
  ('e4500000-0000-0000-0000-000000000002', 'e4000000-0000-0000-0000-000000000002', 'e4300000-0000-0000-0000-000000000001', 'roundfour riêng B', 'B'),
  ('e4500000-0000-0000-0000-000000000003', null, 'e4300000-0000-0000-0000-000000000001', 'roundfour chung', 'Chung');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e4000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
do $$
declare original text; markdown text;
begin
  original := 'Đđ Ăă Ââ Êê Ôô Ơơ Ưư Ắằ Ấầ Ếề Ốồ Ớờ Ứừ Ỳỹ Ạậ Ệộ Ợự';
  if char_length(public.search_fold(original)) <> char_length(original)
    or public.search_fold('Đặc trưng') <> 'dac trung' then
    raise exception 'Vietnamese folding does not preserve precomposed character positions';
  end if;
  original := repeat('Nội dung trước. ', 40) || 'Đặc trưng nổi bật';
  if public.search_snippet(original, 'dac trung') not like '%Đặc trưng nổi bật'
    or char_length(public.search_snippet(original, 'dac trung')) > 282 then
    raise exception 'Snippet did not retain the original text around a distant match';
  end if;
  original := U&'A\0301 ' || repeat('nền ', 100) || 'Đặc trưng';
  if left(public.search_snippet(original, 'dac trung'), 3) <> U&'A\0301 ' then
    raise exception 'Snippet did not fall back when folded offsets differ';
  end if;
  markdown := E'# **Học Máy** [Đặc trưng](https://example.invalid/doc)\n'
    || repeat(chr(96), 3) || E'python\n' || chr(96) || 'Mô hình' || chr(96)
    || E'\n' || repeat(chr(96), 3) || E'\nhttps://example.invalid/hidden <https://example.invalid/autolink>';
  if public.search_snippet(markdown, 'hoc may') <> 'Học Máy Đặc trưng Mô hình' then
    raise exception 'Markdown or URLs leaked into the snippet';
  end if;
  if exists (select 1 from public.search_all('roundfour') where id in
    ('e4400000-0000-0000-0000-000000000002', 'e4500000-0000-0000-0000-000000000002')) then
    raise exception 'Search leaked private data';
  end if;
  if (select count(*) from public.search_all('roundfour', array['note','flashcard'])) <> 3 then
    raise exception 'Search omitted own note/card or shared card';
  end if;
  if not exists (select 1 from public.search_all('hoc may', array['lesson'])
    where lesson_slug = 'round4-lesson' and module_slug = 'round4-module' and course_slug = 'round4-course') then
    raise exception 'Accent folded search or route failed';
  end if;
  if not exists (select 1 from public.search_all('hoc may', array['lesson'])
    where title = 'Học máy roundfour' and snippet like '%Giới thiệu Học Máy cơ bản%'
      and snippet like '%Đặc trưng%' and snippet not like '%http%' and snippet not like '%[[hit]]%') then
    raise exception 'Snippet lost original Vietnamese text or retained Markdown noise';
  end if;
  if not exists (select 1 from public.search_all('đặc trưng', array['lesson'])
    where lesson_slug = 'round4-lesson' and snippet like '%Đặc trưng%') then
    raise exception 'Accented search failed';
  end if;
  if not exists (select 1 from public.search_all('hoc may roundfou', array['lesson'])
    where lesson_slug = 'round4-lesson') then
    raise exception 'Trigram fallback failed';
  end if;
  begin
    perform public.search_all(repeat('x', 201));
    raise exception 'Oversized search accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.admin_create_invitation(7);
    raise exception 'Student created invitation';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.admin_revoke_invitation(gen_random_uuid());
    raise exception 'Student revoked invitation';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.admin_list_invitations();
    raise exception 'Student listed invitations';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.admin_list_users();
    raise exception 'Student listed users';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.admin_overview();
    raise exception 'Student accessed overview';
  exception when insufficient_privilege then null;
  end;
end;
$$;

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
begin
  if exists (select 1 from public.search_all('roundfour')) then raise exception 'Anonymous search returned content'; end if;
  begin
    perform public.admin_overview();
    raise exception 'Anonymous admin RPC allowed';
  exception when insufficient_privilege then null;
  end;
end;
$$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e4000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
create temporary table round4_invite as select * from public.admin_create_invitation(3);
do $$
declare invitation_id uuid := (select id from round4_invite);
begin
  if char_length((select code from round4_invite)) < 24 then raise exception 'Invitation code too short'; end if;
  if not public.admin_revoke_invitation(invitation_id) then raise exception 'Revoke failed'; end if;
  if not exists (select 1 from public.admin_list_invitations() where id = invitation_id and status = 'revoked') then
    raise exception 'Revoke status incorrect';
  end if;
  if public.admin_revoke_invitation(invitation_id) then raise exception 'Revoke not idempotent'; end if;
  begin
    perform public.admin_create_invitation(31);
    raise exception 'Invalid expiry accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform code_hash from public.invitations;
    raise exception 'Invitation hashes exposed';
  exception when insufficient_privilege then null;
  end;
  if exists (select 1 from public.search_all('roundfour') where kind = 'note')
    or exists (select 1 from public.search_all('roundfour', array['flashcard']) where id <> 'e4500000-0000-0000-0000-000000000003') then
    raise exception 'Admin search bypassed private ownership';
  end if;
end;
$$;

reset role;
do $$
begin
  if not exists (select 1 from public.invitations i join round4_invite r on r.id = i.id
    where i.code_hash = encode(sha256(convert_to(r.code, 'UTF8')), 'hex') and i.expires_at between now() + interval '2 days' and now() + interval '4 days') then
    raise exception 'Stored invitation hash or expiry differs';
  end if;
end;
$$;
update public.profiles set locked_at = now() where id = 'e4000000-0000-0000-0000-000000000001';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e4000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
do $$
begin
  if public.is_active() then raise exception 'Locked user is active'; end if;
  if exists (select 1 from public.search_all('roundfour')) then raise exception 'Locked user can search'; end if;
  begin
    insert into public.learning_progress(user_id, lesson_id) values
      (auth.uid(), 'e4300000-0000-0000-0000-000000000001');
    raise exception 'Locked user inserted progress';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.notes(user_id, lesson_id, body_md) values
      (auth.uid(), 'e4300000-0000-0000-0000-000000000001', 'Blocked');
    raise exception 'Locked user inserted note';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.flashcards(owner_id, lesson_id, front, back) values
      (auth.uid(), 'e4300000-0000-0000-0000-000000000001', 'Blocked', 'Blocked');
    raise exception 'Locked user inserted flashcard';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.submit_quiz_attempt(gen_random_uuid(), '[]');
    raise exception 'Locked user submitted quiz';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.review_flashcard('e4500000-0000-0000-0000-000000000003', 'good');
    raise exception 'Locked user reviewed flashcard';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.profiles set locked_at = null where id = auth.uid();
    raise exception 'Locked user unlocked self';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;
rollback;
