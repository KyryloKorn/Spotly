create extension if not exists btree_gist with schema extensions;
create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;

create type public.user_role as enum ('customer', 'viewer', 'admin');
create type public.spot_type as enum ('table', 'workspace', 'room');
create type public.spot_shape as enum ('rect', 'round');
create type public.price_type as enum ('fixed', 'hourly');
create type public.booking_status as enum ('held', 'confirmed', 'cancelled', 'expired');
create type public.attendance as enum ('arrived', 'no_show');
create type public.payment_kind as enum ('booking', 'membership');
create type public.refund_reason as enum ('customer_cancelled', 'admin_cancelled', 'late_payment');
create type public.refund_status as enum ('requested', 'succeeded', 'failed');

-- People

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  role public.user_role not null default 'customer',
  stripe_customer_id text unique,
  created_at timestamptz not null default now()
);

create function private.create_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, name)
  values (
    new.id,
    coalesce(nullif(left(trim(new.raw_user_meta_data ->> 'name'), 80), ''), 'Guest')
  );
  return new;
end;
$$;

create trigger create_profile
  after insert on auth.users
  for each row execute function private.create_profile();

-- Venue

create table public.settings (
  id boolean primary key default true check (id),
  time_zone text not null default 'Europe/Prague',
  currency text not null default 'eur' check (currency ~ '^[a-z]{3}$'),
  slot_minutes integer not null default 30 check (slot_minutes in (15, 30, 60)),
  booking_window_days integer not null default 14 check (booking_window_days between 1 and 365),
  member_window_days integer not null default 30 check (member_window_days between 1 and 365),
  member_discount_percent integer not null default 20 check (member_discount_percent between 0 and 100),
  cancel_hours integer not null default 24 check (cancel_hours between 0 and 720),
  -- Stripe keeps a payment page open for at least 30 minutes; the rest is a reserve for late messages.
  hold_minutes integer not null default 36 check (hold_minutes between 35 and 120)
);

insert into public.settings default values;

create table public.opening_hours (
  weekday integer primary key check (weekday between 1 and 7),
  opens time not null,
  closes time not null,
  check (opens < closes)
);

insert into public.opening_hours (weekday, opens, closes)
select day, '08:00', '22:00' from generate_series(1, 7) as day;

create table public.closed_days (
  day date primary key,
  reason text check (char_length(reason) <= 200)
);

create table public.zones (
  id integer generated always as identity primary key,
  name text not null unique check (char_length(name) between 1 and 60),
  position integer not null default 0,
  map_width integer not null check (map_width > 0),
  map_height integer not null check (map_height > 0)
);

create table public.spots (
  id integer generated always as identity primary key,
  zone_id integer not null references public.zones (id),
  type public.spot_type not null,
  name text not null unique check (char_length(name) between 1 and 60),
  seats integer not null check (seats between 1 and 50),
  price_type public.price_type not null,
  price_cents integer not null check (price_cents between 50 and 1000000),
  min_minutes integer not null check (min_minutes > 0),
  max_minutes integer not null,
  shape public.spot_shape not null default 'rect',
  x integer not null check (x >= 0),
  y integer not null check (y >= 0),
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  active boolean not null default true,
  check (max_minutes >= min_minutes)
);

create index spots_zone_id on public.spots (zone_id);

-- Bookings

create function private.new_booking_code()
returns text
language sql
volatile
set search_path = ''
as $$
  select string_agg(
    substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', get_byte(random.bytes, i) % 32 + 1, 1), ''
  )
  from (select extensions.gen_random_bytes(8) as bytes) as random,
    generate_series(0, 7) as i;
$$;

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default private.new_booking_code(),
  user_id uuid references public.profiles (id) on delete set null,
  spot_id integer not null references public.spots (id),
  period tstzrange not null,
  guests integer not null check (guests > 0),
  status public.booking_status not null default 'held',
  price_cents integer not null check (price_cents > 0),
  discount_cents integer not null default 0 check (discount_cents >= 0),
  amount_cents integer not null generated always as (price_cents - discount_cents) stored,
  currency text not null,
  hold_expires_at timestamptz not null,
  checkout_session_id text unique,
  confirmed_at timestamptz,
  cancelled_at timestamptz,
  cancelled_by uuid references public.profiles (id) on delete set null,
  attendance public.attendance,
  created_at timestamptz not null default now(),

  check (discount_cents <= price_cents),
  check (
    not isempty(period) and lower_inc(period) and not upper_inc(period)
    and not lower_inf(period) and not upper_inf(period)
  ),
  check (status <> 'confirmed' or confirmed_at is not null),
  check (status <> 'cancelled' or cancelled_at is not null),
  check (attendance is null or status = 'confirmed'),

  constraint bookings_no_overlap
    exclude using gist (spot_id with =, period with &&)
    where (status in ('held', 'confirmed'))
);

create unique index bookings_one_hold_per_user on public.bookings (user_id) where (status = 'held');
create index bookings_user_id on public.bookings (user_id);
create index bookings_hold_expires_at on public.bookings (hold_expires_at) where (status = 'held');

-- Money

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  stripe_subscription_id text not null unique,
  status text not null,
  current_period_end timestamptz not null,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index memberships_user_id on public.memberships (user_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  kind public.payment_kind not null,
  user_id uuid references public.profiles (id) on delete set null,
  booking_id uuid references public.bookings (id),
  membership_id uuid references public.memberships (id),
  amount_cents integer not null check (amount_cents > 0),
  currency text not null,
  stripe_payment_intent_id text unique,
  stripe_invoice_id text unique,
  is_demo boolean not null default false,
  paid_at timestamptz not null default now(),
  check (
    (kind = 'booking' and booking_id is not null and membership_id is null)
    or (kind = 'membership' and membership_id is not null and booking_id is null)
  )
);

create index payments_user_id on public.payments (user_id);
create index payments_booking_id on public.payments (booking_id);
create index payments_membership_id on public.payments (membership_id);

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  -- Only full refunds exist, so one payment can have one refund.
  payment_id uuid not null unique references public.payments (id),
  amount_cents integer not null check (amount_cents > 0),
  reason public.refund_reason not null,
  status public.refund_status not null default 'requested',
  stripe_refund_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.stripe_events (
  id text primary key,
  type text not null,
  received_at timestamptz not null default now()
);

create table public.activity_log (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  entity text not null,
  entity_id text,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create index activity_log_created_at on public.activity_log (created_at desc);
