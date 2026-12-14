# Checklists voor de audit

Werk elke dimensie af die bij het project past. Een vraag die je niet kunt
beantwoorden zonder te meten, meet je. Een punt dat niet van toepassing is, sla je
over met één regel reden in het werkbestand.

Inhoud:
- Per soort project: wat je draait
- A. Kapot
- B. Code
- C. Backend, data en API
- D. Veiligheid en privacy
- E. Layout en visueel
- F. Interactie en toestanden
- G. Toegankelijkheid
- H. Prestaties
- I. Inhoud en taal
- J. Vindbaarheid, delen en metadata
- K. Browsers, toestellen en omgevingen
- L. Robuustheid en randgevallen
- M. Afhankelijkheden en gereedschap
- N. Documentatie en afspraken
- O. Afgeleide bestanden en publicatie
- Q. AI-tells: tekst, ontwerp, code en proces
- P. Frisse blik: persona's en premortem (altijd als laatste)

---

## Per soort project: wat je draait

Draai gereedschap tijdelijk (`npx`, `pipx run`, `uvx`, een map in de scratchpad),
niet als nieuwe dependency van het project. Wat het project zelf al instelt
(eigen linterconfig, eigen testcommando) gaat voor.

| soort | draaien en nakijken |
|---|---|
| Statische site (html, css, js) | lokale server, `scan-web.js` met `--extern`, `npx html-validate` of de W3C-validator, `npx stylelint` met standaardconfig enkel als signaal, elke pagina met de hand doorlopen |
| Frontend met framework (React, Vue, Svelte, Astro, Next ...) | `npm ci`, lint, `tsc --noEmit`, tests, `npm run build` (waarschuwingen lezen), bundelgrootte, `npx knip` of `npx depcheck` voor ongebruikte bestanden en dependencies, daarna de build serveren en `scan-web.js` |
| Node-backend | lint, typecheck, tests, server starten, elk endpoint met geldige, ongeldige en ontbrekende invoer, `npm audit --omit=dev` |
| Python | `ruff check`, `ruff format --check`, `mypy` of `pyright` als er types zijn, `pytest -q`, `pip-audit`, `vulture` voor dode code (enkel als signaal) |
| Andere talen | de standaard van de taal: `cargo clippy` en `cargo test`, `go vet` en `go test ./...`, `dotnet build -warnaserror`, `./gradlew check`, `swift build`, `flutter analyze` |
| Mobiele of desktopapp | build, tests, starten in een emulator of simulator als die er is; anders melden wat enkel op een toestel kan |
| CLI of script | `--help`, normale invoer, lege invoer, foute invoer, ontbrekend bestand, geen rechten, twee keer na elkaar (idempotent?) |
| Database | schema en migraties lezen, migraties van nul op een lege database, indexen bij elke kolom waarop gezocht of gekoppeld wordt, beperkingen (not null, uniek, foreign keys) |
| Notebook of data-analyse | van boven naar onder opnieuw draaien in een schone kernel, vaste seeds, relatieve paden, ruwe data onaangeroerd, elke figuur en elk getal in de tekst tegen de uitvoer |
| Tekst, paper of thesis (md, docx, LaTeX) | spelling en grammatica, consistentie van termen, nummering van figuren en tabellen, kruisverwijzingen, elke bronvermelding in de lijst en omgekeerd, APA 7 (of de stijl die het project vraagt), links, metadata van het bestand |
| Spreadsheet | foutwaarden (`#REF!`, `#N/A`, `#DIV/0!`), formules met vaste getallen erin, bereiken die niet tot de laatste rij gaan, verborgen bladen of rijen, eenheden en notatie |
| Presentatie | overloop van tekst, uitlijning per dia, lettergroottes, contrast, nummering, notities, bronnen |
| Automatisering (CI, cron, hooks) | draait het nog, op de juiste branch, met vastgezette versies, faalt het luid bij fouten, geheimen via de geheimenopslag |

