-- rls_initplan_wrap.sql — the rewriter must hoist every session call out of
-- the row loop without changing what any policy allows.
--
-- Section 1 is the measurable claim. Section 2 is the one that matters: a
-- rewrite that widened a policy would be a privilege hole dressed up as a
-- speed fix, so the Change 3 self-escalation probe runs again here, against
-- the rewritten policies.

begin;

-- 1. No policy in public still calls a no-argument session function outside a
--    subselect, and none ended up double-wrapped by a second run.
do $$
declare bare text; nested text;
begin
  select string_agg(tablename || '.' || policyname, ', ' order by policyname)
    into bare
    from pg_policies
   where schemaname = 'public'
     and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~
         '(^|[^.[:alnum:]_])(auth\.(uid|role|jwt)|(public\.)?(is_admin|current_member_id|current_profile_id))\(\)'
     and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) !~
         'SELECT (auth\.|public\.)?(uid|role|jwt|is_admin|current_member_id|current_profile_id)';
  if bare is not null then
    raise exception 'policies still evaluate a session call per row: %', bare;
  end if;

  select string_agg(tablename || '.' || policyname, ', ' order by policyname)
    into nested
    from pg_policies
   where schemaname = 'public'
     and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~*
         'SELECT\s*\(\s*SELECT';
  if nested is not null then
    raise exception 'the rewriter nested a subselect (ran twice?): %', nested;
  end if;
end $$;

-- 2. The rewrite did not widen anything. Same probe as Change 3, after the
--    wrap: a member reads and edits their own row, and no one else's.
insert into auth.users (id, email) values
  ('ffff2222-0000-0000-0000-000000000001', 'wrap.self@example.invalid'),
  ('ffff2222-0000-0000-0000-000000000002', 'wrap.other@example.invalid');

insert into public.profiles (id, name, mobile, email, card_no)
  values ('ffff2222-0000-0000-0000-000000000001', 'Wrap Self', '09995016001',
          'wrap.self@example.invalid', 'GG-W001'),
         ('ffff2222-0000-0000-0000-000000000002', 'Wrap Other', '09995016002',
          'wrap.other@example.invalid', 'GG-W002');

do $$
declare visible int;
begin
  set local role authenticated;
  set local request.jwt.claim.sub = 'ffff2222-0000-0000-0000-000000000001';

  -- Own row still readable: a wrap that returned NULL instead of the uid would
  -- show zero rows here, which is how a broken rewrite fails closed.
  if not exists (select 1 from public.profiles
                  where id = 'ffff2222-0000-0000-0000-000000000001')
  then raise exception 'the wrap hid the member''s own row'; end if;

  -- Another member's row still invisible.
  select count(*) into visible from public.profiles
   where id = 'ffff2222-0000-0000-0000-000000000002';
  if visible > 0 then
    raise exception 'the wrap exposed another member''s row';
  end if;

  -- Own editable column still writable.
  update public.profiles set full_name = 'Wrap Self Renamed'
   where id = 'ffff2222-0000-0000-0000-000000000001';

  -- Privileged column still refused.
  begin
    update public.profiles set role = 'admin'
     where id = 'ffff2222-0000-0000-0000-000000000001';
    raise exception 'after the wrap a member set their own role';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

rollback;
