create table public.quizzes (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  title text not null,
  kind text not null default 'practice' check (kind in ('practice', 'chapter_test')),
  position int not null default 0 check (position >= 0)
);

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  type text not null check (type in ('single', 'multiple', 'true_false')),
  prompt text not null,
  explanation text,
  difficulty text check (difficulty in ('beginner', 'intermediate', 'advanced')),
  source_document_id uuid references public.documents(id),
  page_start int,
  page_end int,
  position int not null default 0 check (position >= 0),
  check ((source_document_id is null and page_start is null and page_end is null)
    or (source_document_id is not null and page_start is not null and page_end is not null
      and page_start >= 1 and page_end >= page_start))
);

create table public.question_options (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions(id) on delete cascade,
  label text not null,
  is_correct boolean not null,
  position int not null default 0 check (position >= 0)
);

create table public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  quiz_id uuid not null references public.quizzes(id),
  correct int not null check (correct >= 0),
  total int not null check (total > 0 and correct <= total),
  score numeric not null check (score between 0 and 100),
  submitted_at timestamptz not null default now()
);

create table public.quiz_answers (
  attempt_id uuid not null references public.quiz_attempts(id) on delete cascade,
  question_id uuid not null references public.questions(id),
  selected_option_ids uuid[] not null,
  is_correct boolean not null,
  primary key (attempt_id, question_id)
);

create table public.flashcards (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  owner_id uuid references auth.users(id) on delete cascade,
  front text not null,
  back text not null,
  source_document_id uuid references public.documents(id),
  page_start int,
  page_end int,
  created_at timestamptz not null default now(),
  check ((source_document_id is null and page_start is null and page_end is null)
    or (source_document_id is not null and page_start is not null and page_end is not null
      and page_start >= 1 and page_end >= page_start))
);

create table public.flashcard_reviews (
  user_id uuid not null references auth.users(id) on delete cascade,
  flashcard_id uuid not null references public.flashcards(id) on delete cascade,
  ease numeric not null default 2.5 check (ease >= 1.3),
  interval_days int not null default 0 check (interval_days >= 0),
  repetitions int not null default 0 check (repetitions >= 0),
  due_at timestamptz not null default now(),
  last_rating text check (last_rating in ('again', 'hard', 'good', 'easy')),
  reviewed_at timestamptz,
  primary key (user_id, flashcard_id)
);

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  video_seconds int check (video_seconds >= 0),
  body_md text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index quizzes_lesson_position_idx on public.quizzes(lesson_id, position);
create index questions_quiz_position_idx on public.questions(quiz_id, position);
create index questions_document_idx on public.questions(source_document_id);
create index question_options_question_position_idx on public.question_options(question_id, position);
create index quiz_attempts_user_submitted_idx on public.quiz_attempts(user_id, submitted_at desc);
create index quiz_attempts_quiz_idx on public.quiz_attempts(quiz_id);
create index quiz_answers_question_idx on public.quiz_answers(question_id);
create index flashcards_lesson_idx on public.flashcards(lesson_id);
create index flashcards_owner_idx on public.flashcards(owner_id);
create index flashcards_document_idx on public.flashcards(source_document_id);
create index flashcard_reviews_user_due_idx on public.flashcard_reviews(user_id, due_at);
create index flashcard_reviews_card_idx on public.flashcard_reviews(flashcard_id);
create index notes_user_lesson_idx on public.notes(user_id, lesson_id);
create index notes_lesson_idx on public.notes(lesson_id);

create trigger notes_updated_at before update on public.notes
for each row execute function public.touch_updated_at();

create function public.check_activity_source_pages() returns trigger
language plpgsql set search_path = '' as $$
declare pages int;
begin
  if new.source_document_id is not null then
    select page_count into pages from public.documents where id = new.source_document_id for share;
    if pages is null or new.page_end > pages then
      raise exception 'Invalid source page range' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.check_activity_source_pages() from public, anon, authenticated;
create trigger questions_check_pages before insert or update on public.questions
for each row execute function public.check_activity_source_pages();
create trigger flashcards_check_pages before insert or update on public.flashcards
for each row execute function public.check_activity_source_pages();

create function public.protect_activity_document_pages() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.page_count is distinct from old.page_count and (
    exists (select 1 from public.questions where source_document_id = old.id and (new.page_count is null or page_end > new.page_count))
    or exists (select 1 from public.flashcards where source_document_id = old.id and (new.page_count is null or page_end > new.page_count))
  ) then
    raise exception 'Document page count would invalidate activity citations' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.protect_activity_document_pages() from public, anon, authenticated;
