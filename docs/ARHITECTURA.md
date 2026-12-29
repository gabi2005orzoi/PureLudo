# Arhitectură

## Identitate
Supabase Anonymous Sign-In; porecla e legată de auth.uid(). Fără email sau parolă.

## Tabele
- rooms(id, code unic, host_id, status, created_at)
- room_players(room_id, user_id, nickname, color, ready, wins, joined_at, last_seen)
- matches(id, room_id, status, state jsonb, seats jsonb, turn_user_id, version, deadline, winner_id)
- match_events(id, match_id, user_id, type, payload, version, created_at)
- messages(id, room_id, user_id, body, created_at)

## Server (Edge Functions)
create_room, join_room, leave_room, set_color, set_ready, start_match, return_to_lobby, roll_dice, move_token, claim_timeout, send_message.
- Logica pură a jocului stă în supabase/functions/_shared/game/ (o singură sursă de adevăr, compatibilă cu Deno), iar src/game/ o re-exportă pentru frontend și teste.
- Verifică identitatea, apartenența la cameră, rândul și validitatea mutării.
- Zar generat criptografic pe server.
- Actualizare atomică în Postgres, cu verificarea câmpului version (fără mutări duble).
- claim_timeout poate fi apelat de orice membru, dar serverul verifică deadline.
- Transferul gazdei se face către cel mai vechi jucător conectat la leave_room sau după 60 s de deconectare.
- send_message aplică limita de 300 de caractere și maxim 5 mesaje în 10 secunde.

## Securitate
- RLS pe toate tabelele; citire doar pentru membrii camerei.
- Fără scriere directă din client în niciun tabel (rooms, room_players, matches, match_events, messages).

## Sincronizare
Realtime pentru modificări; Presence pentru cine e online. La reconectare clientul reîncarcă starea completă.
