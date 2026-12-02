-- Bulk attendee sponsors for the all-events report.
--
-- The bulk export used to call get_event_attendee_sponsors(uuid) once per
-- event: 200 events meant 200 HTTP round trips on top of 400 table reads.
-- This variant takes the whole id list, so the route makes three calls total
-- regardless of how many events it covers.
--
-- Authorisation is unchanged: can_manage_event() still decides, it is just
-- evaluated once per event id instead of once per request. An event the caller
-- cannot manage contributes no rows, exactly as before.

create or replace function public.get_events_attendee_sponsors(p_event_ids uuid[])
returns table (
  event_id uuid,
  registration_id uuid,
  ref_code text,
  sponsor_name text
)
language sql
stable
security definer
set search_path = public
as $$
  with allowed as (
    select e.id
    from unnest(p_event_ids) as e(id)
    where public.can_manage_event(e.id)
  )
  select
    er.event_id,
    er.id,
    r.ref_code,
    coalesce(p.full_name, m.username)
  from public.event_registrations er
  join allowed a on a.id = er.event_id
  left join public.referrals r on r.id = er.referral_id
  left join public.members m on m.id = er.sponsor_member_id
  left join public.profiles p on p.id = m.profile_id;
$$;

revoke all on function public.get_events_attendee_sponsors(uuid[]) from public;
grant execute on function public.get_events_attendee_sponsors(uuid[]) to authenticated;