---

## A. Kapot

- Build, tests, typecheck en linter slagen zonder fouten; waarschuwingen gelezen.
- Geen fouten of waarschuwingen in de console, in elke taal, elk thema, elke
  breedte, en ook na elke interactie (menu, dialoog, taalwissel, formulier).
- Elke link en elk pad werkt: interne links, ankers (`#id` bestaat), bestanden,
  afbeeldingen, lettertypes, externe links (status en of de bestemming nog over
  hetzelfde gaat), `mailto:` en `tel:` in het juiste formaat.
- Elke knop, elk formulier en elke interactie doet wat het belooft. Klik letterlijk
  alles aan, op de pc en op de gsm.
- Elke route of pagina laadt rechtstreeks (vernieuwen, link delen, terugknop) en de
  404 werkt.
- Code die nooit bereikt wordt omdat een selector, sleutel, id of route niet meer
  bestaat (zoek elke `querySelector`, elke vertaalsleutel, elke event-naam op aan
  beide kanten).
- Afgeleide bestanden lopen gelijk met hun bron (zie O).

## B. Code

- **Lezen, bestand per bestand.** Begrijp je wat het doet en waarom? Klopt het
  commentaar nog met de code?
- Dode code: functies, css-regels, klassen, variabelen, bestanden, feature flags
  en vertaalsleutels die niemand meer gebruikt. Controleer elke kandidaat met
  een zoekopdracht over het hele project voor je verwijdert, ook in html,
  templates, tests en documentatie, en denk aan dynamisch opgebouwde namen.
- Duplicatie die uit elkaar kan groeien (twee kopieën van dezelfde waarde, kleur,
  breekpunt, functie). Enkel samenvoegen als het eenvoudiger wordt.
- Consistentie: naamgeving, bestandsstructuur, één manier om hetzelfde te doen,
  ontwerptokens of variabelen in plaats van losse waarden.
- Foutafhandeling: wat gebeurt er als een fetch, bestand, afbeelding, API of
  opslag faalt? Stille `catch {}` zonder reden?
- Asynchroon: race conditions, dubbele kliks, verouderde antwoorden die een nieuwer
  antwoord overschrijven, timers en luisteraars die blijven hangen (geheugenlek),
  `await` in een lus waar het parallel kan.
- Toestand: één bron van waarheid, opslag (localStorage, cookies) met een
  terugval als die niet beschikbaar is, versies van opgeslagen gegevens.
- Prestaties in de code: werk in scroll- of resize-handlers zonder
  `requestAnimationFrame` of throttle, metingen die layout forceren in een lus,
  `getBoundingClientRect` in een animatie, N+1-query's.
- Complexiteit: functies die te veel doen, diepe nesting, magische getallen zonder
  uitleg. Refactor enkel waar het een concreet risico wegneemt; de rest is een
  voorstel.
- Codekwaliteit volgens de taal: strikte gelijkheid, geen globale vervuiling,
  modules, types waar het project ze gebruikt.

## C. Backend, data en API

Enkel als het project een server, API, database of dataopslag heeft.

- Elk endpoint: validatie van invoer (type, lengte, bereik), juiste statuscodes,
  foutmeldingen die niets lekken (geen stacktrace, geen query), consistente vorm
  van antwoorden.
- Authenticatie en autorisatie op elk endpoint, niet enkel in de frontend; kan
  gebruiker A gegevens van B lezen of wijzigen door een id te veranderen?
- Database: migraties in volgorde en omkeerbaar, indexen, transacties waar meerdere
  schrijfacties samenhoren, geen query's in lussen, paginering bij lijsten.
- Configuratie via omgevingsvariabelen, met een voorbeeldbestand zonder echte
  waarden; geen verschil tussen lokaal en productie dat niemand kent.
- Time-outs en herhaalpogingen bij externe diensten; wat als die dienst traag of
  plat is?
