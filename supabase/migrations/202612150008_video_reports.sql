create table public.video_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  video_id uuid not null references public.videos(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  reason text not null check (reason in ('unplayable', 'wrong_content', 'other')),
  comment text check (char_length(comment) <= 500),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id),
  constraint video_report_resolution check ((resolved_at is null) = (resolved_by is null))
);

create unique index video_reports_one_open_per_user_video
  on public.video_reports(reporter_id, video_id) where resolved_at is null;
create index video_reports_open_video on public.video_reports(video_id, created_at) where resolved_at is null;
create index video_reports_lesson on public.video_reports(lesson_id);

alter table public.video_reports enable row level security;
revoke all on public.video_reports from public, anon, authenticated;
grant select on public.video_reports to authenticated;
grant insert (video_id, lesson_id, reason, comment) on public.video_reports to authenticated;
grant update (resolved_at) on public.video_reports to authenticated;
grant all on public.video_reports to service_role;

create policy active_account on public.video_reports as restrictive for all to authenticated
  using ((select public.is_active())) with check ((select public.is_active()));
create policy video_reports_read on public.video_reports for select to authenticated
  using (reporter_id = (select auth.uid()) or (select public.is_admin()));
create policy video_reports_insert on public.video_reports for insert to authenticated
  with check (
    reporter_id = (select auth.uid()) and resolved_at is null and resolved_by is null
    and exists (select 1 from public.lesson_videos lv where lv.lesson_id = video_reports.lesson_id and lv.video_id = video_reports.video_id)
  );
create policy video_reports_resolve on public.video_reports for update to authenticated
  using ((select public.is_admin()) and resolved_at is null)
  with check ((select public.is_admin()) and resolved_at is not null and resolved_by = (select auth.uid()));

create function public.stamp_video_report_resolution() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Admin required' using errcode = '42501';
  end if;
  if new.resolved_at is null then
    raise exception 'Resolution timestamp required' using errcode = '22023';
  end if;
  new.resolved_at := clock_timestamp();
  new.resolved_by := auth.uid();
  return new;
end;
$$;
revoke all on function public.stamp_video_report_resolution() from public, anon, authenticated;
create trigger video_report_resolution before update on public.video_reports
  for each row execute function public.stamp_video_report_resolution();
