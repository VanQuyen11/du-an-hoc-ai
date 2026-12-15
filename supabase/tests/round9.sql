begin;

insert into auth.users(id, email, raw_user_meta_data) values
  ('e9000000-0000-4000-8000-000000000001','round9-active@example.invalid','{}'),
  ('e9000000-0000-4000-8000-000000000002','round9-locked@example.invalid','{}');
update public.profiles set locked_at = now() where id = 'e9000000-0000-4000-8000-000000000002';
insert into public.courses(id,slug,title) values
  ('e9100000-0000-4000-8000-000000000001','round9','Round 9'),
  ('e9100000-0000-4000-8000-000000000002','round9-other','Other course');
insert into public.modules(id,course_id,slug,title) values
  ('e9200000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000001','round9','Module'),
  ('e9200000-0000-4000-8000-000000000002','e9100000-0000-4000-8000-000000000002','round9-other','Other module');
insert into public.lessons(id,module_id,slug,title,content_md) values
  ('e9300000-0000-4000-8000-000000000001','e9200000-0000-4000-8000-000000000001','round9','Current lesson','lexicalmatch foundations middle ending'),
  ('e9300000-0000-4000-8000-000000000002','e9200000-0000-4000-8000-000000000001','round9-sibling','Sibling lesson','lexicalmatch siblingonly'),
  ('e9300000-0000-4000-8000-000000000003','e9200000-0000-4000-8000-000000000002','round9-other','Other lesson','lexicalmatch siblingonly');
