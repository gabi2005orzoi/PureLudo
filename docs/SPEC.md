# Specificații

## Ecrane
1. Start: poreclă, "Creează cameră", "Intră cu cod" (și link de invitație).
2. Lobby: cod de cameră, buton copiere, jucători, culori, "Pregătit"; gazda pornește (minim 2).
3. Joc: tablă, zar, rândul curent, cronometru, chat.
4. Final: câștigătorul, "Încă un meci" (aceeași cameră), scorul camerei.

## Cameră
- Cod de 6 caractere, fără O/0 și I/1.
- Maxim 4 jucători; mai multe meciuri în aceeași cameră.
- Poreclă de 2-16 caractere, unică în cameră.
- La refresh sau pierderea netului revii pe același loc.
- Dacă gazda pleacă, rolul trece la alt jucător.
- Cine intră în timpul unui meci așteaptă următorul.

## Chat
- Mesaje text de maxim 300 de caractere, limită de frecvență, contor de necitite.
- Persistă pe durata camerei.

## Mai târziu (nu acum)
- Apeluri vocale (WebRTC, semnalizare prin Supabase Realtime, server TURN).

## Niciodată
Reclame, oferte, monede, magazin.