- Logging: genoeg om een fout te vinden, geen wachtwoorden, tokens of
  persoonsgegevens in logs.
- Bestanden uploaden: type en grootte gecontroleerd, opslag buiten de webroot,
  geen uitvoerbare bestanden.
- Achtergrondtaken en cron: idempotent, wat bij een dubbele of mislukte run?
- Back-ups en herstel: bestaan ze, en is herstellen ooit getest? (melden, niet zelf
  uitvoeren op productie)

## D. Veiligheid en privacy

- Geheimen: niets in de code of de geschiedenis (inventaris met `--geschiedenis`).
  Een gevonden geheim is kritiek: melden, de eigenaar trekt het in.
- Persoonsgegevens in een publieke repo of op een publieke site: adressen,
  geboortedata, handtekeningen, telefoonnummers die niet bedoeld zijn, GPS in de
  EXIF van foto's, namen van derden zonder toestemming, metadata in PDF's en
  Office-bestanden (auteur, vorige versies, opmerkingen).
- Interne bestanden die mee gepubliceerd worden (werkafspraken, bronbestanden,
  `.env`, back-ups, `.git` op de server, broncodekaarten met commentaar).
- Injectie: `innerHTML` met gegevens van buiten, SQL met samengevoegde tekst,
  shellcommando's met invoer, `eval`, onveilige deserialisatie, padtraversal.
- XSS en verwante: links met `target="_blank"` (rel), `javascript:`-urls, iframes
  zonder sandbox, externe scripts zonder integrity.
- Headers waar het project ze kan zetten: Content-Security-Policy,
  Referrer-Policy, X-Content-Type-Options, HSTS, Permissions-Policy. Bij GitHub
  Pages en dergelijke gaat dat niet: dan volstaat een vermelding.
- Formulieren: CSRF-bescherming, rate limiting, captcha of honeypot tegen spam,
  bevestiging per mail die geen open relay is.
- Afhankelijkheden met bekende lekken (`npm audit`, `pip-audit`, `cargo audit`).
- Externe diensten: welke gegevens van bezoekers gaan naar derden (lettertypes,
  analytics, embeds, CDN)? Past dat bij wat de eigenaar wil en bij de GDPR
  (cookiebanner nodig of net niet)?

## E. Layout en visueel

Kijk naar echte screenshots, op elke breedte uit de scan en ook tussen de
breekpunten (sleep het venster of meet om de 40 px tussen 320 en 1920): de
lelijkste fouten zitten net naast een breekpunt.

- Geen horizontale overloop, geen tekst die afgekapt wordt of over iets anders
  loopt, geen elementen die elkaar raken.
- Uitlijning: gedeelde lijnen in kolommen, randen en basislijnen; dezelfde
  binnenruimte in vergelijkbare blokken.
- Ritme en witruimte volgen een schaal; meet afwijkingen, gok niet. Geen gaten
  of propjes die niet bedoeld zijn.
- Typografie: regellengte (ongeveer 45 tot 75 tekens), weduwen en wezen in koppen,
  koppen die op een lelijke plek breken, consistente groottes en gewichten,
  hoofdletters, koppeltekens en aanhalingstekens volgens de taal.
- Kleur: elk thema (licht en donker) apart, consistent gebruik van accenten,
  geen kleur die net naast een token ligt.
- Afbeeldingen: scherp op een 2x-scherm, niet uitgerekt of vervormd, uitsnede
  goed op elke breedte (een gezicht of onderwerp niet weggeknipt), vaste
  verhouding zodat er niets verspringt.
