begin;

insert into auth.users(id, email, raw_user_meta_data) values
  ('e7000000-0000-4000-8000-000000000001','round7-a@example.invalid','{}'),
  ('e7000000-0000-4000-8000-000000000002','round7-b@example.invalid','{}'),
  ('e7000000-0000-4000-8000-000000000003','round7-admin@example.invalid','{}');
update public.profiles set role = 'admin' where id = 'e7000000-0000-4000-8000-000000000003';
insert into public.courses(id,slug,title) values ('e7100000-0000-4000-8000-000000000001','round7','Round 7');
insert into public.modules(id,course_id,slug,title) values
  ('e7200000-0000-4000-8000-000000000001','e7100000-0000-4000-8000-000000000001','round7','Module');
insert into public.lessons(id,module_id,slug,title,content_md) values
  ('e7300000-0000-4000-8000-000000000001','e7200000-0000-4000-8000-000000000001','round7','Lesson','## AI
Nội dung bài học AI.');
insert into public.lesson_chunks(id,lesson_id,position,heading,text,embedding) values
  ('e7400000-0000-4000-8000-000000000001','e7300000-0000-4000-8000-000000000001',0,'AI','Nội dung bài học AI.',array_fill(0.1::real,array[768])::extensions.vector);
insert into public.ai_messages(user_id,lesson_id,role,mode,content) values
  ('e7000000-0000-4000-8000-000000000001','e7300000-0000-4000-8000-000000000001','user','explain','Private A'),
  ('e7000000-0000-4000-8000-000000000002','e7300000-0000-4000-8000-000000000001','user','explain','Private B');
insert into public.ai_usage(user_id,day,questions) values
  ('e7000000-0000-4000-8000-000000000001',(now() at time zone 'UTC')::date,1),
  ('e7000000-0000-4000-8000-000000000002',(now() at time zone 'UTC')::date,2);

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"e7000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
do $$
begin
  if (select count(*) from public.ai_messages) <> 1 or exists (select 1 from public.ai_messages where user_id <> auth.uid()) then raise exception 'Messages leaked'; end if;
  if (select count(*) from public.ai_usage) <> 1 or exists (select 1 from public.ai_usage where user_id <> auth.uid()) then raise exception 'Usage leaked'; end if;
  if not exists (select 1 from public.retrieve_lesson_chunks('e7300000-0000-4000-8000-000000000001','AI',array_fill(0.1::real,array[768])::extensions.vector)) then raise exception 'Active retrieval failed'; end if;
  begin
    update public.ai_settings set user_daily_limit = 999 where id;
    raise exception 'Student changed settings';
  exception when insufficient_privilege then null; end;
  begin
    perform public.admin_update_ai_settings('{"enabled":true,"user_daily_limit":100,"global_daily_limit":300,"max_concurrent":1,"max_input_chars":2000,"max_output_tokens":1024}');
    raise exception 'Student changed settings through RPC';
  exception when insufficient_privilege then null; end;
  begin
    perform public.admin_ai_overview();
    raise exception 'Student read admin usage';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.ai_usage(user_id,day,questions) values (auth.uid(),current_date,0);
    raise exception 'Student forged usage';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.ai_messages(user_id,lesson_id,role,mode,content) values (auth.uid(),'e7300000-0000-4000-8000-000000000001','assistant','explain','Forged');
    raise exception 'Student forged assistant history';
  exception when insufficient_privilege then null; end;
  begin
    perform public.begin_ai_request(auth.uid(),'e7300000-0000-4000-8000-000000000001','AI','explain');
    raise exception 'Student called service reservation';
  exception when insufficient_privilege then null; end;
  delete from public.ai_messages where user_id = 'e7000000-0000-4000-8000-000000000002';
  if (select count(*) from public.ai_messages) <> 1 then raise exception 'Foreign history deleted'; end if;
  delete from public.ai_messages where user_id = auth.uid();
  if exists (select 1 from public.ai_messages) then raise exception 'Owner could not clear history'; end if;
end;
$$;

select set_config('request.jwt.claims','{"sub":"e7000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
do $$
begin
  if (select count(*) from public.ai_messages) <> 1 then raise exception 'Other owner history changed'; end if;
end;
$$;
reset role;
update public.profiles set locked_at = now() where id = 'e7000000-0000-4000-8000-000000000002';
set local role authenticated;
do $$
begin
  if exists (select 1 from public.ai_messages) or exists (select 1 from public.ai_usage) or exists (select 1 from public.lesson_chunks) then raise exception 'Locked account read AI data'; end if;
  if exists (select 1 from public.retrieve_lesson_chunks('e7300000-0000-4000-8000-000000000001','AI',array_fill(0.1::real,array[768])::extensions.vector)) then raise exception 'Locked retrieval leaked'; end if;
end;
$$;
set local role anon;
select set_config('request.jwt.claims','{"role":"anon"}',true);
do $$
begin
  if exists (select 1 from public.retrieve_lesson_chunks('e7300000-0000-4000-8000-000000000001','AI',array_fill(0.1::real,array[768])::extensions.vector)) then raise exception 'Anon retrieval leaked'; end if;
end;
$$;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"e7000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select public.admin_update_ai_settings(jsonb_build_object('enabled',true,'user_daily_limit',2,
  'global_daily_limit',(public.admin_ai_overview()->'today'->>'questions')::int + 1,
  'max_concurrent',1,'max_input_chars',2000,'max_output_tokens',1024));
