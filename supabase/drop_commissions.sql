-- =============================================================
-- Drop the GEMA commission ledger (the dead Earnings feature).
-- Run once in the Supabase SQL editor. Idempotent, re-runnable.
--
-- Pairs with the code removal in "Delete the Earnings feature,
-- member screen and admin ledger". Nothing in the app reads
-- commissions any more; this removes the write path and the table.
--
-- Removes, in this order:
--   1. the generate_conversion_commissions() call inside
--      convert_prospect_to_member() -- that function stays live,
--      /admin/prospects calls it on every conversion
--   2. generate_conversion_commissions() itself
--   3. the commissions table (policies + indexes go with it)
--   4. the now-orphaned commission_status enum, but only if no
--      column still uses it
--
-- Keeps ranks.commission_rate_bps, genealogy, referrals and
-- link_member_genealogy() -- the downline is still a product
-- feature, only the money ledger is dead.
--
-- Objects may live in public (the original SQL files) or gema
-- (the schema the Next.js client uses). Both are handled.
--
-- BEFORE RUNNING on a project with rows, export them -- the drop
-- is not recoverable:
--   select * from gema.commissions;   -- download as CSV
--
-- Optional pre-flight: anything else still referencing the table?
--   select n.nspname, p.proname
--   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--   where n.nspname in ('public','gema')
--     and p.prosrc ilike '%commissions%';
--
-- Proven on Staging fxdsnacuonfvutdquogb, 2026-11-30. Staging had the
-- empty table but neither function, so both were seeded there to
-- exercise step 1 and removed again afterwards. The rows and the live
-- functions are on Production -- that run is the owner's.
-- =============================================================

begin;

do $$
declare
  sch text;
  fn record;
  v_new text;
  v_rewritten int := 0;
  v_dropped int := 0;
begin
  foreach sch in array array['public', 'gema']
  loop
    if not exists (select 1 from pg_namespace where nspname = sch) then
      continue;
    end if;

    -- 1. Rewrite convert_prospect_to_member() in place, stripping only the
    -- commission call. The body is read from the live catalog rather than
    -- pasted here, so this cannot drift from whatever is actually deployed,
    -- and pg_get_functiondef preserves the signature the app calls.
    for fn in
      select p.oid, p.oid::regprocedure as sig, pg_get_functiondef(p.oid) as src
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = sch
        and p.proname = 'convert_prospect_to_member'
    loop
      -- Already stripped by an earlier run.
      continue when fn.src !~ 'generate_conversion_commissions';

      v_new := regexp_replace(
        fn.src,
        '[ \t]*perform\s+(?:[A-Za-z0-9_."]+\.)?generate_conversion_commissions\s*\([^;]*\);\s*?\n',
        '',
        'g'
      );

      if v_new ~ 'generate_conversion_commissions' then
        raise exception
          'Refusing to continue: could not strip the commission call from %. Edit it by hand first.',
          fn.sig;
      end if;

      execute v_new;
      v_rewritten := v_rewritten + 1;
      raise notice 'rewrote % without the commission call', fn.sig;
    end loop;

    -- 2. The generator. Dropped by signature so an argument change here
    -- does not silently leave a second copy behind.
    for fn in
      select p.oid::regprocedure as sig
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = sch
        and p.proname = 'generate_conversion_commissions'
    loop
      execute format('drop function if exists %s', fn.sig);
      v_dropped := v_dropped + 1;
      raise notice 'dropped %', fn.sig;
    end loop;

    -- 3. The ledger. No inbound foreign keys; cascade is here for the
    -- table's own policies, indexes and any view added since.
    execute format('drop table if exists %I.commissions cascade', sch);

    -- 4. The enum outlives the table it was built for. Dropped without
    -- cascade, and only when nothing else uses it, so an unexpected
    -- consumer stops the script instead of losing a column to cascade.
    if exists (
      select 1 from pg_type t
      join pg_namespace n on n.oid = t.typnamespace
      where n.nspname = sch and t.typname = 'commission_status'
    ) and not exists (
      select 1 from pg_attribute a
      join pg_class c on c.oid = a.attrelid
      join pg_type t on t.oid = a.atttypid
      join pg_namespace n on n.oid = t.typnamespace
      where n.nspname = sch and t.typname = 'commission_status'
        and a.attisdropped = false and c.relkind in ('r', 'v', 'm')
    ) then
      execute format('drop type %I.commission_status', sch);
      raise notice 'dropped type %.commission_status', sch;
    end if;
  end loop;

  raise notice 'done: % converter(s) rewritten, % generator(s) dropped', v_rewritten, v_dropped;
end $$;

commit;

-- Verify: all three should come back empty.
-- select n.nspname, p.oid::regprocedure
-- from pg_proc p join pg_namespace n on n.oid = p.pronamespace
-- where n.nspname in ('public','gema') and p.proname = 'generate_conversion_commissions';
--
-- select table_schema, table_name from information_schema.tables
-- where table_schema in ('public','gema') and table_name = 'commissions';
--
-- select n.nspname, p.proname
-- from pg_proc p join pg_namespace n on n.oid = p.pronamespace
-- where n.nspname in ('public','gema') and p.prosrc ilike '%generate_conversion_commissions%';
