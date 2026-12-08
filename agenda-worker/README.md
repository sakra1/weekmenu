# Agendakoppeling en meldingen (Cloudflare Worker)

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

## Meldingen bij nieuwe berichten

Dezelfde Worker stuurt een melding naar de telefoons van de andere gezinsleden als iemand een
bericht plaatst in de app, ook als de telefoon op slot ligt. Er is geen betaalmethode voor nodig:
het gratis abonnement van Cloudflare is genoeg, en Firebase blijft op het gratis Spark-abonnement.

### Instellen (eenmalig, ongeveer 5 minuten)

1. **Worker bijwerken.** Ga naar <https://dash.cloudflare.com> → **Workers & Pages** →
   `weekmenu-agenda` → **Edit code**. Haal alles weg, plak de nieuwe inhoud van
   [`worker.js`](worker.js) erin en klik **Deploy**.
2. **Sleutels maken.** Open in je browser (met je eigen adres en sleutel, net als bij de agenda):
   `https://weekmenu-agenda.jouwnaam.workers.dev/push/nieuwe-sleutels?k=JOUWSLEUTEL`
   Je ziet een tekst met één lange regel met een punt erin. Kopieer die hele regel.
   (Elke keer dat je deze pagina opent, krijg je andere sleutels. Dat is niet erg zolang je er
   maar één in Cloudflare zet.)
3. **Sleutel opslaan.** Ga in Cloudflare naar de Worker → **Settings** → **Variables and
   Secrets** → **Add**: type **Secret**, naam `VAPID`, waarde: de regel uit stap 2. Klik
   **Deploy**.
4. **Per telefoon aanzetten.** Open de app, tik onderaan op ⚙︎ (Instellingen), kies wie je bent
   en tik op **🔔 Meldingen aan**. Sta de meldingen toe. Binnen een paar seconden komt er een testmelding.
   - **iPhone**: dit werkt alleen als de app op het beginscherm staat (in Safari: Deel-knop →
     Zet op beginscherm) en je hem van daar opent, vanaf iOS 16.4. Staat de app al op het
     beginscherm maar zie je de knop niet, verwijder hem dan en zet hem er opnieuw op (open
     daarvoor eerst de gezinslink in Safari).
   - **Android**: werkt in Chrome, ook zonder beginscherm.

Er hoeft niets te veranderen in de Firebase-regels: de aanmeldingen staan in het gezinsdocument
(veld `push`).

Naast berichten (💬) komt er ook een melding (🍽️) als iemand anders verandert wie er vandaag,
morgen of overmorgen mee-eet. De app wacht daarvoor ongeveer 20 seconden na de laatste tik en
stuurt alleen de eindstand. Per telefoon is dit uit te zetten in Instellingen. De Worker hoeft
hiervoor niet te worden aangepast.

### Goed om te weten

- De melding toont de naam van de afzender en de tekst van het bericht. Die gaat versleuteld via
  de meldingdienst van Apple of Google; alleen de telefoon kan hem lezen.
- Hoe de melding klinkt of trilt, bepaalt de telefoon (instellingen → Meldingen). Bij Focus of
  Niet storen komt hij stil binnen.
- Je eigen berichten geven geen melding op je eigen telefoon. Dat hangt af van wie je in de app
  hebt gekozen bij "Wie ben jij?".
- Telefoons die de meldingen hebben uitgezet of de app hebben verwijderd, haalt de Worker
  vanzelf uit de lijst.
- Verander je `VAPID` later, dan moet iedereen de meldingen in de app uit- en weer aanzetten.
