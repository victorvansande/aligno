#!/usr/bin/env python3
"""ai-tells.py: zoekt de typische sporen van door AI gemaakte tekst, code en
ontwerp in een project. Slaat .claude/, CLAUDE.md en AGENTS.md over: dat zijn
instructies voor Claude, geen product. Een stijlgids die de verboden patronen
zelf citeert, sluit je uit met --sluit-uit.

Enkel de standaardbibliotheek.

Gebruik:
    python3 ai-tells.py [projectmap] [--uit rapport.md] [--sluit-uit map,map]

Wat het doorzoekt:
  - zichtbare tekst (html zonder tags, scripts en stijlen; markdown; txt; de
    tekst in vertaalbestanden en templates): woorden, wendingen en tekens die
    taalmodellen overmatig gebruiken, in het Nederlands en het Engels, met een
    dichtheid per 1000 woorden
  - opmaak van tekst: em-dashes, emoji als opsommingsteken of in koppen,
    vetgedrukte aanloop in elke opsomming, Title Case in Engelse koppen
  - code: commentaar dat de code naverteld, achtergebleven placeholders,
    resten van generatoren (Lovable, v0, Bolt, GPT Engineer), console.log
  - ontwerp in css en klassen: het standaardpalet indigo-violet, verloop in
    koptekst, de standaardletters, overal glas en grote ronde hoeken

Alles is een signaal, geen bewijs: één "cruciaal" is geen probleem, een
dichtheid of een combinatie van tells wel. Bewuste keuzes die in de afspraken
van het project staan, gaan voor.
"""
import os
import re
import subprocess
import sys
from collections import defaultdict

NEGEER = {'.git', 'node_modules', '.venv', 'venv', 'dist', 'build', '.next', 'out', 'target',
          'coverage', '__pycache__', 'vendor', '.cache'}
TEKST = {'.html', '.htm', '.md', '.mdx', '.txt', '.vue', '.svelte', '.astro', '.jsx', '.tsx',
         '.liquid', '.njk', '.hbs', '.ejs', '.php', '.erb', '.tex', '.json', '.yml', '.yaml', '.js',
         '.ts', '.mjs', '.py', '.css', '.scss', '.sass', '.less', '.rb', '.go', '.rs', '.java',
         '.kt', '.swift', '.cs', '.sh', '.ps1'}
CODE = {'.js', '.mjs', '.cjs', '.ts', '.jsx', '.tsx', '.py', '.rb', '.go', '.rs', '.java', '.kt',
        '.swift', '.cs', '.php', '.vue', '.svelte', '.sh', '.ps1', '.css', '.scss'}

