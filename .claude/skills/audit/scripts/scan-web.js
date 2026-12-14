#!/usr/bin/env node
// scan-web.js: automatische ronde voor de audit van een website of webapp.
//
// Laadt elke pagina die vanaf de start-url bereikbaar is (zelfde origin) op
// meerdere schermbreedtes, in licht en donker, en meldt wat een mens over het
// hoofd ziet: fouten in de console, verzoeken die mislukken, horizontale
// overloop, kapotte of te zware afbeeldingen, dubbele id's, koppen die een
// niveau overslaan, te kleine raakvlakken, focus zonder zichtbaar kader,
// layout shift, gewicht van de pagina en (als axe-core te vinden is) de
// toegankelijkheidsregels van WCAG 2.2 AA.
//
// Gebruik:
//   node scan-web.js <start-url> <uitmap> [opties]
// Opties:
//   --max=N          hoogstens N pagina's (standaard 40)
//   --extern         ook externe links nakijken (HEAD, dan GET)
//   --geen-shots     geen screenshots
//   --enkel=url,url  enkel deze pagina's, niet crawlen
//   --wacht=ms       extra wachttijd na het laden (standaard 600)
//
// Nodig: Playwright (require('playwright')). axe-core is optioneel: het script
// zoekt het via require, via NODE_PATH of via de omgevingsvariabele AXE_PATH
// (pad naar axe.min.js). Installeren buiten het project:
//   npm install --prefix <scratchmap> axe-core
//   NODE_PATH=<scratchmap>/node_modules:$(npm root -g) node scan-web.js ...
//
// Uitvoer in <uitmap>: rapport.json (alles), rapport.md (samenvatting per
// soort, ontdubbeld over schermbreedtes) en shots/ (volledige pagina's).

const fs = require('fs');
const path = require('path');

let chromium, devices;
try {
  ({ chromium, devices } = require('playwright'));
} catch (e) {
  console.error('Playwright ontbreekt. Installeer het (npm i -D playwright en npx playwright install chromium) of gebruik de browser van de omgeving.');
  process.exit(2);
}

const args = process.argv.slice(2);
const pos = args.filter(a => !a.startsWith('--'));
const opt = Object.fromEntries(args.filter(a => a.startsWith('--')).map(a => {
  const [k, v] = a.slice(2).split('=');
  return [k, v === undefined ? true : v];
}));
if (pos.length < 2) {
  console.error('Gebruik: node scan-web.js <start-url> <uitmap> [--max=N] [--extern] [--geen-shots] [--enkel=url,url] [--wacht=ms]');
  process.exit(2);
}
const START = pos[0];
const UIT = path.resolve(pos[1]);
const MAX = parseInt(opt.max || '40', 10);
const WACHT = parseInt(opt.wacht || '600', 10);
const SHOTS = !opt['geen-shots'];
fs.mkdirSync(path.join(UIT, 'shots'), { recursive: true });

// axe-core zoeken
let axeSrc = null;
for (const poging of [
  () => process.env.AXE_PATH && fs.readFileSync(process.env.AXE_PATH, 'utf8'),
  () => fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'),
]) {
  try { const s = poging(); if (s) { axeSrc = s; break; } } catch (e) { /* volgende */ }
}

const PROFIELEN = [
  { naam: 'desktop-1440', viewport: { width: 1440, height: 900 } },
  { naam: 'laptop-1280', viewport: { width: 1280, height: 800 } },
  { naam: 'tablet-768', viewport: { width: 768, height: 1024 }, hasTouch: true },
  { naam: 'gsm-390', ...(devices['iPhone 13'] || { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }) },
  { naam: 'gsm-360', ...(devices['Galaxy S8'] || { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true }) },
];
const SCHEMAS = ['light', 'dark'];

const origin = new URL(START).origin;
const norm = u => { const x = new URL(u); x.hash = ''; return x.href; };
const wachtrij = opt.enkel ? String(opt.enkel).split(',').map(u => norm(new URL(u, START).href)) : [norm(START)];
const gezien = new Set(wachtrij);
const externeLinks = new Map(); // href -> Set(pagina)
const resultaten = [];

