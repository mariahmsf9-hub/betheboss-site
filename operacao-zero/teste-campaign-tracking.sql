begin;
do $test$
declare
  operator uuid:=gen_random_uuid();
  marker text:=gen_random_uuid()::text;
  good uuid;
  wrong uuid;
  sample jsonb;
begin
  insert into auth.users(id,email) values(operator,'operator-'||marker||'@example.invalid');
  insert into btb_zero.operators values(operator);
  perform set_config('request.jwt.claim.sub',operator::text,true);
  perform set_config('request.jwt.claims','{"aal":"aal2"}',true);

  sample:=public.btb_zero_intelligence('today');
  assert exists(select from jsonb_array_elements(sample->'campaigns') c
    where c->>'code'='criativo_campeao_003' and c->>'requests'='0');
  assert exists(select from jsonb_array_elements(sample->'campaigns') c where c->>'code'='120250638077540677');
  assert exists(select from jsonb_array_elements(sample->'campaigns') c where c->>'code'='120250639558490677');

  insert into btb_zero.requests(email,instagram,origin,attribution,attribution_consented_at)
    values('good-'||marker||'@example.invalid','','site',
      '{"utm_source":"instagram","utm_medium":"paid_social","utm_campaign":"criativo_campeao_003","utm_content":"seu_treino_nunca_mais"}',now())
    returning id into good;
  insert into btb_zero.requests(email,instagram,origin,attribution,attribution_consented_at)
    values('wrong-'||marker||'@example.invalid','','site',
      '{"utm_source":"instagram","utm_medium":"organic","utm_campaign":"criativo_campeao_003","utm_content":"seu_treino_nunca_mais"}',now())
    returning id into wrong;
  sample:=public.btb_zero_intelligence('today');
  assert exists(select from jsonb_array_elements(sample->'applications') r
    where r->>'id'=good::text and r->>'creative_name'='SEU TREINO NUNCA MAIS');
  assert exists(select from jsonb_array_elements(sample->'applications') r
    where r->>'id'=wrong::text and r->>'campaign_id' is null and r->'attribution'->>'utm_medium'='organic');
  assert exists(select from jsonb_array_elements(sample->'campaigns') c
    where c->>'code'='criativo_campeao_003' and c->>'creative_name'='SEU TREINO NUNCA MAIS' and c->>'requests'='1');
  perform public.btb_zero_set_commercial_label('good-'||marker||'@example.invalid','DEV');
  sample:=public.btb_zero_intelligence('today');
  assert exists(select from jsonb_array_elements(sample->'campaigns') c
    where c->>'code'='criativo_campeao_003' and c->>'creative_name'='SEU TREINO NUNCA MAIS' and c->>'requests'='0');
  assert exists(select from btb_zero.requests where id=good);
end $test$;
select 'Scoped campaign, zero state and DEV exclusion checked' as result;
rollback;
