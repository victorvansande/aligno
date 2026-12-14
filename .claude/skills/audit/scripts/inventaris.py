#!/usr/bin/env python3
"""inventaris.py: eerste kaart van een project voor de audit.

Enkel de standaardbibliotheek, werkt op Linux, macOS en Windows.

Gebruik:
    python3 inventaris.py [projectmap] [--uit rapport.md] [--geschiedenis]

Wat het toont:
  - soort project: manifesten, bouw- en testscripts, CI, Docker, documentatie
    en afspraken voor Claude (CLAUDE.md, AGENTS.md ...)
  - bestanden per soort, de grootste bestanden, bestanden boven 1 MB
  - TODO, FIXME, HACK en XXX met hun plaats
  - mogelijke geheimen (sleutels, tokens, wachtwoorden) in de werkmap en, met
    --geschiedenis, in de hele git-geschiedenis
  - bestanden die nergens bij naam genoemd worden (kandidaten voor dode
    bestanden; dynamisch opgebouwde paden vallen hier vals op)
  - regeleinden (CRLF naast LF), ontbrekende slotregel, bestanden die niet in
    git horen (.env, node_modules, .DS_Store ...)
  - foto's met GPS-gegevens in de EXIF (JPEG, zonder externe tools)
  - staat van git: branch, niet-gecommitte wijzigingen, laatste commits

Alles wat dit script meldt, is een signaal om na te kijken, geen oordeel.
"""
import os
import re
import subprocess
import sys
from collections import Counter, defaultdict

NEGEER_MAPPEN = {'.git', 'node_modules', '.venv', 'venv', 'env', '__pycache__', 'dist', 'build',
                 '.next', '.nuxt', 'out', 'target', '.cache', '.parcel-cache', 'coverage',
                 '.pytest_cache', '.mypy_cache', '.ruff_cache', '.tox', 'vendor', '.idea', '.gradle',
                 'Pods', 'DerivedData', '.svelte-kit', '.turbo', '.vercel', '.angular'}
TEKST_EXT = {'.html', '.htm', '.css', '.scss', '.sass', '.less', '.js', '.mjs', '.cjs', '.jsx', '.ts',
             '.tsx', '.vue', '.svelte', '.astro', '.json', '.md', '.mdx', '.txt', '.yml', '.yaml',
             '.toml', '.ini', '.cfg', '.py', '.rb', '.php', '.go', '.rs', '.java', '.kt', '.swift',
             '.c', '.h', '.cpp', '.hpp', '.cs', '.sh', '.bash', '.ps1', '.bat', '.sql', '.xml',
             '.svg', '.webmanifest', '.liquid', '.njk', '.hbs', '.ejs', '.twig', '.r', '.jl',
             '.tex', '.bib', '.csv', '.tsv', '.env', '.gitignore', '.dockerfile', '.gradle', '.lua',
             '.dart', '.ex', '.exs', '.erb', '.ipynb'}
MANIFESTEN = ['package.json', 'pnpm-lock.yaml', 'yarn.lock', 'package-lock.json', 'bun.lockb',
              'requirements.txt', 'pyproject.toml', 'Pipfile', 'poetry.lock', 'setup.py', 'environment.yml',
              'Cargo.toml', 'go.mod', 'Gemfile', 'composer.json', 'pom.xml', 'build.gradle',
              'build.gradle.kts', 'Package.swift', 'pubspec.yaml', 'mix.exs', 'deno.json',
              'Dockerfile', 'docker-compose.yml', 'compose.yaml', 'Makefile', 'justfile',
              '_config.yml', 'netlify.toml', 'vercel.json', 'firebase.json', 'wrangler.toml',
              'tsconfig.json', 'vite.config.ts', 'vite.config.js', 'next.config.js', 'next.config.mjs',
              'astro.config.mjs', 'svelte.config.js', 'nuxt.config.ts', 'angular.json', 'CNAME',
              '.eslintrc', '.eslintrc.json', 'eslint.config.js', 'eslint.config.mjs', '.prettierrc',
              'ruff.toml', '.pre-commit-config.yaml', 'manifest.webmanifest', 'robots.txt', 'sitemap.xml']
AFSPRAKEN = ['CLAUDE.md', 'AGENTS.md', '.claude', 'README.md', 'CONTRIBUTING.md', 'CHANGELOG.md',
             'ONTWERP.md', 'DESIGN.md', 'STYLE.md', 'SCHRIJFSTIJL.md', 'docs', 'LICENSE', 'SECURITY.md',
             '.cursorrules', '.github/copilot-instructions.md']