create trigger documents_protect_activity_pages before update on public.documents
for each row execute function public.protect_activity_document_pages();

do $$
declare target text;
begin
  foreach target in array array['quizzes', 'questions', 'question_options', 'quiz_attempts', 'quiz_answers', 'flashcards', 'flashcard_reviews', 'notes'] loop
    execute format('alter table public.%I enable row level security', target);
    execute format('revoke all on public.%I from public, anon, authenticated', target);
    execute format('grant all on public.%I to service_role', target);
  end loop;
  foreach target in array array['quizzes', 'questions', 'question_options'] loop
    execute format('create policy content_read on public.%I for select to authenticated using (true)', target);
    execute format('create policy content_insert on public.%I for insert to authenticated with check ((select public.is_admin()))', target);
    execute format('create policy content_update on public.%I for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))', target);
    execute format('create policy content_delete on public.%I for delete to authenticated using ((select public.is_admin()))', target);
    execute format('grant insert, update, delete on public.%I to authenticated', target);
  end loop;
end;
$$;

grant select on public.quizzes, public.quiz_attempts, public.quiz_answers, public.flashcard_reviews to authenticated;
revoke insert, update, delete on public.quiz_attempts, public.quiz_answers, public.flashcard_reviews from service_role;
grant select (id, quiz_id, type, prompt, difficulty, source_document_id, page_start, page_end, position) on public.questions to authenticated;
grant select (id, question_id, label, position) on public.question_options to authenticated;
grant select, insert, update, delete on public.flashcards, public.notes to authenticated;

create policy attempts_owner_read on public.quiz_attempts for select to authenticated
using (user_id = (select auth.uid()));
create policy answers_owner_read on public.quiz_answers for select to authenticated
using (exists (select 1 from public.quiz_attempts a where a.id = attempt_id and a.user_id = (select auth.uid())));
create policy cards_read on public.flashcards for select to authenticated
using (owner_id is null or owner_id = (select auth.uid()));
create policy cards_insert on public.flashcards for insert to authenticated
with check (owner_id = (select auth.uid()) or (owner_id is null and (select public.is_admin())));
create policy cards_update on public.flashcards for update to authenticated
using (owner_id = (select auth.uid()) or (owner_id is null and (select public.is_admin())))
with check (owner_id = (select auth.uid()) or (owner_id is null and (select public.is_admin())));
create policy cards_delete on public.flashcards for delete to authenticated
using (owner_id = (select auth.uid()) or (owner_id is null and (select public.is_admin())));
create policy reviews_owner_read on public.flashcard_reviews for select to authenticated
using (user_id = (select auth.uid()));
create policy notes_owner on public.notes for all to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create function public.submit_quiz_attempt(p_quiz_id uuid, p_answers jsonb) returns jsonb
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
  if caller is null then raise exception 'Authentication required' using errcode = '42501'; end if;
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

create function public.review_flashcard(p_flashcard_id uuid, p_rating text) returns public.flashcard_reviews
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  reviewed public.flashcard_reviews;
  next_interval int;
begin
  if caller is null then raise exception 'Authentication required' using errcode = '42501'; end if;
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

create function public.get_review_queue(p_limit int default 20) returns setof public.flashcards
language plpgsql security definer set search_path = '' as $$
declare caller uuid := auth.uid();
begin
  if caller is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_limit is null or p_limit < 1 or p_limit > 1000 then
    raise exception 'Limit must be between 1 and 1000' using errcode = '22023';
  end if;
  return query select c.* from public.flashcards c
    left join public.flashcard_reviews r on r.flashcard_id = c.id and r.user_id = caller
    where (c.owner_id is null or c.owner_id = caller) and (r.due_at <= now() or r.flashcard_id is null)
    order by (r.flashcard_id is null), r.due_at, c.created_at, c.id limit p_limit;
end;
$$;

revoke all on function public.submit_quiz_attempt(uuid, jsonb), public.review_flashcard(uuid, text), public.get_review_queue(int) from public, anon, authenticated, service_role;
grant execute on function public.submit_quiz_attempt(uuid, jsonb), public.review_flashcard(uuid, text), public.get_review_queue(int) to authenticated;
