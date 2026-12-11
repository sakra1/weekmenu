# Onder ons

Een berichtenapp voor twee, als eigen app op het beginscherm. Staat op
`https://sakra1.github.io/weekmenu/berichten/` en gebruikt hetzelfde Firebase-project en
dezelfde Cloudflare Worker (voor meldingen) als het Weekmenu.

## Hoe het werkt

- **Koppellink**: `…/berichten/#gesprekscode.sleutel`. De gesprekscode wijst naar
  `gezin/{gesprekscode}` in Firestore; de sleutel (AES-256) staat alleen in de link en op de
  telefoons. Het stuk na `#` wordt nooit naar een server gestuurd.
- **Versleuteld**: tekst, foto's, namen, kleuren, emoji-reacties en het worker-adres worden op
  de telefoon versleuteld (AES-GCM). Firestore en de Worker zien alleen onleesbare tekst.
  Meldingen ook: de Worker krijgt een versleutelde tekst, de service worker (`sw.js`)
  ontsleutelt hem op de telefoon.
- **Opslag** in Firestore:
  - `gezin/{code}`: `leden` (versleuteld per persoon), `gel`/`ont` (tijd laatst gelezen/ontvangen
    per persoon, voor de vinkjes), `typt`, `push` (aanmeldingen voor meldingen, zoals bij het
    Weekmenu), `w` (versleuteld worker-adres).
  - `gezin/{code}/chat/{id}`: `{m, t, c}` met `c` het versleutelde bericht, en `r` voor reacties.
  - `gezin/{code}/foto/{id}`: `{d}`, de versleutelde foto (verkleind tot max. ~600 kB).
- **Meldingen**: via `/push/stuur` van de Worker in `agenda-worker/`. Daar hoeft niets aan te
  veranderen. In de app plak je één keer de Weekmenu-link; de app haalt daaruit het worker-adres.

## Eenmalig instellen

1. **Firebase-regels bijwerken**: plak de inhoud van `firestore.rules` (in de hoofdmap) in de
   Firebase-console onder Firestore → Rules en kies Publish.
2. Open de app op de iPhone, kies *Nieuw gesprek beginnen*, vul je naam in en stuur de
   koppellink (het liefst met AirDrop) naar de ander.
3. Beiden: Deel → *Zet op beginscherm*, open de app vanaf het beginscherm, ⚙︎ → plak de
   Weekmenu-link bij *Koppeling voor meldingen* (hoeft maar op één telefoon) → *Meldingen aan*.

Bewaar de koppellink goed (bijvoorbeeld in je wachtwoordbeheer): zonder de link zijn de
berichten niet meer te lezen.
