# Proiect: PureLudo

Joc Ludo web, online, fără reclame, oferte sau monede. Gândit în primul rând pentru telefon.

## Citește înainte de orice sarcină
- docs/REGULI.md: sursa unică pentru regulile jocului
- docs/SPEC.md: ecrane și funcții
- docs/ARHITECTURA.md: date, server, securitate
- docs/PLAN.md: etapele și progresul

## Tehnologii
React, TypeScript (strict), Vite, Tailwind CSS, Supabase (Postgres, Auth anonim, Edge Functions, Realtime), Vitest.

## Structură
- supabase/functions/_shared/game/: sursa unică pentru logica pură a jocului (fără React, fără Supabase, compatibilă cu Deno și frontend)
- src/game/: re-exportă logica din supabase/functions/_shared/game/ și conține testele unitare/de simulare
- src/features/: room, board, chat
- src/lib/supabase.ts
- supabase/migrations/, supabase/functions/

## Cum lucrezi
- O singură etapă din PLAN.md odată. Întâi planul, apoi aștepți aprobarea.
- Dacă o regulă sau cerință e neclară, întrebi. Nu inventezi.
- După fiecare etapă: rulezi testele și build-ul, bifezi în PLAN.md, îmi spui cum testez manual.
- Nu adaugi biblioteci sau funcții necerute fără să întrebi.
- Schimbările în baza de date se fac numai prin migrări.
- Textele din interfață sunt în română.

## Interzis
- Zar sau validare de mutări decise în client în modul online (jocul local e doar pentru testare în dezvoltare, nu apare în versiunea publicată).
- Scriere directă din client în tabelele Supabase.
- Cheia secretă Supabase în frontend sau în Git.
- Tabele fără Row Level Security.
- Grafică, sunete, nume sau logo copiate din Ludo Club ori alte jocuri.
