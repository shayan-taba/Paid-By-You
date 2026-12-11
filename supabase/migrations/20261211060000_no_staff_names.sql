-- Staff are identified by their work email address only (ADR-010, change of 11 December 2026).
-- Their names gave no real benefit and were personal data to look after, so the column and
-- every name in it are removed.

create or replace function public.guard_office_member_change()
returns trigger
language plpgsql
as $$
begin
  if public.is_admin() or public.is_service() or current_user = 'postgres' then
    return new;
  end if;
  if old.role = 'mp' then
    raise exception 'only admin can change an MP''s own access' using errcode = 'insufficient_privilege';
  end if;
  if (new.user_id, new.mp_id, new.role, new.created_at, new.email, new.added_by, new.ends_at)
     is distinct from
     (old.user_id, old.mp_id, old.role, old.created_at, old.email, old.added_by, old.ends_at)
     or old.revoked_at is not null
     or new.revoked_at is null then
    raise exception 'an MP can only end a staff member''s access' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

alter table public.office_members drop column display_name;
