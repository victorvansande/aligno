#!/usr/bin/env node
// Runs tools/align-test.js (the alignment engine's test scenes) in headless
// Chromium and fails when a case comes out wrong: real cases must be certain
// and off by less than 0.3%, the doubtful ones (blank wall, tiles, another
// place) must stay uncertain (DESIGN.md §18).
//
//   node tools/align-run.cjs
const { spawn } = require('child_process');
const path = require('path');

function loadPlaywright() {
  for (const t of ['playwright', '/opt/node22/lib/node_modules/playwright']) {
    try { return require(t); } catch {}
  }
  console.error('align-run: Playwright not found (npm i -g playwright)');
  process.exit(2);
}
const { chromium } = loadPlaywright();
const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || 5201);
const URL = `http://localhost:${PORT}/`;

function ping() {
  return new Promise((resolve) => {
    const req = require('http').get(URL, (res) => { res.resume(); resolve(res.statusCode === 200); });
    req.on('error', () => resolve(false));
    req.setTimeout(1000, () => { req.destroy(); resolve(false); });
  });
}

(async () => {
  const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  let browser;
  try {
    for (let i = 0; i < 50 && !(await ping()); i++) await new Promise((r) => setTimeout(r, 100));
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(URL, { waitUntil: 'networkidle' });
    const cases = await page.evaluate(async () => {
      Object.assign(window, { awCall, grayPyramid, crop34, certain });
      await import('/tools/align-test.js');
      return alignTest.run();
    });
    let bad = 0;
    for (const c of cases) {
      const ok = c.expect === 'certain' ? c.certain && c.errPct < 0.3 : !c.certain;
      if (!ok) bad++;
      console.log((ok ? 'ok   ' : 'FAIL ') + c.name + (c.errPct !== undefined ? ' (' + c.errPct + '%)' : ''));
    }
    if (errors.length) { console.log('page errors: ' + errors.join('; ')); bad++; }
    if (bad) { console.log('align-run failed: ' + bad + ' of ' + cases.length); process.exitCode = 1; }
    else console.log('align-run ok: ' + cases.length + ' cases');
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
})().catch((e) => { console.error('align-run: ' + e.message); process.exit(1); });
