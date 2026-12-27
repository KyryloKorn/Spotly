-- Start from nothing and allow only what is needed. Nobody, not even the server key,
-- can change a table directly: changes go through functions.

alter table public.profiles enable row level security;
alter table public.settings enable row level security;
alter table public.opening_hours enable row level security;
alter table public.closed_days enable row level security;
alter table public.zones enable row level security;
alter table public.spots enable row level security;
alter table public.bookings enable row level security;
alter table public.memberships enable row level security;
alter table public.payments enable row level security;
alter table public.refunds enable row level security;
alter table public.stripe_events enable row level security;
alter table public.activity_log enable row level security;

revoke all on all tables in schema public from anon, authenticated, service_role;
revoke all on all sequences in schema public from anon, authenticated, service_role;
revoke all on all functions in schema public from public, anon, authenticated, service_role;
revoke all on all functions in schema private from public;

alter default privileges in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges in schema public revoke all on sequences from anon, authenticated, service_role;
alter default privileges in schema public revoke all on functions from anon, authenticated, service_role;
alter default privileges revoke execute on functions from public;

grant usage on schema public to anon, authenticated, service_role;
grant select on all tables in schema public to service_role;

create function private.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role in ('admin', 'viewer')
  );
$$;

grant usage on schema private to authenticated;
grant execute on function private.is_staff() to authenticated;

-- The venue is public.
grant select on public.settings, public.opening_hours, public.closed_days, public.zones, public.spots
  to anon, authenticated;

create policy "anyone reads settings" on public.settings for select to anon, authenticated using (true);
create policy "anyone reads opening hours" on public.opening_hours for select to anon, authenticated using (true);
create policy "anyone reads closed days" on public.closed_days for select to anon, authenticated using (true);
create policy "anyone reads zones" on public.zones for select to anon, authenticated using (true);
create policy "anyone reads spots" on public.spots for select to anon, authenticated using (true);

-- People see their own data, staff sees everything.
grant select (id, name, role, created_at) on public.profiles to authenticated;
grant select on public.bookings, public.memberships, public.payments, public.refunds, public.activity_log
  to authenticated;

create policy "own profile or staff" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_staff()));

create policy "own bookings or staff" on public.bookings for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_staff()));

create policy "own memberships or staff" on public.memberships for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_staff()));

create policy "own payments or staff" on public.payments for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_staff()));

create policy "own refunds or staff" on public.refunds for select to authenticated
  using (
    (select private.is_staff())
    or exists (
      select 1 from public.payments
      where payments.id = refunds.payment_id and payments.user_id = (select auth.uid())
    )
  );

create policy "staff reads activity" on public.activity_log for select to authenticated
  using ((select private.is_staff()));