insert into public.lesson_chunks(id,lesson_id,position,heading,text,embedding) values
  ('e9400000-0000-4000-8000-000000000003','e9300000-0000-4000-8000-000000000001',0,'Intro','lexicalmatch foundations',array_fill(0.1::real,array[768])::extensions.vector),
  ('e9400000-0000-4000-8000-000000000001','e9300000-0000-4000-8000-000000000001',1,'Middle','middle',array_fill(0.1::real,array[768])::extensions.vector),
  ('e9400000-0000-4000-8000-000000000002','e9300000-0000-4000-8000-000000000001',2,'End','ending',array_fill(0.1::real,array[768])::extensions.vector),
  ('e9400000-0000-4000-8000-000000000004','e9300000-0000-4000-8000-000000000002',0,'Related','lexicalmatch siblingonly',array_fill(0.1::real,array[768])::extensions.vector),
  ('e9400000-0000-4000-8000-000000000005','e9300000-0000-4000-8000-000000000003',0,'Other','lexicalmatch siblingonly',array_fill(0.1::real,array[768])::extensions.vector);

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"e9000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
do $$
declare ids uuid[]; scores double precision[]; invalid_query text; dimensions int;
begin
  select array_agg(chunk_id order by ordinality), array_agg(score order by ordinality) into ids, scores
    from public.retrieve_lesson_chunks('e9300000-0000-4000-8000-000000000001','lexicalmatch',null) with ordinality as hits;
  if ids is distinct from array['e9400000-0000-4000-8000-000000000003','e9400000-0000-4000-8000-000000000004']::uuid[] then
    raise exception 'Null embedding did not return only lexical matches in tier order: %', ids; end if;
  if abs(scores[1] - 1.0 / 61) > 0.000000001 or abs(scores[2] - 1.0 / 61) > 0.000000001 then
    raise exception 'Null embedding included semantic scores: %', scores; end if;
  select array_agg(chunk_id order by ordinality) into ids
    from public.retrieve_lesson_chunks('e9300000-0000-4000-8000-000000000001','unmatchedtoken',null) with ordinality as hits;
  if ids is distinct from array['e9400000-0000-4000-8000-000000000003','e9400000-0000-4000-8000-000000000001','e9400000-0000-4000-8000-000000000002']::uuid[] then
    raise exception 'Lesson fallback did not follow chunk position: %', ids; end if;
  select array_agg(chunk_id order by ordinality) into ids
    from public.retrieve_lesson_chunks('e9300000-0000-4000-8000-000000000001','siblingonly',null) with ordinality as hits;
  if ids is distinct from array['e9400000-0000-4000-8000-000000000003','e9400000-0000-4000-8000-000000000001','e9400000-0000-4000-8000-000000000002','e9400000-0000-4000-8000-000000000004']::uuid[] then
    raise exception 'Sibling lexical matches suppressed current lesson fallback or crossed courses: %', ids; end if;
  select array_agg(chunk_id order by ordinality) into ids
    from public.retrieve_lesson_chunks('e9300000-0000-4000-8000-000000000001','unmatchedtoken',null,2) with ordinality as hits;
  if ids is distinct from array['e9400000-0000-4000-8000-000000000003','e9400000-0000-4000-8000-000000000001']::uuid[] then
    raise exception 'Fallback ignored result limit: %', ids; end if;
  select array_agg(chunk_id order by ordinality), array_agg(score order by ordinality) into ids, scores
    from public.retrieve_lesson_chunks('e9300000-0000-4000-8000-000000000001','lexicalmatch',array_fill(0.1::real,array[768])::extensions.vector) with ordinality as hits;
  if ids is distinct from array['e9400000-0000-4000-8000-000000000003','e9400000-0000-4000-8000-000000000001','e9400000-0000-4000-8000-000000000002','e9400000-0000-4000-8000-000000000004']::uuid[] then
    raise exception 'Hybrid retrieval tiering changed: %', ids; end if;
  if abs(scores[1] - (1.0 / 61 + 1.0 / 63)) > 0.000000001 or abs(scores[4] - 2.0 / 61) > 0.000000001 then
    raise exception 'Hybrid fusion changed: %', scores; end if;
  foreach dimensions in array array[767,769] loop
    begin
      perform public.retrieve_lesson_chunks('e9300000-0000-4000-8000-000000000001','lexicalmatch',array_fill(0.1::real,array[dimensions])::extensions.vector);
      raise exception 'Invalid embedding dimensions accepted: %', dimensions;
    exception when invalid_parameter_value then null; end;
  end loop;
  foreach invalid_query in array array[null::text,'   ',repeat('x',2001)] loop
    begin
      perform public.retrieve_lesson_chunks('e9300000-0000-4000-8000-000000000001',invalid_query,null);
      raise exception 'Invalid lexical query accepted';
    exception when invalid_parameter_value then null; end;
  end loop;
  if exists (select 1 from public.retrieve_lesson_chunks('e9300000-0000-4000-8000-000000000099','lexicalmatch',null)) then
    raise exception 'Missing lesson returned chunks'; end if;
end;
$$;

select set_config('request.jwt.claims','{"sub":"e9000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
do $$
begin
  if exists (select 1 from public.retrieve_lesson_chunks('e9300000-0000-4000-8000-000000000001','lexicalmatch',null))
    or exists (select 1 from public.retrieve_lesson_chunks('e9300000-0000-4000-8000-000000000001','unmatchedtoken',null))
    or exists (select 1 from public.retrieve_lesson_chunks('e9300000-0000-4000-8000-000000000001','lexicalmatch',array_fill(0.1::real,array[768])::extensions.vector)) then
    raise exception 'Locked account received chunks'; end if;
end;
$$;

set local role anon;
select set_config('request.jwt.claims','{"role":"anon"}',true);
do $$
begin
  if exists (select 1 from public.retrieve_lesson_chunks('e9300000-0000-4000-8000-000000000001','lexicalmatch',null))
    or exists (select 1 from public.retrieve_lesson_chunks('e9300000-0000-4000-8000-000000000001','unmatchedtoken',null))
    or exists (select 1 from public.retrieve_lesson_chunks('e9300000-0000-4000-8000-000000000001','lexicalmatch',array_fill(0.1::real,array[768])::extensions.vector)) then
    raise exception 'Anonymous caller received chunks'; end if;
end;
$$;
reset role;

rollback;