# (label, patroon). Hoofdletterongevoelig, op woordgrenzen waar nodig.
WOORDEN_EN = [
    ('delve', r'\bdelv(?:e|es|ing)\b'), ('tapestry', r'\btapestry\b'), ('testament to', r'\btestament to\b'),
    ('seamless', r'\bseamless(?:ly)?\b'), ('leverage', r'\bleverag(?:e|es|ing)\b'), ('robust', r'\brobust\b'),
    ('cutting-edge', r'\bcutting[- ]edge\b'), ('game-changer', r'\bgame[- ]chang(?:er|ing)\b'),
    ('elevate', r'\belevat(?:e|es|ing)\b'), ('unlock', r'\bunlock(?:s|ing)?\b'), ('unleash', r'\bunleash'),
    ('empower', r'\bempower'), ('streamline', r'\bstreamlin'), ('navigate the', r'\bnavigat(?:e|ing) the\b'),
    ('realm', r'\brealm\b'), ('landscape', r'\blandscape\b'), ('in today\'s ... world', r"\bin today'?s\b"),
    ('it\'s important to note', r"\bit'?s (?:important|worth|crucial) (?:to note|noting|to remember)\b"),
    ('whether you\'re', r"\bwhether you'?re\b"), ('not just ... but', r'\bnot (?:just|only|merely)\b[^.]{1,60}\bbut\b'),
    ('more than just', r'\bmore than just\b'), ('look no further', r'\blook no further\b'),
    ('dive into', r'\b(?:dive|diving) (?:into|deep)\b'), ('embark', r'\bembark'), ('journey', r'\bjourney\b'),
    ('harness', r'\bharness'), ('foster', r'\bfoster(?:s|ing)?\b'), ('holistic', r'\bholistic\b'),
    ('synergy', r'\bsynerg'), ('pivotal', r'\bpivotal\b'), ('crucial', r'\bcrucial\b'), ('vibrant', r'\bvibrant\b'),
    ('bustling', r'\bbustling\b'), ('meticulous', r'\bmeticulous'), ('intricate', r'\bintricat'),
    ('comprehensive', r'\bcomprehensive\b'), ('transformative', r'\btransformative\b'), ('boasts', r'\bboasts?\b'),
    ('nestled', r'\bnestled\b'), ('in conclusion', r'\bin conclusion\b'), ('moreover', r'\bmoreover\b'),
    ('furthermore', r'\bfurthermore\b'), ('additionally', r'\badditionally\b'), ('crafted', r'\b(?:hand)?crafted\b'),
    ('curated', r'\bcurated\b'), ('passionate about', r'\bpassionate about\b'), ('results-driven', r'\bresults[- ]driven\b'),
    ('innovative', r'\binnovative\b'), ('next-level', r'\bnext[- ]level\b'), ('world-class', r'\bworld[- ]class\b'),
    ('state-of-the-art', r'\bstate[- ]of[- ]the[- ]art\b'), ('supercharge', r'\bsupercharg'), ('effortless', r'\beffortless'),
    ('stunning', r'\bstunning\b'), ('ever-evolving', r'\bever[- ](?:evolving|changing)\b'), ('dynamic', r'\bdynamic\b'),
    ('showcase', r'\bshowcas(?:e|es|ing)\b'), ('at the intersection of', r'\bat the intersection of\b'),
    ('I hope this helps', r'\bhope this helps\b'), ('as an AI', r'\bas an ai\b'), ('certainly!', r'\bcertainly!'),
    ('let\'s', r"\blet'?s (?:dive|explore|get started|break)"), ('here\'s the thing', r"\bhere'?s (?:the thing|why|how)\b"),
    ('the best part?', r'\bthe best part\?'), ('elevate your', r'\belevate your\b'), ('in the world of', r'\bin the (?:world|realm) of\b'),
]
WOORDEN_NL = [
    ('naadloos', r'\bnaadlo(?:os|ze)\b'), ('cruciaal', r'\bcruciale?\b'), ('essentieel', r'\bessenti[eë]le?\b'),
    ('van cruciaal belang', r'\bvan (?:cruciaal|groot|essentieel) belang\b'),
    ('in de huidige ... wereld', r'\bin de (?:huidige|snel veranderende|digitale|moderne) (?:\w+ )?wereld\b'),
    ('het is belangrijk om', r'\bhet is (?:belangrijk|essentieel|cruciaal) (?:om|te|dat)\b'),
    ('duiken in', r'\b(?:duik|duiken|duikt) (?:in|dieper)\b'), ('ontdek', r'\bontdek\b'), ('ontgrendel', r'\bontgrendel'),
    ('naar een hoger niveau', r'\bnaar een (?:hoger|volgend) niveau\b'), ('kortom', r'\bkortom\b'),
    ('bovendien', r'\bbovendien\b'), ('niet alleen ... maar ook', r'\bniet (?:alleen|enkel|zomaar)\b[^.]{1,60}\bmaar (?:ook|vooral)\b'),
    ('niet X, maar Y', r'\bniet\b[^.,]{1,40}, maar\b'), ('of je nu', r'\bof je nu\b'), ('gepassioneerd', r'\bgepassioneerd'),
    ('passie voor', r'\bpassie voor\b'), ('resultaatgericht', r'\bresultaatgericht'), ('innovatief', r'\binnovatie(?:f|ve)\b'),
    ('holistisch', r'\bholistisch'), ('synergie', r'\bsynergie'), ('baanbrekend', r'\bbaanbrekend'),
    ('revolutionair', r'\brevolutionair'), ('robuust', r'\brobuuste?\b'), ('moeiteloos', r'\bmoeiteloo'),
    ('een wereld van verschil', r'\been wereld van verschil\b'), ('in een notendop', r'\bin een notendop\b'),
    ('laten we', r'\blaten we\b'), ('reis (metafoor)', r'\b(?:mijn|onze|deze|een) reis\b'), ('het landschap van', r'\bhet \w*landschap\b'),
    ('speelt een ... rol', r'\bspeelt een (?:cruciale|sleutel|belangrijke|centrale) rol\b'), ('sleutelrol', r'\bsleutelrol\b'),
    ('meer dan alleen', r'\bmeer dan (?:alleen|enkel|zomaar)\b'), ('van X tot Y', r'\bvan\b [^.,]{2,30} \btot\b [^.,]{2,30}'),
    ('dynamisch', r'\bdynamische?\b'), ('uniek', r'\bunieke?\b'), ('impactvol', r'\bimpactvol'),
    ('op maat gemaakt', r'\bop maat (?:gemaakt|gesneden)\b'), ('waardevolle inzichten', r'\bwaardevolle? inzicht'),
    ('tot slot', r'\btot slot\b'), ('daarnaast', r'\bdaarnaast\b'), ('in het kader van', r'\bin het kader van\b'),
    ('een greep uit', r'\been greep uit\b'), ('stap voor stap', r'\bstap voor stap\b'), ('dé', r'\bdé\b'),
]
TEKENS = [
    ('em-dash', r'—|&mdash;|&#8212;'),
    # niet tussen getallen of in een periode ("2023 – 2025", "mei 2026 – heden")
    ('gedachtestreepje met spaties (en-dash)', r'(?<![\d]) (?:–|&ndash;) (?![\d]|heden|nu\b|present|today|now\b)'),
    ('cijfers met plus (10K+, 500+)', r'\b\d+(?:[.,]\d+)?\s?[KkM]?\+(?=[\s<.,)]|$)'),
    ('emoji', r'[\U0001F300-\U0001FAFF✨✅❌⚡⭐✔☀-⛿]'),
    ('pijl in lopende tekst', r'\w → \w'),
]
CODE_TELLS = [
    ('commentaar dat de code naverteld', r'(?://|#)\s*(?:Helper function|This function|Function to|Initialize the|Define the|Create a new|Loop through|Check if|Return the|Import (?:the|necessary)|Set up the|Handle the|Add event listener)\b'),
    ('placeholder', r'(?i)\b(?:your[_ -](?:api[_ -]key|code|name|email)|lorem ipsum|john doe|jane doe|acme (?:corp|inc)|example\.com|placeholder text|todo: implement|implement (?:this|later)|rest of (?:the )?code|existing code here|\.\.\. ?(?:rest|more) )'),
    ('generatorresten (Lovable, v0, Bolt, GPT Engineer)', r'(?i)lovable-tagger|data-lov-id|gptengineer|gpt-engineer|welcome to your (?:lovable|v0|bolt) project|generated by (?:v0|lovable|bolt|chatgpt|claude|copilot)|made with (?:lovable|v0|bolt)|\.bolt/|bolt\.new|v0\.dev'),
    ('chatresten in code of tekst', r"(?i)\b(?:as an ai|certainly! here|here'?s (?:the|an?) (?:updated|complete|improved)|i'?ve (?:updated|added|created) the|let me know if you)\b"),
    ('console.log', r'\bconsole\.log\('),
]
DESIGN_TELLS = [
    ('Tailwind-indigo/violet (#6366f1, #8b5cf6, #a855f7, #7c3aed, #4f46e5)', r'(?i)#(?:6366f1|8b5cf6|a855f7|7c3aed|4f46e5|818cf8|c084fc)\b'),
    ('verloop paars-blauw-roze in klassen', r'\b(?:from|via|to)-(?:purple|violet|indigo|fuchsia|pink)-\d{3}\b'),
    ('verloop in koptekst (background-clip: text)', r'(?:-webkit-)?background-clip:\s*text|\bbg-clip-text\b'),
    ('standaardletter (Inter, Poppins, Geist, Plus Jakarta)', r"(?i)font-family:[^;]*\b(?:inter|poppins|geist|plus jakarta)\b|family=(?:Inter|Poppins|Geist|Plus\+Jakarta)"),
    ('glas (backdrop-filter / backdrop-blur)', r'backdrop-filter:\s*blur|\bbackdrop-blur'),
    ('grote ronde hoeken met schaduw (rounded-2xl/3xl shadow)', r'\brounded-(?:2xl|3xl)\b[^"\']*\bshadow-(?:lg|xl|2xl)\b'),
    ('standaard-CTA (Get started, Learn more)', r'(?i)>\s*(?:get started|learn more|start (?:your )?(?:free )?trial|aan de slag|meer weten|ontdek meer)\s*<'),
]


