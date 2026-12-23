create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- Código legível, sem caracteres ambíguos (31 símbolos).
create function private.random_code(len int) returns text
language sql volatile set search_path = '' as $$
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + get_byte(extensions.gen_random_bytes(1), 0) % 31, 1), '')
  from generate_series(1, len)
$$;

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  invite_code text not null unique default private.random_code(12),
  created_at timestamptz not null default now()
);

create table public.members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  is_owner boolean not null default false,
  created_at timestamptz not null default now(),
  unique (group_id, id)
);

-- Cada login anônimo é um aparelho; a pessoa pode ter vários.
create table private.devices (
  user_id uuid primary key references auth.users on delete cascade,
  member_id uuid not null references public.members on delete cascade
);
create index on private.devices (member_id);
alter table private.devices enable row level security;

create table private.device_codes (
  code text primary key,
  member_id uuid not null references public.members on delete cascade,
  expires_at timestamptz not null default now() + interval '15 minutes'
);
create index on private.device_codes (member_id);
alter table private.device_codes enable row level security;

create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  date date not null,
  place_name text check (char_length(place_name) <= 120),
  place_address text check (char_length(place_address) <= 240),
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  buyer_id uuid,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  unique (group_id, id),
  check ((lat is null) = (lng is null)),
  foreign key (group_id, buyer_id) references public.members (group_id, id) on delete set null (buyer_id)
);
create index on public.purchases (group_id, date);
create index on public.purchases (group_id, buyer_id);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  purchase_id uuid not null,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  qty text check (char_length(qty) <= 30),
  checked boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (group_id, purchase_id) references public.purchases (group_id, id) on delete cascade
);
create index on public.items (group_id, purchase_id);

-- Quem é o aparelho atual.
create function private.my_member() returns uuid
language sql stable security definer set search_path = '' as $$
  select member_id from private.devices where user_id = auth.uid()
$$;
create function private.my_group() returns uuid
language sql stable security definer set search_path = '' as $$
  select m.group_id from private.devices d join public.members m on m.id = d.member_id where d.user_id = auth.uid()
$$;

alter table public.groups enable row level security;
alter table public.members enable row level security;
alter table public.purchases enable row level security;
alter table public.items enable row level security;

revoke all on public.groups, public.members, public.purchases, public.items from anon, authenticated;
grant select on public.groups, public.members to authenticated;
grant select, insert, update, delete on public.purchases, public.items to authenticated;

create policy "ver meu grupo" on public.groups for select to authenticated
  using (id = (select private.my_group()));
create policy "ver meu grupo" on public.members for select to authenticated
  using (group_id = (select private.my_group()));
create policy "membros gerenciam" on public.purchases for all to authenticated
  using (group_id = (select private.my_group())) with check (group_id = (select private.my_group()));
create policy "membros gerenciam" on public.items for all to authenticated
  using (group_id = (select private.my_group())) with check (group_id = (select private.my_group()));

-- Operações privilegiadas ficam em private; public só tem a porta de entrada.
create function private.assert_new_device() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if private.my_member() is not null then raise exception 'already_in_group'; end if;
end $$;

create function private.assert_owner() returns uuid
language plpgsql security definer set search_path = '' as $$
declare g uuid;
begin
  select group_id into g from public.members where id = private.my_member() and is_owner;
  if g is null then raise exception 'not_owner'; end if;
  return g;
end $$;

create function private.create_group(group_name text, member_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare g uuid; m uuid;
begin
  perform private.assert_new_device();
  insert into public.groups (name) values (btrim(group_name)) returning id into g;
  insert into public.members (group_id, name, is_owner) values (g, btrim(member_name), true) returning id into m;
  insert into private.devices values (auth.uid(), m);
end $$;

create function private.join_group(code text, member_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare g uuid; m uuid;
begin
  perform private.assert_new_device();
  select id into g from public.groups where invite_code = upper(btrim(code));
  if g is null then raise exception 'invalid_code'; end if;
  if exists (select 1 from public.members where group_id = g and lower(name) = lower(btrim(member_name))) then
    raise exception 'name_taken';
  end if;
  insert into public.members (group_id, name) values (g, btrim(member_name)) returning id into m;
  insert into private.devices values (auth.uid(), m);
end $$;

create function private.create_device_code() returns text
language plpgsql security definer set search_path = '' as $$
declare m uuid := private.my_member(); c text;
begin
  if m is null then raise exception 'not_member'; end if;
  delete from private.device_codes where member_id = m or expires_at < now();
  insert into private.device_codes (code, member_id) values (private.random_code(8), m) returning code into c;
  return c;
end $$;

create function private.claim_device(device_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare m uuid;
begin
  perform private.assert_new_device();
  delete from private.device_codes where code = upper(btrim(device_code)) and expires_at > now() returning member_id into m;
  if m is null then raise exception 'invalid_code'; end if;
  insert into private.devices values (auth.uid(), m);
end $$;

create function private.rotate_invite() returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.groups set invite_code = private.random_code(12) where id = private.assert_owner();
end $$;

create function private.remove_member(target uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare g uuid := private.assert_owner();
begin
  delete from public.members where id = target and group_id = g and not is_owner;
  if not found then raise exception 'cannot_remove'; end if;
  update public.groups set invite_code = private.random_code(12) where id = g;
end $$;

-- Se o dono sai, o membro mais antigo assume; se era o último, o grupo é apagado.
create function private.leave_group() returns void
language plpgsql security definer set search_path = '' as $$
declare m uuid := private.my_member(); g uuid; owner boolean; heir uuid;
begin
  select group_id, is_owner into g, owner from public.members where id = m;
  if g is null then raise exception 'not_member'; end if;
  perform 1 from public.groups where id = g for update;
  delete from public.members where id = m;
  select id into heir from public.members where group_id = g order by created_at limit 1;
  if heir is null then delete from public.groups where id = g;
  elsif owner then update public.members set is_owner = true where id = heir;
  end if;
end $$;

create function public.my_member() returns uuid language sql stable set search_path = '' as 'select private.my_member()';
create function public.create_group(group_name text, member_name text) returns void language sql set search_path = '' as 'select private.create_group(group_name, member_name)';
create function public.join_group(code text, member_name text) returns void language sql set search_path = '' as 'select private.join_group(code, member_name)';
create function public.create_device_code() returns text language sql set search_path = '' as 'select private.create_device_code()';
create function public.claim_device(device_code text) returns void language sql set search_path = '' as 'select private.claim_device(device_code)';
create function public.rotate_invite() returns void language sql set search_path = '' as 'select private.rotate_invite()';
create function public.remove_member(target uuid) returns void language sql set search_path = '' as 'select private.remove_member(target)';
create function public.leave_group() returns void language sql set search_path = '' as 'select private.leave_group()';

revoke execute on all functions in schema private from public;
revoke execute on function public.my_member(), public.create_group(text,text), public.join_group(text,text), public.create_device_code(), public.claim_device(text), public.rotate_invite(), public.remove_member(uuid), public.leave_group() from public, anon;
grant execute on all functions in schema private to authenticated;
revoke execute on function private.random_code(int), private.assert_owner(), private.assert_new_device() from authenticated;
grant execute on function public.my_member(), public.create_group(text,text), public.join_group(text,text), public.create_device_code(), public.claim_device(text), public.rotate_invite(), public.remove_member(uuid), public.leave_group() to authenticated;

alter publication supabase_realtime add table public.groups, public.members, public.purchases, public.items;
