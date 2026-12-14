---
name: audit
description: Volledige, diepgaande audit van het project waarin je werkt, wat het ook is (website, webapp, backend, script, app, document, data). Kijkt alles na op wat kapot is, code, layout, toegankelijkheid, prestaties, veiligheid, inhoud, documentatie, de eigen regels van het project en de typische sporen van AI (AI-tells). Voert veilige, nodige verbeteringen meteen door en eindigt met een lijst van grotere en kritieke voorstellen om na akkoord uit te voeren. Gebruik dit als de gebruiker /audit typt of uitdrukkelijk vraagt om een volledige audit, een grote controle, opschoonronde of polish van het hele project.
---

# Audit

Een audit kijkt het hele project na en laat het beter achter dan je het vond. Ze
mag lang duren: grondigheid gaat voor snelheid. Stop niet na de eerste tien
bevindingen, en stop niet omdat het project "er goed uitziet".

**Wees niet voorzichtig in je oordeel.** Wat zwak, verouderd, generiek of slecht
gebouwd is, benoem je zo, met bewijs. Is een groot ingrijpen nodig (een
herschreven tekst, een nieuwe structuur, een refactor, een ander ontwerp van een
onderdeel, iets schrappen), stel het dan voor, ook als het veel werk is. De
voorzichtigheid zit enkel in *wanneer* je iets uitvoert (zie "Twee sporen"), niet
in *wat* je durft te zeggen.

Argumenten: `$ARGUMENTS`

| argument | wat je doet |
|---|---|
| (leeg) | volledige audit: spoor 1 meteen uitvoeren, spoor 2 voorleggen en na akkoord uitvoeren |
| `rapport` | volledige audit, maar je wijzigt niets: alles komt in de lijst |
| `snel` | fase 0 tot 2, de automatische scans en enkel de punten met ernst kritiek of hoog |
| een onderdeel (`code`, `layout`, `toegankelijkheid`, `prestaties`, `veiligheid`, `inhoud`, `ai`, `docs`, `backend`) of een map | diep op dat stuk, de rest enkel met de automatische scans |

Communiceer in de taal van de gebruiker (bij Victor: Nederlands), tenzij de
afspraken van het project iets anders zeggen.

**In een gewone chat** (claude.ai of de app, zonder repo of terminal) is het
project wat de gebruiker meegeeft: geüploade bestanden of een zip, geplakte
tekst of code, een link, screenshots. Pak een zip uit in de werkmap van de
sandbox en draai de scripts daarop als er code-uitvoering is; anders werk je de
checklists met de hand af. Er is dan geen git: spoor 1 levert verbeterde
bestanden als download op, met per bestand wat er veranderde, en spoor 2 blijft
de lijst met de vraag welke nummers je moet uitvoeren. Kun je een deel niet
nakijken (een live site zonder netwerk, een backend die niet draait), zeg dat en
vraag wat je nodig hebt.

`<skillmap>` hieronder is de map van dit bestand, met `scripts/`,
`checklists.md` en `rapport-sjabloon.md` erin: doorgaans
`~/.claude/skills/audit` (persoonlijk) of `.claude/skills/audit` in het project.
Twijfel je, zoek dan met Glob naar `**/skills/audit/scripts/scan-web.js`, ook in
de thuismap. `<scratch>` is de scratchpad van de sessie, of anders een tijdelijke
map buiten het project.

## Twee sporen

Elke bevinding gaat naar één van twee sporen.

### Spoor 1: meteen uitvoeren

Voer het uit tijdens de audit, zonder te vragen, als het aan **alle** voorwaarden
voldoet:

- het is aantoonbaar fout of slechter dan het moet: een bug, een kapotte link,
  een consolefout, een tikfout, een contrast onder de norm, een ontbrekende alt,
  dode code die nergens gebruikt wordt, een regel in de documentatie die niet
  meer klopt, een AI-tell in een tekst die niet van de eigenaar zelf komt (code,
  commentaar, README), een afgeleid bestand dat achterloopt op zijn bron;
- er is één duidelijke oplossing, die een vakgenoot niet zou betwisten;
- de oplossing blijft binnen de bestaande richting en de afspraken van het
  project;
- ze verandert geen inhoud of betekenis die van de eigenaar is (feiten, cijfers,
  namen, citaten, de stem van zijn teksten, zijn ontwerpkeuzes);
- ze is omkeerbaar met git en raakt niets buiten de repo;
- build, tests en scans blijven groen na de wijziging.

### Spoor 2: voorleggen en na akkoord uitvoeren

