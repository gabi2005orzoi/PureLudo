-- PureLudo: Initial schema, Row Level Security, Realtime publication,
-- and atomic service_role-only RPC functions for rooms and lobby.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique
    check (code ~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$'),
  host_id uuid not null references auth.users(id),
  status text not null default 'lobby'
    check (status in ('lobby', 'playing', 'finished')),
  created_at timestamptz not null default now()
);

create table public.room_players (
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  nickname text not null
    check (char_length(btrim(nickname)) between 2 and 16),
  color text not null
    check (color in ('red', 'green', 'yellow', 'blue')),
  ready boolean not null default false,
  wins integer not null default 0 check (wins >= 0),
  joined_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (room_id, user_id),
  unique (room_id, color)
);

create unique index room_players_room_nickname_unique
  on public.room_players (room_id, lower(btrim(nickname)));

create index room_players_user_id_idx
  on public.room_players (user_id);

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  status text not null default 'playing'
    check (status in ('playing', 'finished')),
  state jsonb not null,
  turn_user_id uuid references auth.users(id),
  version integer not null default 0 check (version >= 0),
  deadline timestamptz,
  winner_id uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create unique index matches_one_active_per_room_idx
  on public.matches (room_id)
  where (status = 'playing');

create table public.match_events (
  id bigserial primary key,
  match_id uuid not null references public.matches(id) on delete cascade,
  user_id uuid references auth.users(id),
  type text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index match_events_match_created_idx
  on public.match_events (match_id, created_at asc);

create table public.messages (
  id bigserial primary key,
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id),
  body text not null
    check (char_length(btrim(body)) between 1 and 300),
  created_at timestamptz not null default now()
);

create index messages_room_created_idx
  on public.messages (room_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Row Level Security (SELECT only for room members; zero direct client writes)
-- ---------------------------------------------------------------------------

alter table public.rooms enable row level security;
alter table public.room_players enable row level security;
alter table public.matches enable row level security;
alter table public.match_events enable row level security;
alter table public.messages enable row level security;

revoke all on table public.rooms from anon, authenticated;
revoke all on table public.room_players from anon, authenticated;
revoke all on table public.matches from anon, authenticated;
revoke all on table public.match_events from anon, authenticated;
revoke all on table public.messages from anon, authenticated;

grant select on table public.rooms to authenticated;
grant select on table public.room_players to authenticated;
grant select on table public.matches to authenticated;
grant select on table public.match_events to authenticated;
grant select on table public.messages to authenticated;

-- SECURITY DEFINER helpers avoid infinite recursion on room_players policies.
create or replace function public.is_room_member(target_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.room_players rp
    where rp.room_id = target_room_id
      and rp.user_id = auth.uid()
  );
$$;

create or replace function public.is_match_room_member(target_match_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.matches m
    join public.room_players rp on rp.room_id = m.room_id
    where m.id = target_match_id
      and rp.user_id = auth.uid()
  );
$$;

revoke all on function public.is_room_member(uuid) from public, anon;
revoke all on function public.is_match_room_member(uuid) from public, anon;
grant execute on function public.is_room_member(uuid) to authenticated;
grant execute on function public.is_match_room_member(uuid) to authenticated;

create policy rooms_select_member
  on public.rooms
  for select
  to authenticated
  using (public.is_room_member(id));

create policy room_players_select_member
  on public.room_players
  for select
  to authenticated
  using (public.is_room_member(room_id));

create policy matches_select_member
  on public.matches
  for select
  to authenticated
  using (public.is_match_room_member(id));

create policy match_events_select_member
  on public.match_events
  for select
  to authenticated
  using (public.is_match_room_member(match_id));

create policy messages_select_member
  on public.messages
  for select
  to authenticated
  using (public.is_room_member(room_id));

-- ---------------------------------------------------------------------------
-- Realtime publication
-- Note: On RLS-enabled tables, Postgres Changes DELETE events do NOT apply RLS
-- filters and only expose primary key columns in payload.old. Clients must NOT
-- rely on room_id filters or old non-PK columns on DELETE; instead reload state.
-- ---------------------------------------------------------------------------

do $$
begin
  alter publication supabase_realtime add table public.rooms;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.room_players;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.matches;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------------
-- Atomic service_role-only RPC functions (row-level locking on public.rooms)
-- ---------------------------------------------------------------------------

create or replace function public.get_room_snapshot(p_room_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'room', (
      select jsonb_build_object(
        'id', r.id,
        'code', r.code,
        'host_id', r.host_id,
        'status', r.status,
        'created_at', r.created_at
      )
      from public.rooms r
      where r.id = p_room_id
    ),
    'players', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'room_id', rp.room_id,
          'user_id', rp.user_id,
          'nickname', rp.nickname,
          'color', rp.color,
          'ready', rp.ready,
          'wins', rp.wins,
          'joined_at', rp.joined_at,
          'last_seen', rp.last_seen
        )
        order by rp.joined_at asc, rp.user_id asc
      )
      from public.room_players rp
      where rp.room_id = p_room_id
    ), '[]'::jsonb)
  );
