create schema if not exists extensions;
create extension if not exists unaccent with schema extensions;
create extension if not exists pg_trgm with schema extensions;

do $outer$
declare extension_schema text;
begin
  select n.nspname into extension_schema from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'unaccent';
  execute format($definition$
    create function public.search_fold(value text) returns text
    language sql immutable strict parallel safe set search_path = ''
    as $body$ select lower(%I.unaccent(%L::regdictionary, value)) $body$
  $definition$, extension_schema, extension_schema || '.unaccent');
end;
$outer$;

alter table public.profiles add column locked_at timestamptz;

create function public.is_active() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and locked_at is null);
$$;
revoke all on function public.is_active() from public, anon;
grant execute on function public.is_active() to authenticated, service_role;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and locked_at is null);
$$;

do $$
declare target text; expression text; title_expression text;
begin
  for target, expression, title_expression in
    values
      ('lessons', 'coalesce(title, '''') || '' '' || coalesce(summary, '''') || '' '' || coalesce(content_md, '''')', 'title'),
      ('modules', 'title || '' '' || coalesce(description, '''')', 'title'),
      ('courses', 'title || '' '' || coalesce(description, '''')', 'title'),
      ('documents', 'title', 'title'),
      ('videos', 'title || '' '' || coalesce(channel, '''')', 'title'),
      ('notes', 'body_md', 'left(body_md, 200)'),
      ('flashcards', 'front || '' '' || back', 'front')
  loop
    execute format('alter table public.%I add column search_vector tsvector generated always as (to_tsvector(''simple''::regconfig, public.search_fold(%s))) stored', target, expression);
    execute format('alter table public.%I add column search_title text generated always as (public.search_fold(%s)) stored', target, title_expression);
    execute format('create index %I on public.%I using gin(search_vector)', target || '_search_idx', target);
    execute format('create index %I on public.%I using gin(search_title %I.gin_trgm_ops)', target || '_search_title_idx', target,
      (select n.nspname from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'pg_trgm'));
  end loop;
  foreach target in array array['courses', 'modules', 'lessons', 'documents', 'lesson_sources', 'videos', 'lesson_videos',
    'learning_progress', 'quizzes', 'questions', 'question_options', 'quiz_attempts', 'quiz_answers', 'flashcards', 'flashcard_reviews', 'notes'] loop
    execute format('create policy active_account on public.%I as restrictive for all to authenticated using ((select public.is_active())) with check ((select public.is_active()))', target);
  end loop;
end;
$$;

create policy active_storage_account on storage.objects as restrictive for all to authenticated
using (bucket_id <> 'documents' or (select public.is_active()))
with check (bucket_id <> 'documents' or (select public.is_active()));

create function public.search_snippet(source text, term text) returns text
language plpgsql immutable strict set search_path = '' as $$
declare cleaned text; folded text; needle text := term; match_at int; start_at int := 1;
begin
  cleaned := regexp_replace(source, '(^|[\r\n])[[:blank:]]*(' || repeat(chr(96), 3) || '+|~{3,})[^\r\n]*', '\1', 'g');
  cleaned := regexp_replace(cleaned, '(^|[\r\n])[[:blank:]]*\[[^]]+\]:[^\r\n]*', '\1', 'g');
  cleaned := regexp_replace(cleaned, '!?\[([^]]*)\]\([^)]*\)', '\1', 'g');
  cleaned := regexp_replace(cleaned, '!?\[([^]]*)\]\[[^]]*\]', '\1', 'g');
  cleaned := regexp_replace(cleaned, '<(https?://|www\.)[^>[:space:]]+>', '', 'gi');
  cleaned := regexp_replace(cleaned, '(https?://|www\.)[^[:space:]<>]+', '', 'gi');
  cleaned := regexp_replace(cleaned, '(^|[\r\n])[[:blank:]]*([-+>]|\d+[.)])[[:blank:]]+', '\1', 'g');
  cleaned := translate(cleaned, '#*' || chr(96) || '_~', '');
  cleaned := trim(regexp_replace(cleaned, '[[:space:]]+', ' ', 'g'));
  folded := public.search_fold(cleaned);
  match_at := strpos(folded, needle);
  if match_at = 0 then
    select token, strpos(folded, token) into needle, match_at
      from regexp_split_to_table(term, '[^[:alnum:]]+') token
      where token <> '' and strpos(folded, token) > 0
      order by strpos(folded, token), char_length(token) desc limit 1;
  end if;
  if match_at > 0 and public.search_fold(substr(cleaned, match_at, char_length(needle))) = needle then
    start_at := greatest(1, match_at - 80);
  end if;
  return case when start_at > 1 then '…' else '' end || substr(cleaned, start_at, 280)
    || case when char_length(cleaned) >= start_at + 280 then '…' else '' end;
