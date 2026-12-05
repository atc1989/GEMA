-- Let a member delete a suspect they typed in themselves.
--
-- Until now public.prospects had no DELETE policy at all, so nothing could be
-- removed by anyone through the API: a member who mistyped a name was stuck
-- with the row, and a suspect asking to be taken off the list had no route.
--
-- Same schema caveat as member_entered_suspects.sql: prospects lives in `gema`
-- on Staging and in `public` elsewhere in this repo's SQL.
set search_path = gema, public;

-- Deliberately narrow. A member may only delete a row that they created by
-- hand and that has no history attached to it:
--
--   source = 'member_entry'       only suspects they typed; never a row that
--                                 arrived through registration or a referral
--   profile_id is null            the person never created an account
--   converted_* is null           they never became a member
--   no event_registrations        nothing points at this row
--
-- That last check is the one that matters. event_registrations.prospect_id is
-- ON DELETE SET NULL, so deleting a prospect with registrations would silently
-- detach those registrations from the person they belong to and quietly
-- corrupt attendance history rather than failing loudly.
--
-- Deleting is a real delete, not a flag. The Data Privacy Act asks for a
-- deletion path, and a soft delete would leave the name and number on the
-- table while telling the member they were gone.
drop policy if exists prospects_delete_own_member_entry on prospects;
create policy prospects_delete_own_member_entry on prospects
for delete to authenticated
using (
  sponsor_member_id = (select current_member_id())
  and source = 'member_entry'
  and profile_id is null
  and converted_member_id is null
  and converted_at is null
  and not exists (
    select 1
    from event_registrations er
    where er.prospect_id = prospects.id
  )
);

-- No grant needed: `authenticated` already holds DELETE on this table. Note
-- for whoever tightens grants later — `anon` holds DELETE and TRUNCATE here
-- too, which is wider than it should be, but that is pre-existing and is not
-- changed by this file.
