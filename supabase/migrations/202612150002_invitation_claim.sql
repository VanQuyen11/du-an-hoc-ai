create function public.claim_invitation(p_code_hash text)
returns table (invitation_id uuid, claimed_at timestamptz)
language sql security definer set search_path = '' as $$
  update public.invitations
  set used_at = clock_timestamp()
  where code_hash = p_code_hash
    and used_at is null
    and used_by is null
    and revoked_at is null
    and expires_at > clock_timestamp()
  returning id, used_at;
$$;

create function public.finish_invitation(p_id uuid, p_claimed_at timestamptz, p_user_id uuid)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.invitations set used_by = p_user_id
  where id = p_id and used_at = p_claimed_at and used_by is null;
  return found;
end;
$$;

create function public.release_invitation(p_id uuid, p_claimed_at timestamptz)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.invitations set used_at = null
  where id = p_id and used_at = p_claimed_at and used_by is null;
  return found;
end;
$$;

revoke all on function public.claim_invitation(text) from public, anon, authenticated;
revoke all on function public.finish_invitation(uuid, timestamptz, uuid) from public, anon, authenticated;
revoke all on function public.release_invitation(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.claim_invitation(text) to service_role;
grant execute on function public.finish_invitation(uuid, timestamptz, uuid) to service_role;
grant execute on function public.release_invitation(uuid, timestamptz) to service_role;
