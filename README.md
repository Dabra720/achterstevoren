# Achterstevoren

Partyspellen voor één telefoon. Vanuit het menu kies je een spel:

- **Achterstevoren** (3 spelers), hieronder beschreven.
- **Omschrijf het!** (2 teams van 1 tot 6 spelers). Om de beurt omschrijft een speler 5 woorden aan het eigen team, zonder het woord zelf te noemen. Na 30 seconden vink je af wat geraden is. Alles geraden binnen de tijd? Dan komt er één tweede kaart met 5 woorden. Elk woord is 1 punt en je speelt tot 30 punten. Haalt team 1 de 30, dan krijgt team 2 nog één beurt; de hoogste score wint en gelijkspel kan. Met de optie *Kans* gooit elke speler vooraf 0, 1 of 2, en dat gaat van de punten af (de totaalscore zakt nooit onder 0).

## Achterstevoren

Speler 1 spreekt in het geheim iets in. Speler 2 hoort dat achterstevoren en doet de klanken na. Speler 3 hoort die imitatie weer omgedraaid en raadt wat speler 1 oorspronkelijk zei.

- Gewone HTML, CSS en JavaScript: geen backend, geen accounts, geen build-stap.
- Alle audio wordt lokaal verwerkt en staat alleen tijdens de ronde in het geheugen. Er wordt niets geüpload of opgeslagen.
- *Omschrijf het!* bewaart alleen de teamnamen, de optie *Kans* en de nog niet gebruikte woorden, lokaal op de telefoon (`localStorage`).
- Installeerbaar als PWA (beginschermicoon, werkt offline na het eerste bezoek).

## Bestanden

| Bestand | Inhoud |
|---|---|
| `index.html` | Het menu en alle schermen van de spellen |
| `styles.css` | Opmaak voor kleine schermen |
| `audio.js` | Opnameformaat kiezen, decoderen, samples per kanaal omkeren, stilte wegknippen |
| `app.js` | Menu en schermwissels, plus *Achterstevoren*: spelverloop, opnemen (`getUserMedia` + `MediaRecorder`), afspelen, foutmeldingen |
| `omschrijven.js` | *Omschrijf het!*: teams, beurten, timer en punten |
| `woorden.js` | Woordenlijst voor *Omschrijf het!*; hier kun je zelf woorden toevoegen |
| `manifest.webmanifest`, `sw.js`, `icons/` | PWA-installatie en offline gebruik |
| `serve.mjs` | Kleine lokale testserver (alleen voor ontwikkelen) |
| `.nojekyll` | Zorgt dat GitHub Pages de bestanden ongewijzigd serveert |

## Een spel toevoegen

1. Zet in `index.html` een kaart in het menu (`data-action="open-mijnspel"`) en de schermen (`<section class="screen" data-screen="..." hidden>`).
2. Maak een eigen bestand, bijvoorbeeld `mijnspel.js`, dat de knoppen koppelt met `App.addActions({ ... })` en van scherm wisselt met `App.show('...')`. Laad het in `index.html` na `app.js`.
3. Voeg het bestand toe aan `ASSETS` in `sw.js` en verhoog `CACHE`.

## Lokaal testen

De microfoon werkt alleen via `https://` of op `localhost`. Start daarom een lokale server in deze map:

```bash
node serve.mjs
```

Open daarna <http://localhost:8000> in Chrome, Edge of Safari op je computer. Python werkt ook: `python -m http.server 8000`.

> Een telefoon die de app via het netwerkadres van je computer opent (bijv. `http://192.168.1.10:8000`) krijgt **geen** toegang tot de microfoon, want dat is geen beveiligde verbinding. Test op de telefoon daarom via GitHub Pages (zie hieronder).

## Publiceren op GitHub Pages

1. Maak een nieuwe repository (bijvoorbeeld `achterstevoren`) en zet alle bestanden in de root van de branch `main`:

   ```bash
   git init -b main
   git add .
   git commit -m "Achterstevoren: eerste versie"
   gh repo create achterstevoren --public --source . --push
   ```

2. Zet Pages aan: **Settings › Pages › Build and deployment › Source: Deploy from a branch**, kies `main` en map `/ (root)`, klik **Save**. Of via de terminal:

   ```bash
   gh api -X POST repos/{owner}/achterstevoren/pages -f "source[branch]=main" -f "source[path]=/"
   ```

3. Na ongeveer een minuut staat de app op `https://<gebruikersnaam>.github.io/achterstevoren/`.

Op de gratis versie van GitHub moet de repository openbaar zijn om Pages te gebruiken.

**Updates:** push nieuwe bestanden naar `main`. De service worker haalt eerst de nieuwste versie van het netwerk en valt alleen offline terug op de cache. Verhoog bij grote wijzigingen `CACHE` in `sw.js` (bijvoorbeeld van `-v3` naar `-v4`), dan worden oude bestanden opgeruimd.

