# Specificații — PureLudo

Numele aplicației în interfață: PureLudo.

## Ecrane
1. Start: poreclă, "Creează cameră", "Intră cu cod" (și link de invitație). Fără buton de joc local în versiunea publicată.
2. Lobby: cod de cameră, buton copiere, jucători, culori (atribuite automat, se pot schimba în lobby), "Pregătit", chat; gazda e implicit pregătită, ceilalți trebuie să apese "Pregătit", iar gazda pornește (minim 2).
3. Joc: tablă, zar, rândul curent, cronometru, chat.
4. Final: câștigătorul, scorul camerei, chat, "Încă un meci" (doar gazda; toți revin în lobby).

## Cameră
- Cod de 6 caractere, fără O/0 și I/1.
- Maxim 4 persoane în cameră (inclusiv cine așteaptă); mai multe meciuri în aceeași cameră.
- Poreclă de 2-16 caractere, unică în cameră (fără diferență între litere mari/mici și fără spații la capete).
- La refresh sau pierderea netului revii pe același loc.
- Gazda se transferă celui mai vechi jucător conectat la ieșire explicită sau după 60 s de deconectare.
- Cine intră în timpul unui meci așteaptă următorul, văzând tabla și chatul.

## Chat
- Disponibil în lobby, joc și final.
- Mesaje text de maxim 300 de caractere, maxim 5 mesaje în 10 secunde, contor de necitite.
- Persistă pe durata camerei.

## Mai târziu (nu acum)
- Apeluri vocale (WebRTC, semnalizare prin Supabase Realtime, server TURN).

## Niciodată
Reclame, oferte, monede, magazin.
