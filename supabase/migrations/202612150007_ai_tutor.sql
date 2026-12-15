create extension if not exists vector with schema extensions;

create table public.lesson_chunks (
  id uuid primary key,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  position int not null check (position >= 0),
  heading text not null check (char_length(heading) <= 500),
  text text not null check (char_length(text) between 1 and 20000),
  search_vector tsvector generated always as (to_tsvector('simple'::regconfig, public.search_fold(heading || ' ' || text))) stored,
  embedding extensions.vector(768) not null,
  unique (lesson_id, position)
);
create index lesson_chunks_search_idx on public.lesson_chunks using gin(search_vector);
create index lesson_chunks_embedding_idx on public.lesson_chunks using hnsw(embedding extensions.vector_cosine_ops);

create function public.invalidate_lesson_chunks() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.content_md is distinct from old.content_md then delete from public.lesson_chunks where lesson_id = new.id; end if;
  return new;
end;
$$;
revoke all on function public.invalidate_lesson_chunks() from public, anon, authenticated, service_role;
create trigger lessons_invalidate_chunks after update of content_md on public.lessons
for each row execute function public.invalidate_lesson_chunks();

create table public.ai_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  user_daily_limit int not null default 20 check (user_daily_limit between 1 and 1000),
  global_daily_limit int not null default 300 check (global_daily_limit between 1 and 10000),
  max_concurrent int not null default 1 check (max_concurrent between 1 and 5),
  max_input_chars int not null default 2000 check (max_input_chars between 1 and 2000),
  max_output_tokens int not null default 1024 check (max_output_tokens between 64 and 1024)
);
insert into public.ai_settings(id) values (true);

create table public.ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  questions int not null default 0 check (questions >= 0),
  input_tokens bigint not null default 0 check (input_tokens >= 0),
  output_tokens bigint not null default 0 check (output_tokens >= 0),
  primary key (user_id, day)
);
create index ai_usage_day_idx on public.ai_usage(day);

create table public.ai_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  day date not null,
  question text not null check (char_length(question) between 1 and 2000),
  mode text not null check (mode in ('explain','socratic','practice','exam','revision')),
  expires_at timestamptz not null default clock_timestamp() + interval '3 minutes'
);
create index ai_requests_user_idx on public.ai_requests(user_id, expires_at);

create table public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  mode text not null check (mode in ('explain','socratic','practice','exam','revision')),
  content text not null check (char_length(content) between 1 and 16000),
  citations jsonb not null default '[]'::jsonb check (jsonb_typeof(citations) = 'array' and jsonb_array_length(citations) <= 24),
  created_at timestamptz not null default clock_timestamp()
);
create index ai_messages_owner_lesson_idx on public.ai_messages(user_id, lesson_id, created_at desc);

do $$
declare target text;
begin
  foreach target in array array['lesson_chunks','ai_settings','ai_usage','ai_requests','ai_messages'] loop
    execute format('alter table public.%I enable row level security', target);
    execute format('revoke all on public.%I from public, anon, authenticated', target);
    execute format('grant all on public.%I to service_role', target);
    execute format('create policy active_account on public.%I as restrictive for all to authenticated using ((select public.is_active())) with check ((select public.is_active()))', target);
  end loop;
end;
$$;
grant select (id, lesson_id, position, heading, text, search_vector, embedding) on public.lesson_chunks to authenticated;
grant select on public.ai_messages, public.ai_usage to authenticated;
grant delete on public.ai_messages to authenticated;
create policy chunks_read on public.lesson_chunks for select to authenticated using (true);
create policy messages_read on public.ai_messages for select to authenticated using (user_id = (select auth.uid()));
create policy messages_clear on public.ai_messages for delete to authenticated using (user_id = (select auth.uid()));
create policy usage_read on public.ai_usage for select to authenticated using (user_id = (select auth.uid()));

create function public.replace_lesson_chunks(p_lesson_id uuid, p_content_md text, p_chunks jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare content text; item jsonb; n int := 0;
begin
  select content_md into content from public.lessons where id = p_lesson_id for share;
  if content is null or content is distinct from p_content_md then
    raise exception 'Authored lesson differs from lessons.content_md; sync the lesson first' using errcode = '22023';
  end if;
  if jsonb_typeof(p_chunks) is distinct from 'array' or jsonb_array_length(p_chunks) not between 1 and 500 then
    raise exception 'Invalid chunks' using errcode = '22023';
  end if;
  if (select count(distinct (value->>'id')::uuid) from jsonb_array_elements(p_chunks)) <> jsonb_array_length(p_chunks) then
    raise exception 'Duplicate or missing chunk id' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_lesson_id::text, 7));
  for item in select value from jsonb_array_elements(p_chunks) loop
    if coalesce(item->>'text', '') = '' or strpos(content, item->>'text') = 0 or (item->>'position')::int <> n then
      raise exception 'Chunk must be an authored lesson excerpt in order' using errcode = '22023';
    end if;
    insert into public.lesson_chunks(id, lesson_id, position, heading, text, embedding)
      values ((item->>'id')::uuid, p_lesson_id, n, item->>'heading', item->>'text', (item->>'embedding')::extensions.vector(768))
      on conflict (id) do update set position = excluded.position, heading = excluded.heading,
        text = excluded.text, embedding = excluded.embedding where public.lesson_chunks.lesson_id = p_lesson_id;
    if not found then raise exception 'Chunk belongs to another lesson' using errcode = '22023'; end if;
    n := n + 1;
  end loop;
  delete from public.lesson_chunks where lesson_id = p_lesson_id and id not in
    (select (value->>'id')::uuid from jsonb_array_elements(p_chunks));
  return n;
