create table public.study_groups (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 100),
  description text not null default '' check (char_length(description) <= 2000),
  invite_code_hash text unique check (invite_code_hash ~ '^[0-9a-f]{64}$'),
  invite_expires_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.group_members (
  group_id uuid not null references public.study_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  progress_shared boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

alter table public.study_groups add constraint group_owner_membership
  foreign key (id, owner_id) references public.group_members(group_id, user_id) deferrable initially deferred;

create table public.group_threads (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.study_groups(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 200),
  body_md text not null check (char_length(trim(body_md)) between 1 and 20000),
  is_question boolean not null default true,
  accepted_comment_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.group_comments (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.group_threads(id) on delete cascade,
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  parent_id uuid,
  body_md text not null check (char_length(trim(body_md)) between 1 and 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, thread_id),
  foreign key (parent_id, thread_id) references public.group_comments(id, thread_id) on delete cascade,
  check (parent_id is null or parent_id <> id)
);

alter table public.group_threads add foreign key (accepted_comment_id)
  references public.group_comments(id) on delete set null;

create table public.group_note_shares (
  group_id uuid not null,
  note_id uuid not null references public.notes(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (group_id, note_id),
  foreign key (group_id, user_id) references public.group_members(group_id, user_id) on delete cascade
);

create table public.group_goals (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.study_groups(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 300),
  module_id uuid references public.modules(id) on delete cascade,
  due_date date not null,
  created_at timestamptz not null default now()
);

create index group_members_user_idx on public.group_members(user_id, group_id);
create index study_groups_owner_idx on public.study_groups(owner_id);
create index group_threads_group_lesson_idx on public.group_threads(group_id, lesson_id, created_at desc);
create index group_threads_lesson_idx on public.group_threads(lesson_id, created_at desc);
create index group_threads_author_idx on public.group_threads(author_id);
create index group_threads_answer_idx on public.group_threads(accepted_comment_id);
create index group_comments_thread_idx on public.group_comments(thread_id, created_at);
create index group_comments_parent_idx on public.group_comments(parent_id, thread_id);
create index group_comments_author_idx on public.group_comments(author_id);
create index group_note_shares_note_idx on public.group_note_shares(note_id);
create index group_note_shares_member_idx on public.group_note_shares(group_id, user_id);
create index group_goals_group_idx on public.group_goals(group_id, due_date);
create index group_goals_module_idx on public.group_goals(module_id);

create function public.is_group_member(p_group_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_active() and exists (
    select 1 from public.group_members where group_id = p_group_id and user_id = auth.uid()
  );
$$;

create function public.is_group_owner(p_group_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_active() and exists (
    select 1 from public.study_groups where id = p_group_id and owner_id = auth.uid()
  );
$$;

create function public.can_read_group_thread(p_thread_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.group_threads where id = p_thread_id and public.is_group_member(group_id));
$$;

create function public.check_group_reply() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.parent_id is not null and not exists (
    select 1 from public.group_comments c where c.id = new.parent_id and c.thread_id = new.thread_id and c.parent_id is null
  ) then
    raise exception 'Replies support one level only' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.check_group_reply() from public, anon, authenticated;
create trigger group_comments_check_reply before insert on public.group_comments
for each row execute function public.check_group_reply();
create trigger group_threads_updated_at before update on public.group_threads
for each row execute function public.touch_updated_at();
create trigger group_comments_updated_at before update on public.group_comments
for each row execute function public.touch_updated_at();

do $$
declare target text;
begin
  foreach target in array array['study_groups','group_members','group_threads','group_comments','group_note_shares','group_goals'] loop
    execute format('alter table public.%I enable row level security', target);
    execute format('revoke all on public.%I from public, anon, authenticated', target);
    execute format('grant all on public.%I to service_role', target);
    execute format('create policy active_account on public.%I as restrictive for all to authenticated using ((select public.is_active())) with check ((select public.is_active()))', target);
  end loop;
end;
$$;

grant select (id, owner_id, name, description, invite_expires_at, created_at) on public.study_groups to authenticated;
grant update (name, description) on public.study_groups to authenticated;
grant delete on public.study_groups to authenticated;
grant select on public.group_members, public.group_threads, public.group_comments, public.group_note_shares, public.group_goals to authenticated;
grant update (progress_shared) on public.group_members to authenticated;
grant insert (group_id, lesson_id, title, body_md, is_question) on public.group_threads to authenticated;
grant update (title, body_md) on public.group_threads to authenticated;
grant insert (thread_id, parent_id, body_md) on public.group_comments to authenticated;
grant update (body_md) on public.group_comments to authenticated;
grant delete on public.group_threads, public.group_comments to authenticated;
grant insert (group_id, note_id) on public.group_note_shares to authenticated;
grant delete on public.group_note_shares to authenticated;
grant insert (group_id, title, module_id, due_date) on public.group_goals to authenticated;
grant delete on public.group_goals to authenticated;
grant update (title, module_id, due_date) on public.group_goals to authenticated;

create policy groups_read on public.study_groups for select to authenticated
using (public.is_group_member(id) or (select public.is_admin()));
create policy groups_update on public.study_groups for update to authenticated
using (public.is_group_owner(id)) with check (public.is_group_owner(id));
create policy groups_delete on public.study_groups for delete to authenticated
using (public.is_group_owner(id) or (select public.is_admin()));
create policy members_read on public.group_members for select to authenticated using (public.is_group_member(group_id));
create policy members_opt_in on public.group_members for update to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy threads_read on public.group_threads for select to authenticated
using (public.is_group_member(group_id) or (select public.is_admin()));
create policy threads_insert on public.group_threads for insert to authenticated
with check (public.is_group_member(group_id) and author_id = (select auth.uid()));
create policy threads_update on public.group_threads for update to authenticated
using (public.is_group_member(group_id) and author_id = (select auth.uid()))
with check (public.is_group_member(group_id) and author_id = (select auth.uid()));
create policy threads_delete on public.group_threads for delete to authenticated
using ((public.is_group_member(group_id) and author_id = (select auth.uid())) or (select public.is_admin()));
create policy comments_read on public.group_comments for select to authenticated
using (public.can_read_group_thread(thread_id) or (select public.is_admin()));
create policy comments_insert on public.group_comments for insert to authenticated
with check (public.can_read_group_thread(thread_id) and author_id = (select auth.uid()));
create policy comments_update on public.group_comments for update to authenticated
using (public.can_read_group_thread(thread_id) and author_id = (select auth.uid()))
with check (public.can_read_group_thread(thread_id) and author_id = (select auth.uid()));
create policy comments_delete on public.group_comments for delete to authenticated
using ((public.can_read_group_thread(thread_id) and author_id = (select auth.uid())) or (select public.is_admin()));
create policy shares_read on public.group_note_shares for select to authenticated using (public.is_group_member(group_id));
create policy shares_insert on public.group_note_shares for insert to authenticated
with check (public.is_group_member(group_id) and user_id = (select auth.uid())
  and exists (select 1 from public.notes n where n.id = note_id and n.user_id = (select auth.uid())));
create policy shares_delete on public.group_note_shares for delete to authenticated
using (user_id = (select auth.uid()) and public.is_group_member(group_id));
create policy goals_read on public.group_goals for select to authenticated using (public.is_group_member(group_id));
create policy goals_insert on public.group_goals for insert to authenticated with check (public.is_group_owner(group_id));
create policy goals_update on public.group_goals for update to authenticated
using (public.is_group_owner(group_id)) with check (public.is_group_owner(group_id));
create policy goals_delete on public.group_goals for delete to authenticated using (public.is_group_owner(group_id));

create function public.create_study_group(p_name text, p_description text default '')
returns table (group_id uuid, code text)
language plpgsql security definer set search_path = '' as $$
declare gid uuid := gen_random_uuid(); plaintext text;
begin
  if not public.is_active() then raise exception 'Active account required' using errcode = '42501'; end if;
  plaintext := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.study_groups(id, owner_id, name, description, invite_code_hash, invite_expires_at)
    values (gid, auth.uid(), trim(p_name), p_description, encode(sha256(convert_to(plaintext, 'UTF8')), 'hex'), now() + interval '7 days');
  insert into public.group_members(group_id, user_id) values (gid, auth.uid());
  return query select gid, plaintext;
end;
$$;

create function public.join_study_group(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare matched public.study_groups;
begin
  if not public.is_active() then raise exception 'Active account required' using errcode = '42501'; end if;
  if p_code is null or p_code !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid or expired code' using errcode = '22023';
  end if;
  select * into matched from public.study_groups
    where invite_code_hash = encode(sha256(convert_to(p_code, 'UTF8')), 'hex')
    for update;
  if matched.id is null or matched.invite_expires_at <= clock_timestamp() then
    raise exception 'Invalid or expired code' using errcode = '22023';
  end if;
  insert into public.group_members(group_id, user_id) values (matched.id, auth.uid()) on conflict do nothing;
  return matched.id;
end;
$$;

create function public.rotate_group_code(p_group_id uuid, p_days int default 7, p_revoke boolean default false) returns text
language plpgsql security definer set search_path = '' as $$
declare plaintext text;
begin
  perform 1 from public.study_groups where id = p_group_id for update;
  if not public.is_group_owner(p_group_id) then raise exception 'Owner required' using errcode = '42501'; end if;
  if p_days is not null and p_days not between 1 and 30 then raise exception 'Invalid expiry' using errcode = '22023'; end if;
  if not p_revoke then plaintext := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''); end if;
  update public.study_groups set invite_code_hash = encode(sha256(convert_to(plaintext, 'UTF8')), 'hex'),
    invite_expires_at = case when p_revoke or p_days is null then null else now() + make_interval(days => p_days) end
    where id = p_group_id;
  return plaintext;
end;
$$;

create function public.transfer_group_ownership(p_group_id uuid, p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.study_groups where id = p_group_id for update;
  if not public.is_group_owner(p_group_id) then raise exception 'Owner required' using errcode = '42501'; end if;
  if not exists (select 1 from public.group_members m join public.profiles p on p.id = m.user_id
    where m.group_id = p_group_id and m.user_id = p_user_id and p.locked_at is null) then
    raise exception 'Active member required' using errcode = '22023';
  end if;
  update public.study_groups set owner_id = p_user_id, invite_code_hash = null, invite_expires_at = null where id = p_group_id;
end;
$$;

create function public.remove_group_member(p_group_id uuid, p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare owner uuid;
begin
  select owner_id into owner from public.study_groups where id = p_group_id for update;
  if not public.is_group_member(p_group_id) or (p_user_id <> auth.uid() and owner <> auth.uid()) then
    raise exception 'Membership required' using errcode = '42501';
  end if;
  if p_user_id = owner then raise exception 'Transfer ownership or delete the group first' using errcode = '22023'; end if;
  delete from public.group_members where group_id = p_group_id and user_id = p_user_id;
  if found and p_user_id <> auth.uid() then
    update public.study_groups set invite_code_hash = null, invite_expires_at = null where id = p_group_id;
  end if;
end;
$$;

create function public.mark_group_answer(p_thread_id uuid, p_comment_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare thread public.group_threads;
begin
  select * into thread from public.group_threads where id = p_thread_id for update;
  if not public.is_group_member(thread.group_id) or not (thread.author_id = auth.uid() or public.is_group_owner(thread.group_id)) then
    raise exception 'Thread author or owner required' using errcode = '42501';
  end if;
  if not thread.is_question or (p_comment_id is not null and not exists (
    select 1 from public.group_comments where id = p_comment_id and thread_id = p_thread_id
  )) then raise exception 'Invalid answer' using errcode = '22023'; end if;
  update public.group_threads set accepted_comment_id = p_comment_id where id = p_thread_id;
end;
$$;

create function public.get_group_members(p_group_id uuid)
returns table (user_id uuid, display_name text, progress_shared boolean, joined_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_group_member(p_group_id) then raise exception 'Membership required' using errcode = '42501'; end if;
  return query select m.user_id, p.display_name, m.progress_shared, m.joined_at
    from public.group_members m join public.profiles p on p.id = m.user_id
    where m.group_id = p_group_id order by m.joined_at, m.user_id;
end;
$$;

create function public.get_group_shared_notes(p_group_id uuid)
returns table (note_id uuid, user_id uuid, lesson_id uuid, body_md text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_group_member(p_group_id) then raise exception 'Membership required' using errcode = '42501'; end if;
  return query select n.id, s.user_id, n.lesson_id, n.body_md, s.created_at
    from public.group_note_shares s join public.notes n on n.id = s.note_id and n.user_id = s.user_id
    join public.profiles p on p.id = s.user_id and p.locked_at is null
    where s.group_id = p_group_id order by s.created_at desc;
end;
$$;

create function public.get_group_goal_progress(p_group_id uuid)
returns table (goal_id uuid, user_id uuid, completed bigint, total bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_group_member(p_group_id) then raise exception 'Membership required' using errcode = '42501'; end if;
  return query select g.id, m.user_id, count(lp.lesson_id) filter (where lp.status = 'completed'), count(l.id)
    from public.group_goals g join public.group_members m on m.group_id = g.group_id and m.progress_shared
    join public.profiles p on p.id = m.user_id and p.locked_at is null
    left join public.lessons l on g.module_id is null or l.module_id = g.module_id
    left join public.learning_progress lp on lp.user_id = m.user_id and lp.lesson_id = l.id
    where g.group_id = p_group_id group by g.id, m.user_id;
end;
$$;

revoke all on function public.is_group_member(uuid), public.is_group_owner(uuid), public.can_read_group_thread(uuid),
  public.create_study_group(text,text), public.join_study_group(text), public.rotate_group_code(uuid,int,boolean),
  public.transfer_group_ownership(uuid,uuid), public.remove_group_member(uuid,uuid), public.mark_group_answer(uuid,uuid),
  public.get_group_members(uuid), public.get_group_shared_notes(uuid), public.get_group_goal_progress(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.is_group_member(uuid), public.is_group_owner(uuid), public.can_read_group_thread(uuid),
  public.create_study_group(text,text), public.join_study_group(text), public.rotate_group_code(uuid,int,boolean),
  public.transfer_group_ownership(uuid,uuid), public.remove_group_member(uuid,uuid), public.mark_group_answer(uuid,uuid),
  public.get_group_members(uuid), public.get_group_shared_notes(uuid), public.get_group_goal_progress(uuid) to authenticated;
