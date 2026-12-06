begin;

create table btb_zero.campaign_mappings (
  utm_campaign text not null check (utm_campaign ~ '^[a-z0-9_.-]{1,96}$'),
  utm_content text not null default '' check (utm_content ~ '^[a-z0-9_.-]{0,96}$'),
  utm_term text not null default '' check (utm_term ~ '^[a-z0-9_.-]{0,96}$'),
  campaign_id text not null check (campaign_id ~ '^[a-z0-9_.-]{1,96}$'),
  campaign_name text not null check (char_length(campaign_name) between 1 and 120),
  creative_name text check (char_length(creative_name) between 1 and 120),
  changed_at timestamptz not null default now(),
  changed_by uuid references auth.users(id) on delete set null,
  primary key (utm_campaign,utm_content,utm_term)
);
create table btb_zero.commercial_labels (
  email_hash bytea primary key check (length(email_hash)=32),
  label text not null check (label in ('DEV','TESTE')),
  changed_at timestamptz not null default now(),
  changed_by uuid references auth.users(id) on delete set null
);
alter table btb_zero.campaign_mappings enable row level security;
alter table btb_zero.commercial_labels enable row level security;
revoke all on btb_zero.campaign_mappings,btb_zero.commercial_labels from public,anon,authenticated,service_role;

insert into btb_zero.campaign_mappings(utm_campaign,utm_content,utm_term,campaign_id,campaign_name,creative_name) values
  ('120250638077540677','','','120250638077540677','SEU TREINO NUNCA MAIS SERÁ — TRADICIONAL',null),
  ('120250638077540677','1202506380779680677','120250638077670677','120250638077540677','SEU TREINO NUNCA MAIS SERÁ — TRADICIONAL','TRADICIONAL'),
  ('120250639558490677','','','120250639558490677','MILITARY ANIME — DESPERTAR',null),
  ('military_anime_001','','','120250639558490677','MILITARY ANIME — DESPERTAR',null),
  ('military_anime_001','despertar','','120250639558490677','MILITARY ANIME — DESPERTAR','DESPERTAR'),
  ('120250639558490677','despertar','','120250639558490677','MILITARY ANIME — DESPERTAR','DESPERTAR');

create function btb_zero.commercial_email_hash(p_email text) returns bytea
language sql immutable strict set search_path=pg_catalog as $$
  select sha256(convert_to(lower(btrim(p_email)),'UTF8'));
$$;
revoke all on function btb_zero.commercial_email_hash(text) from public,anon,authenticated,service_role;

create function public.btb_zero_save_campaign(p_mapping jsonb) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare
  campaign text:=lower(btrim(p_mapping->>'utm_campaign'));
  content text:=lower(btrim(coalesce(p_mapping->>'utm_content','')));
  term text:=lower(btrim(coalesce(p_mapping->>'utm_term','')));
  canonical text:=lower(btrim(coalesce(nullif(p_mapping->>'campaign_id',''),campaign)));
  display_name text:=btrim(p_mapping->>'campaign_name');
  creative text:=nullif(btrim(p_mapping->>'creative_name'),'');
begin
  perform btb_zero.require_mfa();
  if coalesce(campaign,'') !~ '^[a-z0-9_.-]{1,96}$' or canonical !~ '^[a-z0-9_.-]{1,96}$'
     or content !~ '^[a-z0-9_.-]{0,96}$' or term !~ '^[a-z0-9_.-]{0,96}$'
     or coalesce(char_length(display_name),0) not between 1 and 120
     or coalesce(char_length(creative),0)>120
     or (creative is not null and content='' and term='') then
    raise exception 'Invalid campaign mapping' using errcode='22023';
  end if;
  insert into btb_zero.campaign_mappings(utm_campaign,utm_content,utm_term,campaign_id,campaign_name,creative_name,changed_by)
  values(campaign,content,term,canonical,display_name,creative,auth.uid())
  on conflict(utm_campaign,utm_content,utm_term) do update set
    campaign_id=excluded.campaign_id,campaign_name=excluded.campaign_name,creative_name=excluded.creative_name,
    changed_by=excluded.changed_by,changed_at=now();
end $$;

create function public.btb_zero_set_commercial_label(p_email text,p_label text) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare address text:=lower(btrim(p_email));
begin
  perform btb_zero.require_mfa();
  if btb_zero.valid_email(address) is not true or coalesce(p_label,'') not in ('','DEV','TESTE') then
    raise exception 'Invalid classification' using errcode='22023';
  end if;
  if not (exists(select from btb_zero.requests r where r.email=address)
      or exists(select from auth.users u where lower(u.email)=address and u.deleted_at is null)) then
    raise exception 'Unknown record' using errcode='22023';
  end if;
  if coalesce(p_label,'')='' then
    delete from btb_zero.commercial_labels where email_hash=btb_zero.commercial_email_hash(address);
  else
    insert into btb_zero.commercial_labels(email_hash,label,changed_by)
    values(btb_zero.commercial_email_hash(address),p_label,auth.uid())
    on conflict(email_hash) do update set label=excluded.label,changed_at=now(),changed_by=excluded.changed_by;
  end if;
