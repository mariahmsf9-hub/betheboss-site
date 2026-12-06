begin;
do $test$
declare
  actor uuid := gen_random_uuid();
  operator uuid := gen_random_uuid();
  first_email text := gen_random_uuid()::text || '@example.invalid';
  second_email text := gen_random_uuid()::text || '@example.invalid';
  legacy_email text := gen_random_uuid()::text || '@example.invalid';
  first_request uuid;
  second_request uuid;
  legacy_request uuid;
  result jsonb;
begin
  assert public.btb_zero_beta_021_open();
  assert not has_function_privilege('anon','public.btb_zero_beta_021_open()','EXECUTE');
  assert not has_function_privilege('authenticated','public.btb_zero_register_beta_021(text,uuid,text,text,boolean,boolean,jsonb,text)','EXECUTE');
  assert not has_table_privilege('authenticated','btb_zero.requests','SELECT');
  assert not has_table_privilege('service_role','btb_zero.beta_021_capacity','UPDATE');

  result := public.btb_zero_register_beta_021(repeat('d',64),actor,first_email,'',true,true,
    '{"utm_source":"instagram","email":"ignored@example.invalid"}','Lúcia Exemplo de Teste');
  assert result->>'created' = 'true';
  select id into strict first_request from btb_zero.requests
    where email=first_email and instagram='' and full_name='Lúcia Exemplo de Teste' and attribution='{"utm_source":"instagram"}'::jsonb;
  assert public.btb_zero_register_beta_021(repeat('d',64),actor,first_email,'double',true,true,
    null,'Nome da Repetição')->>'created'='false';
  assert (select full_name='Lúcia Exemplo de Teste' and instagram='' from btb_zero.requests where id=first_request);
  assert not exists(select from btb_commercial.beta_signup_allowlist where email=first_email);
  assert public.btb_zero_register_beta_021(repeat('d',64),actor,second_email,'demo.two',true,true,
    null,'Operador Sintético')->>'created'='true';
  select id into strict second_request from btb_zero.requests where email=second_email;
  insert into btb_zero.requests(email,instagram,origin) values(legacy_email,'legacy','site') returning id into legacy_request;

  insert into auth.users(id,email) values(operator,'admin-'||first_email);
  insert into btb_zero.operators values(operator);
  perform set_config('request.jwt.claim.sub',operator::text,true);
  perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
  begin
    perform public.btb_zero_beta_021_names(array[first_request]);
    raise exception 'AAL1 can read a recruit name';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
  assert public.btb_zero_beta_021_names(array[first_request,legacy_request])->>first_request::text='Lúcia Exemplo de Teste';
  assert not (public.btb_zero_beta_021_names(array[legacy_request]) ? legacy_request::text);

  update btb_zero.beta_021_capacity set approved_count=49;
  begin
    perform public.btb_zero_manage('approve',array[first_request,second_request]);
    raise exception 'Batch exceeded capacity';
  exception when sqlstate 'PT409' then null;
  end;
  assert (select approved_count from btb_zero.beta_021_capacity)=49;
  assert not exists(select from btb_commercial.beta_signup_allowlist where email in (first_email,second_email));
  assert not exists(select from btb_zero.requests where id in (first_request,second_request) and approved_at is not null);
  assert public.btb_zero_manage('approve',array[first_request])->>'updated'='1';
  assert public.btb_zero_manage('approve',array[first_request])->>'updated'='0';
  assert not public.btb_zero_beta_021_open();
  assert public.btb_zero_register_beta_021(repeat('d',64),actor,gen_random_uuid()::text||'@example.invalid',
    'closed.test',true,true,null,'Novo Operador')->>'closed'='true';
  assert public.btb_zero_manage('approve',array[legacy_request])->>'updated'='1';
  assert (select approved_count from btb_zero.beta_021_capacity)=50;
end $test$;
select 'Beta 02.1 integration checks passed' as result;
rollback;