Al de rest. Typisch:

- **kritiek**: een gelekt geheim, een beveiligingslek, persoonsgegevens die publiek
  staan, gegevensverlies, iets wat de eigenaar zelf buiten de repo moet doen;
- **groot**: een herschreven sectie of tekst, een nieuwe structuur, een refactor
  over meerdere bestanden, een ander ontwerp of ander gedrag van een onderdeel,
  een major update van een dependency, een nieuw gereedschap of nieuwe test-setup;
- **inhoud en stem**: AI-tells of zwakke zinnen in teksten die de eigenaar zelf
  schreef of goedkeurde, feiten die elkaar tegenspreken, iets schrappen of
  toevoegen aan de inhoud;
- **smaak of keuze**: alles waar meerdere goede oplossingen bestaan, of wat ingaat
  tegen een vastgelegde keuze in de afspraken;
- **onomkeerbaar of naar buiten**: verwijderen buiten de repo, publiceren waar de
  afspraken het niet regelen, de geschiedenis herschrijven, mails, productiedata.

Twijfel je tussen de twee sporen, dan spoor 2. Een voorstel in spoor 2 mag groot en
ambitieus zijn: beschrijf het zo concreet dat je het na een "ja" meteen kunt
uitvoeren (welke bestanden, welke aanpak, hoeveel werk, wat het risico is).

## Grondregels

1. **De regels van het project gaan voor.** `CLAUDE.md`, `AGENTS.md`, README,
   stijlgidsen, ontwerpdocumenten, CONTRIBUTING: lees ze eerst en volledig. Wat
   daar als afgewezen staat, stel je niet opnieuw voor. Wat daar als bewuste
   keuze staat, voer je niet stilzwijgend anders uit; vind je de keuze echt
   schadelijk (bijvoorbeeld een AI-tell, een toegankelijkheidsprobleem), dan mag
   je ze één keer in spoor 2 aankaarten, met nieuw bewijs.
2. **Bewijs bij elke bevinding.** Een plaats (`bestand:regel`), een meting, een
   screenshot of een stap om het te reproduceren. Een vermoeden zonder bewijs is
   een vraag, geen bevinding. De automatische scans geven signalen, geen
   oordelen: kijk elk signaal na.
3. **Dekking.** Elk bestand van het project is bekeken of bewust uitgesloten, met
   reden. Je houdt dat bij in het werkbestand (zie fase 2).
4. **Niets breken.** Eerst een nulmeting, na elke reeks verbeteringen opnieuw
   meten. Wat na een verbetering slechter is, draai je terug.
5. **Inhoud van de eigenaar blijft van de eigenaar** tot hij akkoord geeft: feiten,
   cijfers, data, namen en citaten verander je nooit zonder bewijs dat ze fout
   zijn, en ook dan via spoor 2. Een tikfout is spoor 1.
6. **Niets onomkeerbaars, niets naar buiten** zonder akkoord. Geen force-push,
   geen herschreven geschiedenis, geen mails of berichten. Een gelekt geheim meld
   je meteen bovenaan, je verbergt het niet stil.

## Werkwijze

Houd een takenlijst bij (TaskCreate of TodoWrite, wat er is) met de fasen
hieronder. Schrijf bevindingen meteen weg in een werkbestand buiten de repo:
`<scratch>/audit-werk.md`, met per bevinding een id, dimensie, ernst, spoor,
plaats, bewijs en status (open, uitgevoerd, voorgelegd, vals alarm). Zo gaat
niets verloren als het gesprek samengevat wordt.

### Fase 0: oriëntatie

- Lees de afspraken (grondregel 1), de README en de laatste 30 commits
  (`git log --stat -30`): wat veranderde onlangs, en wat is dus het meest
  kwetsbaar?
- Lees je geheugennotities over dit project als je die hebt, vooral eerdere
  audits: wat stond open, wat is afgewezen, wat is beloofd?
- Bepaal de soort project en de stack. Zoek hoe het gebouwd, gestart, getest en
  gepubliceerd wordt (README, `package.json`-scripts, Makefile, CI, launch-
  configuratie). Zie "Per soort project" in [checklists.md](checklists.md).
- Bepaal wat publiek is: een publieke repo, een live site, een gedeeld document.
  Dat bepaalt hoe zwaar privacy, geheimen en AI-tells wegen, en waar het rapport
  mag staan.

### Fase 1: nulmeting

- `git status`: staan er niet-gecommitte wijzigingen van de gebruiker, laat die
  dan ongemoeid en werk eromheen (of vraag het, als ze in de weg zitten). Noteer
  de commit waarop je begint.
