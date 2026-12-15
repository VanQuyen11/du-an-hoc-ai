insert into public.quizzes(id, lesson_id, title) values
  ('d0000000-0000-0000-0000-000000000001', '33333333-0000-0000-0000-000000000003', 'Round 2');
insert into public.questions(id, quiz_id, type, prompt, explanation, source_document_id, page_start, page_end, position) values
  ('d1000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'single', 'Single', 'Single explanation', '44444444-0000-0000-0000-000000000004', 1, 1, 1),
  ('d1000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000001', 'multiple', 'Multiple', 'Multiple explanation', '44444444-0000-0000-0000-000000000004', 1, 2, 2),
  ('d1000000-0000-0000-0000-000000000003', 'd0000000-0000-0000-0000-000000000001', 'true_false', 'Unanswered', 'Unanswered explanation', null, null, null, 3);
insert into public.question_options(id, question_id, label, is_correct, position) values
  ('d2000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'Right', true, 1),
  ('d2000000-0000-0000-0000-000000000002', 'd1000000-0000-0000-0000-000000000001', 'Wrong', false, 2),
  ('d2000000-0000-0000-0000-000000000003', 'd1000000-0000-0000-0000-000000000002', 'Right A', true, 1),
  ('d2000000-0000-0000-0000-000000000004', 'd1000000-0000-0000-0000-000000000002', 'Right B', true, 2),
  ('d2000000-0000-0000-0000-000000000005', 'd1000000-0000-0000-0000-000000000002', 'Wrong', false, 3),
  ('d2000000-0000-0000-0000-000000000006', 'd1000000-0000-0000-0000-000000000003', 'True', true, 1),
  ('d2000000-0000-0000-0000-000000000007', 'd1000000-0000-0000-0000-000000000003', 'False', false, 2);
insert into public.flashcards(id, lesson_id, owner_id, front, back) values
  ('d3000000-0000-0000-0000-000000000001', '33333333-0000-0000-0000-000000000003', null, 'Again/hard', 'Shared'),
  ('d3000000-0000-0000-0000-000000000002', '33333333-0000-0000-0000-000000000003', null, 'Good/easy', 'Shared'),
  ('d3000000-0000-0000-0000-000000000003', '33333333-0000-0000-0000-000000000003', 'bbbbbbbb-0000-0000-0000-000000000002', 'B private', 'Private'),
  ('d3000000-0000-0000-0000-000000000004', '33333333-0000-0000-0000-000000000003', null, 'Never reviewed', 'Shared'),
  ('d3000000-0000-0000-0000-000000000005', '33333333-0000-0000-0000-000000000003', null, 'Due', 'Shared');
insert into public.flashcard_reviews(user_id, flashcard_id, due_at) values
  ('bbbbbbbb-0000-0000-0000-000000000002', 'd3000000-0000-0000-0000-000000000001', now()),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'd3000000-0000-0000-0000-000000000005', now() - interval '2 days');
insert into public.notes(id, user_id, lesson_id, body_md, updated_at) values
  ('d4000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', '33333333-0000-0000-0000-000000000003', 'B private', now()),
  ('d4000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '33333333-0000-0000-0000-000000000003', 'A private', now() - interval '1 day');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
select public.submit_quiz_attempt('d0000000-0000-0000-0000-000000000001', '[]');
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);

do $$
declare response jsonb; changed int; review public.flashcard_reviews; first_card uuid; target text;
begin
  perform id, quiz_id, type, prompt, difficulty, source_document_id, page_start, page_end, position from public.questions;
  perform id, question_id, label, position from public.question_options;
  begin
    perform is_correct from public.question_options;
    raise exception 'Student read correct options';
  exception when insufficient_privilege then null;
  end;
  begin
    perform explanation from public.questions;
    raise exception 'Student read explanations before submitting';
  exception when insufficient_privilege then null;
  end;
  begin
    perform * from public.question_options;
    raise exception 'SELECT star leaked correct options';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.quiz_attempts(user_id, quiz_id, correct, total, score)
      values (auth.uid(), 'd0000000-0000-0000-0000-000000000001', 3, 3, 100);
    raise exception 'Student forged an attempt';
  exception when insufficient_privilege then null;
  end;
  foreach target in array array['quiz_attempts', 'quiz_answers', 'flashcard_reviews'] loop
    if has_table_privilege('authenticated', 'public.' || target, 'INSERT')
      or has_table_privilege('authenticated', 'public.' || target, 'UPDATE')
      or has_table_privilege('authenticated', 'public.' || target, 'DELETE') then
      raise exception 'Direct activity mutation privilege: %', target;
    end if;
  end loop;
  response := public.submit_quiz_attempt('d0000000-0000-0000-0000-000000000001', '[
    {"question_id":"d1000000-0000-0000-0000-000000000001","option_ids":["d2000000-0000-0000-0000-000000000001"]},
    {"question_id":"d1000000-0000-0000-0000-000000000002","option_ids":["d2000000-0000-0000-0000-000000000003"]}
  ]');
  if (response->>'correct')::int <> 1 or (response->>'total')::int <> 3 or (response->>'score')::numeric <> 33.33 then
    raise exception 'Incorrect exact-set grading: %', response;
  end if;
  if response #>> '{results,0,is_correct}' <> 'true'
    or response #>> '{results,1,is_correct}' <> 'false'
    or response #>> '{results,2,is_correct}' <> 'false'
    or response #>> '{results,0,explanation}' <> 'Single explanation'
    or jsonb_array_length(response #> '{results,1,correct_option_ids}') <> 2 then
    raise exception 'Wrong grading result details';
  end if;
  if (select count(*) from public.quiz_answers where attempt_id = (response->>'attempt_id')::uuid) <> 3
    or (select selected_option_ids from public.quiz_answers where attempt_id = (response->>'attempt_id')::uuid
      and question_id = 'd1000000-0000-0000-0000-000000000003') <> '{}'::uuid[] then
    raise exception 'Missing stored unanswered question';
  end if;
  response := public.submit_quiz_attempt('d0000000-0000-0000-0000-000000000001', '[
    {"question_id":"d1000000-0000-0000-0000-000000000001","option_ids":["d2000000-0000-0000-0000-000000000001","d2000000-0000-0000-0000-000000000001"]},
    {"question_id":"d1000000-0000-0000-0000-000000000002","option_ids":["d2000000-0000-0000-0000-000000000004","d2000000-0000-0000-0000-000000000003"]},
    {"question_id":"d1000000-0000-0000-0000-000000000003","option_ids":["d2000000-0000-0000-0000-000000000006"]}
  ]');
  if (response->>'score')::numeric <> 100 then raise exception 'Sets must ignore order and duplicates'; end if;
  begin
    perform public.submit_quiz_attempt('d0000000-0000-0000-0000-000000000001', '[{"question_id":"d1000000-0000-0000-0000-000000000001","option_ids":["d2000000-0000-0000-0000-000000000006"]}]');
    raise exception 'Foreign option accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.submit_quiz_attempt('d0000000-0000-0000-0000-000000000001', 'null');
    raise exception 'Null answers accepted';
  exception when invalid_parameter_value then null;
  end;
  if exists (select 1 from public.notes where user_id <> auth.uid())
    or exists (select 1 from public.quiz_attempts where user_id <> auth.uid())
    or exists (select 1 from public.flashcard_reviews where user_id <> auth.uid()) then
    raise exception 'A read private activity of B';
  end if;
  if (select count(*) from public.quiz_answers) <> 6 then raise exception 'A read B answers'; end if;
  update public.notes set body_md = 'Forbidden' where user_id <> auth.uid();
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'A changed B note'; end if;
  update public.notes set body_md = 'Updated' where user_id = auth.uid();
  if (select updated_at from public.notes where id = 'd4000000-0000-0000-0000-000000000002') <> now() then
    raise exception 'Note updated_at trigger failed';
  end if;
  update public.flashcards set front = 'Forbidden' where owner_id is null;
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Student edited a shared card'; end if;
  begin
    insert into public.flashcards(lesson_id, front, back) values ('33333333-0000-0000-0000-000000000003', 'Shared forgery', 'Forbidden');
    raise exception 'Student created a shared card';
  exception when insufficient_privilege then null;
  end;
  insert into public.flashcards(id, lesson_id, owner_id, front, back) values
    ('d3000000-0000-0000-0000-000000000006', '33333333-0000-0000-0000-000000000003', auth.uid(), 'Mine', 'Allowed');
  update public.flashcards set front = 'Updated mine' where id = 'd3000000-0000-0000-0000-000000000006';
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Owner card update failed'; end if;
  begin
    update public.flashcards set owner_id = null where id = 'd3000000-0000-0000-0000-000000000006';
    raise exception 'Student converted personal card to shared';
  exception when insufficient_privilege then null;
  end;
  select id into first_card from public.get_review_queue(20) limit 1;
  if first_card <> 'd3000000-0000-0000-0000-000000000005' then raise exception 'Due cards must precede never reviewed'; end if;
  if exists (select 1 from public.get_review_queue(20) where owner_id is not null and owner_id <> auth.uid()) then
    raise exception 'Queue leaked another user card';
  end if;
  review := public.review_flashcard('d3000000-0000-0000-0000-000000000001', 'again');
  if review.ease <> 2.3 or review.interval_days <> 1 or review.repetitions <> 0
    or review.due_at <> now() + interval '1 day' or review.last_rating <> 'again' or review.reviewed_at <> now() then
    raise exception 'Again SM-2 mismatch: %', review;
  end if;
  review := public.review_flashcard('d3000000-0000-0000-0000-000000000001', 'hard');
  if review.ease <> 2.15 or review.interval_days <> 1 or review.repetitions <> 1 then raise exception 'Hard SM-2 mismatch: %', review; end if;
  review := public.review_flashcard('d3000000-0000-0000-0000-000000000002', 'good');
  if review.ease <> 2.5 or review.interval_days <> 1 or review.repetitions <> 1 then raise exception 'First good mismatch'; end if;
  review := public.review_flashcard('d3000000-0000-0000-0000-000000000002', 'good');
  if review.ease <> 2.5 or review.interval_days <> 6 or review.repetitions <> 2 then raise exception 'Second good mismatch'; end if;
  review := public.review_flashcard('d3000000-0000-0000-0000-000000000002', 'good');
  if review.ease <> 2.5 or review.interval_days <> 15 or review.repetitions <> 3 then raise exception 'Third good mismatch'; end if;
  review := public.review_flashcard('d3000000-0000-0000-0000-000000000002', 'easy');
  if review.ease <> 2.65 or review.interval_days <> 49 or review.repetitions <> 4 then raise exception 'Easy SM-2 mismatch: %', review; end if;
  review := public.review_flashcard('d3000000-0000-0000-0000-000000000002', 'hard');
  if review.ease <> 2.5 or review.interval_days <> 59 then raise exception 'Hard interval multiplier mismatch'; end if;
  for changed in 1..20 loop
    review := public.review_flashcard('d3000000-0000-0000-0000-000000000001', 'again');
  end loop;
  if review.ease <> 1.3 then raise exception 'Ease floor mismatch'; end if;
  if exists (select 1 from public.get_review_queue(20) where id = 'd3000000-0000-0000-0000-000000000002') then
    raise exception 'Future review was queued';
  end if;
  begin
    perform public.review_flashcard('d3000000-0000-0000-0000-000000000003', 'good');
    raise exception 'Reviewed another user personal card';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.review_flashcard('d3000000-0000-0000-0000-000000000001', 'invalid');
    raise exception 'Invalid rating accepted';
  exception when invalid_parameter_value then null;
  end;
end;
$$;

reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
begin
  if has_function_privilege('anon', 'public.submit_quiz_attempt(uuid,jsonb)', 'EXECUTE')
    or has_function_privilege('anon', 'public.review_flashcard(uuid,text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.get_review_queue(int)', 'EXECUTE') then
    raise exception 'Anonymous can execute learning RPC';
  end if;
end;
$$;
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","role":"authenticated"}', true);
do $$
declare changed int;
begin
  update public.flashcards set front = 'Admin allowed' where id = 'd3000000-0000-0000-0000-000000000001';
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Admin cannot manage shared card'; end if;
  if exists (select 1 from public.notes) or exists (select 1 from public.quiz_attempts) or exists (select 1 from public.flashcard_reviews) then
    raise exception 'Admin read private student activity';
  end if;
end;
$$;
reset role;