$$;

create or replace function public.rpc_leave_room(
  p_user_id uuid,
  p_room_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room public.rooms%rowtype;
  v_remaining integer;
  v_next_host uuid;
begin
  select * into v_room
  from public.rooms
  where id = p_room_id
  for update;

  if not found then
    return jsonb_build_object('deleted', true, 'snapshot', null);
  end if;

  delete from public.room_players
  where room_id = p_room_id
    and user_id = p_user_id;

  select count(*) into v_remaining
  from public.room_players
  where room_id = p_room_id;

  if v_remaining = 0 then
    delete from public.rooms where id = p_room_id;
    return jsonb_build_object('deleted', true, 'snapshot', null);
  end if;

  if v_room.host_id = p_user_id then
    select user_id into v_next_host
    from public.room_players
    where room_id = p_room_id
    order by joined_at asc, user_id asc
    limit 1;

    update public.rooms
    set host_id = v_next_host
    where id = p_room_id;

    update public.room_players
    set ready = true
    where room_id = p_room_id
      and user_id = v_next_host;
  end if;

  return jsonb_build_object(
    'deleted', false,
    'snapshot', public.get_room_snapshot(p_room_id)
  );
end;
$$;

create or replace function public.rpc_create_room(
  p_user_id uuid,
  p_code text,
  p_nickname text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(btrim(p_code));
  v_nickname text := btrim(p_nickname);
  v_room_id uuid;
  v_prev_room record;
begin
  if v_nickname is null or char_length(v_nickname) < 2 or char_length(v_nickname) > 16 then
    raise exception 'Porecla trebuie să aibă între 2 și 16 caractere.'
      using errcode = '22023';
  end if;

  if v_code is null or v_code !~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$' then
    raise exception 'Codul camerei este invalid.'
      using errcode = '22023';
  end if;

  -- Check if user is already in an active match.
  if exists (
    select 1
    from public.room_players rp
    join public.rooms r on r.id = rp.room_id
    where rp.user_id = p_user_id
      and r.status = 'playing'
  ) then
    raise exception 'Ești deja într-un meci activ.'
      using errcode = 'P0001';
  end if;

  -- Cleanly leave any prior lobby/finished rooms before creating a new one.
  for v_prev_room in
    select rp.room_id
    from public.room_players rp
    where rp.user_id = p_user_id
    order by rp.room_id asc
  loop
    perform public.rpc_leave_room(p_user_id, v_prev_room.room_id);
  end loop;

  insert into public.rooms (code, host_id, status)
  values (v_code, p_user_id, 'lobby')
  returning id into v_room_id;

  insert into public.room_players (room_id, user_id, nickname, color, ready, wins)
  values (v_room_id, p_user_id, v_nickname, 'red', true, 0);

  return public.get_room_snapshot(v_room_id);
end;
$$;

create or replace function public.rpc_join_room(
  p_user_id uuid,
  p_code text,
  p_nickname text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(btrim(p_code));
  v_nickname text := btrim(p_nickname);
  v_target_room_id uuid;
  v_room public.rooms%rowtype;
  v_existing public.room_players%rowtype;
  v_prev_room record;
  v_count integer;
  v_first_color text;
  v_preferred_color text;
  v_chosen_color text;
begin
  if v_nickname is null or char_length(v_nickname) < 2 or char_length(v_nickname) > 16 then
    raise exception 'Porecla trebuie să aibă între 2 și 16 caractere.'
      using errcode = '22023';
  end if;

  if v_code is null or v_code !~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$' then
    raise exception 'Codul camerei trebuie să aibă 6 caractere valide (fără O, 0, I, 1).'
      using errcode = '22023';
  end if;

  select id into v_target_room_id
  from public.rooms
  where code = v_code;

  if not found then
    raise exception 'Camera nu a fost găsită.'
      using errcode = 'P0002';
  end if;

  -- Check/leave OTHER rooms before locking target room to avoid deadlocks.
  if exists (
    select 1
    from public.room_players rp
    join public.rooms r on r.id = rp.room_id
    where rp.user_id = p_user_id
      and rp.room_id <> v_target_room_id
      and r.status = 'playing'
  ) then
    raise exception 'Ești deja într-un meci activ.'
      using errcode = 'P0001';
  end if;

  for v_prev_room in
    select rp.room_id
    from public.room_players rp
    where rp.user_id = p_user_id
      and rp.room_id <> v_target_room_id
    order by rp.room_id asc
  loop
    perform public.rpc_leave_room(p_user_id, v_prev_room.room_id);
  end loop;

  -- Lock target room row so capacity, nickname uniqueness, and color assignment are strictly atomic.
  select * into v_room
  from public.rooms
  where id = v_target_room_id
  for update;

  if not found then
    raise exception 'Camera nu a fost găsită.'
      using errcode = 'P0002';
  end if;

  select * into v_existing
  from public.room_players
  where room_id = v_room.id
    and user_id = p_user_id;

  if found then
    update public.room_players
    set last_seen = now()
    where room_id = v_room.id
      and user_id = p_user_id;

    return public.get_room_snapshot(v_room.id);
  end if;

  select count(*) into v_count
  from public.room_players
  where room_id = v_room.id;

  if v_count >= 4 then
    raise exception 'Camera este plină (maxim 4 persoane).'
      using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from public.room_players
    where room_id = v_room.id
      and lower(btrim(nickname)) = lower(v_nickname)
  ) then
    raise exception 'Această poreclă este deja folosită în cameră.'
      using errcode = '23505';
  end if;

  -- Choose diagonal opposite automatically for the 2nd player; otherwise first free color.
  if v_count = 1 then
    select color into v_first_color
    from public.room_players
    where room_id = v_room.id
    limit 1;

    v_preferred_color := case v_first_color
      when 'red' then 'yellow'
      when 'yellow' then 'red'
      when 'green' then 'blue'
      when 'blue' then 'green'
      else null
    end;

    if v_preferred_color is not null and not exists (
      select 1
      from public.room_players
      where room_id = v_room.id
        and color = v_preferred_color
    ) then
      v_chosen_color := v_preferred_color;
    end if;
  end if;

  if v_chosen_color is null then
    select c.color into v_chosen_color
    from unnest(array['red', 'green', 'yellow', 'blue']) with ordinality as c(color, ord)
    where not exists (
      select 1
      from public.room_players rp
      where rp.room_id = v_room.id
        and rp.color = c.color
    )
    order by c.ord asc
    limit 1;
  end if;

  insert into public.room_players (room_id, user_id, nickname, color, ready, wins)
  values (v_room.id, p_user_id, v_nickname, v_chosen_color, false, 0);

  return public.get_room_snapshot(v_room.id);
end;
$$;

create or replace function public.rpc_set_color(
  p_user_id uuid,
  p_room_id uuid,
  p_color text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room public.rooms%rowtype;
begin
  if p_color not in ('red', 'green', 'yellow', 'blue') then
    raise exception 'Culoare invalidă.'
      using errcode = '22023';
  end if;

  select * into v_room
  from public.rooms
  where id = p_room_id
  for update;

  if not found then
    raise exception 'Camera nu a fost găsită.'
      using errcode = 'P0002';
  end if;

  if v_room.status <> 'lobby' then
    raise exception 'Culoarea se poate schimba doar în lobby.'
      using errcode = 'P0001';
  end if;

  if not exists (
    select 1
    from public.room_players
    where room_id = p_room_id
      and user_id = p_user_id
  ) then
    raise exception 'Nu faci parte din această cameră.'
      using errcode = '42501';
  end if;

  if exists (
    select 1
    from public.room_players
    where room_id = p_room_id
      and color = p_color
      and user_id <> p_user_id
  ) then
    raise exception 'Culoarea este deja aleasă de alt jucător.'
      using errcode = '23505';
  end if;

  update public.room_players
  set color = p_color,
      last_seen = now()
  where room_id = p_room_id
    and user_id = p_user_id;

  return public.get_room_snapshot(p_room_id);
end;
$$;

create or replace function public.rpc_set_ready(
  p_user_id uuid,
  p_room_id uuid,
  p_ready boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room public.rooms%rowtype;
  v_effective_ready boolean;
begin
  select * into v_room
  from public.rooms
  where id = p_room_id
  for update;

  if not found then
    raise exception 'Camera nu a fost găsită.'
      using errcode = 'P0002';
  end if;

  if v_room.status <> 'lobby' then
    raise exception 'Starea Pregătit se poate schimba doar în lobby.'
      using errcode = 'P0001';
  end if;

  if not exists (
    select 1
    from public.room_players
    where room_id = p_room_id
      and user_id = p_user_id
  ) then
    raise exception 'Nu faci parte din această cameră.'
      using errcode = '42501';
  end if;

  -- Host is always implicitly ready.
  v_effective_ready := case
    when v_room.host_id = p_user_id then true
    else coalesce(p_ready, false)
  end;

  update public.room_players
  set ready = v_effective_ready,
      last_seen = now()
  where room_id = p_room_id
    and user_id = p_user_id;

  return public.get_room_snapshot(p_room_id);
end;
$$;

revoke all on function public.get_room_snapshot(uuid) from public, anon, authenticated;
revoke all on function public.rpc_leave_room(uuid, uuid) from public, anon, authenticated;
revoke all on function public.rpc_create_room(uuid, text, text) from public, anon, authenticated;
revoke all on function public.rpc_join_room(uuid, text, text) from public, anon, authenticated;
revoke all on function public.rpc_set_color(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.rpc_set_ready(uuid, uuid, boolean) from public, anon, authenticated;

grant execute on function public.get_room_snapshot(uuid) to service_role;
grant execute on function public.rpc_leave_room(uuid, uuid) to service_role;
grant execute on function public.rpc_create_room(uuid, text, text) to service_role;
grant execute on function public.rpc_join_room(uuid, text, text) to service_role;
grant execute on function public.rpc_set_color(uuid, uuid, text) to service_role;
grant execute on function public.rpc_set_ready(uuid, uuid, boolean) to service_role;