// Alles wat in de pagina zelf gemeten wordt. Draait in de browser.
async function metenInPagina(mobiel) {
  const r = { meta: {}, overloop: [], afb: [], dubbeleIds: [], koppen: [], raakvlak: [], links: [], tekstBuiten: [] };
  const de = document.documentElement;
  r.meta.titel = document.title || null;
  r.meta.lang = de.getAttribute('lang');
  r.meta.beschrijving = document.querySelector('meta[name="description"]')?.content || null;
  r.meta.viewport = document.querySelector('meta[name="viewport"]')?.content || null;
  r.meta.scrollBreedte = de.scrollWidth;
  r.meta.vensterBreedte = window.innerWidth;

  const vw = window.innerWidth;
  const beschrijf = el => {
    let s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    if (el.classList.length) s += '.' + [...el.classList].slice(0, 3).join('.');
    return s;
  };
  const zichtbaar = el => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return false;
    const b = el.getBoundingClientRect();
    return b.width > 0 && b.height > 0;
  };
  // Overloop: elementen die rechts buiten het venster vallen zonder dat een
  // voorouder ze afknipt.
  if (de.scrollWidth > vw + 1) {
    for (const el of document.body.querySelectorAll('*')) {
      const b = el.getBoundingClientRect();
      if (b.right <= vw + 1 || b.width === 0) continue;
      let geknipt = false;
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const ox = getComputedStyle(p).overflowX;
        if (ox !== 'visible') { geknipt = true; break; }
      }
      if (!geknipt) r.overloop.push({ el: beschrijf(el), rechts: Math.round(b.right), breedte: Math.round(b.width) });
      if (r.overloop.length >= 12) break;
    }
  }
  // Afbeeldingen
  for (const img of document.images) {
    const b = img.getBoundingClientRect();
    const item = { src: img.currentSrc || img.src, alt: img.getAttribute('alt') };
    if (img.complete && img.naturalWidth === 0 && img.src) item.kapot = true;
    if (img.getAttribute('alt') === null) item.zonderAlt = true;
    if (b.width > 0 && img.naturalWidth > 0) {
      // nodig voor een scherm met pixeldichtheid 2; enkel melden als het
      // bestand ook echt weegt (meer dan 80 KB)
      const factor = img.naturalWidth / (b.width * 2);
      const kb = (performance.getEntriesByName(img.currentSrc || img.src)[0]?.encodedBodySize || 0) / 1024;
      if (factor > 1.5 && kb > 80) { item.teGroot = Math.round(factor * 10) / 10; item.kb = Math.round(kb); }
      item.getoond = Math.round(b.width) + 'x' + Math.round(b.height);
      item.natuurlijk = img.naturalWidth + 'x' + img.naturalHeight;
    }
    if (!img.getAttribute('width') && !img.getAttribute('height') && !getComputedStyle(img).aspectRatio.includes('/')) item.zonderMaat = true;
    if (item.kapot || item.zonderAlt || item.teGroot) r.afb.push(item);
  }
  // Dubbele id's
  const ids = {};
  for (const el of document.querySelectorAll('[id]')) ids[el.id] = (ids[el.id] || 0) + 1;
  r.dubbeleIds = Object.entries(ids).filter(([, n]) => n > 1).map(([id, n]) => id + ' (' + n + 'x)');
  // Koppen
  let vorige = 0; let h1 = 0;
  for (const h of document.querySelectorAll('h1,h2,h3,h4,h5,h6')) {
    const n = +h.tagName[1];
    if (n === 1) h1++;
    if (vorige && n > vorige + 1) r.koppen.push('h' + vorige + ' -> h' + n + ': "' + h.textContent.trim().slice(0, 50) + '"');
    vorige = n;
  }
  if (h1 !== 1) r.koppen.push('aantal h1: ' + h1);
  // Raakvlakken (WCAG 2.5.8: 24 px; op gsm meldt dit alles onder 24)
  if (mobiel) {
    for (const el of document.querySelectorAll('a[href], button, input, select, textarea, [role="button"], [tabindex]:not([tabindex="-1"])')) {
      if (!zichtbaar(el)) continue;
      const b = el.getBoundingClientRect();
      // inline links in lopende tekst zijn uitgezonderd door WCAG
      if (el.tagName === 'A' && getComputedStyle(el).display === 'inline' && el.closest('p, li')) continue;
      if (b.width < 24 || b.height < 24) r.raakvlak.push({ el: beschrijf(el), maat: Math.round(b.width) + 'x' + Math.round(b.height), tekst: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30) });
    }
  }
  // Links verzamelen
  for (const a of document.querySelectorAll('a[href]')) {
    const h = a.getAttribute('href');
    if (!h || h.startsWith('javascript:')) continue;
    r.links.push(a.href);
    if (a.target === '_blank' && !/noopener|noreferrer/.test(a.rel || '') ) r.tekstBuiten.push('target=_blank zonder rel=noopener: ' + a.href);
  }
  // Lege links en knoppen zonder naam (snelle controle, axe doet het grondiger)
  for (const el of document.querySelectorAll('a[href], button')) {
    if (!zichtbaar(el)) continue;
    const naam = (el.textContent || '').trim() || el.getAttribute('aria-label') || el.getAttribute('title') || el.querySelector('img[alt]')?.getAttribute('alt');
    if (!naam && !el.getAttribute('aria-labelledby')) r.tekstBuiten.push('zonder toegankelijke naam: ' + beschrijf(el));
  }
  return r;
}

