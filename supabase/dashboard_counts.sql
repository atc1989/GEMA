-- One call for the member dashboard's five counters.
--
-- The dashboard fired five separate `count: exact, head: true` requests. Each
-- one is a full count under RLS, and each took its own PostgREST round trip
-- and pooler connection. This returns all five in one row.
--
-- security invoker on purpose: RLS still scopes the rows, so the function
-- cannot show a member more than the five queries it replaces. The member and
-- profile are read from the session inside the function, never passed in, so
-- there is nothing to spoof. `p_since` is only the "created today" cut-off and
-- is supplied by the caller because the dashboard computes it in UTC.

create or replace function public.get_member_dashboard_counts(p_since timestamptz)
returns table (
  referrals bigint,
  attributed bigint,
  prospects bigint,
  hosted_events bigint,
  prospects_today bigint
)
language sql
stable
security invoker
set search_path = public
as $$
  with me as (
    select
      public.current_member_id() as member_id,
      (select auth.uid()) as profile_id
  )
  select
    (select count(*) from public.referrals r, me
      where r.referrer_member_id = me.member_id),
    (select count(*) from public.event_registrations er, me
      where er.sponsor_member_id = me.member_id),
    (select count(*) from public.prospects p, me
      where p.sponsor_member_id = me.member_id),
    (select count(*) from public.events e, me
      where e.host_member_id = me.member_id
         or e.created_by_profile_id = me.profile_id),
    (select count(*) from public.prospects p, me
      where p.sponsor_member_id = me.member_id
        and p.created_at >= p_since);
$$;

revoke all on function public.get_member_dashboard_counts(timestamptz) from public;
grant execute on function public.get_member_dashboard_counts(timestamptz) to authenticated;