end;
$$;

create function public.retrieve_lesson_chunks(p_lesson_id uuid, p_query text, p_embedding extensions.vector(768), p_limit int default 6)
returns table (chunk_id uuid, lesson_id uuid, lesson_title text, module_title text, heading text, text text,
  course_slug text, module_slug text, lesson_slug text, sources jsonb, score double precision)
language plpgsql stable security invoker set search_path = '' as $$
declare mid uuid; cid uuid; query tsquery;
begin
  if auth.uid() is null then return; end if;
  if not public.is_active() then return; end if;
  if p_query is null or char_length(trim(p_query)) not between 1 and 2000 or p_embedding is null
    or extensions.vector_dims(p_embedding) <> 768 then raise exception 'Invalid query' using errcode = '22023'; end if;
  select l.module_id, m.course_id into mid, cid from public.lessons l join public.modules m on m.id = l.module_id where l.id = p_lesson_id;
  if cid is null then return; end if;
  query := plainto_tsquery('simple'::regconfig, public.search_fold(p_query));
  return query
  with lexical as (
    select hits.id, tier.n, row_number() over (partition by tier.n order by hits.rank desc, hits.id) r
    from generate_series(0, 2) tier(n)
    cross join lateral (
      select ch.id, ts_rank_cd(ch.search_vector, query) rank
      from public.lesson_chunks ch join public.lessons l on l.id = ch.lesson_id join public.modules m on m.id = l.module_id
      where m.course_id = cid and ch.search_vector @@ query and
        case tier.n when 0 then l.id = p_lesson_id when 1 then l.module_id = mid and l.id <> p_lesson_id else l.module_id <> mid end
      order by rank desc, ch.id limit 30
    ) hits
  ), semantic as (
    select hits.id, tier.n, row_number() over (partition by tier.n order by hits.distance, hits.id) r
    from generate_series(0, 2) tier(n)
    cross join lateral (
      select ch.id, ch.embedding operator(extensions.<=>) p_embedding distance
      from public.lesson_chunks ch join public.lessons l on l.id = ch.lesson_id join public.modules m on m.id = l.module_id
      where m.course_id = cid and
        case tier.n when 0 then l.id = p_lesson_id when 1 then l.module_id = mid and l.id <> p_lesson_id else l.module_id <> mid end
      order by ch.embedding operator(extensions.<=>) p_embedding limit 30
    ) hits
  ), fused as (
    select ranks.id, min(ranks.n) tier, sum(1.0 / (60 + ranks.r))::double precision s
    from (select * from lexical union all select * from semantic) ranks group by ranks.id
  )
  select ch.id, l.id, l.title, m.title, ch.heading, ch.text, c.slug, m.slug, l.slug,
    coalesce((select jsonb_agg(jsonb_build_object('document_id', d.id, 'title', d.title,
      'page_start', ls.page_start, 'page_end', ls.page_end) order by d.id, ls.page_start)
      from public.lesson_sources ls join public.documents d on d.id = ls.document_id where ls.lesson_id = l.id), '[]'::jsonb), f.s
  from fused f join public.lesson_chunks ch on ch.id = f.id join public.lessons l on l.id = ch.lesson_id
    join public.modules m on m.id = l.module_id join public.courses c on c.id = m.course_id
  order by f.tier, f.s desc, ch.id limit greatest(1, least(coalesce(p_limit, 6), 12));
end;
$$;

create function public.ai_quota() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare settings public.ai_settings; used int;
begin
  if not public.is_active() then raise exception 'Active account required' using errcode = '42501'; end if;
  select * into settings from public.ai_settings where id;
  select questions into used from public.ai_usage where user_id = auth.uid() and day = (now() at time zone 'UTC')::date;
  return jsonb_build_object('remaining', greatest(0, settings.user_daily_limit - coalesce(used, 0)),
    'daily_limit', settings.user_daily_limit, 'max_input_chars', settings.max_input_chars, 'enabled', settings.enabled);
end;
$$;