// Focus: tab door de pagina en kijk of elk element zichtbaar verandert.
async function focusRonde(page, n = 40) {
  return page.evaluate(async (n) => {
    const uit = { zonderKader: [], verborgen: [], volgorde: [] };
    const stijl = el => { const c = getComputedStyle(el); return [c.outlineStyle, c.outlineWidth, c.outlineColor, c.boxShadow, c.backgroundColor, c.color, c.borderColor, c.textDecorationLine].join('|'); };
    const focusbaar = [...document.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select, textarea, summary, [tabindex]:not([tabindex="-1"])')]
      .filter(el => { const c = getComputedStyle(el); return c.display !== 'none' && c.visibility !== 'hidden'; }).slice(0, n);
    for (const el of focusbaar) {
      const voor = stijl(el);
      el.focus({ focusVisible: true });
      if (document.activeElement !== el) continue;
      await new Promise(r => requestAnimationFrame(r));
      const na = stijl(el);
      const b = el.getBoundingClientRect();
      const naam = el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : '') + ' "' + (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30) + '"';
      if (voor === na) uit.zonderKader.push(naam);
      if (b.width === 0 || b.height === 0) uit.verborgen.push(naam);
      el.blur();
    }
    return uit;
  }, n);
}

async function scrolAlles(page) {
  await page.evaluate(async () => {
    const stap = window.innerHeight * 0.8;
    for (let y = 0; y < document.documentElement.scrollHeight; y += stap) {
      window.scrollTo(0, y);
      await new Promise(r => setTimeout(r, 120));
    }
    window.scrollTo(0, 0);
  });
}