- Hoeken, schaduwen, randen en lijndiktes volgen één systeem.
- Iconen: zelfde stijl, maat en optische uitlijning met tekst.
- Zoom op 200 % en tekst alleen vergroot: blijft alles leesbaar en bruikbaar?
- Printweergave als mensen de pagina kunnen afdrukken; afdrukbare documenten
  (PDF's) apart nakijken.
- Lange inhoud: de langste vertaling, de langste naam, een titel van twee regels,
  een lege lijst. Breekt de layout?
- Consistentie tussen pagina's en tussen vergelijkbare onderdelen.

## F. Interactie en toestanden

- Elk interactief element heeft hover, focus (zichtbaar), actief, uitgeschakeld en
  waar nodig laden, succes en fout.
- Lege toestanden, foutmeldingen en laadtoestanden bestaan en zijn in de stem van
  het project geschreven.
- Formulieren: labels, verplichte velden, foutmelding bij het veld, invoer blijft
  staan na een fout, juiste `type` en `autocomplete`, het toetsenbord op de gsm
  past bij het veld.
- Dialogen en menu's: openen en sluiten met muis, toetsenbord (Escape) en aanraking;
  focus gaat erin en keert terug; de pagina erachter scrolt niet mee.
- Animaties: zinvol, kort, onderbreekbaar, geen schokken (meet met beeld-per-beeld
  screenshots), respecteren `prefers-reduced-motion`.
- Aanraking: veegbewegingen botsen niet met scrollen, geen hover-only
  functionaliteit, raakvlakken van minstens 24 px (44 px aanbevolen).
- Terugknop, vernieuwen en links delen geven de verwachte toestand.

## G. Toegankelijkheid

Norm: WCAG 2.2 AA. axe-core vangt ongeveer een derde; de rest is handwerk.

- Semantiek: landmarks (`header`, `nav`, `main`, `footer`), één `h1`, geen
  overgeslagen kopniveaus, lijsten als lijst, knoppen als `button`, links als `a`.
- Elk beeld heeft een passende alt (decoratief: `alt=""`), elk icoon zonder tekst
  een toegankelijke naam, en die naam bevat de zichtbare tekst.
- Contrast: tekst 4,5:1 (groot 3:1), iconen en randen van bedieningselementen 3:1,
  in elk thema en over foto's of verlopen (meet op de lichtste plek erachter).
- Toetsenbord: alles bereikbaar en bedienbaar met Tab, Enter, spatie, pijltjes en
  Escape; logische volgorde; zichtbare focus; geen val; een skiplink.
- Schermlezer: labels, `aria-expanded`, `aria-pressed`, `aria-current`, live
  regio's voor wijzigingen; geen `aria-hidden` op focusbare elementen; verborgen
  tekst die voorgelezen wordt maar niet zichtbaar is, klopt met wat je ziet.
- `lang` op de pagina en op stukken in een andere taal, ook na een taalwissel.
- Beweging: niets dat langer dan 5 s automatisch beweegt zonder pauze, tenzij het
  project daar bewust anders over besliste; geen flitsen boven 3 per seconde.
- Formulieren: labels, foutmeldingen die gekoppeld zijn, geen enkel kleur als
  signaal.
- Tijdslimieten, automatisch wisselende inhoud: te pauzeren of te stoppen.

## H. Prestaties

- Gewicht per pagina en bij het eerste bezoek: html, css, js, lettertypes,
  afbeeldingen. Wat laadt er dat niet in beeld komt?
- Afbeeldingen: modern formaat (webp, avif) waar het kan zonder de afspraken te
  breken, `srcset` of een kleinere versie op de gsm, `loading="lazy"` onder de
  vouw en niet op het grootste beeld bovenaan, `width` en `height` of
  `aspect-ratio`.
- Lettertypes: zelf gehost of niet, enkel de gebruikte gewichten en tekens,
  `font-display`, preload enkel wat bovenaan nodig is.
- Render-blokkerende css en scripts; `defer` of `async`; ongebruikte css en js.
- Caching: versies in bestandsnamen of queryparameters, verhoogd bij elke
  wijziging.
- Core Web Vitals benaderen: LCP (grootste beeld bovenaan), CLS (scan meet het),
  INP (zware handlers bij klikken en typen). Bij twijfel: Lighthouse via
  `npx lighthouse <url> --chrome-flags="--headless --no-sandbox"` met het pad
  naar de Chromium van de omgeving.
- Animaties enkel op `transform` en `opacity`; `will-change` niet overal.
- Backend: trage query's, ontbrekende indexen, grote antwoorden zonder paginering,
  geen compressie of caching.

## I. Inhoud en taal

- Spelling, grammatica en interpunctie in elke taal, met de normen van die taal.
- De schrijfstijl van het project (stijlgids, eerdere teksten) overal gevolgd; nieuwe
  tekst die je schrijft volgt hem ook.
- Vertalingen volledig: elke sleutel in elke taal, geen tekst die in de verkeerde
  taal blijft staan, ook in alt-teksten, labels, titels, meldingen, PDF's.
- Feiten consistent tussen alle plekken waar ze staan (site, cv, PDF, README,
  metadata): data, cijfers, titels, namen, functies. Tegenstrijdigheid is een
  bevinding; welke versie juist is, vraag je aan de eigenaar.
- Verouderd: datums, "nu", "binnenkort", leeftijden, "laatst bijgewerkt",
  copyrightjaar, beschikbaarheid.
- Placeholder- of testtekst, lorem ipsum, "TODO" in zichtbare tekst.
- Notatie: getallen, datums, valuta, eenheden en scheidingstekens volgens de taal;
  consistent in het hele project.
- Bronvermeldingen en licenties van foto's, iconen, lettertypes en citaten.

## J. Vindbaarheid, delen en metadata

Enkel waar het past bij wat de eigenaar wil (een bewuste `noindex` blijft).

- `title` en meta description per pagina, uniek en in de juiste taal.
- Open Graph en Twitter-kaart: titel, beschrijving, afbeelding van 1200 bij 630 die
  klopt met de huidige stijl en inhoud.
- Favicon in elke maat, app-manifest, themakleur.
- `robots.txt`, sitemap, canonical, `hreflang` bij meerdere talen.
- Gestructureerde gegevens (schema.org) waar zinvol.
- Adressen: oude adressen sturen door, geen dubbele inhoud op twee adressen.

## K. Browsers, toestellen en omgevingen

- Chromium, WebKit (Safari en elke browser op iOS) en Firefox. In de cloud is
  doorgaans enkel Chromium beschikbaar: emuleer dan de gsm-profielen en noem in
  het rapport wat op een echte iPhone nagekeken moet worden.
- Bekende valkuilen van WebKit: `100vh` en de adresbalk, `backdrop-filter` in een
  view transition, percentagehoogtes in rasterrijen, `position: sticky` in
  overflow, datumvelden, autoplay.
- Gsm (360 tot 430 px), tablet staand en liggend, laptop, groot scherm (1920 en
  breder).
- Licht en donker, `prefers-reduced-motion`, `prefers-contrast`, geforceerde kleuren
  (Windows-hoogcontrast) als signaal.
- Zonder JavaScript: is de kern nog te lezen? Trage verbinding (throttling): zie je
  lege vakken of verspringing?
- Bij software: elk ondersteund besturingssysteem, regeleinden, padscheidingstekens,
  hoofdlettergevoeligheid van bestandsnamen (werkt lokaal op Windows, faalt op de
  server).

## L. Robuustheid en randgevallen

- Afbeelding, lettertype, script of API die niet laadt: wat ziet de gebruiker?
- Opslag uitgeschakeld (privévenster), cookies geweigerd, adblocker.
- Lege, heel lange, speciale (emoji, accenten, rechts-naar-links) en kwaadwillige
  invoer.
- Twee keer snel klikken, dubbel verzenden, venster verkleinen tijdens een
  animatie, taal of thema wisselen terwijl iets open staat, tab wisselen en
  terugkomen.
- Tijd: tijdzones, zomeruur, jaarwissel, schrikkeljaar, datums die "nu" berekenen.
- Diepe links naar elke toestand; vernieuwen in het midden van een flow.

## M. Afhankelijkheden en gereedschap

- Verouderde of verlaten pakketten, bekende lekken, licenties die niet passen.
- Ongebruikte en ontbrekende (gebruikt maar niet gedeclareerd) dependencies.
- Lockbestand aanwezig en in sync; versies vastgezet waar het telt (CI, Docker).
- Versie van de runtime vastgelegd (`.nvmrc`, `engines`, `.python-version`).
- Scripts in de repo (bouwen, genereren, publiceren) draaien nog zoals de
  documentatie zegt. Probeer ze.
- Updates zelf uitvoeren enkel als ze klein zijn (patch of minor) en de tests
  slagen; een major update is een voorstel.

## N. Documentatie en afspraken

- README: klopt elke instructie nog? Probeer de stappen echt.
- `CLAUDE.md` en andere afspraken tegenover de code: elke regel die een bestand,
  klasse, functie, sleutel, kleur of waarde noemt, controleer je in de code.
  Verouderde regels zijn een bevinding (bijwerken mag, de afspraak zelf blijft).
- Regels die het project zichzelf oplegt (cacheversies ophogen, PDF's mee bijwerken,
  vertalingen in beide talen, stappenlijsten): kijk na of de laatste commits ze
  volgden, en of de huidige staat ermee klopt.
- Codecommentaar dat niet meer klopt; uitleg die ontbreekt bij een niet-voor-de-
  hand-liggende keuze.
- Openstaande punten, TODO's en beloftes: nog actueel? Opgelost maar niet
  afgevinkt?
- Licentie en naamsvermelding voor alles van derden.

## O. Afgeleide bestanden en publicatie

- Elk gegenereerd bestand (PDF, afbeelding, build, minified bestand, sitemap,
  vertaalbestand) tegenover zijn bron: zelfde inhoud, zelfde stijl, opnieuw
  gegenereerd na de laatste wijziging van de bron? Genereer opnieuw en vergelijk.
- Wat live staat tegenover `main` (of de publicatiebranch): staat de laatste commit
  online? Haal de live versie op als het netwerk dat toelaat en vergelijk.
- Wat de build of de host mee publiceert en wat niet (uitsluitingen, `.gitignore`,
  `exclude`): niets intern op de site, niets nodigs eruit.
- CI en deploy: laatste runs groen? Waarschuwingen in de bouwlog?
- Branches en tags: verweesde branches, open pull requests die vergeten zijn
  (melden, niet opruimen).

## Q. AI-tells: tekst, ontwerp, code en proces

Sporen die verraden dat een project door AI gemaakt of geschreven is. Begin met
`ai-tells.py` (fase 2) en lees daarna zelf: de beste tells vindt geen regex. Eén
tell is toeval; een patroon of een combinatie is het probleem. Wat de stijlgids
of de afspraken van het project uitdrukkelijk zo willen, blijft (grondregel 1).

Spoor 1 (meteen): tells in tekst die niet van de eigenaar komt (codecommentaar,
README, foutmeldingen, alt-teksten die je zelf schreef), generatorresten,
placeholders, chatresten. Spoor 2 (voorleggen, met een concrete herschrijving):
tells in teksten van de eigenaar, in het ontwerp en in de structuur van het
project.

### Tekst

- **Tekens**: em-dashes (`—`, `&mdash;`) en gedachtestreepjes met spaties als
  zinsbouw; emoji als opsommingsteken of in koppen; pijlen (`→`) in lopende
  tekst; overal vetgedrukte woorden midden in zinnen.
- **Woorden** (Engels): delve, tapestry, testament, seamless, leverage, robust,
  elevate, unlock, unleash, empower, streamline, realm, landscape, journey,
  harness, foster, holistic, pivotal, crucial, vibrant, meticulous, intricate,
  comprehensive, transformative, showcase, cutting-edge, game-changer,
  world-class, effortless, stunning, curated, crafted, passionate about.
- **Woorden** (Nederlands): naadloos, cruciaal, essentieel, van cruciaal belang,
  ontdek, ontgrendel, duik in, naar een hoger niveau, kortom, bovendien (in
  reeksen), gepassioneerd, passie voor, resultaatgericht, innovatief, holistisch,
  synergie, baanbrekend, moeiteloos, uniek, impactvol, op maat, waardevolle
  inzichten, een reis (als beeld), het landschap van, speelt een cruciale rol.
- **Wendingen**: "in de huidige snelle/digitale wereld", "het is belangrijk om",
  "of je nu ... of ...", "niet alleen ... maar ook", "niet X, maar Y", "meer dan
  alleen", "van X tot Y", "laten we", "in een notendop", "tot slot", "the best
  part?", "here's the thing", "look no further", "whether you're".
- **Ritme en bouw**: alles in drieën (drie bijvoeglijke naamwoorden, drie
  voorbeelden, drie kaarten); alinea's van gelijke lengte; elke alinea sluit met
  een samenvattende of verheffende zin; retorische vragen als overgang; een
  aforisme of slagzin als slot; antithesen ("Geen X. Wel Y."); koppen als "X: Y";
  elke opsomming opent met een vetgedrukte aanloop; Title Case in Engelse koppen;
  een samenvatting die herhaalt wat er net stond.
- **Inhoud**: vage claims zonder bewijs ("innovatieve oplossingen", "hoogwaardige
  kwaliteit"), superlatieven, overal "passie"; cijfers met een plus die nergens
  onderbouwd zijn ("10K+ gebruikers"); verzonnen getuigenissen, klantlogo's of
  statistieken; teksten die over alles gaan en dus over niets; geen enkele
  concrete naam, datum, plaats of anekdote; overal dezelfde toon, ook waar het
  persoonlijk zou moeten zijn.
- **Vertalingen**: letterlijk vertaalde Engelse wendingen in het Nederlands
  ("maak een verschil", "op het einde van de dag", "dat gezegd zijnde"),
  Engelse hoofdletters en aanhalingstekens in Nederlandse tekst.
- **Microcopy**: "Oeps! Er ging iets mis", "Get started", "Learn more",
  "Aan de slag", "Ontdek meer" als enige knoptekst; uitroeptekens in meldingen.

### Ontwerp

- Het standaardsjabloon van een landingspagina: gecentreerde hero met een grote
  slagzin en twee knoppen, drie kaarten met een icoon, een raster met
  getuigenissen, een cijferbalk, een CTA-blok, een footer in vier kolommen.
- Het standaardpalet: indigo en violet (`#6366f1`, `#8b5cf6`, `#a855f7`), een
  verloop van paars naar blauw of roze, verloop in de koptekst, neon op zwart.
- Standaardletters zonder keuze: Inter, Poppins, Geist of de systeemletter overal,
  zonder een tweede letter met karakter.
- Overal glas (`backdrop-filter`), overal grote ronde hoeken met zachte schaduw
  (`rounded-2xl shadow-lg`), bento-rasters, vage gekleurde vlekken (blobs) en
  glitter of sparkles op de achtergrond.
- Iconen uit één standaardset (Lucide, Heroicons) in een gekleurd rondje boven
  elke kaart; emoji als iconen.
- Componenten van shadcn/ui of een UI-kit zonder aanpassing (de standaardgrijzen,
  de standaardradius, de standaardanimaties).
- Beelden: stockfoto's, AI-beelden met de typische fouten (handen, onleesbare
  tekst, te gladde huid, alles in hetzelfde gouden licht), avatars van
  placeholderdiensten, dezelfde illustratiestijl als duizend andere sites.
- Animaties die alles bij het scrollen laten invaden of opschuiven, zonder reden.
- Elke sectie even hoog en even opgebouwd; geen enkel element dat enkel bij dit
  project hoort.

Ontwerp-tells zijn bijna altijd spoor 2. Stel per tell een alternatief voor dat
uit het project zelf komt (zijn eigen beelden, kleuren uit zijn eigen materiaal,
zijn eigen woorden), niet een ander cliché.

### Code

- Commentaar dat de code naverteld ("// Loop through the items", "# Initialize
  the variables") of de lezer aanspreekt ("Note:", "Here we ..."); docstrings op
  elke triviale functie; commentaar in een andere taal dan de rest van het project.
- Chatresten: "Here's the updated code", "I've added", "Let me know if", "As an AI",
  "// ... rest of the code", "// existing code here".
- Placeholders: `YOUR_API_KEY`, `example.com`, John Doe, Acme, lorem ipsum,
  `TODO: implement`, lege functies die "later" komen.
- Generatorresten: `lovable-tagger`, `data-lov-id`, `gptengineer`, `.bolt/`,
  "Welcome to your Lovable project", "Generated by v0", ongebruikte
  standaardcomponenten (`components/ui/*` die niemand importeert), het
  standaard-README van een sjabloon.
- Overdreven verdedigend: `try/catch` rond alles met `console.error` en verder
  niets, controles op dingen die niet kunnen gebeuren, opties en parameters die
  nergens gebruikt worden, abstracties voor één geval.
- Inconsistentie die op losse prompts wijst: drie manieren om hetzelfde te doen,
  naamgeving die per bestand verandert, dubbele hulpfuncties, `utils.js` en
  `helpers.js` naast elkaar.
- Achtergebleven `console.log`, debugcode, uitgecommentarieerde blokken.

### Proces en metadata

- Commitberichten als "Update index.html", "Fix bug", "Initial commit" voor een
  heel project, of net overdreven lange berichten met opsommingen en emoji.
- README met emoji in elke kop, badges zonder betekenis, secties "✨ Features" en
  "🚀 Getting Started" die het standaardsjabloon volgen.
- `<meta name="generator">`, "Made with ..."-badges, verwijzingen naar de bouwer
  in de footer of de bron.
- Metadata in documenten: auteur "ChatGPT" of de naam van een tool, sporen van
  het sjabloon in PDF- of Office-eigenschappen.

---

## P. Frisse blik: persona's en premortem

Dit vangt wat in geen lijst staat. Doe het na de rest, met de screenshots en het
project in de hand, en doorloop het project telkens van begin tot eind als:

1. **Eerste bezoeker** die 10 seconden geeft: snapt die waar het over gaat en wat
   de volgende stap is?
2. **De doelgroep van het project** (een recruiter, een klant, een docent, een
   collega-ontwikkelaar), op een gsm, onderweg, met slechte verbinding: vindt die
   wat hij zoekt in drie tikken?
3. **Iemand met enkel een toetsenbord**, en **iemand met een schermlezer**.
4. **Iemand met een oude of trage telefoon** en minder beweging aan.
5. **De onderhouder over een jaar**, die het project niet meer kent: snapt die hoe
   het in elkaar zit, hoe je het bouwt, waarom iets zo is?
6. **Een kritische vakgenoot** (ontwerper, ontwikkelaar, redacteur): wat zou die
   als eerste aanwijzen als slordig, inconsistent of ouderwets?
7. **Een kwaadwillige**: wat kan die stuk maken, lezen of misbruiken?

**Premortem.** Stel dat het project over zes maanden een probleem heeft. Wat is het
meest waarschijnlijke? Een afhankelijkheid die verdwijnt, een domein dat verloopt,
een API die verandert, een regel die niemand meer volgt, een bestand dat uit sync
raakt, een browser-update. Benoem de drie grootste risico's met wat ze zou
voorkomen.

**Wat ontbreekt?** Geen fout, maar iets wat een volwassen versie van dit soort
project doorgaans heeft (een 404, een lege toestand, tests voor de kern, een
back-up, een changelog, een contactmogelijkheid). Enkel als voorstel.
