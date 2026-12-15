create or replace function public.retrieve_lesson_chunks(p_lesson_id uuid, p_query text, p_embedding extensions.vector(768), p_limit int default 6)
returns table (chunk_id uuid, lesson_id uuid, lesson_title text, module_title text, heading text, text text,
  course_slug text, module_slug text, lesson_slug text, sources jsonb, score double precision)
language plpgsql stable security invoker set search_path = '' as $$
declare mid uuid; cid uuid; query tsquery;
begin
  if auth.uid() is null then return; end if;
  if not public.is_active() then return; end if;
  if p_query is null or char_length(trim(p_query)) not between 1 and 2000
    or (p_embedding is not null and extensions.vector_dims(p_embedding) <> 768) then raise exception 'Invalid query' using errcode = '22023'; end if;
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
      where p_embedding is not null and m.course_id = cid and
        case tier.n when 0 then l.id = p_lesson_id when 1 then l.module_id = mid and l.id <> p_lesson_id else l.module_id <> mid end
      order by ch.embedding operator(extensions.<=>) p_embedding limit 30
    ) hits
  ), lesson_fallback as (
    select ch.id, 0 n, row_number() over (order by ch.position, ch.id) r
    from public.lesson_chunks ch
    where p_embedding is null and ch.lesson_id = p_lesson_id and not exists (select 1 from lexical where n = 0)
    order by ch.position, ch.id limit 30
  ), fused as (
    select ranks.id, min(ranks.n) tier, sum(1.0 / (60 + ranks.r))::double precision s
    from (select * from lexical union all select * from semantic union all select * from lesson_fallback) ranks group by ranks.id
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

revoke all on function public.retrieve_lesson_chunks(uuid,text,extensions.vector,int) from public, anon, authenticated, service_role;
grant execute on function public.retrieve_lesson_chunks(uuid,text,extensions.vector,int) to anon, authenticated;