### Installeren op de telefoon

- **iPhone (Safari):** open het adres en tik op **Deel › Zet op beginscherm**.
- **Android (Chrome):** open het adres en tik op **⋮ › App installeren** (of *Toevoegen aan startscherm*).

## Eén volledige ronde Achterstevoren handmatig doorlopen

Zet het geluid aan. Op iPhone met iOS 16 of ouder moet ook de stille modus (schakelaar of Actieknop) uit staan.

1. **Start:** kies *Achterstevoren* in het menu en tik op *Start ronde*.
2. **Speler 1:** tik op *● Start opname*. De browser vraagt om toegang tot de microfoon; kies *Sta toe*. De rode stip pulseert, de niveaumeter beweegt en de teller loopt. Zeg bijvoorbeeld "pindakaas" en tik op *■ Stop opname*.
   - Controleer: het label wordt *Opname klaar · microfoon uit* en het microfoonsymbool in de statusbalk of adresbalk verdwijnt.
   - Probeer *↺ Opnieuw opnemen* een keer. De nieuwe opname vervangt de oude.
   - Tik op *Klaar, geef door*.
3. **Doorgeven:** het scherm toont *Geef de telefoon aan speler 2*. Tik op *Ik ben speler 2*.
4. **Speler 2:** tik op *▶ Speel achterstevoren af*. Je hoort de opname omgekeerd. Tik nog eens om te stoppen of opnieuw af te spelen. Tik op *● Neem imitatie op*, doe de klanken na en stop.
   - Controleer: tijdens het opnemen is de afspeelknop uitgeschakeld. Met *▶ Beluister je imitatie* hoor je je eigen opname. Speel je een fragment af terwijl een ander nog speelt, dan stopt het eerste.
   - Tik op *Bevestig en geef door*.
5. **Doorgeven:** *Geef de telefoon aan speler 3*, daarna *Ik ben speler 3*.
6. **Speler 3:** tik op *▶ Speel af*. Je hoort de imitatie van speler 2, weer omgedraaid; dat zou ongeveer als "pindakaas" moeten klinken. Raad hardop. Er is hier geen knop voor het origineel.
7. **Onthulling:** tik op *Onthul origineel*. Speel *Origineel van speler 1* en *Imitatie van speler 2, omgedraaid* af en vergelijk.
8. **Nieuwe ronde:** tik op *Nieuwe ronde*. De app gaat terug naar speler 1 en beide opnames zijn gewist.

**Foutmeldingen controleren:** weiger de microfoon bij stap 2. Je ziet dan *Geen toegang tot de microfoon*, met uitleg hoe je de toegang alsnog geeft, en de knop *Opnieuw proberen*. Neem je alleen stilte op, dan verschijnt *Niets gehoord*.

## Getest

| Omgeving | Resultaat |
|---|---|
| Chromium 152 (ingebouwde browser van de Claude-desktopapp op Windows 11), schermformaat 375×812, `localhost` | Volledige ronde doorlopen met een **synthetische microfoon** (een stijgende toon via een `MediaStreamAudioDestinationNode`), omdat er geen echte microfoon beschikbaar was. Gecontroleerd: opnemen in `audio/webm;codecs=opus`, decoderen, sample-exacte omkering in beide kanalen, speler 2 hoort het omgekeerde origineel, speler 3 hoort de omgekeerde opname van speler 2, het origineel is pas bij de onthulling af te spelen, de microfoon-tracks stoppen na elke opname en bij *Stoppen*, er speelt nooit meer dan één fragment tegelijk, *Nieuwe ronde* wist alles, de meldingen *Geen toegang* en *Niets gehoord* werken met *Opnieuw proberen*, de service worker en het manifest laden zonder fouten. |
| iPhone Safari | **Niet getest** op een echt toestel. De code houdt hier rekening mee (opname als `audio/mp4`, `decodeAudioData` in callbackvorm, audio wordt pas na een tik ontgrendeld, `navigator.audioSession`), maar test dit zelf met de stappen hierboven. |
| Android Chrome | **Niet getest** op een echt toestel. Gebruikt dezelfde engine als de geteste Chromium, maar met een echte microfoon. |

## Bekende beperkingen

- Een opname duurt maximaal 20 seconden; daarna stopt de opname vanzelf.
- Stilte aan het begin en eind wordt weggeknipt, zodat de omgekeerde versie direct begint.
- Op iPhone met iOS 16 of ouder is Web Audio stil als de stille modus aan staat. Vanaf iOS 17 zet de app de audiosessie op *playback*, zodat geluid ook dan hoorbaar is.
- Als geïnstalleerde app op iPhone kan iOS bij een nieuwe start opnieuw om toestemming voor de microfoon vragen.