do $$
begin
  if public.admin_ai_overview()->'settings'->>'user_daily_limit' is distinct from '2' then raise exception 'Admin settings failed'; end if;
  if exists (select 1 from public.ai_messages) or exists (select 1 from public.ai_usage) then raise exception 'Admin read private user rows'; end if;
end;
$$;

set local role service_role;
do $$
declare reserved jsonb; duplicate jsonb; limited jsonb;
begin
  reserved := public.begin_ai_request('e7000000-0000-4000-8000-000000000001','e7300000-0000-4000-8000-000000000001','Question','explain');
  if reserved->>'request_id' is null then raise exception 'Reservation failed: %', reserved; end if;
  duplicate := public.begin_ai_request('e7000000-0000-4000-8000-000000000001','e7300000-0000-4000-8000-000000000001','Second','explain');
  if duplicate->>'error' is distinct from 'concurrency_exceeded' then raise exception 'Concurrency bypass'; end if;
  perform public.finish_ai_request((reserved->>'request_id')::uuid,'Answer','[]',12,34);
  limited := public.begin_ai_request('e7000000-0000-4000-8000-000000000001','e7300000-0000-4000-8000-000000000001','Third','explain');
  if limited->>'error' is distinct from 'quota_exceeded' then raise exception 'User quota bypass'; end if;
  limited := public.begin_ai_request('e7000000-0000-4000-8000-000000000003','e7300000-0000-4000-8000-000000000001','Global','explain');
  if limited->>'error' is distinct from 'quota_exceeded' then raise exception 'Global quota bypass'; end if;
  if public.finish_ai_request((reserved->>'request_id')::uuid,'Duplicate','[]',12,34) then raise exception 'Finish was not idempotent'; end if;
end;
$$;
reset role;
do $$
declare replacement jsonb;
begin
  if (select input_tokens from public.ai_usage where user_id = 'e7000000-0000-4000-8000-000000000001' and day = (now() at time zone 'UTC')::date) is distinct from 12 then raise exception 'Token accounting failed'; end if;
  replacement := jsonb_build_array(jsonb_build_object('id','e7400000-0000-4000-8000-000000000001',
    'position',0,'heading','AI','text','Nội dung bài học AI.','embedding',to_jsonb(array_fill(0.1::real,array[768]))));
  perform public.replace_lesson_chunks('e7300000-0000-4000-8000-000000000001',(select content_md from public.lessons where id = 'e7300000-0000-4000-8000-000000000001'),replacement);
  perform public.replace_lesson_chunks('e7300000-0000-4000-8000-000000000001',(select content_md from public.lessons where id = 'e7300000-0000-4000-8000-000000000001'),replacement);
  if (select count(*) from public.lesson_chunks where lesson_id = 'e7300000-0000-4000-8000-000000000001') <> 1 then raise exception 'Stable chunk upsert failed'; end if;
  begin
    perform public.replace_lesson_chunks('e7300000-0000-4000-8000-000000000001','Original source text','[]');
    raise exception 'Non-authored content accepted';
  exception when invalid_parameter_value then null; end;
  if (select count(*) from public.lesson_chunks where lesson_id = 'e7300000-0000-4000-8000-000000000001') <> 1 then raise exception 'Rejected replacement deleted chunks'; end if;
  update public.lessons set content_md = 'Changed authored lesson' where id = 'e7300000-0000-4000-8000-000000000001';
  if exists (select 1 from public.lesson_chunks where lesson_id = 'e7300000-0000-4000-8000-000000000001') then raise exception 'Stale chunks survived lesson edit'; end if;
end;
$$;

rollback;
