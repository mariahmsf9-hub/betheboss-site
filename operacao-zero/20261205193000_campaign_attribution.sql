begin;
alter table btb_zero.requests add column attribution jsonb, add column attribution_consented_at timestamptz;
create table btb_zero.campaign_exclusions (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table btb_zero.campaign_exclusions enable row level security;
revoke all on btb_zero.campaign_exclusions from public,anon,authenticated,service_role;

create function public.btb_zero_register(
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
    or coalesce(p_instagram,'') !~ '^[a-z0-9_]+(\.[a-z0-9_]+)*$'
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

create function public.btb_zero_campaigns(p_period text,p_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare
  today date := (statement_timestamp() at time zone 'America/Bahia')::date;
  first_day date;
  last_day date := today+1;
begin
  perform btb_zero.require_mfa();
  case p_period
    when 'today' then first_day:=today;
    when 'yesterday' then first_day:=today-1; last_day:=today;
    when 'week' then first_day:=today-6;
    when 'all' then first_day:=null;
    else raise exception 'Invalid period' using errcode='22023';
  end case;
  return jsonb_build_object(
    'attribution',coalesce((select jsonb_object_agg(id,attribution) from btb_zero.requests
      where id=any(p_ids) and attribution is not null),'{}'::jsonb),
    'campaigns',coalesce((
      with cohort as (
        select r.id,r.created_at,r.approved_at,u.id as user_id,u.email_confirmed_at,
          u.created_at as account_created,
          r.attribution->>'utm_source' as source,r.attribution->>'utm_medium' as medium,
          r.attribution->>'utm_campaign' as campaign,
          exists(select 1 from btb_commercial.beta_signup_allowlist a where a.email=r.email) as allowed
        from btb_zero.requests r
        left join lateral (
          select id,email_confirmed_at,created_at from auth.users account
          where lower(account.email)=r.email and account.deleted_at is null
          order by account.created_at,account.id limit 1
        ) u on true
        where r.origin='site' and r.attribution is not null
          and r.created_at>=coalesce(first_day::timestamp at time zone 'America/Bahia','-infinity'::timestamptz)
          and r.created_at<last_day::timestamp at time zone 'America/Bahia'
          and not exists(select from btb_zero.operators o where o.user_id=u.id)
          and not exists(select from btb_zero.campaign_exclusions e where e.user_id=u.id)
      ), totals as (
        select source,medium,campaign,count(*) as requests,
          count(*) filter(where approved_at is not null and allowed) as authorized,
          count(*) filter(where account_created>=created_at) as created,
          count(*) filter(where account_created>=created_at and email_confirmed_at is not null) as confirmed,
          count(*) filter(where account_created>=created_at and exists(
            select from btb.training_plans p where p.user_id=cohort.user_id and p.created_at>=cohort.created_at
          )) as assessed,
          count(*) filter(where account_created>=created_at and exists(
            select from public.user_missions m where m.user_id=cohort.user_id and m.completed_at>=cohort.created_at
          )) as players
        from cohort group by source,medium,campaign
      )
      select jsonb_agg(totals order by requests desc,source,medium,campaign) from totals
    ),'[]'::jsonb)
  );
end $$;

revoke all on function public.btb_zero_register(text,uuid,text,text,boolean,boolean,jsonb), public.btb_zero_campaigns(text,uuid[])
  from public,anon,authenticated,service_role;
grant execute on function public.btb_zero_register(text,uuid,text,text,boolean,boolean,jsonb) to service_role;
grant execute on function public.btb_zero_campaigns(text,uuid[]) to authenticated;
notify pgrst,'reload schema';
commit;
