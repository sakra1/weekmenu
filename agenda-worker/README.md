# Agendakoppeling (Cloudflare Worker)

De app kan de iCloud-gezinsagenda niet zelf lezen (de browser blokkeert dat). Deze kleine
Worker doet dat wel en geeft de app alleen terug wie per dag **later** komt of **niet mee-eet**.
Tijden en notities van afspraken gaan nooit naar de app of naar Firestore. Alleen bij een
afspraak tijdens het eten met 3 of meer gezinsleden gaat de titel mee, zonder namen en
beginletters, zodat de app hem als menu kan tonen (zie hieronder). De
agendalink staat alleen als geheime instelling in Cloudflare, niet in deze (openbare) repository.

## Welke afspraken tellen

- Er moet een naam van het gezinslid in de titel staan (of een andere naam die je in de app
  opgeeft, zoals "papa" of "mama"). Hoofdletters en accenten maken niet uit.
- Of: een blokje beginletters in hoofdletters, aan elkaar of met een plusje ("MES etentje",
  "S+T bioscoop"). Dat telt alleen als élke letter de beginletter van een gezinslid is, zodat
  afkortingen als "ALV" niet meetellen. Eén losse beginletter telt alleen helemaal vooraan als
  eigen woord ("T werken"), dus niet "Plan B" of "vitamine D".
- Of: het woord **iedereen**, **allemaal** of **gezin** in de titel; dan geldt de afspraak voor
  iedereen die in de app een agendanaam heeft.
- **Afspraak met tijd**: telt als hij (deels) in de etenstijd valt. Die stel je in de app in
  (Gezin bewerken → Etenstijd van … tot …, standaard 18:00 tot 19:00).
  - Is hij uiterlijk een half uur na het eind van het eten klaar (bij 18:00–19:00: om 19:30),
    dan wordt het **later**.
    Voorbeeld: "Sam training" 16:15–18:30.
  - Duurt hij langer, dan wordt het **niet mee**. Voorbeeld: "papa uit eten" 18:00–22:00.
  - Afspraken die helemaal vóór of na de etenstijd vallen (bijvoorbeeld sport om 20:30) tellen niet.
- Zonder afspraak geldt wat je per gezinslid kiest: thuis (standaard), niet mee of open.
- **Hele-dag-afspraak**: telt alleen als **niet mee** als er ook een woord als vakantie,
  weekend, logeren, bij, weg, kamp, familiedag of excursie in staat (ook aan het eind van een
  woord, dus "familieweekend" en "kerstvakantie" tellen ook). Zo tellen "mama vakantie" en
  "Sam logeren bij opa" wel, maar "Sam toetsweek" of "oudergesprek Sam" niet.
- Wat iemand in de app zelf aantikt, gaat altijd voor de agenda.
- Staan er bij zo'n afspraak tijdens het eten 3 of meer gezinsleden ("verjaardag oma STEM"),
  dan toont de app de titel zonder namen en beginletters als menu van die dag ("📅 Verjaardag oma").
  Dat gebeurt alleen als er voor die dag nog niets zelf is ingevuld; de titel wordt niet opgeslagen.

## Instellen (eenmalig, ongeveer 10 minuten)

1. Maak een gratis account op <https://dash.cloudflare.com/sign-up> (of log in).
2. Ga naar **Compute (Workers)** → **Workers & Pages** → **Create** → **Create Worker**
   (kies "Start with Hello World"). Geef hem de naam `weekmenu-agenda` en klik **Deploy**.
3. Klik **Edit code**, haal alles weg, plak de inhoud van [`worker.js`](worker.js) erin en klik
   **Deploy**.
4. Ga terug naar de Worker → **Settings** → **Variables and Secrets** → **Add**:
   - Type **Secret**, naam `ICS_URL`, waarde: de agendalink, maar met `https://` in plaats van
     `webcal://` aan het begin.
   - Type **Secret**, naam `SLEUTEL`, waarde: een zelfbedachte lange code van letters en cijfers
     (minstens 20 tekens, geen spaties).
   - De etenstijd stel je in de app in (Gezin bewerken → Etenstijd, standaard 18:00).
   - Optioneel type **Text**, naam `HELE_DAG_WOORDEN`, met je eigen woordenlijst gescheiden
     door komma's. Laat je hem leeg, dan tellen hele-dag-afspraken nooit.
   Klik **Deploy** om de instellingen op te slaan.
5. Bovenaan de Worker staat zijn adres, iets als
   `https://weekmenu-agenda.jouwnaam.workers.dev`. Plak dit in de app onder
   **Gezin bewerken → Adres van de agendakoppeling**, met je sleutel erachter:
   `https://weekmenu-agenda.jouwnaam.workers.dev/?k=JOUWSLEUTEL`
6. Vul in hetzelfde scherm bij iedereen in hoe die nog meer in de agenda heet, bijvoorbeeld
   `papa` en `mama`, of een bijnaam.

Testen kan ook in de browser:
`https://weekmenu-agenda.jouwnaam.workers.dev/?k=JOUWSLEUTEL&van=2026-11-27&dagen=7&wie=a:Sam`
geeft bijvoorbeeld `{"2026-11-30":{"a":"laat"}}`.

## Goed om te weten

- Het adres met sleutel wordt opgeslagen bij jullie gezinscode in Firestore. Wie de gezinslink
  heeft, kan daarmee alleen zien wie wanneer later of niet mee-eet, niet de afspraken zelf.
- Wordt de sleutel ooit gedeeld met iemand die hem niet mag hebben: verander `SLEUTEL` in
  Cloudflare en plak het nieuwe adres in de app.
- Wordt de iCloud-link zelf ooit gelekt: zet in de Agenda-app het delen van de agenda uit en weer
  aan. Je krijgt dan een nieuwe link, die je in `ICS_URL` zet.
- De Worker bewaart de agenda maximaal 2 minuten in de Cloudflare-cache; wijzigingen in de agenda
  zijn dus binnen een paar minuten zichtbaar. Het gratis abonnement (100.000 aanvragen per dag)
  is ruim voldoende.
