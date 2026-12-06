begin;
do $test$
declare
  request_id uuid;
  result jsonb;
  report jsonb;
  actor uuid:=gen_random_uuid();
  reviewer uuid:=gen_random_uuid();
  address text:=gen_random_uuid()::text||'@example.invalid';
  review_address text:=gen_random_uuid()::text||'@example.invalid';
begin
  assert not has_function_privilege('anon','public.btb_zero_campaigns(text,uuid[])','EXECUTE');
  assert not has_function_privilege('authenticated','public.btb_zero_register(text,uuid,text,text,boolean,boolean,jsonb)','EXECUTE');
  assert not has_table_privilege('authenticated','btb_zero.campaign_exclusions','SELECT');
  result:=public.btb_zero_register(repeat('b',64),actor,address,'tester.demo',true,true,
    '{"utm_source":"instagram","utm_medium":"paid_social","utm_campaign":"stage_017","utm_content":"despertar","utm_term":"beta","email":"fake@example.invalid"}');
  assert result='{"accepted":true,"created":true}'::jsonb;
  assert public.btb_zero_register(repeat('b',64),actor,address,'tester.demo',true,true,
    '{"utm_campaign":"duplicate"}')='{"accepted":true,"created":false}'::jsonb;
  select id into strict request_id from btb_zero.requests where email=address and attribution_consented_at is not null;
  assert (select attribution from btb_zero.requests where id=request_id)=
    '{"utm_source":"instagram","utm_medium":"paid_social","utm_campaign":"stage_017","utm_content":"despertar","utm_term":"beta"}'::jsonb;
  assert public.btb_zero_register(repeat('b',64),actor,review_address,'tester.review',true,true,
    '{"utm_source":"instagram","utm_medium":"paid_social","utm_campaign":"stage_017"}')->>'created'='true';
  insert into auth.users(id,email) values(actor,'admin-'||address),(reviewer,review_address);
  insert into btb_zero.operators values(actor);
  insert into btb_zero.campaign_exclusions values(reviewer);
  perform set_config('request.jwt.claim.sub',actor::text,true);
  perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
  begin
    perform public.btb_zero_campaigns('today',array[request_id]);
    raise exception 'AAL1 should not be able to view campaign information';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
  assert public.btb_zero_manage('approve',array[request_id])->>'updated'='1';
  assert public.btb_zero_manage('play',array[request_id])->>'updated'='1';
  assert public.btb_zero_manage('mail',array[request_id])->>'email'=address;
  perform public.btb_zero_mail_done(request_id,'simulated-provider-receipt-017');
  assert (select mail_sent_at is not null from btb_zero.requests where id=request_id);
  report:=public.btb_zero_campaigns('today',array[request_id]);
  assert report->'attribution'->request_id::text->>'utm_campaign'='stage_017';
  result:=(select data from jsonb_array_elements(report->'campaigns') data where data->>'campaign'='stage_017');
  assert result->>'requests'='1' and result->>'authorized'='1' and result->>'created'='0';
end $test$;
select 'Campaign attribution, duplicate handling, MFA and authorization integration validated' as result;
rollback;