end;
$$;
revoke all on function public.search_snippet(text, text) from public, anon;
grant execute on function public.search_snippet(text, text) to authenticated;

create function public.search_all(q text, kinds text[] default null, limit_n int default 20)
returns table (kind text, id uuid, title text, snippet text, course_slug text, module_slug text, lesson_slug text)
language plpgsql stable security invoker set search_path = pg_catalog, public, extensions as $$
declare term text; query tsquery;
begin
  if auth.uid() is null then return; end if;
  if not public.is_active() then return; end if;
  if q is null or char_length(trim(q)) not between 1 and 200 then
    raise exception 'Search must contain 1 to 200 characters' using errcode = '22023';
  end if;
  if kinds is not null and not kinds <@ array['lesson','module','course','document','video','note','flashcard']::text[] then
    raise exception 'Unknown search kind' using errcode = '22023';
  end if;
  term := public.search_fold(trim(q));
  query := plainto_tsquery('simple', term);
  return query
  with hits as (
    select 'lesson'::text k, l.id i, l.title t, coalesce(l.summary, '') || ' ' || coalesce(l.content_md, '') body,
      l.search_vector vec, l.module_id mid, l.slug ls, null::uuid cid
    from public.lessons l where l.search_vector @@ query or (char_length(term) <= 64 and l.search_title % term)
    union all
    select 'module', m.id, m.title, coalesce(m.description, ''), m.search_vector, m.id, null, m.course_id
    from public.modules m where m.search_vector @@ query or (char_length(term) <= 64 and m.search_title % term)
    union all
    select 'course', c.id, c.title, coalesce(c.description, ''), c.search_vector, null, null, c.id
    from public.courses c where c.search_vector @@ query or (char_length(term) <= 64 and c.search_title % term)
    union all
    select 'document', d.id, d.title, d.title, d.search_vector, route.module_id, route.slug, null
    from public.documents d
    left join lateral (select l.module_id, l.slug from public.lesson_sources s join public.lessons l on l.id = s.lesson_id
      where s.document_id = d.id order by l.id limit 1) route on true
    where d.search_vector @@ query or (char_length(term) <= 64 and d.search_title % term)
    union all
    select 'video', v.id, v.title, coalesce(v.channel, ''), v.search_vector, route.module_id, route.slug, null
    from public.videos v
    left join lateral (select l.module_id, l.slug from public.lesson_videos lv join public.lessons l on l.id = lv.lesson_id
      where lv.video_id = v.id order by l.id limit 1) route on true
    where v.search_vector @@ query or (char_length(term) <= 64 and v.search_title % term)
    union all
    select 'note', n.id, l.title, n.body_md, n.search_vector, l.module_id, l.slug, null
    from public.notes n join public.lessons l on l.id = n.lesson_id
    where n.user_id = auth.uid() and (n.search_vector @@ query or (char_length(term) <= 64 and n.search_title % term))
    union all
    select 'flashcard', f.id, f.front, f.back, f.search_vector, l.module_id, l.slug, null
    from public.flashcards f join public.lessons l on l.id = f.lesson_id
    where (f.owner_id is null or f.owner_id = auth.uid())
      and (f.search_vector @@ query or (char_length(term) <= 64 and f.search_title % term))
  )
  select h.k, h.i, h.t,
    public.search_snippet(left(h.t || ' ' || h.body, 50000), term),
    c.slug, m.slug, h.ls
  from hits h left join public.modules m on m.id = h.mid
    left join public.courses c on c.id = coalesce(h.cid, m.course_id)
  where kinds is null or h.k = any(kinds)
  order by ts_rank_cd(h.vec, query) desc, h.k, h.t, h.i
  limit greatest(1, least(coalesce(limit_n, 20), 100));
end;
$$;
do $$
declare extension_schema text;
begin
  select n.nspname into extension_schema from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'pg_trgm';
  execute format('alter function public.search_all(text, text[], int) set search_path = pg_catalog, public, %I', extension_schema);
end;
$$;
revoke all on function public.search_all(text, text[], int) from public;
grant execute on function public.search_all(text, text[], int) to authenticated, anon;

revoke all on public.invitations from authenticated;
grant select (id, created_by, expires_at, revoked_at, used_by, used_at) on public.invitations to authenticated;

