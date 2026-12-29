-- PureLudo: Stage 5 — Authoritative online matches, seats mapping,
-- event versioning, and atomic service_role-only match RPCs.

alter table public.matches
  add column if not exists seats jsonb not null default '{}'::jsonb;

alter table public.match_events
  add column if not exists version integer;

create index if not exists match_events_match_version_idx
  on public.match_events (match_id, version, id);

-- ---------------------------------------------------------------------------
-- Atomic service_role-only RPC: start a match from a ready lobby
-- ---------------------------------------------------------------------------

create or replace function public.rpc_start_match(
  p_user_id uuid,
  p_room_id uuid,
  p_initial_state jsonb,
  p_seats jsonb,
  p_turn_user_id uuid,
  p_deadline timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room public.rooms%rowtype;
  v_player_count integer;
  v_unready_count integer;
  v_colors text[];
  v_seat_count integer;
  v_mismatch_count integer;
  v_match public.matches%rowtype;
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
    raise exception 'Meciul poate fi pornit doar din lobby.'
      using errcode = 'P0001';
  end if;

  if v_room.host_id <> p_user_id then
    raise exception 'Doar gazda poate porni meciul.'
      using errcode = '42501';
  end if;

  select
    count(*),
    count(*) filter (where user_id <> v_room.host_id and not ready),
    array_agg(color order by color)
  into v_player_count, v_unready_count, v_colors
  from public.room_players
  where room_id = p_room_id;

  if v_player_count < 2 or v_player_count > 4 then
    raise exception 'Meciul necesită între 2 și 4 jucători.'
      using errcode = 'P0001';
  end if;

  if v_unready_count > 0 then
    raise exception 'Toți jucătorii trebuie să apese „Pregătit”.'
      using errcode = 'P0001';
  end if;

  if v_player_count = 2 then
    if not (
      (v_colors = array['red', 'yellow']::text[]) or
      (v_colors = array['blue', 'green']::text[])
    ) then
      raise exception 'În 2 jucători, culorile trebuie să fie pe diagonală (Roșu–Galben sau Verde–Albastru).'
        using errcode = 'P0001';
    end if;
  end if;

  -- Ensure seats match the locked room_players snapshot (prevents lobby races).
  select count(*) into v_seat_count
  from jsonb_object_keys(coalesce(p_seats, '{}'::jsonb));

  select count(*) into v_mismatch_count
  from public.room_players rp
  where rp.room_id = p_room_id
    and coalesce(p_seats->rp.color->>'user_id', '') <> rp.user_id::text;

  if v_seat_count <> v_player_count or v_mismatch_count > 0 then
    raise exception 'Lobby-ul s-a modificat între timp. Încearcă din nou.'
      using errcode = '40001';
  end if;

  insert into public.matches (
    room_id,
    status,
    state,
    seats,
    turn_user_id,
    version,
    deadline,
    winner_id
  )
  values (
    p_room_id,
    'playing',
    p_initial_state,
    p_seats,
    p_turn_user_id,
    0,
    p_deadline,
    null
  )
  returning * into v_match;

  update public.rooms
  set status = 'playing'
  where id = p_room_id;

  return to_jsonb(v_match);
end;
$$;

-- ---------------------------------------------------------------------------
-- Atomic service_role-only RPC: apply roll/move with optimistic version check
-- Lock order is always public.rooms -> public.matches to prevent deadlocks.
-- ---------------------------------------------------------------------------

create or replace function public.rpc_apply_match_action(
  p_match_id uuid,
  p_actor_user_id uuid,
  p_expected_version integer,
  p_next_state jsonb,
  p_next_status text,
  p_next_turn_user_id uuid,
  p_next_deadline timestamptz,
  p_winner_id uuid,
  p_events jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room_id uuid;
  v_match public.matches%rowtype;
  v_updated public.matches%rowtype;
  v_event jsonb;
begin
  select room_id into v_room_id
  from public.matches
  where id = p_match_id;

  if not found then
    raise exception 'Meciul nu a fost găsit.'
      using errcode = 'P0002';
  end if;

  -- Acquire room lock first to match rpc_leave_match_and_room lock order.
  perform 1
  from public.rooms
  where id = v_room_id
  for update;

  select * into v_match
  from public.matches
  where id = p_match_id
  for update;

  if not found then
    raise exception 'Meciul nu a fost găsit.'
      using errcode = 'P0002';
  end if;

  if v_match.status <> 'playing' then
    raise exception 'Meciul s-a încheiat.'
      using errcode = 'P0001';
  end if;

  if v_match.turn_user_id is distinct from p_actor_user_id then
    raise exception 'Nu este rândul tău.'
      using errcode = '42501';
  end if;

  if v_match.version <> p_expected_version then
    raise exception 'Starea meciului s-a modificat între timp. Încearcă din nou.'
      using errcode = '40001';
  end if;

  if p_next_status not in ('playing', 'finished') then
    raise exception 'Stare de meci invalidă.'
      using errcode = '22023';
  end if;

  update public.matches
  set state = p_next_state,
      status = p_next_status,
      turn_user_id = p_next_turn_user_id,
      version = v_match.version + 1,
      deadline = p_next_deadline,
      winner_id = p_winner_id
  where id = p_match_id
  returning * into v_updated;

  for v_event in
    select value from jsonb_array_elements(coalesce(p_events, '[]'::jsonb))
  loop
    insert into public.match_events (match_id, user_id, type, payload, version)
    values (
      p_match_id,
      p_actor_user_id,
      coalesce(v_event->>'type', 'unknown'),
      v_event,
      v_updated.version
    );
  end loop;

  if p_next_status = 'finished' then
    update public.rooms
    set status = 'finished'
    where id = v_room_id;

    if p_winner_id is not null then
      update public.room_players
      set wins = wins + 1
      where room_id = v_room_id
        and user_id = p_winner_id;
    end if;
  end if;

  return jsonb_build_object('match', to_jsonb(v_updated));
end;
$$;

-- ---------------------------------------------------------------------------
-- Atomic service_role-only RPC: leave active match AND room in one transaction
-- ---------------------------------------------------------------------------

create or replace function public.rpc_leave_match_and_room(
  p_user_id uuid,
  p_room_id uuid,
  p_match_id uuid,
  p_expected_version integer,
  p_next_state jsonb,
  p_next_status text,
  p_next_turn_user_id uuid,
  p_next_deadline timestamptz,
  p_winner_id uuid,
  p_events jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room public.rooms%rowtype;
  v_match public.matches%rowtype;
  v_updated public.matches%rowtype;
  v_event jsonb;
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

  select * into v_match
  from public.matches
  where id = p_match_id
    and room_id = p_room_id
  for update;

  if not found then
    raise exception 'Meciul nu a fost găsit.'
      using errcode = 'P0002';
  end if;

  if v_match.status <> 'playing' then
    raise exception 'Meciul s-a încheiat deja. Încearcă din nou.'
      using errcode = '40001';
  end if;

  if v_match.version <> p_expected_version then
    raise exception 'Starea meciului s-a modificat între timp. Încearcă din nou.'
      using errcode = '40001';
  end if;

  update public.matches
  set state = p_next_state,
      status = p_next_status,
      turn_user_id = p_next_turn_user_id,
      version = v_match.version + 1,
      deadline = p_next_deadline,
      winner_id = p_winner_id
  where id = p_match_id
  returning * into v_updated;

  for v_event in
    select value from jsonb_array_elements(coalesce(p_events, '[]'::jsonb))
  loop
    insert into public.match_events (match_id, user_id, type, payload, version)
    values (
      p_match_id,
      p_user_id,
      coalesce(v_event->>'type', 'unknown'),
      v_event,
      v_updated.version
    );
  end loop;

  if p_next_status = 'finished' then
    update public.rooms
    set status = 'finished'
    where id = p_room_id;

    if p_winner_id is not null then
      update public.room_players
      set wins = wins + 1
      where room_id = p_room_id
        and user_id = p_winner_id;
    end if;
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

revoke all on function public.rpc_start_match(uuid, uuid, jsonb, jsonb, uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.rpc_apply_match_action(uuid, uuid, integer, jsonb, text, uuid, timestamptz, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.rpc_leave_match_and_room(uuid, uuid, uuid, integer, jsonb, text, uuid, timestamptz, uuid, jsonb) from public, anon, authenticated;

grant execute on function public.rpc_start_match(uuid, uuid, jsonb, jsonb, uuid, timestamptz) to service_role;
grant execute on function public.rpc_apply_match_action(uuid, uuid, integer, jsonb, text, uuid, timestamptz, uuid, jsonb) to service_role;
grant execute on function public.rpc_leave_match_and_room(uuid, uuid, uuid, integer, jsonb, text, uuid, timestamptz, uuid, jsonb) to service_role;
