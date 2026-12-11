# Weekmenu

Weekmenu voor het gezin (vrijdag t/m donderdag): per dag het gerecht, en per gezinslid of hij of zij thuis eet, later komt of niet mee-eet.

- Statische pagina op GitHub Pages; gedeelde gegevens in Firebase Firestore.
- Toegang via een link met een geheime gezinscode (`?g=code`). Zonder code is er niets te zien.
- `firestore.rules` bevat de beveiligingsregels voor Firestore (plakken in de Firebase-console onder Firestore → Rules).
- Staat `FIREBASE_CONFIG` in `index.html` op `null`, dan draait de app in proefmodus (alleen op dit apparaat).
- Optioneel: de gezinsagenda (iCloud) vult automatisch in wie later komt of niet mee-eet. Zie [`agenda-worker/README.md`](agenda-worker/README.md) voor het instellen van de kleine koppeling bij Cloudflare.
- Meldingen bij nieuwe berichten (ook bij een vergrendelde telefoon) gaan via dezelfde Cloudflare Worker. Zie het stuk "Meldingen bij nieuwe berichten" in [`agenda-worker/README.md`](agenda-worker/README.md).
- In de map [`berichten/`](berichten/README.md) staat **Onder ons**, een aparte versleutelde berichtenapp voor twee die hetzelfde Firebase-project en dezelfde Worker gebruikt.