def bestanden(root, uitsluiten):
    out = subprocess.run(['git', 'ls-files', '-co', '--exclude-standard'], cwd=root, capture_output=True, text=True).stdout
    lijst = [l for l in out.splitlines() if l] if out.strip() else None
    if lijst is None:
        lijst = []
        for d, mappen, fs in os.walk(root):
            mappen[:] = [m for m in mappen if m not in NEGEER]
            lijst += [os.path.relpath(os.path.join(d, f), root).replace(os.sep, '/') for f in fs]
    return [f for f in sorted(lijst)
            if os.path.splitext(f)[1].lower() in TEKST and os.path.isfile(os.path.join(root, f))
            and not any(f == u or f.startswith(u.rstrip('/') + '/') for u in uitsluiten)
            and not f.startswith('.claude/') and os.path.basename(f) not in ('CLAUDE.md', 'AGENTS.md')]


def zichtbare_tekst(pad, t):
    ext = os.path.splitext(pad)[1].lower()
    if ext in ('.html', '.htm', '.vue', '.svelte', '.astro', '.liquid', '.njk', '.hbs', '.ejs', '.php', '.erb'):
        t = re.sub(r'(?is)<(script|style|svg|head)\b.*?</\1>', ' ', t)
        t = re.sub(r'(?s)<!--.*?-->', ' ', t)
        t = re.sub(r'<[^>]+>', ' ', t)
        return t
    if ext in ('.md', '.mdx', '.txt', '.tex'):
        return re.sub(r'(?s)```.*?```', ' ', t)
    if ext in ('.js', '.ts', '.mjs', '.json', '.yml', '.yaml', '.jsx', '.tsx'):
        # tekst in strings van minstens vier woorden (vertalingen, labels)
        stukken = re.findall(r'`([^`]{20,})`|"([^"\n]{20,})"|\'([^\'\n]{20,})\'', t)
        tekst = ' \n'.join(next(s for s in g if s) for g in stukken)
        tekst = '\n'.join(r for r in tekst.split('\n') if len(r.split()) >= 4 and not re.search(r'[{};=<>]|\b(?:function|return|const)\b', r[:60]))
        return re.sub(r'<[^>]+>', ' ', tekst)
    return ''