GEHEIMEN = [
    ('AWS-sleutel', r'AKIA[0-9A-Z]{16}'),
    ('GitHub-token', r'gh[pousr]_[A-Za-z0-9]{30,}'),
    ('OpenAI/Anthropic-achtige sleutel', r'(?<![A-Za-z0-9_-])sk-(?:ant-|proj-)?[A-Za-z0-9_\-]{20,}'),
    ('Slack-token', r'xox[baprs]-[A-Za-z0-9-]{10,}'),
    ('Google API-sleutel', r'AIza[0-9A-Za-z_\-]{35}'),
    ('Stripe-sleutel', r'(?:sk|rk)_live_[0-9a-zA-Z]{20,}'),
    ('Private key', r'-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----'),
    ('JWT', r'eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}'),
    ('Wachtwoord of geheim in code', r'(?i)(?:password|passwd|pwd|secret|api[_-]?key|token|wachtwoord)\s*[:=]\s*["\'][^"\'\s]{8,}["\']'),
    ('Verbindingsstring met wachtwoord', r'[a-z]+://[^/\s:@]+:[^/\s:@]{4,}@[^/\s]+'),
]
HOORT_NIET = re.compile(r'(^|/)(\.env(\..+)?|\.DS_Store|Thumbs\.db|desktop\.ini|node_modules/|__pycache__/|\.idea/|.*\.pyc|.*\.log|.*\.sqlite3?|.*\.pem|.*\.key|id_rsa.*)$')


def run(cmd, cwd):
    try:
        return subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, timeout=120,
                              encoding='utf-8', errors='replace').stdout
    except Exception:
        return ''


def bestanden(root):
    git = run(['git', 'ls-files', '-co', '--exclude-standard'], root)
    if git.strip():
        lijst = [l for l in git.splitlines() if l and os.path.isfile(os.path.join(root, l))]
        return sorted(lijst), True
    uit = []
    for d, mappen, fs in os.walk(root):
        mappen[:] = [m for m in mappen if m not in NEGEER_MAPPEN]
        for f in fs:
            uit.append(os.path.relpath(os.path.join(d, f), root).replace(os.sep, '/'))
    return sorted(uit), False


def is_tekst(pad):
    ext = os.path.splitext(pad)[1].lower()
    naam = os.path.basename(pad)
    return ext in TEKST_EXT or naam in {'Dockerfile', 'Makefile', 'CNAME', 'LICENSE', '.gitignore', '.gitattributes', '.editorconfig'}


def lees(root, pad, max_bytes=2_000_000):
    try:
        with open(os.path.join(root, pad), 'rb') as f:
            data = f.read(max_bytes + 1)
        if len(data) > max_bytes or b'\x00' in data[:8000]:
            return None, data
        return data.decode('utf-8', errors='replace'), data
    except Exception:
        return None, b''


def heeft_gps(data):
    """Zoekt in een JPEG naar een EXIF-blok met een GPS-IFD (tag 0x8825)."""
    if not data.startswith(b'\xff\xd8'):
        return False
    i = data.find(b'Exif\x00\x00')
    if i < 0:
        return False
    tiff = data[i + 6:i + 6 + 65536]
    if len(tiff) < 8:
        return False
    le = tiff[:2] == b'II'
    def u16(o): return int.from_bytes(tiff[o:o + 2], 'little' if le else 'big')
    def u32(o): return int.from_bytes(tiff[o:o + 4], 'little' if le else 'big')
    try:
        ifd = u32(4)
        for k in range(u16(ifd)):
            e = ifd + 2 + 12 * k
            if u16(e) == 0x8825:
                gps = u32(e + 8)
                return u16(gps) > 1  # meer dan enkel de versie
    except Exception:
        return False
    return False


