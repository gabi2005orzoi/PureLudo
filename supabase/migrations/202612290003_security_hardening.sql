-- PureLudo: Security hardening migration
-- Fixes:
--   1. IDOR in rpc_leave_room (enforce membership, stop returning room snapshot on leave)
--   2. Race condition between leave_room and start_match (lock + check active match seat)
--   3. Live RLS-filtered room updates via rooms.updated_at + private Realtime Presence RLS
--   4. Rate limiting on create_room/join_room + membership check in rpc_apply_match_action
--   5. Sanitize control and invisible/zero-width/bidi characters in nicknames

-- ---------------------------------------------------------------------------
-- 1. Column for RLS-filtered room update events (replaces global DELETE watch)
-- ---------------------------------------------------------------------------

alter table public.rooms
  add column if not exists updated_at timestamptz not null default now();

-- ---------------------------------------------------------------------------
-- 2. Nickname sanitization (control + zero-width/bidi/format characters)
-- ---------------------------------------------------------------------------

create or replace function public.sanitize_nickname(p_raw text)
returns text
language sql
immutable
as $$
  select btrim(
    regexp_replace(
      regexp_replace(
        coalesce(p_raw, ''),
        E'[\\u0000-\\u001F\\u007F-\\u009F\\u00AD\\u034F\\u061C\\u180E\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u206F\\uFEFF]',
        '',
        'g'
      ),
      '\s+',
      ' ',
      'g'
    )
  );
$$;

revoke all on function public.sanitize_nickname(text) from public, anon, authenticated;
grant execute on function public.sanitize_nickname(text) to service_role;

-- ---------------------------------------------------------------------------
-- 3. Simple atomic rate limiting table (no client access)
-- ---------------------------------------------------------------------------

create table if not exists public.rate_limits (
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null,
  window_start timestamptz not null default now(),
  request_count integer not null default 1 check (request_count >= 1),
  primary key (user_id, action)
);

alter table public.rate_limits enable row level security;
revoke all on table public.rate_limits from anon, authenticated;

