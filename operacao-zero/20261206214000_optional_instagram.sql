begin;

create or replace function public.btb_zero_register(
  p_client text,p_session uuid,p_email text,p_instagram text,
  p_adult boolean,p_privacy boolean,p_attribution jsonb default null
) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare
  hits_now int;
  inserted int;
  tracking jsonb;
begin
  if coalesce(p_client,'') !~ '^[0-9a-f]{64}$' or p_session is null
    or btb_zero.valid_email(p_email) is not true
    or p_instagram is null or (p_instagram <> '' and p_instagram !~ '^[a-z0-9_]+(\.[a-z0-9_]+)*$')
    or length(p_instagram)>30 or p_adult is not true or p_privacy is not true then
    raise exception 'Invalid application' using errcode='22023';
  end if;
  insert into btb_zero.throttle(hour,client,hits)
    values(date_trunc('hour',statement_timestamp()),'request:'||p_client,1)
    on conflict(hour,client) do update set hits=least(btb_zero.throttle.hits+1,121)
    returning hits into hits_now;
  if random()<0.025 then
    delete from btb_zero.throttle where hour < now()-interval '25 hours';
    delete from btb_zero.events where day < (now() at time zone 'America/Bahia')::date-30;
  end if;
  if hits_now>8 then return jsonb_build_object('accepted',false,'created',false); end if;
  if jsonb_typeof(p_attribution)='object' then
    select jsonb_object_agg(key,value) into tracking
    from jsonb_each_text(p_attribution)
    where key in ('utm_source','utm_medium','utm_campaign','utm_content','utm_term')
      and value ~ '^[A-Za-z0-9_.-]{1,96}$';
  end if;
  insert into btb_zero.requests(email,instagram,origin,privacy_ack_at,attribution,attribution_consented_at)
    values(lower(p_email),lower(p_instagram),'site',now(),tracking,case when tracking is not null then now() end)
    on conflict(email) do nothing;
  get diagnostics inserted=row_count;
  return jsonb_build_object('accepted',true,'created',inserted=1);
end $$;

commit;
