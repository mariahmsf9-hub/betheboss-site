begin;
do $test$
declare
  marker text:=gen_random_uuid()::text;
  operator uuid:=gen_random_uuid();
  applicant uuid:=gen_random_uuid();
  address text:='recruit-'||marker||'@example.invalid';
  no_utm text:='unattributed-'||marker||'@example.invalid';
  request_id uuid;
  second_id uuid;
  receipt text:=gen_random_uuid()::text;
  sample jsonb;
  one_row jsonb;
  start_at timestamptz:=now()-interval '10 days';
  account_at timestamptz:=start_at+interval '2 hours';
  template_id uuid;
begin
  assert not has_table_privilege('authenticated','btb_zero.commercial_labels','SELECT');
  assert not has_function_privilege('anon','public.btb_zero_intelligence(text,timestamptz,uuid,text)','EXECUTE');
  assert not has_function_privilege('anon','public.btb_zero_invite_receipt(uuid)','EXECUTE');
  insert into auth.users(id,email) values(operator,'operator-'||marker||'@example.invalid');
  insert into btb_zero.operators values(operator);
  perform set_config('request.jwt.claim.sub',operator::text,true);
  perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
  begin
    perform public.btb_zero_intelligence('all');
    raise exception 'Missing dashboard MFA guard';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.btb_zero_save_campaign('{"utm_campaign":"no-mfa","campaign_name":"No MFA"}');
    raise exception 'Missing mapping MFA guard';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.btb_zero_set_commercial_label(address,'DEV');
    raise exception 'Missing classification MFA guard';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.btb_zero_invite_receipt(gen_random_uuid());
    raise exception 'Missing delivery MFA guard';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
  insert into btb_zero.requests(email,instagram,origin,created_at,full_name,attribution,attribution_consented_at)
    values(address,'recruta.teste','site',start_at,'Recruta Sintético',
    '{"utm_source":"instagram","utm_medium":"paid_social","utm_campaign":"military_anime_001","utm_content":"despertar"}',start_at)
    returning id into request_id;
  insert into btb_zero.requests(email,instagram,origin,created_at)
    values(no_utm,'','site',start_at) returning id into second_id;
  sample:=public.btb_zero_intelligence('all',null,null,'pending');
  assert exists(select from jsonb_array_elements(sample->'applications') r where r->>'id'=request_id::text
    and r->>'campaign_name'='MILITARY ANIME — DESPERTAR' and r->>'creative_name'='DESPERTAR'
    and r->'attribution'->>'utm_campaign'='military_anime_001');
  assert exists(select from jsonb_array_elements(sample->'applications') r where r->>'id'=second_id::text
    and r->>'campaign_id' is null);
  assert public.btb_zero_invite_receipt(request_id) is null;

  assert public.btb_zero_manage('approve',array[request_id])->>'updated'='1';
  sample:=public.btb_zero_intelligence('all',null,null,'uninvited');
  assert exists(select from jsonb_array_elements(sample->'applications') r where r->>'id'=request_id::text);
  assert public.btb_zero_manage('play',array[request_id])->>'updated'='1';
  update btb_zero.requests set mail_attempt_at=now(),mail_sent_at=now(),mail_receipt=receipt where id=request_id;
  assert public.btb_zero_invite_receipt(request_id)=receipt;
  sample:=public.btb_zero_intelligence('all',null,null,'invited');
  assert exists(select from jsonb_array_elements(sample->'applications') r where r->>'id'=request_id::text);

  insert into auth.users(id,email,created_at,email_confirmed_at,last_sign_in_at)
    values(applicant,address,account_at,account_at+interval '1 hour',account_at+interval '7 days');
  insert into public.activities(user_id,activity_type,title,started_at,finished_at)
    values(applicant,'exercise','Synthetic test',account_at+interval '25 hours',account_at+interval '26 hours'),
    (applicant,'exercise','Synthetic test',account_at+interval '170 hours',account_at+interval '171 hours');
  select id into strict template_id from public.mission_templates where is_active order by id limit 1;
  insert into public.user_missions(user_id,mission_template_id,target_value,progress_value,status,assigned_at,completed_at)
    values(applicant,template_id,1,1,'completed',account_at,account_at+interval '26 hours');

  select r into strict one_row from jsonb_array_elements(public.btb_zero_intelligence('all')->'applications') r
    where r->>'id'=request_id::text;
  assert one_row->>'total_missions'='1' and one_row->>'first_mission_at' is not null;
  assert one_row->>'return_24h_at' is not null and one_row->>'return_7d_at' is not null;
  assert one_row->>'last_sign_in_at' is not null and not one_row ? 'first_login_at';
  assert exists(select from jsonb_array_elements(public.btb_zero_intelligence('all')->'campaigns') c
    where c->>'code'='120250639558490677' and c->>'creative_name'='DESPERTAR' and (c->>'returned_7d')::int>=1);

  perform public.btb_zero_set_commercial_label(address,'TESTE');
  sample:=public.btb_zero_intelligence('all',null,null,'technical');
  assert exists(select from jsonb_array_elements(sample->'applications') r
    where r->>'id'=request_id::text and r->>'classification'='TESTE');
  assert not exists(select from jsonb_array_elements(public.btb_zero_intelligence('all',null,null,'active')->'applications') r
    where r->>'id'=request_id::text);
  assert exists(select from auth.users where id=applicant);
  assert exists(select from btb_zero.requests where id=request_id);
  perform public.btb_zero_set_commercial_label(address,'');
  assert not exists(select from jsonb_array_elements(public.btb_zero_intelligence('all',null,null,'technical')->'applications') r
    where r->>'id'=request_id::text);

  perform public.btb_zero_save_campaign(jsonb_build_object('utm_campaign',marker,'campaign_name','Campanha de integração'));
  assert exists(select from btb_zero.campaign_mappings where utm_campaign=marker);
end $test$;
select 'Commercial intelligence SQL checks passed' as result;
rollback;
