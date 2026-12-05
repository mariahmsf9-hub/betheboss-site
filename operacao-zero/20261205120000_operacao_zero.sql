begin;
create schema btb_zero;
revoke all on schema btb_zero from public, anon, authenticated, service_role;

-- Homologação ainda não possui a mesma lista privada da L04.6-B.
create table if not exists btb_commercial.beta_signup_allowlist (
  email text primary key check (email=lower(btrim(email)) and length(email)<=254
    and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  authorization_id uuid not null default gen_random_uuid() unique,
  authorized_at timestamptz not null default statement_timestamp()
);
alter table btb_commercial.beta_signup_allowlist enable row level security;
revoke all on btb_commercial.beta_signup_allowlist from public, anon, authenticated, service_role;

create table btb_zero.operators (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table btb_zero.requests (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  instagram text not null,
  origin text not null check (origin in ('site','instagram_manual')),
  created_at timestamptz not null default now(),
  privacy_ack_at timestamptz,
  approved_at timestamptz,
  approved_by uuid references auth.users(id) on delete set null,
  play_at timestamptz,
  play_by uuid references auth.users(id) on delete set null,
  mail_attempt_at timestamptz,
  mail_sent_at timestamptz,
  mail_receipt text
);
create table btb_zero.events (
  day date not null,
  kind text not null check (kind in ('visit','play')),
  session_id uuid not null,
  primary key (day,kind,session_id)
);
create table btb_zero.throttle (
  hour timestamptz not null,
  client text not null,
  hits int not null,
  primary key (hour,client)
);
alter table btb_zero.operators enable row level security;
alter table btb_zero.requests enable row level security;
alter table btb_zero.events enable row level security;
alter table btb_zero.throttle enable row level security;
revoke all on all tables in schema btb_zero from public, anon, authenticated, service_role;

create function btb_zero.valid_email(value text) returns boolean
language sql immutable set search_path=pg_catalog as $$
  select length(value) <= 254 and value ~ '^[A-Za-z0-9][A-Za-z0-9._+%-]*@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'
$$;
create function btb_zero.authorized() returns boolean
language sql stable security definer set search_path=pg_catalog as $$
  select exists(select from btb_zero.operators where user_id=auth.uid())
$$;
create function btb_zero.require_mfa() returns void
language plpgsql stable security definer set search_path=pg_catalog as $$
begin
  if not btb_zero.authorized() or coalesce(auth.jwt()->>'aal','') <> 'aal2' then
    raise exception 'Administrative access requires MFA' using errcode='42501';
  end if;
end $$;
create function public.btb_zero_admin_identity() returns boolean
language sql stable security definer set search_path=pg_catalog as $$
  select btb_zero.authorized()
$$;

create function public.btb_zero_public(p_kind text,p_client text,p_session uuid,
  p_email text default null,p_instagram text default null,p_adult boolean default false,
  p_privacy boolean default false) returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
declare hit_count int; today date := (statement_timestamp() at time zone 'America/Bahia')::date;
begin
  if p_kind is null or p_kind not in ('request','visit','play') or
     coalesce(p_client,'') !~ '^[0-9a-f]{64}$' or p_session is null then
    raise exception 'Invalid request' using errcode='22023';
  end if;
  if p_kind='request' and
     (btb_zero.valid_email(p_email) is not true or coalesce(p_instagram,'') !~ '^[A-Za-z0-9._]{1,30}$'
      or p_adult is not true or p_privacy is not true) then
    raise exception 'Invalid application' using errcode='22023';
  end if;
  insert into btb_zero.throttle(hour,client,hits)
    values(date_trunc('hour',statement_timestamp()),p_kind||':'||p_client,1)
    on conflict(hour,client) do update set hits=least(btb_zero.throttle.hits+1,121)
    returning hits into hit_count;
  if random()<0.025 then
    delete from btb_zero.throttle where hour < now()-interval '25 hours';
    delete from btb_zero.events where day < today-30;
  end if;
  if hit_count > (case when p_kind='request' then 8 else 120 end) then return false; end if;
  if p_kind='request' then
    insert into btb_zero.requests(email,instagram,origin,privacy_ack_at)
      values(lower(p_email),lower(p_instagram),'site',now()) on conflict(email) do nothing;
  else
    insert into btb_zero.events(day,kind,session_id) values(today,p_kind,p_session) on conflict do nothing;
  end if;
  return true;
end $$;

create function public.btb_zero_overview(p_period text,p_before timestamptz default null) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare
  today date := (statement_timestamp() at time zone 'America/Bahia')::date;
  start_day date;
  stop_day date;
  lower_bound timestamptz;
  upper_bound timestamptz;
begin
  perform btb_zero.require_mfa();
  case p_period
    when 'today' then start_day:=today; stop_day:=today+1;
    when 'yesterday' then start_day:=today-1; stop_day:=today;
    when 'week' then start_day:=today-6; stop_day:=today+1;
    when 'all' then start_day:=null; stop_day:=today+1;
    else raise exception 'Invalid period' using errcode='22023';
  end case;
  lower_bound:=coalesce(start_day::timestamp at time zone 'America/Bahia','-infinity'::timestamptz);
  upper_bound:=stop_day::timestamp at time zone 'America/Bahia';
  return jsonb_build_object(
    'requests',(select count(*) from btb_zero.requests where created_at>=lower_bound and created_at<upper_bound),
    'pending',(select count(*) from btb_zero.requests where created_at>=lower_bound and created_at<upper_bound and approved_at is null),
    'allowed',(select count(*) from btb_commercial.beta_signup_allowlist where authorized_at>=lower_bound and authorized_at<upper_bound),
    'created',(select count(*) from auth.users where created_at>=lower_bound and created_at<upper_bound and email is not null and deleted_at is null),
    'total',(select count(*) from auth.users where email is not null and deleted_at is null),
    'confirmed',(select count(*) from auth.users where email_confirmed_at>=lower_bound and email_confirmed_at<upper_bound and email is not null and deleted_at is null),
    'assessed',(select count(*) from (select min(created_at) as first_plan from btb.training_plans group by user_id) plans where first_plan>=lower_bound and first_plan<upper_bound),
    'active',(select count(distinct user_id) from public.activities where finished_at>=lower_bound and finished_at<upper_bound),
    'missions',(select count(*) from public.user_missions where completed_at>=lower_bound and completed_at<upper_bound),
    'visits',(select count(*) from btb_zero.events where kind='visit' and (start_day is null or day>=start_day) and day<stop_day),
    'clicks',(select count(*) from btb_zero.events where kind='play' and (start_day is null or day>=start_day) and day<stop_day),
    'submissions',(select count(*) from btb_zero.requests where origin='site' and created_at>=lower_bound and created_at<upper_bound),
    'recent',(select coalesce(jsonb_agg(rows),'[]'::jsonb) from
      (select email,created_at,email_confirmed_at is not null as confirmed from auth.users
       where created_at>=lower_bound and created_at<upper_bound and email is not null and deleted_at is null
       order by created_at desc limit 20) rows),
    'applications',(select coalesce(jsonb_agg(rows),'[]'::jsonb) from
      (select r.id,r.email,r.instagram,r.origin,r.created_at,r.approved_at,r.play_at,r.mail_sent_at,
       exists(select from btb_commercial.beta_signup_allowlist a where a.email=r.email) as allowed
       from btb_zero.requests r where r.created_at>=lower_bound and r.created_at<upper_bound
       and (p_before is null or r.created_at<p_before) order by r.created_at desc limit 101) rows)
  );
end $$;

create function public.btb_zero_manage(p_action text,p_ids uuid[] default '{}',p_email text default null,
  p_instagram text default null) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare result jsonb; affected int;
begin
  perform btb_zero.require_mfa();
  if p_action='manual' then
    if btb_zero.valid_email(p_email) is not true or coalesce(p_instagram,'') !~ '^[A-Za-z0-9._]{0,30}$' then
      raise exception 'Invalid registration' using errcode='22023';
    end if;
    insert into btb_zero.requests(email,instagram,origin)
      values(lower(p_email),lower(coalesce(p_instagram,'')),'instagram_manual')
      on conflict(email) do nothing;
    return '{}';
  end if;
  if p_action='export' then
    select coalesce(jsonb_agg(email order by email),'[]'::jsonb) into result
      from btb_commercial.beta_signup_allowlist;
    return result;
  end if;
  if coalesce(cardinality(p_ids),0) not between 1 and 100 then
    raise exception 'Invalid selection' using errcode='22023';
  end if;
  if p_action='approve' then
    insert into btb_commercial.beta_signup_allowlist(email)
      select email from btb_zero.requests where id=any(p_ids)
      on conflict(email) do nothing;
    update btb_zero.requests set approved_at=now(),approved_by=auth.uid()
      where id=any(p_ids) and approved_at is null;
  elsif p_action='play' then
    update btb_zero.requests r set play_at=now(),play_by=auth.uid()
      where r.id=any(p_ids) and r.play_at is null and r.approved_at is not null
        and exists(select from btb_commercial.beta_signup_allowlist a where a.email=r.email);
  elsif p_action='mail' and cardinality(p_ids)=1 then
    update btb_zero.requests r set mail_attempt_at=coalesce(mail_attempt_at,now())
      where r.id=p_ids[1] and r.approved_at is not null and r.play_at is not null and r.mail_sent_at is null
        and (r.mail_attempt_at is null or r.mail_attempt_at>now()-interval '23 hours')
        and exists(select from btb_commercial.beta_signup_allowlist a where a.email=r.email)
      returning jsonb_build_object('email',r.email) into result;
    if result is null then raise exception 'Delivery unavailable' using errcode='42501'; end if;
    return result;
  else
    raise exception 'Invalid action' using errcode='22023';
  end if;
  get diagnostics affected=row_count;
  return jsonb_build_object('updated',affected);
end $$;

create function public.btb_zero_mail_done(p_id uuid,p_receipt text) returns void
language sql security definer set search_path=pg_catalog as $$
  update btb_zero.requests set mail_sent_at=now(),mail_receipt=p_receipt
  where id=p_id and mail_attempt_at is not null and mail_sent_at is null
    and length(p_receipt) between 1 and 120
$$;

revoke all on all functions in schema btb_zero from public, anon, authenticated, service_role;
revoke all on function public.btb_zero_admin_identity(),public.btb_zero_overview(text,timestamptz),
  public.btb_zero_manage(text,uuid[],text,text),public.btb_zero_public(text,text,uuid,text,text,boolean,boolean),
  public.btb_zero_mail_done(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.btb_zero_admin_identity(),public.btb_zero_overview(text,timestamptz),
  public.btb_zero_manage(text,uuid[],text,text) to authenticated;
grant execute on function public.btb_zero_public(text,text,uuid,text,text,boolean,boolean),
  public.btb_zero_mail_done(uuid,text) to service_role;
notify pgrst,'reload schema';
commit;
