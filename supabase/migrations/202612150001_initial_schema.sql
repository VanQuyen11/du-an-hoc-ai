create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  role text not null default 'student' check (role in ('admin', 'student')),
  created_at timestamptz not null default now()
);

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  description text,
  level text check (level in ('beginner', 'intermediate', 'advanced')),
  estimated_minutes int check (estimated_minutes >= 0),
  position int not null default 0 check (position >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.modules (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  slug text not null,
  title text not null,
  description text,
  position int not null default 0 check (position >= 0),
  unique (course_id, slug)
);

create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.modules(id) on delete cascade,
  slug text not null,
  title text not null,
  summary text,
  objectives text[] not null default '{}',
  prerequisites text[] not null default '{}',
  content_md text,
  key_takeaways text[] not null default '{}',
  estimated_minutes int check (estimated_minutes >= 0),
  difficulty text check (difficulty in ('beginner', 'intermediate', 'advanced')),
  position int not null default 0 check (position >= 0),
  unique (module_id, slug)
);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  storage_path text not null,
  sha256 text not null unique check (sha256 ~ '^[0-9a-f]{64}$'),
  mime_type text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  page_count int check (page_count > 0),
  shareable boolean not null default false
);

create table public.lesson_sources (
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  document_id uuid not null references public.documents(id) on delete cascade,
  page_start int not null check (page_start >= 1),
  page_end int not null check (page_end >= page_start),
  primary key (lesson_id, document_id, page_start)
);

create table public.videos (
  id uuid primary key default gen_random_uuid(),
  youtube_id text not null unique check (youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  title text not null,
  channel text,
  duration_seconds int check (duration_seconds >= 0),
  language text,
  status text not null default 'unverified' check (status in ('verified', 'unverified', 'unavailable')),
  verified_at timestamptz,
  check (status <> 'verified' or verified_at is not null)
);

create table public.lesson_videos (
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  video_id uuid not null references public.videos(id) on delete cascade,
  role text not null check (role in ('primary', 'supplementary')),
  score numeric,
  reason text,
  primary key (lesson_id, video_id)
);

create table public.learning_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  status text not null default 'not_started' check (status in ('not_started', 'in_progress', 'completed')),
  last_video_seconds int not null default 0 check (last_video_seconds >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid not null references auth.users(id),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  used_by uuid references auth.users(id),
  used_at timestamptz,
  check (used_by is null or used_at is not null)
);

create index modules_course_position_idx on public.modules(course_id, position);
create index lessons_module_position_idx on public.lessons(module_id, position);
create index courses_position_idx on public.courses(position);
create index lesson_sources_document_idx on public.lesson_sources(document_id);
create index lesson_videos_video_idx on public.lesson_videos(video_id);
create index learning_progress_lesson_idx on public.learning_progress(lesson_id);
create index invitations_created_by_idx on public.invitations(created_by);
create index invitations_used_by_idx on public.invitations(used_by);
create unique index lesson_videos_one_primary_idx on public.lesson_videos(lesson_id) where role = 'primary';

create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger courses_updated_at before update on public.courses
for each row execute function public.touch_updated_at();
create trigger learning_progress_updated_at before update on public.learning_progress
for each row execute function public.touch_updated_at();

create function public.create_signup_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, display_name, role)
  values (new.id, left(new.raw_user_meta_data ->> 'display_name', 100), 'student');
  return new;
end;
$$;

create trigger auth_user_profile after insert on auth.users
for each row execute function public.create_signup_profile();

create function public.protect_profile_role() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.role is distinct from old.role
     and coalesce(auth.role(), '') <> 'service_role'
     and current_user not in ('postgres', 'supabase_admin') then
    raise exception 'Role changes require a trusted database administrator' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger profiles_protect_role before update on public.profiles
