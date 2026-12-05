-- Member-entered suspects.
--
-- A member types a name (and optionally a phone) onto their own prospect list,
-- before that person has registered for anything. Until now a prospect row
-- could only be created by the registration and referral flows, so the
-- "suspect" stage of SAPS had no way to be recorded at all.
--
-- No new RLS policy. prospects_insert_public already permits exactly this shape
-- of row: consent_privacy = true, stage 'new', and a null profile_id. Verified
-- against Staging, not just against this repo's schema.sql. That policy does
-- NOT constrain sponsor_member_id, so the server action stamps it from the
-- signed-in member and a client-supplied value is never trusted. See
-- src/lib/actions/prospects.ts (addSuspect).
--
-- GEMA's tables are NOT in the same schema everywhere: on Staging
-- (fxdsnacuonfvutdquogb) prospects lives in `gema`, while the rest of this
-- repo's SQL hardcodes `public`. Resolving it through search_path keeps this
-- one file correct on either layout instead of guessing. gema first, so a
-- database that has both is not quietly patched in the wrong place.
set search_path = gema, public;

-- 1) Consent provenance.
--
-- A suspect is a third party who was not present to tick a box, so
-- consent_privacy on its own is not a defensible record: the controller has to
-- be able to show who consented, when, and under which version of the notice,
-- and has to be able to record a withdrawal. These four columns carry that.
-- All nullable, so existing rows are untouched by the ALTER itself.
alter table prospects
  add column if not exists consent_source text,
  add column if not exists consent_recorded_at timestamptz,
  add column if not exists consent_notice_version text,
  add column if not exists consent_withdrawn_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'prospects_consent_source_check'
  ) then
    alter table prospects
      add constraint prospects_consent_source_check
      check (consent_source is null or consent_source in ('self', 'member_attested'));
  end if;
end
$$;

comment on column prospects.consent_source is
  'Who gave the consent recorded in consent_privacy: ''self'' (the person ticked it themselves, e.g. event registration) or ''member_attested'' (a member entered them and attested to holding their permission).';

comment on column prospects.consent_notice_version is
  'Which version of the collection notice was on screen when consent was recorded. The wording lives in src/lib/privacy.ts; bump the version there whenever it changes so old rows keep pointing at what was actually agreed.';

comment on column prospects.consent_withdrawn_at is
  'Set when consent is withdrawn. Nothing reads this column yet: prospects has no DELETE policy and no suspect-facing delete or block path exists.';

-- 2) Backfill provenance for rows already on the table. Every prospect that
--    exists today arrived through a flow where the person ticked the box
--    themselves, so 'self' is accurate for all of them.
update prospects
set consent_source = 'self'
where consent_source is null
  and consent_privacy = true;

-- 3) Stop a member listing the same phone number twice.
--
-- Duplicate suspects inflate the suspect count, which is the whole point of
-- recording them. Partial, following uniq_event_registration_attendee in
-- duplicate_registration_guard.sql: a converted prospect no longer blocks a
-- fresh entry, and a suspect with no phone is not constrained at all, because
-- the dedup rule for name-only entries is still an open question.
--
-- Scoped to source = 'member_entry' deliberately. Production already holds 19
-- (sponsor, phone) groups with duplicates across 55 rows, all of them from the
-- registration and referral flows, and a wider index could only be created by
-- deleting real prospects. Those rows are somebody's history and a uniqueness
-- rule is not a good enough reason to destroy them. This guards the one path
-- that can still be stopped cleanly: a member typing the same number twice.
--
-- This refuses to create the index while duplicates exist rather than deleting
-- anyone's prospects to make room for it. Resolve them deliberately, then
-- re-run this file.
do $$
declare
  duplicate_groups integer;
begin
  select count(*) into duplicate_groups
  from (
    select sponsor_member_id, phone
    from prospects
    where phone is not null
      and sponsor_member_id is not null
      and converted_at is null
      and source = 'member_entry'
    group by sponsor_member_id, phone
    having count(*) > 1
  ) d;

  if duplicate_groups > 0 then
    raise exception
      'prospects holds % member-entered (sponsor_member_id, phone) group(s) with duplicates. Resolve them, then re-run this file.',
      duplicate_groups;
  end if;
end
$$;

create unique index if not exists uniq_prospect_sponsor_phone
  on prospects (sponsor_member_id, phone)
  where phone is not null
    and sponsor_member_id is not null
    and converted_at is null
    and source = 'member_entry';

-- Applied to Staging fxdsnacuonfvutdquogb on 2026-12-04 (0 existing prospect
-- rows there, so the backfill was a no-op). Not applied to Production.