def main():
    args = sys.argv[1:]
    root = os.path.abspath(args[0]) if args and not args[0].startswith('--') else os.getcwd()
    uitpad = args[args.index('--uit') + 1] if '--uit' in args else None
    geschiedenis = '--geschiedenis' in args
    R = []
    p = R.append

    lijst, in_git = bestanden(root)
    p(f'# Inventaris van {os.path.basename(root)}\n')
    p(f'Map: `{root}`. {len(lijst)} bestanden' + (' (git: gevolgd en niet genegeerd).' if in_git else ' (geen git; gangbare bouwmappen overgeslagen).') + '\n')

    # Git
    if in_git:
        p('## Git\n')
        p('```')
        p(run(['git', 'status', '-sb'], root).strip()[:3000] or '(schoon)')
        p('```')
        p('Laatste commits:\n```')
        p(run(['git', 'log', '--oneline', '-15'], root).strip())
        p('```')
        rem = run(['git', 'remote', '-v'], root).strip()
        if rem:
            p('Remotes: ' + ', '.join(sorted({l.split()[1] for l in rem.splitlines()})) + '\n')

    # Soort project
    p('## Soort project\n')
    gevonden = [m for m in MANIFESTEN if os.path.exists(os.path.join(root, m))]
    p('Manifesten en configuratie in de root: ' + (', '.join(gevonden) or 'geen') + '\n')
    afspr = [a for a in AFSPRAKEN if os.path.exists(os.path.join(root, a))]
    diep = [f for f in lijst if os.path.basename(f) in ('CLAUDE.md', 'AGENTS.md') and '/' in f]
    p('Afspraken en documentatie: ' + (', '.join(afspr + diep) or 'geen') + '  \nLees deze eerst: de regels van het project gaan voor op de skill.\n')
    ci = [f for f in lijst if f.startswith('.github/workflows/') or f in ('.gitlab-ci.yml', 'azure-pipelines.yml', '.circleci/config.yml', 'bitbucket-pipelines.yml')]
    if ci:
        p('CI: ' + ', '.join(ci) + '\n')
    pkg = os.path.join(root, 'package.json')
    if os.path.exists(pkg):
        import json
        try:
            j = json.load(open(pkg, encoding='utf-8'))
            p('npm-scripts: ' + (', '.join(f'`{k}`' for k in (j.get('scripts') or {})) or 'geen') + '\n')
            deps = list((j.get('dependencies') or {}).keys())
            dev = list((j.get('devDependencies') or {}).keys())
            p(f'Dependencies: {len(deps)} ({", ".join(deps[:25])}), devDependencies: {len(dev)}\n')
        except Exception as e:
            p(f'package.json niet te lezen: {e}\n')

    # Bestanden per soort en grootte
    p('## Bestanden\n')
    per_ext = Counter()
    bytes_ext = Counter()
    groottes = []
    for f in lijst:
        try:
            n = os.path.getsize(os.path.join(root, f))
        except OSError:
            continue
        ext = os.path.splitext(f)[1].lower() or '(geen)'
        per_ext[ext] += 1
        bytes_ext[ext] += n
        groottes.append((n, f))
    p('| soort | aantal | totaal |\n|---|---:|---:|')
    for ext, n in per_ext.most_common(20):
        p(f'| {ext} | {n} | {bytes_ext[ext] / 1024:.0f} KB |')
    p('')
    groottes.sort(reverse=True)
    p('Grootste bestanden:\n')
    for n, f in groottes[:15]:
        p(f'- {f}: {n / 1024:.0f} KB' + ('  **(boven 1 MB)**' if n > 1_048_576 else ''))
    p('')

    # Dingen die niet in de repo horen
    slecht = [f for f in lijst if HOORT_NIET.search(f)]
    if slecht:
        p('## Bestanden die doorgaans niet in een repo horen\n')
        for f in slecht[:40]:
            p(f'- {f}')
        p('')
    if in_git and not os.path.exists(os.path.join(root, '.gitignore')):
        p('Geen `.gitignore` in de root.\n')

    # Doorzoek tekstbestanden
    todo = []
    geheim = []
    crlf, lf, geen_slot = [], 0, []
    teksten = {}
    for f in lijst:
        if not is_tekst(f):
            continue
        t, raw = lees(root, f)
        if t is None:
            continue
        teksten[f] = t
        if b'\r\n' in raw:
            crlf.append(f)
        elif raw:
            lf += 1
        if raw and not raw.endswith(b'\n') and os.path.splitext(f)[1] not in ('.json', '.svg'):
            geen_slot.append(f)
        for nr, regel in enumerate(t.splitlines(), 1):
            if re.search(r'\b(TODO|FIXME|HACK|XXX)\b', regel) and len(todo) < 200:
                todo.append(f'{f}:{nr}: {regel.strip()[:140]}')
            for naam, pat in GEHEIMEN:
                if re.search(pat, regel):
                    # placeholder-waarden niet melden
                    if re.search(r'(?i)(example|voorbeeld|placeholder|your[_-]|xxx|<.*>|\$\{|process\.env|os\.environ|getenv)', regel):
                        continue
                    geheim.append(f'{f}:{nr}: {naam}')
    p('## Mogelijke geheimen\n')
    if geheim:
        p('Kijk elk punt na. Een echt geheim in een publieke repo: intrekken bij de dienst en melden; de geschiedenis herschrijven is een beslissing voor de eigenaar.\n')
        for g in geheim[:60]:
            p(f'- {g}')
    else:
        p('Niets gevonden in de werkmap.')
    if geschiedenis and in_git:
        p('\nIn de git-geschiedenis (alle branches):\n')
        hist = []
        for naam, pat in GEHEIMEN[:8]:
            out = run(['git', 'log', '--all', '-p', '--no-color', '-G', pat, '--format=@@%h %ad', '--date=short'], root)
            commit = None
            for regel in out.splitlines():
                if regel.startswith('@@'):
                    commit = regel[2:]
                elif regel.startswith('+') and re.search(pat, regel):
                    hist.append(f'{commit}: {naam}')
        p('\n'.join(f'- {h}' for h in sorted(set(hist))[:40]) or 'Niets gevonden.')
    p('')

    p(f'## TODO, FIXME, HACK, XXX ({len(todo)})\n')
    for t in todo[:80]:
        p(f'- {t}')
    p('')

    p('## Regeleinden en slotregel\n')
    p(f'{lf} bestanden met LF, {len(crlf)} met CRLF' + (': ' + ', '.join(crlf[:20]) if crlf else '') + '.')
    if crlf and lf:
        p('Gemengd: kijk na of dat bewust is (.gitattributes, afspraken) voor je iets omzet. Zet nooit een heel bestand om zonder reden.')
    if geen_slot:
        p(f'Zonder regeleinde op het eind ({len(geen_slot)}): ' + ', '.join(geen_slot[:15]))
    p('')

    # Nergens genoemd
    p('## Bestanden die nergens bij naam genoemd worden\n')
    p('Kandidaten voor dode bestanden. Vals alarm bij paden die in code opgebouwd worden, startpunten (index.html, main.py), configuratie die een tool zelf vindt, en bestanden die enkel buiten de repo gebruikt worden.\n')
    alle_tekst = '\n'.join(teksten.values())
    los = []
    for f in lijst:
        naam = os.path.basename(f)
        stam = os.path.splitext(naam)[0]
        if naam.startswith('.') or naam in MANIFESTEN or naam in AFSPRAKEN or naam.upper().startswith(('README', 'LICENSE', 'CHANGELOG', 'CLAUDE', 'AGENTS')):
            continue
        if naam in ('index.html', '404.html', 'favicon.ico', 'CNAME', 'main.py', '__init__.py', 'SKILL.md'):
            continue
        if f.startswith(('.github/', '.claude/')):
            continue
        # genummerde reeksen (foto-1.jpg ... foto-5.jpg) worden vaak in code opgebouwd
        reeks = re.sub(r'[-_]?\d+$', '', stam)
        if reeks != stam and len(reeks) >= 4 and alle_tekst.count(reeks) - teksten.get(f, '').count(reeks) > 0:
            continue
        aantal = alle_tekst.count(naam)
        eigen = teksten.get(f, '').count(naam)
        if aantal - eigen <= 0 and (len(stam) < 4 or alle_tekst.count(stam) - teksten.get(f, '').count(stam) <= 0):
            los.append(f)
    for f in los[:80]:
        p(f'- {f}')
    if not los:
        p('Geen.')
    p('')

    # GPS in foto's
    gps = []
    for f in lijst:
        if os.path.splitext(f)[1].lower() in ('.jpg', '.jpeg'):
            _, raw = lees(root, f, max_bytes=200_000)
            if heeft_gps(raw[:200_000]):
                gps.append(f)
    p('## Foto\'s met GPS-gegevens\n')
    p(('\n'.join(f'- {g}' for g in gps) + '\n\nVerwijder de metadata (bv. met Pillow zonder exif opnieuw opslaan) als deze foto\'s publiek staan, in overleg.') if gps else 'Geen gevonden in JPEG-bestanden.')
    p('')

    tekst = '\n'.join(R)
    if uitpad:
        with open(uitpad, 'w', encoding='utf-8') as fh:
            fh.write(tekst)
        print(f'Klaar: {uitpad}')
    else:
        print(tekst)


if __name__ == '__main__':
    main()
