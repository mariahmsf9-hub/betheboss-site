begin;
do $test$
declare operator uuid:=gen_random_uuid(); actor uuid:=gen_random_uuid();
  address text:=actor::text||'@example.invalid'; target uuid; item jsonb; stats jsonb;
begin
  assert not has_table_privilege('authenticated','btb_zero.requests','SELECT');
  assert not has_function_privilege('anon','public.btb_zero_overview(text,timestamptz)','EXECUTE');
  assert not has_function_privilege('authenticated','public.btb_zero_public(text,text,uuid,text,text,boolean,boolean)','EXECUTE');
  insert into auth.users(id,email) values(operator,'admin-'||address);
  insert into btb_zero.operators values(operator);
  perform set_config('request.jwt.claim.sub',operator::text,true);
  perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
  assert public.btb_zero_admin_identity();
  begin
    perform public.btb_zero_overview('today');
    raise exception 'AAL1 incorrectly reached private dashboard';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
  stats:=public.btb_zero_overview('today');
  assert stats ? 'active' and stats ? 'missions' and stats ? 'recent';
  assert public.btb_zero_public('request',repeat('a',64),actor,address,'ficticio',true,true);
  assert public.btb_zero_public('request',repeat('a',64),actor,address,'ficticio2',true,true);
  select id into strict target from btb_zero.requests where email=address;
  assert (select instagram from btb_zero.requests where id=target)='ficticio';
  assert public.btb_zero_public('visit',repeat('a',64),actor);
  assert public.btb_zero_public('visit',repeat('a',64),actor);
  assert (select count(*) from btb_zero.events where session_id=actor)=1;
  assert public.btb_zero_manage('play',array[target])->>'updated'='0';
  assert public.btb_zero_manage('approve',array[target])->>'updated'='1';
  assert public.btb_zero_manage('approve',array[target])->>'updated'='0';
  assert public.btb_zero_manage('export') ? address;
  begin
    perform public.btb_zero_manage('mail',array[target]);
    raise exception 'Mail incorrectly allowed before Play confirmation';
  exception when insufficient_privilege then null;
  end;
  assert public.btb_zero_manage('play',array[target])->>'updated'='1';
  assert public.btb_zero_manage('mail',array[target])->>'email'=address;
  perform public.btb_zero_mail_done(target,'simulated-provider-receipt');
  assert (select mail_sent_at is not null from btb_zero.requests where id=target);
  stats:=public.btb_zero_overview('week');
  select jsonb_agg(row) into item from jsonb_array_elements(stats->'applications') row
    where row->>'email'=address;
  assert jsonb_array_length(item)=1 and item->0->>'allowed'='true';
  assert not has_function_privilege('authenticated','public.btb_zero_expire()','EXECUTE');
  update btb_zero.requests
    set created_at=now()-interval '100 days',approved_at=now()-interval '100 days',
        play_at=now()-interval '100 days',mail_attempt_at=now()-interval '100 days',
        mail_sent_at=now()-interval '100 days'
    where id=target;
  perform public.btb_zero_expire();
  assert not exists(select from btb_zero.requests where id=target);
  assert exists(select from btb_commercial.beta_signup_allowlist where email=address);
end $test$;
select 'Operacao Zero integration checks passed' as result;
rollback;