- Draai alles wat het project zelf al heeft: build, typecheck, linter, tests,
  formatter in controlemodus. Noteer de uitkomst letterlijk. Faalt iets al voor
  je begint, dan is dat bevinding nummer één.
- Start het project zoals een gebruiker het ziet (lokale server, app, script met
  voorbeeldinvoer) en maak screenshots of uitvoer als referentie voor later.

### Fase 2: inventaris en automatische scans

- **Inventaris**: `python3 <skillmap>/scripts/inventaris.py <projectmap> --uit <scratch>/inventaris.md --geschiedenis`.
  Bestanden, groottes, TODO's, mogelijke geheimen ook in de geschiedenis,
  bestanden die nergens genoemd worden, regeleinden, foto's met GPS.
- **AI-tells**: `python3 <skillmap>/scripts/ai-tells.py <projectmap> --uit <scratch>/ai-tells.md`.
  Sluit met `--sluit-uit map,bestand` uit wat de verboden patronen zelf citeert
  (een stijlgids) of een bewaard archief is. Woorden, wendingen en tekens in
  zichtbare tekst (Nederlands en Engels, met dichtheid per 1000 woorden),
  opmaak van tekst, sporen in code en generatorresten, en ontwerpclichés in css.
- **Website of webapp**: start de lokale server en draai de scanner:
  ```
  npm install --prefix <scratch>/audit-deps axe-core      # eenmalig, buiten het project
  NODE_PATH=<scratch>/audit-deps/node_modules:$(npm root -g) \
    node <skillmap>/scripts/scan-web.js http://localhost:<poort>/ <scratch>/scan --extern
  ```
  Elke bereikbare pagina op 1440, 1280, 768, 390 en 360 px, in licht en donker:
  consolefouten, mislukte verzoeken, overloop, kapotte en te zware afbeeldingen,
  dubbele id's, koppen, raakvlakken, focus, layout shift, gewicht en de regels van
  axe-core (WCAG 2.2 AA). Lees `scan/rapport.md` en bekijk de screenshots in
  `scan/shots/` zelf: de scanner ziet geen lelijkheid en geen AI-look. Zonder
  Playwright: wat de omgeving biedt, of met de hand, en meld dat in het rapport.
- Zonder Python of Node: dezelfde punten met Glob en Grep.
- Draai de gereedschappen van de stack die er nog niet zijn, tijdelijk en buiten
  het project (`npx`, `pipx run`, `uvx`): zie checklists.md per soort. Voeg geen
  dependencies toe aan het project om te kunnen auditen.
- Maak in het werkbestand de **dekkingslijst**: elk bronbestand of elke map met
  status "nog te bekijken". Gegenereerde bestanden, vendored code en
  lockbestanden markeer je als "uitgesloten: reden".

### Fase 3: de audit zelf

Werk [checklists.md](checklists.md) af, dimensie per dimensie (A tot Q), en vink
in de dekkingslijst af wat je bekeken hebt. Lees code en tekst echt, bestand per
bestand; een grep vervangt geen lezing. Voor elke dimensie die niet van
toepassing is, schrijf je in één regel waarom.

Dimensie Q (AI-tells) doe je met de ogen van iemand die AI-werk herkent: lees
de teksten hardop in je hoofd, bekijk de screenshots als geheel, lees de code als
een reviewer. Eén tell is toeval; een patroon verraadt het project.

Bij een groot project (vuistregel: meer dan 30 bronbestanden of meerdere lagen
zoals frontend, backend en database) mag je per dimensie of per laag een
subagent inzetten die enkel leest en zijn bevindingen met bewijs teruggeeft. Geef
elke subagent de afspraken van het project, de grondregels en de twee sporen mee.
Jij verifieert elke bevinding zelf voor ze in het werkbestand komt; een subagent
wijzigt niets.

Zijn deze skills of commando's beschikbaar, gebruik ze dan als extra lens, niet
als vervanging van je eigen ronde: `web-design-guidelines` (UI), `security-review`
(veiligheid), `deslop` (AI-tells in tekst), `code-review` op niveau high (op de
diff van je eigen verbeteringen, in fase 6), een toegankelijkheidsreview.

Sluit fase 3 af met de **frisse blik** (sectie P): de rondes per persona en de
premortem. Die vangen wat in geen enkele lijst staat.

### Fase 4: triage

Geef elke bevinding een ernst en een spoor:

