-- How often one person or one internet address did something. Rows are removed after a day,
-- because an address is personal data.
create table private.rate_limits (
  key text primary key,
  started_at timestamptz not null,
  used integer not null
);

-- Counts one attempt and says if it is still allowed. The time starts with the first attempt.
create function public.count_attempt(p_key text, p_limit integer, p_seconds integer)
returns boolean
language sql
security definer
set search_path = ''
as $$
  insert into private.rate_limits as counter (key, started_at, used) values (p_key, clock_timestamp(), 1)
  on conflict (key) do update set
    started_at = case when counter.started_at <= clock_timestamp() - make_interval(secs => p_seconds)
      then clock_timestamp() else counter.started_at end,
    used = case when counter.started_at <= clock_timestamp() - make_interval(secs => p_seconds)
      then 1 else least(counter.used, p_limit) + 1 end
  returning used <= p_limit;
$$;

revoke all on function public.count_attempt(text, integer, integer) from public, anon, authenticated;
grant execute on function public.count_attempt(text, integer, integer) to service_role;

select cron.schedule(
  'clean-rate-limits', '45 * * * *',
  $$delete from private.rate_limits where started_at < now() - interval '1 day'$$
);
