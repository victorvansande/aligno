# Sjabloon voor het auditrapport

Bestandsnaam: `audit-<project>-<JJJJ-MM-DD>.md`. Schrijf in de taal van de
gebruiker en in de stijl die het project vraagt. Geen opvulling: elke zin draagt
informatie. Laat een sectie weg als ze leeg is, en zeg dat in één regel.

---

# Audit van <project>, <datum>

## Samenvatting

Drie tot vijf zinnen: in welke staat het project was, wat de grootste problemen
waren, wat er nu verbeterd is en welke beslissing het dringendst is.

| ernst | gevonden | uitgevoerd (spoor 1) | voorgelegd (spoor 2) |
|---|---:|---:|---:|
| kritiek | | | |
| hoog | | | |
| middel | | | |
| laag | | | |
| polish | | | |

## Wat nagekeken is

- Soort project, stack, versie (commit) bij de start.
- Dimensies uit checklists.md: per dimensie nagekeken, niet van toepassing (reden)
  of niet nagekeken (reden).
- Gereedschap dat gedraaid heeft, met de uitkomst (build, tests, scan, axe,
  linter, audit van dependencies).
- Schermbreedtes, thema's, talen, browsers en toestellen.
- Wat **niet** kon en waarom (geen WebKit, geen netwerk naar een host, geen
  toegang tot productie, geen echt toestel).

## Voorstellen om uit te voeren (spoor 2)

Genummerd over de groepen heen, zodat de gebruiker kan antwoorden met "1, 3, 5
tot 8" of "alles wat je aanbeveelt". Groepen in deze volgorde: kritiek, groot,
inhoud en stem, ontwerp en smaak. Wees niet terughoudend: is een groot ingrijpen
nodig, stel het voor.

### Kritiek

1. **<titel>** (ernst, dimensie). <bevinding met bewijs>.
   Wat ik zou doen: <bestanden, aanpak>. Werk: <klein, middel, groot>. Risico: <...>.
   Aanbeveling: doen / niet doen / later, omdat <...>.

### Groot

### Inhoud en stem

### Ontwerp en smaak

Afsluiten met de vraag: welke nummers moet ik uitvoeren?

## AI-tells

Hoe sterk het project als AI-werk leest (geen, enkele losse tells, duidelijk
patroon), met de drie sterkste aanwijzingen en de dichtheid uit `ai-tells.py`.
Wat in spoor 1 al weg is, en welke nummers hierboven erover gaan.

## Wat je zelf moet doen

Wat enkel de eigenaar kan: een geheim intrekken, nakijken op een echt toestel,
een account of domein verlengen, inhoud aanleveren.

## Uitgevoerd (spoor 1)

Per dimensie, met commit. Kort: wat was er mis, wat is er nu, hoe nagekeken.

- `<commit>` <dimensie>: <wat> (bewijs: <meting of screenshot voor en na>)

## Open bevindingen zonder beslissing

Wat bewust niet opgelost is omdat het klein is, buiten de opdracht valt of op
iets anders wacht. Met ernst en plaats.

## Vals alarm

Signalen van de scans die na controle geen probleem bleken, met de reden. Zo
hoeft de volgende audit ze niet opnieuw uit te zoeken.

## Risico's (premortem)

De drie grootste risico's voor de komende maanden en wat ze voorkomt.

## Voor de volgende audit

Wat de volgende keer extra aandacht vraagt, en welke metingen als referentie
dienen (gewicht per pagina, aantal meldingen van axe, testduur).
