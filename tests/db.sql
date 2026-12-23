-- Testa as regras de acesso e desfaz tudo no final (a exceção 'ALL_TESTS_PASSED' é o sucesso).
do $$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); d uuid := gen_random_uuid();
  ga uuid; gc uuid; inv text; inv2 text; code text; p uuid; mb uuid; n int;
begin
  insert into auth.users (id, is_anonymous) values (a,true),(b,true),(c,true),(d,true);
  set local role authenticated;

  perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true);
  perform public.create_group('Casa','Ana');
  select id, invite_code into ga, inv from public.groups;
  insert into public.purchases (group_id,title,date) values (ga,'Mercado','2026-12-24') returning id into p;
  insert into public.items (group_id,purchase_id,name) values (ga,p,'Arroz');
  code := public.create_device_code();
  begin perform public.create_group('Outro','Ana'); raise exception 'FAIL two groups'; exception when others then assert sqlerrm='already_in_group', sqlerrm; end;

  -- entra pelo convite
  perform set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated')::text, true);
  begin perform public.join_group('NADA','Bia'); raise exception 'FAIL code'; exception when others then assert sqlerrm='invalid_code', sqlerrm; end;
  begin perform public.join_group(inv,' ana '); raise exception 'FAIL name'; exception when others then assert sqlerrm='name_taken', sqlerrm; end;
  select count(*) into n from public.purchases; assert n=0, 'fora do grupo nao ve nada';
  perform public.join_group(lower(inv),'Bia');
  mb := public.my_member();
  update public.purchases set buyer_id = mb where id = p; get diagnostics n = row_count; assert n=1, 'membro edita';
  begin perform public.rotate_invite(); raise exception 'FAIL owner'; exception when others then assert sqlerrm='not_owner', sqlerrm; end;
  begin update public.members set is_owner = true; raise exception 'FAIL direct write'; exception when insufficient_privilege then null; end;

  -- outro grupo fica isolado
  perform set_config('request.jwt.claims', json_build_object('sub',c,'role','authenticated')::text, true);
  perform public.create_group('Vizinhos','Caio');
  select id into gc from public.groups; assert gc<>ga, 'so ve o proprio grupo';
  select count(*) into n from public.purchases; assert n=0, 'compras isoladas';
  select count(*) into n from public.items; assert n=0, 'itens isolados';
  update public.purchases set title='x' where id=p; get diagnostics n = row_count; assert n=0, 'nao edita outro grupo';
  begin insert into public.items (group_id,purchase_id,name) values (ga,p,'x'); raise exception 'FAIL rls insert'; exception when insufficient_privilege then null; end;
  begin insert into public.items (group_id,purchase_id,name) values (gc,p,'x'); raise exception 'FAIL fk'; exception when foreign_key_violation then null; end;
  begin insert into public.purchases (group_id,title,date,buyer_id) values (gc,'x','2026-12-24',mb); raise exception 'FAIL buyer'; exception when foreign_key_violation then null; end;

  -- outro aparelho da Ana; codigo de uso unico
  perform set_config('request.jwt.claims', json_build_object('sub',d,'role','authenticated')::text, true);
  perform public.claim_device(code);
  select count(*) into n from public.members where id=public.my_member() and name='Ana' and is_owner; assert n=1, 'mesmo membro';
  perform public.remove_member(mb);
  select invite_code into inv2 from public.groups; assert inv2<>inv, 'remover troca convite';
  select count(*) into n from public.purchases where id=p and buyer_id is null; assert n=1, 'compra fica sem responsavel';
  perform set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated')::text, true);
  select count(*) into n from public.purchases; assert n=0, 'removido perde acesso';
  begin perform public.claim_device(code); raise exception 'FAIL reuse'; exception when others then assert sqlerrm='invalid_code', sqlerrm; end;

  -- dono sai: herdeiro assume; ultimo sai: grupo some
  perform public.join_group(inv2,'Bia');
  perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true);
  perform public.leave_group();
  perform set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated')::text, true);
  select count(*) into n from public.members where is_owner and name='Bia'; assert n=1, 'herdeiro';
  perform public.leave_group();
  reset role;
  select count(*) into n from public.groups where id=ga; assert n=0, 'grupo apagado';

  set local role anon;
  begin perform 1 from public.groups; raise exception 'FAIL anon'; exception when insufficient_privilege then null; end;
  begin perform public.my_member(); raise exception 'FAIL anon fn'; exception when insufficient_privilege then null; end;
  raise exception 'ALL_TESTS_PASSED';
end $$;