create function public.begin_ai_request(p_user_id uuid, p_lesson_id uuid, p_question text, p_mode text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare settings public.ai_settings; used int; total bigint; request_id uuid; today date := (clock_timestamp() at time zone 'UTC')::date;
begin
  select * into settings from public.ai_settings where id for update;
  if not exists (select 1 from public.profiles where id = p_user_id and locked_at is null) then return jsonb_build_object('error','forbidden'); end if;
  if not settings.enabled then return jsonb_build_object('error','ai_unavailable'); end if;
  if p_question is null or char_length(trim(p_question)) not between 1 and settings.max_input_chars
    or p_mode is null or p_mode not in ('explain','socratic','practice','exam','revision')
    or not exists (select 1 from public.lessons where id = p_lesson_id) then return jsonb_build_object('error','invalid_request'); end if;
  delete from public.ai_requests where expires_at <= clock_timestamp();
  if (select count(*) from public.ai_requests where user_id = p_user_id) >= settings.max_concurrent then
    return jsonb_build_object('error','concurrency_exceeded');
  end if;
  select questions into used from public.ai_usage where user_id = p_user_id and day = today;
  select coalesce(sum(questions),0) into total from public.ai_usage where day = today;
  if coalesce(used,0) >= settings.user_daily_limit or total >= settings.global_daily_limit then
    return jsonb_build_object('error','quota_exceeded', 'remaining', greatest(0, settings.user_daily_limit - coalesce(used,0)));
  end if;
  insert into public.ai_usage(user_id, day, questions) values (p_user_id, today, 1)
    on conflict (user_id, day) do update set questions = public.ai_usage.questions + 1;
  insert into public.ai_requests(user_id, lesson_id, day, question, mode) values (p_user_id, p_lesson_id, today, trim(p_question), p_mode) returning id into request_id;
  return jsonb_build_object('request_id', request_id, 'remaining', settings.user_daily_limit - coalesce(used,0) - 1,
    'max_output_tokens', settings.max_output_tokens);
end;
$$;

create function public.finish_ai_request(p_request_id uuid, p_answer text default null, p_citations jsonb default '[]',
  p_input_tokens int default 0, p_output_tokens int default 0) returns boolean
language plpgsql security definer set search_path = '' as $$
declare request public.ai_requests;
begin
  delete from public.ai_requests where id = p_request_id returning * into request;
  if request.id is null then return false; end if;
  update public.ai_usage set input_tokens = input_tokens + greatest(0, coalesce(p_input_tokens,0)),
    output_tokens = output_tokens + greatest(0, coalesce(p_output_tokens,0)) where user_id = request.user_id and day = request.day;
  if p_answer is not null then
    if request.expires_at <= clock_timestamp()
      or not exists (select 1 from public.profiles where id = request.user_id and locked_at is null) then return false; end if;
    insert into public.ai_messages(user_id, lesson_id, role, mode, content) values (request.user_id, request.lesson_id, 'user', request.mode, request.question);
    insert into public.ai_messages(user_id, lesson_id, role, mode, content, citations)
      values (request.user_id, request.lesson_id, 'assistant', request.mode, p_answer, p_citations);
  end if;
  return true;
end;
$$;

create function public.admin_ai_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare today date := (now() at time zone 'UTC')::date;
begin
  if not public.is_admin() then raise exception 'Admin required' using errcode = '42501'; end if;
  return jsonb_build_object('settings', (select to_jsonb(s) - 'id' from public.ai_settings s where id),
    'today', (select jsonb_build_object('questions',coalesce(sum(questions),0),'input_tokens',coalesce(sum(input_tokens),0),
      'output_tokens',coalesce(sum(output_tokens),0)) from public.ai_usage where day = today),
    'week', (select jsonb_build_object('questions',coalesce(sum(questions),0),'input_tokens',coalesce(sum(input_tokens),0),
      'output_tokens',coalesce(sum(output_tokens),0)) from public.ai_usage where day between today - 6 and today));
end;
$$;

create function public.admin_update_ai_settings(p_settings jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admin required' using errcode = '42501'; end if;
  if jsonb_typeof(p_settings) is distinct from 'object' or not p_settings ?& array['enabled','user_daily_limit','global_daily_limit','max_concurrent','max_input_chars','max_output_tokens'] then
    raise exception 'Invalid settings' using errcode = '22023'; end if;
  update public.ai_settings set enabled = (p_settings->>'enabled')::boolean,
    user_daily_limit = (p_settings->>'user_daily_limit')::int, global_daily_limit = (p_settings->>'global_daily_limit')::int,
    max_concurrent = (p_settings->>'max_concurrent')::int, max_input_chars = (p_settings->>'max_input_chars')::int,
    max_output_tokens = (p_settings->>'max_output_tokens')::int where id;
end;
$$;

revoke all on function public.replace_lesson_chunks(uuid,text,jsonb), public.begin_ai_request(uuid,uuid,text,text),
  public.finish_ai_request(uuid,text,jsonb,int,int), public.ai_quota(), public.admin_ai_overview(),
  public.admin_update_ai_settings(jsonb), public.retrieve_lesson_chunks(uuid,text,extensions.vector,int) from public, anon, authenticated, service_role;
grant execute on function public.replace_lesson_chunks(uuid,text,jsonb), public.begin_ai_request(uuid,uuid,text,text),
  public.finish_ai_request(uuid,text,jsonb,int,int) to service_role;
grant execute on function public.ai_quota(), public.admin_ai_overview(), public.admin_update_ai_settings(jsonb) to authenticated;
grant execute on function public.retrieve_lesson_chunks(uuid,text,extensions.vector,int) to anon, authenticated;
