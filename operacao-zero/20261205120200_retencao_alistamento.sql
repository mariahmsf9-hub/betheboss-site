begin;

create function public.btb_zero_expire() returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare
  removed_requests integer;
  removed_events integer;
  removed_limits integer;
begin
  delete from btb_zero.requests
    where greatest(created_at,approved_at,play_at,mail_attempt_at,mail_sent_at)<now()-interval '90 days';
  get diagnostics removed_requests=row_count;

  delete from btb_zero.events
    where day<((now() at time zone 'America/Bahia')::date-30);
  get diagnostics removed_events=row_count;

  delete from btb_zero.throttle where hour<now()-interval '25 hours';
  get diagnostics removed_limits=row_count;

  return jsonb_build_object('requests',removed_requests,'events',removed_events,'limits',removed_limits);
end $$;

revoke all on function public.btb_zero_expire() from public,anon,authenticated,service_role;
grant execute on function public.btb_zero_expire() to service_role;
notify pgrst,'reload schema';
commit;
