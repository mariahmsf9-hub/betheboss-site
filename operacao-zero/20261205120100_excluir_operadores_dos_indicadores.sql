begin;
do $migration$
declare
  original text:=pg_get_functiondef('public.btb_zero_overview(text,timestamptz)'::regprocedure);
  updated text;
  filter_clause constant text:='email is not null and deleted_at is null';
begin
  updated:=replace(original,filter_clause,filter_clause||
    ' and not exists (select from btb_zero.operators o where o.user_id=auth.users.id)');
  if original=updated then raise exception 'Unexpected dashboard definition'; end if;
  execute updated;
end $migration$;
notify pgrst,'reload schema';
commit;
