-- Wrap the per-statement session calls in every public policy.
--
-- Why: auth.uid(), is_admin(), current_member_id() and current_profile_id()
-- take no row argument, but Postgres still evaluates them once per row a
-- policy is checked against. is_admin() and current_member_id() each run their
-- own query, so a 10k-row scan ran 10k extra queries. Wrapping the call in a
-- subselect turns it into an InitPlan: evaluated once per statement.
--
-- Semantics do not change. `(select auth.uid())` returns exactly what
-- `auth.uid()` returns; only the number of times it is evaluated changes.
--
-- Why this rewrites in place instead of listing policies: the live definition
-- is the union of every patch in this folder applied in order, so retyping ~40
-- policies by hand is where a mistake would hide. This reads each policy's
-- current expression from pg_policies and alters only the call sites, so no
-- policy is dropped and nothing else in the expression can drift.
--
-- Safe to run more than once: the normalise step below removes an existing
-- wrapper before adding one, so calls cannot end up nested.
--
-- Not covered: policies on storage.objects (they live in the storage schema
-- and are checked against a handful of object rows per request, so the win is
-- not worth the extra ownership requirement), and helpers that take a row
-- column — can_manage_event(event_id), can_write_event_row(...) — which cannot
-- be hoisted out of the row loop at all.

begin;

create or replace function public._wrap_session_calls(expr text)
returns text
language sql
immutable
as $$
  -- 1. Unwrap anything already wrapped, in either the form a human writes
  --    `(select auth.uid())` or the form Postgres renders it back as
  --    `( SELECT auth.uid() AS uid)`. Keeps a second run from nesting.
  -- 2. Wrap every bare call. The `[^.[:alnum:]_]` guard means the `is_admin()`
  --    inside `public.is_admin()` is not matched a second time.
  select regexp_replace(
           regexp_replace(
             regexp_replace(
               regexp_replace(
                 expr,
                 '\(\s*SELECT\s+(auth\.(uid|role|jwt)\(\))(\s+AS\s+[a-z_]+)?\s*\)',
                 '\1', 'gi'),
               '\(\s*SELECT\s+((public\.)?(is_admin|current_member_id|current_profile_id)\(\))(\s+AS\s+[a-z_]+)?\s*\)',
               '\1', 'gi'),
             '(^|[^.[:alnum:]_])(auth\.(uid|role|jwt)\(\))',
             '\1(select \2)', 'g'),
           '(^|[^.[:alnum:]_])((public\.)?(is_admin|current_member_id|current_profile_id)\(\))',
           '\1(select \2)', 'g');
$$;

do $$
declare
  p record;
  new_qual text;
  new_check text;
  changed int := 0;
begin
  for p in
    select tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
    order by tablename, policyname
  loop
    new_qual := public._wrap_session_calls(p.qual);
    new_check := public._wrap_session_calls(p.with_check);

    if new_qual is not distinct from p.qual
       and new_check is not distinct from p.with_check then
      continue;
    end if;

    -- alter, never drop: the policy keeps its name, command and roles, and
    -- there is no window where the table sits unprotected.
    if new_qual is not null and new_check is not null then
      execute format(
        'alter policy %I on public.%I using (%s) with check (%s)',
        p.policyname, p.tablename, new_qual, new_check);
    elsif new_qual is not null then
      execute format(
        'alter policy %I on public.%I using (%s)',
        p.policyname, p.tablename, new_qual);
    else
      execute format(
        'alter policy %I on public.%I with check (%s)',
        p.policyname, p.tablename, new_check);
    end if;

    changed := changed + 1;
    raise notice 'wrapped: %.%', p.tablename, p.policyname;
  end loop;

  raise notice '% policies rewritten', changed;
end $$;

drop function public._wrap_session_calls(text);

commit;

-- Check: must return 0. Any row is a policy still calling a session function
-- outside a subselect. Run it after applying, and again after any later patch
-- that adds a policy.
--
-- select tablename, policyname
-- from pg_policies
-- where schemaname = 'public'
--   and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~
--       '(^|[^.[:alnum:]_])(auth\.(uid|role|jwt)|(public\.)?(is_admin|current_member_id|current_profile_id))\(\)'
--   and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) !~
--       'SELECT (auth\.|public\.)?(uid|role|jwt|is_admin|current_member_id|current_profile_id)';