(async () => {
  const browser = await chromium.launch();
  while (wachtrij.length && resultaten.length / (PROFIELEN.length * SCHEMAS.length) < MAX) {
    const url = wachtrij.shift();
    for (const prof of PROFIELEN) {
      for (const schema of SCHEMAS) {
        const { naam, ...ctxOpt } = prof;
        const ctx = await browser.newContext({ ...ctxOpt, colorScheme: schema, deviceScaleFactor: 1 });
        const page = await ctx.newPage();
        const res = { url, profiel: naam, schema, console: [], paginaFouten: [], mislukt: [], status: null };
        page.on('console', m => { if (['error', 'warning'].includes(m.type())) res.console.push(m.type() + ': ' + m.text().slice(0, 300)); });
        page.on('pageerror', e => res.paginaFouten.push(String(e).slice(0, 300)));
        page.on('requestfailed', rq => res.mislukt.push('mislukt: ' + rq.url() + ' (' + (rq.failure()?.errorText || '') + ')'));
        page.on('response', rs => { if (rs.status() >= 400) res.mislukt.push(rs.status() + ': ' + rs.url()); });
        try {
          const resp = await page.goto(url, { waitUntil: 'load', timeout: 30000 });
          res.status = resp ? resp.status() : null;
          await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
          await page.waitForTimeout(WACHT);
          await scrolAlles(page);
          await page.waitForTimeout(300);
          const mobiel = !!ctxOpt.isMobile || ctxOpt.viewport.width < 700;
          Object.assign(res, await page.evaluate(metenInPagina, mobiel));
          // prestaties en verschuivingen
          res.prestaties = await page.evaluate(async () => {
            const nav = performance.getEntriesByType('navigation')[0] || {};
            const bronnen = performance.getEntriesByType('resource');
            const totaal = bronnen.reduce((s, b) => s + (b.encodedBodySize || 0), 0) + (nav.encodedBodySize || 0);
            const zwaarste = bronnen.map(b => ({ url: b.name, kb: Math.round((b.encodedBodySize || 0) / 1024) })).sort((a, b) => b.kb - a.kb).slice(0, 5);
            // via een observer: getEntriesByType('layout-shift') geeft zelf een waarschuwing in de console
            const cls = await new Promise(klaar => {
              let som = 0;
              try { new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) som += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch (e) {}
              setTimeout(() => klaar(som), 50);
            });
            return { verzoeken: bronnen.length + 1, kb: Math.round(totaal / 1024), domKlaarMs: Math.round(nav.domContentLoadedEventEnd || 0), geladenMs: Math.round(nav.loadEventEnd || 0), zwaarste, cls: Math.round(cls * 1000) / 1000 };
          });
          if (naam === 'laptop-1280' || naam === 'gsm-390') res.focus = await focusRonde(page);
          if (axeSrc && (naam === 'laptop-1280' || naam === 'gsm-390')) {
            await page.addScriptTag({ content: axeSrc });
            res.axe = await page.evaluate(async () => {
              const u = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } });
              return u.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, aantal: v.nodes.length, voorbeelden: v.nodes.slice(0, 3).map(n => n.target.join(' ') + (n.failureSummary ? ' | ' + n.failureSummary.split('\n').slice(1, 2).join('').trim() : '')) }));
            });
          }
          if (SHOTS) {
            const bestand = (new URL(url).pathname.replace(/[^a-z0-9]+/gi, '_') || 'root') + '__' + naam + '__' + schema + '.png';
            await page.screenshot({ path: path.join(UIT, 'shots', bestand), fullPage: true }).catch(() => {});
            res.shot = 'shots/' + bestand;
          }
          // nieuwe pagina's in de wachtrij (enkel bij het eerste profiel)
          if (naam === PROFIELEN[0].naam && schema === SCHEMAS[0]) {
            for (const l of res.links) {
              let u; try { u = new URL(l); } catch (e) { continue; }
              if (!/^https?:$/.test(u.protocol)) continue;
              if (u.origin === origin) {
                const n = norm(u.href);
                if (!opt.enkel && !gezien.has(n) && !/\.(pdf|jpe?g|png|webp|gif|svg|zip|mp4|webm|docx?|xlsx?|pptx?)$/i.test(u.pathname)) { gezien.add(n); wachtrij.push(n); }
                else if (!gezien.has(n) && /\.[a-z0-9]{2,5}$/i.test(u.pathname)) { gezien.add(n); externeLinks.set(n, new Set([url])); }
              } else {
                if (!externeLinks.has(u.href)) externeLinks.set(u.href, new Set());
                externeLinks.get(u.href).add(url);
              }
            }
          }
        } catch (e) {
          res.paginaFouten.push('kon niet laden: ' + String(e).slice(0, 200));
        }
        delete res.links;
        resultaten.push(res);
        await ctx.close();
      }
    }
  }

  // Links naar bestanden op dezelfde origin en (met --extern) externe links
  const linkcheck = [];
  const ctx = await browser.newContext();
  for (const [href, paginas] of externeLinks) {
    const eigen = new URL(href).origin === origin;
    if (!eigen && !opt.extern) continue;
    let status = null, fout = null;
    try {
      let r = await ctx.request.head(href, { timeout: 15000, maxRedirects: 5 }).catch(() => null);
      if (!r || r.status() >= 400) r = await ctx.request.get(href, { timeout: 20000, maxRedirects: 5 });
      status = r.status();
    } catch (e) { fout = String(e).split('\n')[0].slice(0, 160); }
    if (fout || status >= 400) linkcheck.push({ href, status, fout, op: [...paginas].slice(0, 3) });
  }
  await ctx.close();
  await browser.close();

  fs.writeFileSync(path.join(UIT, 'rapport.json'), JSON.stringify({ start: START, axe: !!axeSrc, resultaten, linkcheck }, null, 2));

  // Samenvatting: ontdubbelen over profielen en schema's
  const groep = {};
  const voeg = (soort, sleutel, waar) => {
    groep[soort] = groep[soort] || new Map();
    if (!groep[soort].has(sleutel)) groep[soort].set(sleutel, new Set());
    groep[soort].get(sleutel).add(waar);
  };
  for (const r of resultaten) {
    const waar = new URL(r.url).pathname + ' @' + r.profiel + '/' + r.schema;
    if (r.status && r.status >= 400) voeg('HTTP-status van de pagina', String(r.status), waar);
    r.paginaFouten.forEach(x => voeg('Scriptfouten', x, waar));
    r.console.forEach(x => voeg('Console', x, waar));
    r.mislukt.forEach(x => voeg('Mislukte verzoeken', x, waar));
    (r.overloop || []).forEach(x => voeg('Horizontale overloop', x.el + ' (rechts ' + x.rechts + ' px)', waar));
    if (r.meta && r.meta.scrollBreedte > r.meta.vensterBreedte + 1) voeg('Pagina breder dan het venster', r.meta.scrollBreedte + ' > ' + r.meta.vensterBreedte, waar);
    (r.afb || []).forEach(x => {
      if (x.kapot) voeg('Kapotte afbeeldingen', x.src, waar);
      if (x.zonderAlt) voeg('Afbeelding zonder alt-attribuut', x.src, waar);
      if (x.teGroot) voeg('Afbeelding zwaarder dan nodig (meer dan 1,5x de breedte voor een 2x-scherm, boven 80 KB)', x.src + ' (' + x.natuurlijk + ', ' + x.kb + ' KB)', waar + ' getoond ' + x.getoond);
    });
    (r.dubbeleIds || []).forEach(x => voeg('Dubbele id', x, waar));
    (r.koppen || []).forEach(x => voeg('Kopstructuur', x, waar));
    (r.raakvlak || []).forEach(x => voeg('Raakvlak kleiner dan 24 px (gsm)', x.el + ' ' + x.maat + ' "' + x.tekst + '"', waar));
    (r.tekstBuiten || []).forEach(x => voeg('Links en knoppen', x, waar));
    if (r.meta) {
      if (!r.meta.titel) voeg('Meta', 'geen <title>', waar);
      if (!r.meta.lang) voeg('Meta', 'geen lang op <html>', waar);
      if (!r.meta.viewport) voeg('Meta', 'geen viewport-meta', waar);
      if (!r.meta.beschrijving) voeg('Meta', 'geen meta description', waar);
    }
    if (r.focus) {
      r.focus.zonderKader.forEach(x => voeg('Focus zonder zichtbare verandering', x, waar));
      r.focus.verborgen.forEach(x => voeg('Focus op onzichtbaar element', x, waar));
    }
    (r.axe || []).forEach(v => voeg('axe: ' + (v.impact || '?'), v.id + ': ' + v.help + ' (' + v.aantal + 'x; ' + v.voorbeelden.join(' || ') + ')', waar));
    if (r.prestaties && r.prestaties.cls > 0.1) voeg('Layout shift (CLS > 0,1)', String(r.prestaties.cls), waar);
  }
  const regels = ['# Automatische scan: ' + START, '', 'Pagina\'s: ' + new Set(resultaten.map(r => r.url)).size + ', profielen: ' + PROFIELEN.map(p => p.naam).join(', ') + ', schema\'s: licht en donker. axe-core: ' + (axeSrc ? 'ja' : 'NIET gevonden, toegankelijkheid enkel basiscontroles') + '.', '', 'Let op: dit zijn signalen, geen bewezen fouten. Verifieer elk punt voor je het oplost of meldt.', ''];
  regels.push('## Gewicht per pagina (laptop-1280, licht)', '');
  for (const r of resultaten.filter(r => r.profiel === 'laptop-1280' && r.schema === 'light' && r.prestaties)) {
    regels.push('- ' + new URL(r.url).pathname + ': ' + r.prestaties.kb + ' KB in ' + r.prestaties.verzoeken + ' verzoeken, geladen na ' + r.prestaties.geladenMs + ' ms (lokaal), CLS ' + r.prestaties.cls + '. Zwaarst: ' + r.prestaties.zwaarste.map(z => path.basename(new URL(z.url).pathname) + ' ' + z.kb + ' KB').join(', '));
  }
  regels.push('');
  const soorten = Object.keys(groep).sort((a, b) => (a.startsWith('axe') ? 1 : 0) - (b.startsWith('axe') ? 1 : 0));
  if (!soorten.length && !linkcheck.length) regels.push('Geen signalen gevonden.');
  for (const soort of soorten) {
    regels.push('## ' + soort + ' (' + groep[soort].size + ')', '');
    for (const [sleutel, waar] of groep[soort]) {
      const w = [...waar];
      regels.push('- ' + sleutel + '  \n  _' + (w.length > 4 ? w.slice(0, 4).join(', ') + ' en ' + (w.length - 4) + ' meer' : w.join(', ')) + '_');
    }
    regels.push('');
  }
  if (linkcheck.length) {
    regels.push('## Links die niet werken (' + linkcheck.length + ')', '');
    linkcheck.forEach(l => regels.push('- ' + l.href + ': ' + (l.status ? 'HTTP ' + l.status : 'niet bereikbaar vanaf hier (' + l.fout + '); kan aan het netwerk van de sandbox liggen, controleer met curl of in een browser') + ' (op ' + l.op.map(p => new URL(p).pathname).join(', ') + ')'));
    regels.push('');
  }
  if (!opt.extern) regels.push('Externe links zijn niet nagekeken (gebruik --extern).');
  fs.writeFileSync(path.join(UIT, 'rapport.md'), regels.join('\n'));
  console.log('Klaar: ' + path.join(UIT, 'rapport.md'));
})().catch(e => { console.error(e); process.exit(1); });