create function public.admin_create_invitation(days int default 7)
returns table (id uuid, code text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare plaintext text; invitation_id uuid := gen_random_uuid(); expiry timestamptz;
begin
  if not public.is_admin() then raise exception 'Admin required' using errcode = '42501'; end if;
  if days is null or days not between 1 and 30 then raise exception 'Days must be between 1 and 30' using errcode = '22023'; end if;
  plaintext := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  expiry := now() + make_interval(days => days);
  insert into public.invitations(id, code_hash, created_by, expires_at)
    values (invitation_id, encode(sha256(convert_to(plaintext, 'UTF8')), 'hex'), auth.uid(), expiry);
  return query select invitation_id, plaintext, expiry;
end;
$$;

create function public.admin_revoke_invitation(invitation_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admin required' using errcode = '42501'; end if;
  update public.invitations set revoked_at = now()
    where id = invitation_id and used_at is null and used_by is null and revoked_at is null;
  return found;
end;
$$;

create function public.admin_list_invitations()
returns table (id uuid, created_by uuid, expires_at timestamptz, revoked_at timestamptz, used_at timestamptz, used_by uuid, status text)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admin required' using errcode = '42501'; end if;
  return query select i.id, i.created_by, i.expires_at, i.revoked_at, i.used_at, i.used_by,
    case when i.used_at is not null then 'used' when i.revoked_at is not null then 'revoked'
      when i.expires_at <= now() then 'expired' else 'active' end
    from public.invitations i order by i.expires_at desc, i.id;
end;
$$;

create function public.admin_list_users()
returns table (id uuid, display_name text, role text, created_at timestamptz, locked_at timestamptz, last_activity timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admin required' using errcode = '42501'; end if;
  return query select p.id, p.display_name, p.role, p.created_at, p.locked_at, activity.updated_at
    from public.profiles p left join lateral (
      select max(lp.updated_at) updated_at from public.learning_progress lp where lp.user_id = p.id
    ) activity on true order by p.created_at desc, p.id;
end;
$$;
create index learning_progress_user_activity_idx on public.learning_progress(user_id, updated_at desc);

create function public.admin_overview() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admin required' using errcode = '42501'; end if;
  return jsonb_build_object(
    'courses', (select count(*) from public.courses), 'modules', (select count(*) from public.modules),
    'lessons', (select count(*) from public.lessons), 'quizzes', (select count(*) from public.quizzes),
    'questions', (select count(*) from public.questions), 'flashcards', (select count(*) from public.flashcards),
    'videos', (select count(*) from public.videos), 'documents', (select count(*) from public.documents),
    'storage_bytes', (select coalesce(sum(case when metadata->>'size' ~ '^[0-9]+$' then (metadata->>'size')::numeric else 0 end), 0)
      from storage.objects where bucket_id = 'documents'),
    'video_status', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from
      (select status, count(*) n from public.videos group by status) statuses));
end;
$$;
revoke all on function public.admin_create_invitation(int), public.admin_revoke_invitation(uuid),
  public.admin_list_invitations(), public.admin_list_users(), public.admin_overview() from public, anon, authenticated, service_role;
grant execute on function public.admin_create_invitation(int), public.admin_revoke_invitation(uuid),
  public.admin_list_invitations(), public.admin_list_users(), public.admin_overview() to authenticated;
create or replace function public.submit_quiz_attempt(p_quiz_id uuid, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  attempt uuid := gen_random_uuid();
  item jsonb;
  question record;
  chosen uuid[];
  expected uuid[];
  seen uuid[] := '{}';
  answer_question_id uuid;
  correct_count int := 0;
  question_count int;
  earned numeric;
  passed boolean;
  results jsonb := '[]'::jsonb;
begin
  if caller is null or not public.is_active() then raise exception 'Authentication required' using errcode = '42501'; end if;
  if jsonb_typeof(p_answers) is distinct from 'array' then
    raise exception 'Answers must be an array' using errcode = '22023';
  end if;
  perform 1 from public.quizzes where id = p_quiz_id for share;
  if not found then raise exception 'Unknown quiz' using errcode = '22023'; end if;
  perform id from public.questions where quiz_id = p_quiz_id order by id for share;
  perform o.id from public.question_options o join public.questions q on q.id = o.question_id
    where q.quiz_id = p_quiz_id order by o.id for share of o;
  select count(*) into question_count from public.questions where quiz_id = p_quiz_id;
  if question_count = 0 then raise exception 'Quiz has no questions' using errcode = '22023'; end if;
  for item in select value from jsonb_array_elements(p_answers) loop
    if jsonb_typeof(item) is distinct from 'object'
      or jsonb_typeof(item -> 'question_id') is distinct from 'string'
      or jsonb_typeof(item -> 'option_ids') is distinct from 'array' then
      raise exception 'Invalid answer' using errcode = '22023';
    end if;
    answer_question_id := (item ->> 'question_id')::uuid;
    if answer_question_id = any(seen) or not exists (select 1 from public.questions q where q.id = answer_question_id and q.quiz_id = p_quiz_id) then
      raise exception 'Duplicate or foreign question' using errcode = '22023';
    end if;
    seen := array_append(seen, answer_question_id);
    if exists (select 1 from jsonb_array_elements(item -> 'option_ids') v where jsonb_typeof(v) <> 'string') then
      raise exception 'Invalid option ID' using errcode = '22023';
    end if;
    select coalesce(array_agg(distinct v::uuid order by v::uuid), '{}'::uuid[])
      into chosen from jsonb_array_elements_text(item -> 'option_ids') v;
    if exists (select 1 from unnest(chosen) v where not exists
      (select 1 from public.question_options o where o.id = v and o.question_id = answer_question_id)) then
      raise exception 'Option does not belong to question' using errcode = '22023';
    end if;
  end loop;
  insert into public.quiz_attempts(id, user_id, quiz_id, correct, total, score)
    values (attempt, caller, p_quiz_id, 0, question_count, 0);
  for question in select * from public.questions where quiz_id = p_quiz_id order by position, id loop
    select coalesce(array_agg(id order by id), '{}'::uuid[]) into expected
      from public.question_options where question_id = question.id and is_correct;
    if cardinality(expected) = 0 or (question.type in ('single', 'true_false') and cardinality(expected) <> 1) then
      raise exception 'Invalid correct option set' using errcode = '22023';
    end if;
    select coalesce(array_agg(distinct v::uuid order by v::uuid), '{}'::uuid[]) into chosen
      from jsonb_array_elements(p_answers) a
      cross join lateral jsonb_array_elements_text(a -> 'option_ids') v
      where (a ->> 'question_id')::uuid = question.id;
    passed := chosen = expected;
    if passed then correct_count := correct_count + 1; end if;
    insert into public.quiz_answers values (attempt, question.id, chosen, passed);
    results := results || jsonb_build_array(jsonb_build_object(
      'question_id', question.id, 'is_correct', passed, 'correct_option_ids', expected,
      'explanation', question.explanation, 'source_document_id', question.source_document_id,
      'page_start', question.page_start, 'page_end', question.page_end));
  end loop;
  earned := round(100.0 * correct_count / question_count, 2);
  update public.quiz_attempts set correct = correct_count, score = earned where id = attempt;
  return jsonb_build_object('attempt_id', attempt, 'correct', correct_count, 'total', question_count, 'score', earned, 'results', results);
end;
$$;

create or replace function public.review_flashcard(p_flashcard_id uuid, p_rating text) returns public.flashcard_reviews
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  reviewed public.flashcard_reviews;
  next_interval int;
begin
  if caller is null or not public.is_active() then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_rating is null or p_rating not in ('again', 'hard', 'good', 'easy') then
    raise exception 'Invalid rating' using errcode = '22023';
  end if;
  perform 1 from public.flashcards where id = p_flashcard_id and (owner_id is null or owner_id = caller) for share;
  if not found then raise exception 'Card is not readable' using errcode = '42501'; end if;
  insert into public.flashcard_reviews(user_id, flashcard_id) values (caller, p_flashcard_id) on conflict do nothing;
  select * into reviewed from public.flashcard_reviews where user_id = caller and flashcard_id = p_flashcard_id for update;
  if p_rating = 'again' then
    reviewed.repetitions := 0;
    next_interval := 1;
    reviewed.ease := greatest(1.3, reviewed.ease - 0.2);
  elsif p_rating = 'hard' then
    next_interval := greatest(1, round(reviewed.interval_days * 1.2)::int);
    reviewed.repetitions := reviewed.repetitions + 1;
    reviewed.ease := greatest(1.3, reviewed.ease - 0.15);
  else
    next_interval := case when reviewed.repetitions = 0 then 1 when reviewed.repetitions = 1 then 6
      else greatest(1, round(reviewed.interval_days * reviewed.ease)::int) end;
    reviewed.repetitions := reviewed.repetitions + 1;
    if p_rating = 'easy' then
      next_interval := greatest(1, round(next_interval * 1.3)::int);
      reviewed.ease := reviewed.ease + 0.15;
    end if;
  end if;
  update public.flashcard_reviews set ease = reviewed.ease, interval_days = next_interval,
    repetitions = reviewed.repetitions, due_at = now() + make_interval(days => next_interval),
    last_rating = p_rating, reviewed_at = now()
    where user_id = caller and flashcard_id = p_flashcard_id returning * into reviewed;
  return reviewed;
end;
$$;

create or replace function public.get_review_queue(p_limit int default 20) returns setof public.flashcards
language plpgsql security definer set search_path = '' as $$
declare caller uuid := auth.uid();
begin
  if caller is null or not public.is_active() then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_limit is null or p_limit < 1 or p_limit > 1000 then
    raise exception 'Limit must be between 1 and 1000' using errcode = '22023';
  end if;
  return query select c.* from public.flashcards c
    left join public.flashcard_reviews r on r.flashcard_id = c.id and r.user_id = caller
    where (c.owner_id is null or c.owner_id = caller) and (r.due_at <= now() or r.flashcard_id is null)
    order by (r.flashcard_id is null), r.due_at, c.created_at, c.id limit p_limit;
end;
$$;


