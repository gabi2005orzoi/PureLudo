# Arhitectură

## Identitate
Supabase Anonymous Sign-In; porecla e legată de auth.uid(). Fără email sau parolă.

## Tabele
- rooms(id, code unic, host_id, status, created_at)
- room_players(room_id, user_id, nickname, color, ready, wins, last_seen)
- matches(id, room_id, status, state jsonb, turn_user_id, version, deadline, winner_id)
- match_events(id, match_id, user_id, type, payload, created_at)
- messages(id, room_id, user_id, body, created_at)

## Server (Edge Functions sau RPC)
create_room, join_room, leave_room, set_ready, start_match, roll_dice, move_token, claim_timeout, send_message.
- Verifică identitatea, apartenența la cameră, rândul și validitatea mutării.
- Zar generat criptografic pe server.
- Actualizare atomică, cu verificarea câmpului version (fără mutări duble).
- claim_timeout poate fi apelat de orice membru, dar serverul verifică deadline.

## Securitate
- RLS pe toate tabelele; citire doar pentru membrii camerei.
- Fără scriere directă din client în matches, rooms, room_players.

## Sincronizare
Realtime pentru modificări; Presence pentru cine e online. La reconectare clientul reîncarcă starea completă.