end $$;

create function public.btb_zero_invite_receipt(p_id uuid) returns text
language plpgsql stable security definer set search_path=pg_catalog as $$
begin
  perform btb_zero.require_mfa();
  return (select mail_receipt from btb_zero.requests where id=p_id and mail_sent_at is not null);
end $$;

create function public.btb_zero_intelligence(
  p_period text,p_before timestamptz default null,p_before_id uuid default null,p_filter text default 'all'
) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare
  today date:=(statement_timestamp() at time zone 'America/Bahia')::date;
  first_day date;
  last_day date:=today+1;
  period_start timestamptz;
  period_end timestamptz;
begin
  perform btb_zero.require_mfa();
  if coalesce(p_filter,'') not in ('all','pending','uninvited','invited','unconfirmed','unassessed','no_mission','active','technical')
     or (p_before is null)<>(p_before_id is null) then
    raise exception 'Invalid dashboard filter' using errcode='22023';
  end if;
  case p_period
    when 'today' then first_day:=today;
    when 'yesterday' then first_day:=today-1; last_day:=today;
    when 'week' then first_day:=today-6;
    when 'all' then first_day:=null;
    else raise exception 'Invalid dashboard period' using errcode='22023';
  end case;
  period_start:=coalesce(first_day::timestamp at time zone 'America/Bahia','-infinity'::timestamptz);
  period_end:=last_day::timestamp at time zone 'America/Bahia';

  return (
    with accounts as materialized (
      select u.id,lower(u.email) as email,u.created_at,u.email_confirmed_at,u.last_sign_in_at,l.label,
        l.label is not null or o.user_id is not null or x.user_id is not null as excluded
      from auth.users u
      left join btb_zero.commercial_labels l on l.email_hash=btb_zero.commercial_email_hash(u.email)
      left join btb_zero.operators o on o.user_id=u.id
      left join btb_zero.campaign_exclusions x on x.user_id=u.id
      where u.email is not null and u.deleted_at is null
    ), real_accounts as (
      select * from accounts where not excluded
    ), recruits as materialized (
      select r.id,r.email,r.full_name,r.instagram,r.origin,r.created_at,r.approved_at,r.play_at,
        r.mail_attempt_at,r.mail_sent_at,
        r.attribution,coalesce(l.label,u.label) as classification,
        coalesce(u.excluded,false) or l.label is not null as excluded,
        a.email is not null as allowed,a.authorized_at as allowlisted_at,
        u.created_at as account_created_at,u.email_confirmed_at,u.last_sign_in_at,
        plan.created_at as plan_created_at,missions.first_mission_at,missions.total_missions,
        activity.last_activity_at,activity.first_activity_after_request,activity.active_in_period,
        activity.return_24h_at,activity.return_7d_at,
        m.campaign_id,m.campaign_name,m.creative_name
      from btb_zero.requests r
      left join btb_zero.commercial_labels l on l.email_hash=btb_zero.commercial_email_hash(r.email)
      left join btb_commercial.beta_signup_allowlist a on a.email=r.email
      left join lateral (
        select * from accounts where email=r.email order by created_at,id limit 1
      ) u on true
      left join lateral (
        select min(p.created_at) as created_at from btb.training_plans p where p.user_id=u.id
      ) plan on true
      left join lateral (
        select min(m.completed_at) as first_mission_at,count(*) as total_missions
        from public.user_missions m where m.user_id=u.id and m.completed_at is not null
      ) missions on true
      left join lateral (
        select max(a.finished_at) as last_activity_at,
          min(a.finished_at) filter(where a.finished_at>=r.created_at) as first_activity_after_request,
          coalesce(bool_or(a.finished_at>=period_start and a.finished_at<period_end),false) as active_in_period,
          min(a.finished_at) filter(where a.finished_at>=u.created_at+interval '24 hours'
            and a.finished_at<u.created_at+interval '48 hours') as return_24h_at,
          min(a.finished_at) filter(where a.finished_at>=u.created_at+interval '168 hours'
            and a.finished_at<u.created_at+interval '192 hours') as return_7d_at
        from public.activities a where a.user_id=u.id and a.finished_at is not null
      ) activity on true
      left join lateral (
        select cm.campaign_id,cm.campaign_name,cm.creative_name from btb_zero.campaign_mappings cm
        where cm.utm_campaign=lower(r.attribution->>'utm_campaign')
          and (cm.utm_content='' or cm.utm_content=lower(r.attribution->>'utm_content'))
          and (cm.utm_term='' or cm.utm_term=lower(r.attribution->>'utm_term'))
        order by ((cm.utm_content<>'')::int+(cm.utm_term<>'')::int) desc,cm.utm_content desc,cm.utm_term desc
        limit 1
      ) m on true
      where r.created_at>=period_start and r.created_at<period_end
    ), filtered as (
      select * from recruits
      where case p_filter
        when 'all' then true
        when 'pending' then not allowed
        when 'uninvited' then allowed and mail_sent_at is null
        when 'invited' then mail_sent_at is not null and account_created_at is null
        when 'unconfirmed' then account_created_at is not null and email_confirmed_at is null
        when 'unassessed' then account_created_at is not null and plan_created_at is null
        when 'no_mission' then account_created_at is not null and first_mission_at is null
        when 'active' then active_in_period
        when 'technical' then excluded
      end
      and (p_filter in ('all','technical') or not excluded)
      and (p_before is null or (created_at,id)<(p_before,p_before_id))
      order by created_at desc,id desc limit 101
    ), campaigns as (
      select coalesce(campaign_id,attribution->>'utm_campaign') as code,
        max(campaign_name) as name,creative_name,
        case when creative_name is null then attribution->>'utm_content' end as raw_content,
        count(*) as requests,count(*) filter(where allowed and approved_at is not null) as authorized,
        count(*) filter(where mail_sent_at is not null) as invited,
        count(*) filter(where account_created_at>=created_at) as created,
        count(*) filter(where account_created_at>=created_at and email_confirmed_at is not null) as confirmed,
        count(*) filter(where account_created_at>=created_at and plan_created_at>=account_created_at) as assessed,
        count(*) filter(where account_created_at>=created_at and first_activity_after_request>=account_created_at) as active,
        count(*) filter(where account_created_at>=created_at and first_mission_at>=account_created_at) as first_mission,
        count(*) filter(where account_created_at>=created_at and return_7d_at is not null) as returned_7d,
        count(*) filter(where account_created_at>=created_at and (
          return_7d_at is not null or statement_timestamp()>=account_created_at+interval '192 hours')) as measurable_7d
      from recruits where not excluded and nullif(attribution->>'utm_campaign','') is not null
      group by 1,creative_name,raw_content
    )
    select jsonb_build_object(
      'requests',(select count(*) from recruits where not excluded),
      'pending',(select count(*) from recruits where not excluded and not allowed),
      'allowed',(select count(*) from btb_commercial.beta_signup_allowlist a
        where a.authorized_at>=period_start and a.authorized_at<period_end
        and not exists(select from accounts u where u.email=a.email and u.excluded)
        and not exists(select from btb_zero.commercial_labels l where l.email_hash=btb_zero.commercial_email_hash(a.email))),
      'created',(select count(*) from real_accounts where created_at>=period_start and created_at<period_end),
      'total',(select count(*) from real_accounts),
      'confirmed',(select count(*) from real_accounts where email_confirmed_at>=period_start and email_confirmed_at<period_end),
      'assessed',(select count(*) from (select min(p.created_at) as first_plan
        from btb.training_plans p join real_accounts u on u.id=p.user_id group by p.user_id) plans
        where first_plan>=period_start and first_plan<period_end),
      'active',(select count(distinct a.user_id) from public.activities a join real_accounts u on u.id=a.user_id
        where a.finished_at>=period_start and a.finished_at<period_end),
      'missions',(select count(*) from public.user_missions m join real_accounts u on u.id=m.user_id
        where m.completed_at>=period_start and m.completed_at<period_end),
      'visits',(select count(*) from btb_zero.events where kind='visit' and (first_day is null or day>=first_day) and day<last_day),
      'clicks',(select count(*) from btb_zero.events where kind='play' and (first_day is null or day>=first_day) and day<last_day),
      'submissions',(select count(*) from recruits where not excluded and origin='site'),
      'unattributed',(select count(*) from recruits where not excluded and nullif(attribution->>'utm_campaign','') is null),
      'recent',coalesce((select jsonb_agg(recent order by created_at desc) from (
        select email,created_at,email_confirmed_at is not null as confirmed from real_accounts
        where created_at>=period_start and created_at<period_end order by created_at desc limit 20
      ) recent),'[]'::jsonb),
      'applications',coalesce((select jsonb_agg(filtered order by created_at desc,id desc) from filtered),'[]'::jsonb),
      'campaigns',coalesce((select jsonb_agg(campaigns order by requests desc,code,creative_name,raw_content) from campaigns),'[]'::jsonb),
      'mappings',coalesce((select jsonb_agg(rowinfo order by utm_campaign,utm_content,utm_term) from (
        select utm_campaign,utm_content,utm_term,campaign_id,campaign_name,creative_name from btb_zero.campaign_mappings
      ) rowinfo),'[]'::jsonb)
    )
  );
end $$;

revoke all on function public.btb_zero_intelligence(text,timestamptz,uuid,text),
  public.btb_zero_invite_receipt(uuid),public.btb_zero_save_campaign(jsonb),public.btb_zero_set_commercial_label(text,text)
  from public,anon,authenticated,service_role;
grant execute on function public.btb_zero_intelligence(text,timestamptz,uuid,text),
  public.btb_zero_invite_receipt(uuid),public.btb_zero_save_campaign(jsonb),public.btb_zero_set_commercial_label(text,text)
  to authenticated;
notify pgrst,'reload schema';
commit;