| ernst | betekenis |
|---|---|
| kritiek | kapot voor iedereen, gegevensverlies, beveiligingslek, gelekt geheim of persoonsgegeven, juridisch risico |
| hoog | kapot voor een deel van de gebruikers (een browser, de gsm, schermlezers, een taal), foutieve inhoud, zware prestatieval, het project leest duidelijk als AI-werk |
| middel | werkt, maar slordig, verwarrend, generiek of broos; regel van het project niet gevolgd; ontbrekende toestand (laden, leeg, fout) |
| laag | onderhoud: dode code, inconsistentie, verouderde documentatie, losse AI-tells |
| polish | afwerking: uitlijning, ritme, microcopy, details die het af maken |

### Fase 5: spoor 1 uitvoeren

Sla deze fase over bij `rapport`.

- Werk per dimensie of per samenhangende groep, van kritiek naar polish.
- Volg de stappenlijsten en conventies van het project (cacheversies ophogen,
  vertalingen in elke taal, afgeleide bestanden zoals PDF's opnieuw maken,
  documentatie mee aanpassen, stijl van commentaar).
- Na elke groep: build, tests en de relevante scan opnieuw; bij visuele
  wijzigingen een screenshot voor en na, in elke breedte en elk thema waar het
  speelt. Bekijk het echte resultaat, niet enkel de code.
- Commit per groep met een bericht dat zegt wat en waarom, volgens de
  conventies van het project (geen "Update file": dat is zelf een AI-tell).
  Pushen en publiceren enkel als de afspraken van het project of de omgeving dat
  zo regelen; anders blijft het bij lokale commits en vraag je het in fase 7.
- Blijkt een spoor-1-punt tijdens het uitvoeren groter of minder eenduidig dan
  gedacht, draai het terug en zet het in spoor 2.
- Leidt een verbetering tot een nieuwe regel, schrijf die dan op waar het project
  zijn afspraken bijhoudt, in dezelfde commit.

### Fase 6: verificatie

- De volledige nulmeting opnieuw: build, typecheck, lint, tests, scans
  (inventaris, AI-tells, web). Vergelijk met fase 1 en 2: niets mag slechter zijn.
- Lees je eigen diff in zijn geheel (`git diff <start>..HEAD`) als een reviewer
  die het project niet kent. Draai `code-review` op high als die er is.
- Kijk de dekkingslijst na: staat er nog iets op "nog te bekijken"? Dan is de
  audit niet af.

### Fase 7: rapport en de lijst van spoor 2

Schrijf het rapport volgens [rapport-sjabloon.md](rapport-sjabloon.md). Bewaar
het buiten de repo als die publiek is (beveiligingsbevindingen horen niet in een
publieke repo), anders waar het project zulke documenten bewaart. Bezorg het
bestand aan de gebruiker (SendUserFile als die er is).

Geef in het gesprek een korte samenvatting en dan **de lijst van spoor 2**:

- wat je nakeek en wat niet (met reden), en wat je in spoor 1 uitvoerde, met de
  commit(s);
- de voorstellen, genummerd en gegroepeerd (kritiek eerst, dan groot, inhoud,
  smaak), elk met: wat, waarom (bewijs), wat je precies zou doen, hoeveel werk,
  risico, en je aanbeveling (doen, niet doen, later);
- wat de gebruiker zelf moet doen (een geheim intrekken, testen op een echt
  toestel, inhoud aanleveren);
- sluit af met één vraag: welke voorstellen je moet uitvoeren. De gebruiker kan
  antwoorden met nummers ("1, 3, 5 tot 8", "alles behalve 4", "alles wat je
  aanbeveelt"). Bij hoogstens vier grote beslissingen mag je AskUserQuestion
  gebruiken (multiSelect), anders de genummerde lijst.

Stop daarna en wacht op het antwoord. Voer niets uit spoor 2 uit zonder akkoord.

### Fase 8: na akkoord uitvoeren

- Voer de gekozen voorstellen uit, in de volgorde van ernst, met dezelfde
  discipline als fase 5: per voorstel of groep meten, screenshots voor en na,
  een eigen commit.
- Een voorstel dat tijdens het uitvoeren anders uitdraait dan beschreven (meer
  werk, een nieuw risico, een keuze die je niet voorzag), leg je opnieuw voor in
  plaats van zelf te beslissen.
- Daarna fase 6 opnieuw, en een kort verslag: wat is uitgevoerd, met commits, en
  wat blijft open.

Heb je geheugentools, werk dan één notitie per project bij met de datum van de
audit, wat open blijft en wat de gebruiker afwees, zodat de volgende audit daarop
verder bouwt en niets opnieuw voorstelt.
