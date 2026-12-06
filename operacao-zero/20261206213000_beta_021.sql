begin;

alter table btb_zero.requests add column full_name text
  check (full_name is null or (
    char_length(full_name) between 2 and 120 and full_name = btrim(full_name)
    and full_name !~ '[[:cntrl:]]'
  ));

-- Keep a count without retaining applicant information past the existing retention window.
create table btb_zero.beta_021_capacity (
  singleton boolean primary key default true check (singleton),
  approved_count smallint not null default 0 check (approved_count between 0 and 50)
);
insert into btb_zero.beta_021_capacity default values;
alter table btb_zero.beta_021_capacity enable row level security;
revoke all on btb_zero.beta_021_capacity from public, anon, authenticated, service_role;

create function btb_zero.claim_beta_021_seat() returns trigger
language plpgsql set search_path = pg_catalog as $$
begin
  update btb_zero.beta_021_capacity set approved_count = approved_count + 1
  where singleton and approved_count < 50;
  if not found then
    raise exception 'beta_021_full' using errcode = 'PT409';
  end if;
  return new;
end $$;
revoke all on function btb_zero.claim_beta_021_seat() from public, anon, authenticated, service_role;

create trigger claim_beta_021_seat after update of approved_at on btb_zero.requests
for each row when (old.approved_at is null and new.approved_at is not null and new.full_name is not null)
execute function btb_zero.claim_beta_021_seat();

create function public.btb_zero_beta_021_open() returns boolean
language sql stable security definer set search_path = pg_catalog as $$
  select approved_count < 50 from btb_zero.beta_021_capacity where singleton;
$$;

create function public.btb_zero_register_beta_021(
  p_client text, p_session uuid, p_email text, p_instagram text,
  p_adult boolean, p_privacy boolean, p_attribution jsonb, p_full_name text
) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare result jsonb; seats_used smallint;
begin
  if p_full_name is null or char_length(p_full_name) not between 2 and 120
      or p_full_name <> btrim(p_full_name) or p_full_name ~ '[[:cntrl:]]' then
    raise exception 'Invalid application' using errcode = '22023';
  end if;

  select approved_count into strict seats_used from btb_zero.beta_021_capacity
  where singleton for share;
  if seats_used >= 50 then
    return jsonb_build_object('closed', true);
  end if;
  if exists (select 1 from btb_commercial.beta_signup_allowlist where email = lower(p_email)) then
    return jsonb_build_object('accepted', true, 'created', false);
  end if;

  result := public.btb_zero_register(
    p_client, p_session, p_email, p_instagram, p_adult, p_privacy, p_attribution
  );
  if result->>'created' = 'true' then
    update btb_zero.requests set full_name = p_full_name where email = lower(p_email);
  end if;
  return result;
end $$;

create function public.btb_zero_beta_021_names(p_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  perform btb_zero.require_mfa();
  if coalesce(cardinality(p_ids), 0) > 101 then
    raise exception 'Invalid selection' using errcode = '22023';
  end if;
  return (select coalesce(jsonb_object_agg(id, full_name), '{}'::jsonb)
    from btb_zero.requests where id = any(p_ids) and full_name is not null);
end $$;

revoke all on function public.btb_zero_beta_021_open(),
  public.btb_zero_register_beta_021(text,uuid,text,text,boolean,boolean,jsonb,text),
  public.btb_zero_beta_021_names(uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.btb_zero_beta_021_open(),
  public.btb_zero_register_beta_021(text,uuid,text,text,boolean,boolean,jsonb,text) to service_role;
grant execute on function public.btb_zero_beta_021_names(uuid[]) to authenticated;

commit;