create or replace function public.check_rate_limit(
  p_user_id uuid,
  p_action text,
  p_max_requests integer,
  p_window_seconds integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_row public.rate_limits%rowtype;
begin
  insert into public.rate_limits (user_id, action, window_start, request_count)
  values (p_user_id, p_action, v_now, 1)
  on conflict (user_id, action) do update
    set window_start = case
          when v_now - public.rate_limits.window_start >= make_interval(secs => p_window_seconds)
            then v_now
          else public.rate_limits.window_start
        end,
        request_count = case
          when v_now - public.rate_limits.window_start >= make_interval(secs => p_window_seconds)
            then 1
          else public.rate_limits.request_count + 1
        end
  returning * into v_row;

  if v_row.request_count > p_max_requests then
    raise exception 'Prea multe încercări. Așteaptă câteva secunde și încearcă din nou.'
      using errcode = 'P0429';
  end if;
end;
$$;

revoke all on function public.check_rate_limit(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.check_rate_limit(uuid, text, integer, integer) to service_role;

-- ---------------------------------------------------------------------------
-- 4. Hardened rpc_leave_room (fixes IDOR #1 and start_match race #2)
-- ---------------------------------------------------------------------------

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
  v_has_active_seat boolean;
begin
  select * into v_room
  from public.rooms
  where id = p_room_id
  for update;

  if not found or not exists (
    select 1
    from public.room_players
    where room_id = p_room_id
      and user_id = p_user_id
  ) then
    raise exception 'Nu faci parte din această cameră.'
      using errcode = '42501';
  end if;

  -- Prevent leaving via lobby path if a match started concurrently.
  if v_room.status = 'playing' then
    select exists (
      select 1
      from public.matches m
      cross join lateral jsonb_each(coalesce(m.seats, '{}'::jsonb)) as s(color, seat)
      cross join lateral jsonb_array_elements(coalesce(m.state->'players', '[]'::jsonb)) as ps(elem)
      where m.room_id = p_room_id
        and m.status = 'playing'
        and s.seat->>'user_id' = p_user_id::text
        and ps.elem->>'color' = s.color
        and coalesce((ps.elem->>'active')::boolean, false) = true
    ) into v_has_active_seat;

    if v_has_active_seat then
      raise exception 'Meciul a pornit între timp. Încearcă din nou.'
        using errcode = '40001';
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
    return jsonb_build_object('deleted', true);
  end if;

  if v_room.host_id = p_user_id then
    select user_id into v_next_host
    from public.room_players
    where room_id = p_room_id
    order by joined_at asc, user_id asc
    limit 1;

    update public.rooms
    set host_id = v_next_host,
        updated_at = now()
    where id = p_room_id;

    update public.room_players
    set ready = true
    where room_id = p_room_id
      and user_id = v_next_host;
  else
    -- Touch updated_at so remaining room members receive an RLS-enforced UPDATE.
    update public.rooms
    set updated_at = now()
    where id = p_room_id;
  end if;

  return jsonb_build_object('deleted', false);
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Hardened rpc_leave_match_and_room (membership check, no snapshot leak)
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

  if not found or not exists (
    select 1
    from public.room_players
    where room_id = p_room_id
      and user_id = p_user_id
  ) then
    raise exception 'Nu faci parte din această cameră.'
      using errcode = '42501';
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
    set status = 'finished',
        updated_at = now()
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
    return jsonb_build_object('deleted', true);
  end if;

  if v_room.host_id = p_user_id then
    select user_id into v_next_host
    from public.room_players
    where room_id = p_room_id
    order by joined_at asc, user_id asc
    limit 1;

    update public.rooms
    set host_id = v_next_host,
        updated_at = now()
    where id = p_room_id;

    update public.room_players
    set ready = true
    where room_id = p_room_id
      and user_id = v_next_host;
  else
    update public.rooms
    set updated_at = now()
    where id = p_room_id;
  end if;

  return jsonb_build_object('deleted', false);
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Hardened rpc_create_room & rpc_join_room (rate limit + sanitize + updated_at)
-- ---------------------------------------------------------------------------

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
  v_nickname text := public.sanitize_nickname(p_nickname);
  v_room_id uuid;
  v_prev_room record;
begin
  perform public.check_rate_limit(p_user_id, 'create_room', 10, 60);

  if v_nickname is null or char_length(v_nickname) < 2 or char_length(v_nickname) > 16 then
    raise exception 'Porecla trebuie să aibă între 2 și 16 caractere.'
      using errcode = '22023';
  end if;

  if v_code is null or v_code !~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$' then
    raise exception 'Codul camerei este invalid.'
      using errcode = '22023';
  end if;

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

  for v_prev_room in
    select rp.room_id
    from public.room_players rp
    where rp.user_id = p_user_id
    order by rp.room_id asc
  loop
    perform public.rpc_leave_room(p_user_id, v_prev_room.room_id);
  end loop;

  insert into public.rooms (code, host_id, status, updated_at)
  values (v_code, p_user_id, 'lobby', now())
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
  v_nickname text := public.sanitize_nickname(p_nickname);
  v_target_room_id uuid;
  v_room public.rooms%rowtype;
  v_existing public.room_players%rowtype;
  v_prev_room record;
  v_count integer;
  v_first_color text;
  v_preferred_color text;
  v_chosen_color text;
begin
  perform public.check_rate_limit(p_user_id, 'join_room', 15, 60);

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

  update public.rooms
  set updated_at = now()
  where id = v_room.id;

  return public.get_room_snapshot(v_room.id);
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Hardened rpc_set_color, rpc_set_ready & rpc_apply_match_action
-- ---------------------------------------------------------------------------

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

  update public.rooms
  set updated_at = now()
  where id = p_room_id;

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

  v_effective_ready := case
    when v_room.host_id = p_user_id then true
    else coalesce(p_ready, false)
  end;

  update public.room_players
  set ready = v_effective_ready,
      last_seen = now()
  where room_id = p_room_id
    and user_id = p_user_id;

  update public.rooms
  set updated_at = now()
  where id = p_room_id;

  return public.get_room_snapshot(p_room_id);
end;
$$;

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

  perform 1
  from public.rooms
  where id = v_room_id
  for update;

  -- Defense-in-depth: actor must still belong to this room.
  if not exists (
    select 1
    from public.room_players
    where room_id = v_room_id
      and user_id = p_actor_user_id
  ) then
    raise exception 'Meciul nu a fost găsit.'
      using errcode = 'P0002';
  end if;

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
    set status = 'finished',
        updated_at = now()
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

revoke all on function public.rpc_leave_room(uuid, uuid) from public, anon, authenticated;
revoke all on function public.rpc_leave_match_and_room(uuid, uuid, uuid, integer, jsonb, text, uuid, timestamptz, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.rpc_create_room(uuid, text, text) from public, anon, authenticated;
revoke all on function public.rpc_join_room(uuid, text, text) from public, anon, authenticated;
revoke all on function public.rpc_set_color(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.rpc_set_ready(uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function public.rpc_apply_match_action(uuid, uuid, integer, jsonb, text, uuid, timestamptz, uuid, jsonb) from public, anon, authenticated;

grant execute on function public.rpc_leave_room(uuid, uuid) to service_role;
grant execute on function public.rpc_leave_match_and_room(uuid, uuid, uuid, integer, jsonb, text, uuid, timestamptz, uuid, jsonb) to service_role;
grant execute on function public.rpc_create_room(uuid, text, text) to service_role;
grant execute on function public.rpc_join_room(uuid, text, text) to service_role;
grant execute on function public.rpc_set_color(uuid, uuid, text) to service_role;
grant execute on function public.rpc_set_ready(uuid, uuid, boolean) to service_role;
grant execute on function public.rpc_apply_match_action(uuid, uuid, integer, jsonb, text, uuid, timestamptz, uuid, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- 8. Private Realtime Presence / Broadcast authorization (realtime.messages)
-- Note: Do NOT run ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;
-- RLS is already enabled by Supabase and ALTER requires table ownership.
-- ---------------------------------------------------------------------------

create or replace function public.can_access_room_topic(target_topic text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    target_topic ~ '^room:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and exists (
      select 1
      from public.room_players rp
      where rp.room_id = substring(target_topic from 6)::uuid
        and rp.user_id = auth.uid()
    );
$$;

revoke all on function public.can_access_room_topic(text) from public, anon;
grant execute on function public.can_access_room_topic(text) to authenticated;

drop policy if exists realtime_room_members_select on realtime.messages;
create policy realtime_room_members_select
  on realtime.messages
  for select
  to authenticated
  using (
    extension in ('presence', 'broadcast')
    and public.can_access_room_topic(realtime.topic())
  );

drop policy if exists realtime_room_members_insert on realtime.messages;
create policy realtime_room_members_insert
  on realtime.messages
  for insert
  to authenticated
  with check (
    extension in ('presence', 'broadcast')
    and public.can_access_room_topic(realtime.topic())
  );