def regelnummer(t, pos):
    return t.count('\n', 0, pos) + 1


def main():
    a = sys.argv[1:]
    root = os.path.abspath(a[0]) if a and not a[0].startswith('--') else os.getcwd()
    uit = a[a.index('--uit') + 1] if '--uit' in a else None
    uitsl = a[a.index('--sluit-uit') + 1].split(',') if '--sluit-uit' in a else []
    treffers = defaultdict(list)   # categorie -> [(label, plaats, fragment)]
    woorden_totaal = 0
    per_label = defaultdict(int)
    opmaak = []

    for f in bestanden(root, uitsl):
        try:
            t = open(os.path.join(root, f), encoding='utf-8', errors='replace').read()
        except Exception:
            continue
        if len(t) > 3_000_000:
            continue
        ext = os.path.splitext(f)[1].lower()
        zt = zichtbare_tekst(f, t)
        if zt:
            woorden_totaal += len(re.findall(r'\w+', zt))
            for cat, lijst in (('Woorden en wendingen (Engels)', WOORDEN_EN), ('Woorden en wendingen (Nederlands)', WOORDEN_NL), ('Tekens', TEKENS)):
                for label, pat in lijst:
                    for m in re.finditer(pat, zt, re.I):
                        # een woord met hoofdletter midden in een zin is doorgaans een naam (Streamline, Inter)
                        if cat != 'Tekens' and m.group(0)[0].isupper():
                            voor = zt[:m.start()].rstrip()
                            if voor and voor[-1] not in '.!?:"\'(>\n' and not voor.endswith(('-', '*', '#')):
                                continue
                        if label.startswith('gedachtestreepje') and re.search(r'(?i)\b(?:jan|feb|maa|mrt|mar|apr|mei|may|jun|jul|aug|sep|okt|oct|nov|dec)\w*\.?$', zt[:m.start()]):
                            continue  # periode tussen maanden
                        per_label[label] += 1
                        frag = zt[max(0, m.start() - 50):m.end() + 50].replace('\n', ' ')
                        frag = re.sub(r'\s+', ' ', frag).strip()
                        # plaats in het echte bestand zoeken
                        kern = m.group(0)[:30]
                        pos = t.find(kern)
                        treffers[cat].append((label, f + (':' + str(regelnummer(t, pos)) if pos >= 0 else ''), frag))
        if ext in ('.md', '.mdx'):
            regels = t.splitlines()
            bullets = [r for r in regels if re.match(r'\s*[-*] ', r)]
            vet = [r for r in bullets if re.match(r'\s*[-*] \*\*[^*]+:?\*\*:?', r)]
            if len(bullets) >= 6 and len(vet) / len(bullets) > 0.6:
                opmaak.append(f'{f}: {len(vet)} van {len(bullets)} opsommingen openen met een vetgedrukte aanloop')
            for i, r in enumerate(regels, 1):
                m = re.match(r'#{1,6}\s+(.*)', r)
                if m:
                    kop = m.group(1)
                    ws = [w for w in re.findall(r"[A-Za-z][\w'-]*", kop) if len(w) > 3]
                    if len(ws) >= 3 and all(w[0].isupper() for w in ws) and re.search(r'\b(?:the|and|with|for|your)\b', kop, re.I) is None and not re.search(r'[ëéèïöüàç]', kop):
                        opmaak.append(f'{f}:{i}: Title Case in een kop: "{kop[:60]}"')
                    if re.search(r'[\U0001F300-\U0001FAFF✨✅⚡⭐]', kop):
                        opmaak.append(f'{f}:{i}: emoji in een kop: "{kop[:60]}"')
        if ext in CODE or ext in ('.html', '.htm'):
            for cat, lijst in (('Code', CODE_TELLS), ('Ontwerp', DESIGN_TELLS)):
                for label, pat in lijst:
                    # console.log hoort in een CLI-script; enkel melden in code voor de browser of een app
                    if label == 'console.log' and re.match(r'(?:tools|scripts?|bin|cli|\.claude)/', f):
                        continue
                    for m in re.finditer(pat, t):
                        treffers[cat].append((label, f + ':' + str(regelnummer(t, m.start())), t[max(0, m.start() - 30):m.end() + 30].replace('\n', ' ').strip()))

    R = [f'# AI-tells in {os.path.basename(root)}', '',
         f'Zichtbare tekst: ongeveer {woorden_totaal} woorden. Signalen, geen bewijs: weeg dichtheid en combinaties, en laat bewuste keuzes uit de afspraken van het project staan.', '']
    if per_label:
        R += ['## Dichtheid per 1000 woorden', '']
        for label, n in sorted(per_label.items(), key=lambda x: -x[1]):
            dicht = n * 1000 / max(woorden_totaal, 1)
            R.append(f'- {label}: {n}x ({dicht:.2f} per 1000)' + ('  **hoog**' if dicht > 1 or (label == 'em-dash' and n) else ''))
        R.append('')
    for cat in ('Tekens', 'Woorden en wendingen (Nederlands)', 'Woorden en wendingen (Engels)', 'Code', 'Ontwerp'):
        lijst = treffers.get(cat)
        if not lijst:
            continue
        R += [f'## {cat} ({len(lijst)})', '']
        groep = defaultdict(list)
        for label, plaats, frag in lijst:
            groep[label].append((plaats, frag))
        for label, items in sorted(groep.items(), key=lambda x: -len(x[1])):
            R.append(f'### {label} ({len(items)})')
            for plaats, frag in items[:12]:
                R.append(f'- `{plaats}`: {frag[:160]}')
            if len(items) > 12:
                R.append(f'- ... en {len(items) - 12} meer')
            R.append('')
    if opmaak:
        R += ['## Opmaak van tekst', ''] + [f'- {o}' for o in opmaak[:60]] + ['']
    R += ['## Niet automatisch te vinden', '',
          'Kijk deze zelf na (checklist Q): tricolons en zinnen in drieën, elke alinea even lang, ',
          'een samenvattende slotzin per alinea, koppen als "X: Y", vage claims zonder bewijs, ',
          'verzonnen cijfers of getuigenissen, stockfoto\'s en AI-beelden, het standaardsjabloon ',
          '(hero, drie kaarten met icoon, getuigenissen, CTA), commitberichten als "Update file".']
    tekst = '\n'.join(R)
    if uit:
        open(uit, 'w', encoding='utf-8').write(tekst)
        print('Klaar: ' + uit)
    else:
        print(tekst)


if __name__ == '__main__':
    main()
