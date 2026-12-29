# Regulile jocului

Bazate pe Ludo clasic, apropiate de Ludo Club.

## Bază
- 2-4 jucători, câte 4 pioni. Sens orar.
- Traseu comun de 52 de căsuțe, apoi 5 căsuțe în culoarul propriu și centrul.
- Progres pion: -1 = în bază, 0 = start, 0..50 = traseu comun, 51..55 = culoar, 56 = acasă.
- Ordinea: roșu, verde, galben, albastru. Primul jucător se alege aleatoriu.
- În 2 jucători, culorile sunt obligatoriu pe diagonală (roșu-galben sau verde-albastru).

## Aruncare și mutare
- Ieși din bază numai cu 6.
- Un zar mută un singur pion; nu se împarte.
- 6, capturarea sau ajungerea acasă oferă încă o aruncare; maximum o aruncare bonus după o mutare (nu se cumulează).
- Al treilea 6 consecutiv se anulează și rândul trece; primele două mutări rămân. Un 6 fără mutare posibilă contează la cei trei de 6; orice aruncare diferită de 6 resetează contorul.
- Acasă se ajunge doar cu număr exact.
- Dacă există o singură mutare logică posibilă, se execută automat (pionii proprii cu același progres, inclusiv cei din bază, sunt echivalenți).
- Fără mutări posibile: rândul trece automat (după un 6, jucătorul aruncă din nou, dacă nu e al treilea 6 consecutiv).

## Capturare și siguranță
- Pe o căsuță nesigură se capturează doar o culoare adversă care are exact un pion acolo (pionul capturat revine în bază).
- Căsuțe sigure: indicii globali 0, 8, 13, 21, 26, 34, 39, 47. Aici nu se capturează și pot sta culori diferite.
- Doi sau mai mulți pioni de aceeași culoare pe o căsuță nu pot fi capturați și nu blochează trecerea; un pion advers poate ateriza peste ei fără capturare (pionii coexistă).
- Index global = (start culoare + progres) % 52; start: roșu 0, verde 13, galben 26, albastru 39.

## Timp și final
- 30 s pentru fiecare acțiune (aruncare sau alegere). La expirare serverul joacă automat (dacă expiră la aruncare, aruncă zarul și execută automat și mutarea în același pas).
- Prioritate la mutare automată (timeout): 1) capturare, 2) ajungere acasă, 3) ieșire din bază, 4) pionul cel mai avansat.
- Jucătorul AFK rămâne pe auto-play până la finalul meciului.
- Dacă un jucător părăsește explicit camera în timpul meciului, își pierde pionii din meci.
- Câștigă primul cu 4 pioni acasă sau ultimul jucător rămas în meci; meciul se încheie atunci și câștigătorul primește +1 la scorul camerei.