for each row execute function public.protect_profile_role();

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated, service_role;
revoke all on function public.create_signup_profile() from public;
revoke all on function public.protect_profile_role() from public;
revoke all on function public.touch_updated_at() from public;

alter table public.profiles enable row level security;
alter table public.courses enable row level security;
alter table public.modules enable row level security;
alter table public.lessons enable row level security;
alter table public.documents enable row level security;
alter table public.lesson_sources enable row level security;
alter table public.videos enable row level security;
alter table public.lesson_videos enable row level security;
alter table public.learning_progress enable row level security;
alter table public.invitations enable row level security;

revoke all on public.profiles, public.courses, public.modules, public.lessons, public.documents,
  public.lesson_sources, public.videos, public.lesson_videos, public.learning_progress, public.invitations from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;
grant select, insert, update, delete on public.courses, public.modules, public.lessons, public.documents,
  public.lesson_sources, public.videos, public.lesson_videos, public.learning_progress, public.invitations to authenticated;
grant all on public.profiles, public.courses, public.modules, public.lessons, public.documents,
  public.lesson_sources, public.videos, public.lesson_videos, public.learning_progress, public.invitations to service_role;

create policy profiles_read on public.profiles for select to authenticated
using (id = (select auth.uid()) or (select public.is_admin()));
create policy profiles_update_name on public.profiles for update to authenticated
using (id = (select auth.uid())) with check (id = (select auth.uid()));

do $$
declare target text;
begin
  foreach target in array array['courses', 'modules', 'lessons', 'documents', 'lesson_sources', 'videos', 'lesson_videos'] loop
    execute format('create policy content_read on public.%I for select to authenticated using (true)', target);
    execute format('create policy content_insert on public.%I for insert to authenticated with check ((select public.is_admin()))', target);
    execute format('create policy content_update on public.%I for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))', target);
    execute format('create policy content_delete on public.%I for delete to authenticated using ((select public.is_admin()))', target);
  end loop;
end;
$$;

create policy progress_owner on public.learning_progress for all to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy invitations_admin_read on public.invitations for select to authenticated
using ((select public.is_admin()));
create policy invitations_admin_insert on public.invitations for insert to authenticated
with check ((select public.is_admin()) and created_by = (select auth.uid()) and used_at is null and used_by is null);
create policy invitations_admin_update on public.invitations for update to authenticated
using ((select public.is_admin())) with check ((select public.is_admin()));
revoke update on public.invitations from authenticated;
grant update (revoked_at) on public.invitations to authenticated;

create function public.check_source_pages() returns trigger
language plpgsql set search_path = '' as $$
declare pages integer;
begin
  select page_count into pages from public.documents where id = new.document_id for share;
  if pages is null or new.page_end > pages then
    raise exception 'Citation requires a document with known pages and a valid page range' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.check_source_pages() from public;
create trigger lesson_sources_check_pages before insert or update on public.lesson_sources
for each row execute function public.check_source_pages();

create function public.protect_document_pages() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.page_count is distinct from old.page_count and exists (
    select 1 from public.lesson_sources
    where document_id = old.id and (new.page_count is null or page_end > new.page_count)
  ) then
    raise exception 'Document page count would invalidate existing citations' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.protect_document_pages() from public;
create trigger documents_protect_pages before update on public.documents
for each row execute function public.protect_document_pages();

insert into storage.buckets(id, name, public, file_size_limit)
values ('documents', 'documents', false, 52428800);

create policy documents_private_read on storage.objects for select to authenticated
using (bucket_id = 'documents');
create policy documents_admin_insert on storage.objects for insert to authenticated
with check (bucket_id = 'documents' and (select public.is_admin()));
create policy documents_admin_update on storage.objects for update to authenticated
using (bucket_id = 'documents' and (select public.is_admin()))
with check (bucket_id = 'documents' and (select public.is_admin()));
create policy documents_admin_delete on storage.objects for delete to authenticated
using (bucket_id = 'documents' and (select public.is_admin()));
