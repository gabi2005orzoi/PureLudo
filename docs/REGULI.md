# Regulile jocului

Bazate pe Ludo clasic, apropiate de Ludo Club. Cele marcate [VERIFICĂ] trebuie comparate cu aplicația.

## Bază
- 2-4 jucători, câte 4 pioni. Sens orar.
- Traseu comun de 52 de căsuțe, apoi 5 căsuțe în culoarul propriu și centrul.
- Progres pion: -1 = în bază, 0 = start, 0..50 = traseu comun, 51..55 = culoar, 56 = acasă.
- Ordinea: roșu, verde, galben, albastru. Primul jucător se alege aleatoriu.

## Aruncare și mutare
- Ieși din bază numai cu 6.
- Un zar mută un singur pion; nu se împarte.
- 6 oferă încă o aruncare.
- Al treilea 6 consecutiv se anulează și rândul trece; primele două mutări rămân. [VERIFICĂ]
- Capturarea oferă încă o aruncare. [VERIFICĂ]
- Ajungerea acasă oferă încă o aruncare. [VERIFICĂ]
- Acasă se ajunge doar cu număr exact.
- Fără mutări posibile: rândul trece automat (după un 6, jucătorul aruncă din nou).

## Capturare și siguranță
- Dacă ajungi peste un singur pion advers, îl trimiți în bază.
- Căsuțe sigure: indicii globali 0, 8, 13, 21, 26, 34, 39, 47. Aici pot sta culori diferite. [VERIFICĂ]
- Doi pioni de aceeași culoare pe o căsuță nu pot fi capturați, dar nu blochează trecerea. [VERIFICĂ]
- Index global = (start culoare + progres) % 52; start: roșu 0, verde 13, galben 26, albastru 39.

## Timp și final
- 30 s pentru fiecare acțiune (aruncare sau alegere). La expirare serverul joacă automat. [VERIFICĂ]
- Câștigă primul cu 4 pioni acasă; meciul se încheie atunci.
