'use strict';

const APP_VERSION = 'v58';
/* --- Storage: IndexedDB with a projects store and a photos store (Blobs). --- */
const DB_NAME = 'aligno';
let db = null;

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 2);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains('projects')) d.createObjectStore('projects', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('photos')) {
        const s = d.createObjectStore('photos', { keyPath: 'id' });
        s.createIndex('byProject', 'projectId');
      }
    };
    req.onsuccess = () => { db = req.result; resolve(db); };
    req.onerror = () => reject(req.error);
  });
}
function store(name, mode) { return db.transaction(name, mode).objectStore(name); }
function reqP(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }

const dbProjects = () => reqP(store('projects', 'readonly').getAll());
const dbGetProject = (id) => reqP(store('projects', 'readonly').get(id));
const dbPutProject = (p) => reqP(store('projects', 'readwrite').put(p));
const dbDelProject = (id) => reqP(store('projects', 'readwrite').delete(id));
const dbAddPhoto = (ph) => reqP(store('photos', 'readwrite').put(ph));
const dbDelPhoto = (id) => reqP(store('photos', 'readwrite').delete(id));
const dbPhotoCount = (pid) => reqP(store('photos', 'readonly').index('byProject').count(IDBKeyRange.only(pid)));

async function photosOf(p) {
  const rows = await reqP(store('photos', 'readonly').index('byProject').getAll(IDBKeyRange.only(p.id)));
  const leftovers = (p.photos || []).map(ph => ({ id: ph.id, projectId: p.id, ts: ph.ts, dataUrl: ph.dataUrl }));
  return rows.concat(leftovers).sort((a, b) => (a.ts || 0) - (b.ts || 0));
}

function dataUrlToBlob(u) {
  const i = u.indexOf(',');
  const mime = ((u.slice(0, i).match(/data:([^;]+)/) || [])[1]) || 'image/jpeg';
  const bin = atob(u.slice(i + 1));
  const arr = new Uint8Array(bin.length);
  for (let j = 0; j < bin.length; j++) arr[j] = bin.charCodeAt(j);
  return new Blob([arr], { type: mime });
}

async function migrate() {
  const projects = await dbProjects();
  for (const p of projects) {
    if (!p.photos || !p.photos.length) continue;
    const remaining = [];
    for (const ph of p.photos) {
      try {
        const blob = dataUrlToBlob(ph.dataUrl);
        await dbAddPhoto({ id: ph.id || uid(), projectId: p.id, ts: ph.ts || Date.now(), blob });
      } catch (e) { remaining.push(ph); }
    }
    if (remaining.length) p.photos = remaining; else delete p.photos;
    try { await dbPutProject(p); } catch (e) {}
  }
}

const urlCache = new Map();
function urlFor(ph, kind) {
  if (ph.dataUrl) return ph.dataUrl;
  const useThumb = kind === 'thumb' && ph.thumb;
  const key = ph.id + (useThumb ? ':t' : ':f');
  if (!urlCache.has(key)) urlCache.set(key, URL.createObjectURL(useThumb ? ph.thumb : ph.blob));
  return urlCache.get(key);
}
function dropUrls(id) {
  [':t', ':f'].forEach(s => {
    const k = id + s;
    if (urlCache.has(k)) { try { URL.revokeObjectURL(urlCache.get(k)); } catch (e) {} urlCache.delete(k); }
  });
}

/* --- Small helpers: ids, DOM lookup, dates, escaping. --- */
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const $ = (id) => document.getElementById(id);

function fmtAgo(ts) {
  if (!ts) return '';
  const d = Math.floor((Date.now() - ts) / 86400000);
  if (d <= 0) return 'today';
  if (d === 1) return 'yesterday';
  if (d < 7) return d + ' days ago';
  if (d < 14) return '1 week ago';
  if (d < 60) return Math.floor(d / 7) + ' weeks ago';
  if (d < 365) return Math.floor(d / 30) + ' months ago';
  const y = Math.floor(d / 365);
  return y === 1 ? '1 year ago' : y + ' years ago';
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function fmtDate(ts) {
  const dt = new Date(ts);
  const s = MONTHS[dt.getMonth()] + ' ' + dt.getDate();
  return dt.getFullYear() === new Date().getFullYear() ? s : s + " '" + String(dt.getFullYear()).slice(2);
}
function fmtFullDate(ts) {
  try { return new Date(ts).toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); }
  catch (e) { return fmtDate(ts); }
}
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

/* --- Photo origin badges (taken in app vs imported). --- */
function isImported(ph) { return ph && ph.src === 'import'; }
function srcIcon(ph) {
  return isImported(ph)
    ? '<svg class="srcic" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3.5"/><circle cx="8.5" cy="9" r="1.7"/><path d="M21 15.5l-5.5-5.5L5 21"/></svg>'
    : '<svg class="srcic" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19V8a2 2 0 0 0-2-2h-3l-2-3H8L6 6H3a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h18a2 2 0 0 0 2-2z"/><circle cx="12" cy="13" r="4"/></svg>';
}
function srcLabel(ph) { return isImported(ph) ? 'Imported' : 'Taken in app'; }

/* --- Illustrations for examples, the landing demo and empty states. ---
   One set, one style (DESIGN.md §15): 40×40, flat shapes, a pastel scene
   per subject, light from the top left, and the subject anchored at the same
   spot in every frame, because that is what Aligno is about. */
const svg40 = (body) => '<svg viewBox="0 0 40 40" aria-hidden="true">' + body + '</svg>';
const f1 = (n) => n.toFixed(1);

function plantIll(g) {
  const h = 5 + g * 19, top = 29 - h;
  const n = 1 + Math.round(g * 4);
  let leaves = '';
  for (let i = 0; i < n; i++) {
    const t = (i + 1) / (n + 1), y = 29 - t * h, side = i % 2 ? -1 : 1, s = 0.55 + g * 0.6 * (1 - t * 0.35);
    leaves += '<path transform="translate(20 ' + f1(y) + ') scale(' + (side * s).toFixed(2) + ' ' + s.toFixed(2) + ') rotate(-24)" d="M0 0c2.6-3.2 7.4-3.8 10-1.2C7.4 1.8 2.8 2.6 0 0z" fill="' + (side > 0 ? '#58B07E' : '#469C6B') + '"/>';
  }
  const bloom = g > 0.8
    ? '<g transform="translate(20 ' + f1(top) + ')"><circle cx="-1.6" r="1.7" fill="#F49AB4"/><circle cx="1.6" r="1.7" fill="#F49AB4"/><circle cy="-1.6" r="1.7" fill="#F7AEC3"/><circle cy="1.5" r="1.7" fill="#EE86A4"/><circle r="1" fill="#FFD66B"/></g>'
    : '<circle cx="20" cy="' + f1(top) + '" r="1.1" fill="#6CC08F"/>';
  return svg40(
    '<rect width="40" height="40" fill="#EAF3EC"/><rect x="3" y="3" width="13" height="16" rx="2" fill="#F6FBF7"/>' +
    '<rect y="35.5" width="40" height="4.5" fill="#DCCDB2"/><ellipse cx="20" cy="35.8" rx="7.5" ry="1" fill="#000" opacity=".1"/>' +
    '<path d="M20 29C19 ' + f1(29 - h * 0.45) + ' 21 ' + f1(29 - h * 0.7) + ' 20 ' + f1(top) + '" stroke="#3E8A5A" stroke-width="1.3" fill="none" stroke-linecap="round"/>' +
    leaves + bloom +
    '<path d="M14.6 30h10.8l-1.3 5.7h-8.2z" fill="#C8784C"/><rect x="13.6" y="28" width="12.8" height="2.6" rx="1" fill="#B5653C"/>' +
    '<path d="M16.3 31l.7 4" stroke="#E2A27A" stroke-width=".9" stroke-linecap="round" opacity=".7"/>'
  );
}

function personIll(g) {
  const H = 13 + g * 14, feet = 35, head = 3 + g * 0.6, x = 23;
  const headY = feet - H + head, shoulder = headY + head + 0.6, hip = shoulder + (H - head * 2) * 0.48;
  const marks = [0.25, 0.6].filter(m => m < g - 0.01)
    .map(m => '<path d="M8 ' + f1(feet - (13 + m * 14)) + 'h6" stroke="#C9688A" stroke-width=".9" stroke-linecap="round"/>').join('');
  let ticks = '';
  for (let y = 9; y < 35; y += 3) ticks += '<path d="M8 ' + y + 'h' + (y % 6 === 0 ? 3 : 1.8) + '" stroke="#E4BFCB" stroke-width=".6"/>';
  return svg40(
    '<rect width="40" height="40" fill="#FBF0F3"/><rect x="6" y="4" width="8" height="31" rx="1" fill="#F6E1E7"/>' + ticks + marks +
    '<path d="M7 ' + f1(feet - H) + 'h22" stroke="#C9688A" stroke-width=".8" stroke-dasharray="1.2 1.2" opacity=".55"/>' +
    '<rect y="35" width="40" height="5" fill="#EAD8C8"/><ellipse cx="' + x + '" cy="35.2" rx="5" ry=".8" fill="#000" opacity=".1"/>' +
    '<rect x="' + (x - 2.4) + '" y="' + f1(hip) + '" width="2.1" height="' + f1(feet - hip) + '" rx="1" fill="#55679E"/>' +
    '<rect x="' + (x + 0.3) + '" y="' + f1(hip) + '" width="2.1" height="' + f1(feet - hip) + '" rx="1" fill="#4A5B8F"/>' +
    '<rect x="' + (x - 3.4) + '" y="' + f1(shoulder) + '" width="6.8" height="' + f1(hip - shoulder + 1) + '" rx="2.2" fill="#E77FA0"/>' +
    '<circle cx="' + x + '" cy="' + f1(headY) + '" r="' + f1(head) + '" fill="#F2C6A6"/>' +
    '<path d="M' + f1(x - head) + ' ' + f1(headY) + 'a' + f1(head) + ' ' + f1(head) + ' 0 0 1 ' + f1(head * 2) + ' 0c-1.6-1-3.2-1.2-' + f1(head * 2) + ' 0z" fill="#5C3F31"/>'
  );
}

// A house from bare studs (0) to finished with a garden (4), always on the same slab.
function buildIll(stage) {
  const sky = '<rect width="40" height="40" fill="#E4EEF9"/><circle cx="32" cy="8.5" r="5" fill="#FFD27A" opacity=".25"/><circle cx="32" cy="8.5" r="3.2" fill="#FFD27A"/>' +
    '<rect y="30" width="40" height="10" fill="#CFBD95"/><rect y="29.4" width="40" height="1.4" fill="#9EC07E"/>' +
    '<rect x="9" y="28.8" width="22" height="1.6" fill="#B9B6AF"/>';
  const crane = '<path d="M3 30V9h1.4v21M4.4 9.6h11" stroke="#E2A23B" stroke-width="1.1" fill="none"/><path d="M14 9.6v3.4" stroke="#7A7A80" stroke-width=".5"/>';
  const lumber = '<rect x="32" y="27.4" width="5.6" height=".8" fill="#C99A63"/><rect x="32.4" y="28.3" width="5.6" height=".8" fill="#B98852"/><rect x="32" y="29.2" width="5.6" height=".8" fill="#C99A63"/>';
  const roof = (a, b) => '<path d="M8 19.8L20 11l12 8.8z" fill="' + a + '"/><path d="M20 11l12 8.8h-3.4z" fill="' + b + '"/>';
  const windows = (fill) => '<rect x="12.2" y="21.6" width="3.8" height="3.4" rx=".4" fill="' + fill + '"/><rect x="24" y="21.6" width="3.8" height="3.4" rx=".4" fill="' + fill + '"/>';
  if (stage <= 1) {
    let studs = '';
    [10, 13.7, 17.4, 21.1, 24.8, 28.6].forEach(x => { studs += '<rect x="' + x + '" y="20.2" width="1.2" height="8.6" fill="#C99A63"/>'; });
    const rafters = stage === 1
      ? '<path d="M9.5 19.4L20 11.8 30.5 19.4M20 12v7M14.8 15.6v3.6M25.2 15.6v3.6" stroke="#B98852" stroke-width="1.1" fill="none" stroke-linejoin="round"/>'
      : '';
    return svg40(sky + (stage === 1 ? crane : '') + studs + '<rect x="10" y="19" width="19.8" height="1.2" fill="#B98852"/>' + rafters + lumber);
  }
  if (stage === 2) {
    return svg40(sky + crane + '<rect x="10" y="19" width="20" height="9.8" fill="#D9BD8E"/><rect x="10" y="19" width="5" height="9.8" fill="#E2C99E"/>' +
      roof('#8E929C', '#7E828C') + windows('#6F5A44') + '<rect x="18" y="23.6" width="4" height="5.2" fill="#6F5A44"/>' + lumber);
  }
  const walls = '<rect x="10" y="19" width="20" height="9.8" fill="#F4E8D6"/><rect x="10" y="19" width="5" height="9.8" fill="#EBDDC8"/>' +
    '<rect x="25.6" y="11.5" width="2.6" height="5" fill="#A9483A"/>' + roof('#C8573C', '#B24A33') + windows('#A9D0EE');
  if (stage === 3) {
    return svg40(sky + walls + '<rect x="18" y="23.6" width="4" height="5.2" fill="#6F5A44"/>' +
      '<path d="M7.6 30V16.5M12.4 30V16.5M7.6 21h4.8M7.6 25.5h4.8" stroke="#9A9AA0" stroke-width=".6"/>');
  }
  return svg40(sky + walls + '<rect x="18" y="23.6" width="4" height="5.2" rx=".6" fill="#8A6643"/>' +
    '<rect x="34.4" y="25" width="1" height="5" fill="#8A6643"/><circle cx="34.9" cy="23.6" r="3" fill="#5FAE6E"/><circle cx="34" cy="22.7" r="1.2" fill="#77C185"/>' +
    '<circle cx="6" cy="28.6" r="1.6" fill="#5FAE6E"/><circle cx="5.5" cy="28.1" r=".7" fill="#77C185"/>');
}

// Fitness progress, front view against a wall: shoulders and arms grow, the
// waist narrows, the person stands on the same spot in every frame.
function fitIll(g) {
  const sh = 5.4 + g * 2.4, wa = 4.7 - g * 0.9, arm = 2.2 + g * 1.3, f = f1;
  const torso = 'M' + f(20 - sh) + ' 14.6Q' + f(20 - sh) + ' 12.6 ' + f(22 - sh) + ' 12.6H' + f(18 + sh) + 'Q' + f(20 + sh) + ' 12.6 ' + f(20 + sh) + ' 14.6L' + f(20 + wa) + ' 23H' + f(20 - wa) + 'z';
  return svg40(
    '<rect width="40" height="40" fill="#EEF0F6"/><rect x="5" y="3" width="30" height="31" rx="2" fill="#F7F8FB"/>' +
    '<rect y="34.5" width="40" height="5.5" fill="#D9D2C6"/><ellipse cx="20" cy="34.8" rx="6.5" ry=".9" fill="#000" opacity=".1"/>' +
    '<path d="M' + f(20 - sh + 1) + ' 14.2L' + f(19.2 - sh) + ' 24" stroke="#F2C6A6" stroke-width="' + f(arm) + '" stroke-linecap="round"/>' +
    '<path d="M' + f(19 + sh) + ' 14.2L' + f(20.8 + sh) + ' 24" stroke="#E3AF8D" stroke-width="' + f(arm) + '" stroke-linecap="round"/>' +
    '<rect x="18.9" y="10.8" width="2.2" height="2.4" fill="#E3AF8D"/><circle cx="20" cy="8.8" r="2.9" fill="#F2C6A6"/>' +
    '<path d="M17.1 8.6a2.9 2.9 0 0 1 5.8 0c-1.5-1.1-3.6-1.3-5.8 0z" fill="#5C3F31"/>' +
    '<rect x="' + f(20.4 - wa) + '" y="26" width="2.4" height="8.4" rx="1" fill="#F2C6A6"/><rect x="' + f(17.2 + wa) + '" y="26" width="2.4" height="8.4" rx="1" fill="#E3AF8D"/>' +
    '<path d="' + torso + '" fill="#5B8DCF"/><path d="M' + f(20 + sh * 0.3) + ' 12.6H' + f(18 + sh) + 'Q' + f(20 + sh) + ' 12.6 ' + f(20 + sh) + ' 14.6L' + f(20 + wa) + ' 23H' + f(20 + wa * 0.3) + 'z" fill="#4E7DBD"/>' +
    '<path d="M' + f(19.7 - wa) + ' 22.6H' + f(20.3 + wa) + 'L' + f(20.6 + wa) + ' 27.2H20.7L20 25.4l-.7 1.8H' + f(19.4 - wa) + 'z" fill="#3E4A6B"/>' +
    '<rect x="' + f(20 - wa) + '" y="33.8" width="3" height="1.1" rx=".5" fill="#2F3546"/><rect x="' + f(17 + wa) + '" y="33.8" width="3" height="1.1" rx=".5" fill="#2F3546"/>'
  );
}

// Each example plays as a time-lapse in the new project sheet: the subject
// stays put and only the change moves, which is the whole point of Aligno.
const EXAMPLES = [
  { label: 'Building', desc: 'Bare studs to a finished home',
    when: ['Month 1', 'Month 2', 'Month 4', 'Month 6', 'Month 8'], frames: [0, 1, 2, 3, 4].map(buildIll) },
  { label: 'A child', desc: 'Same spot, every birthday',
    when: ['Age 2', 'Age 4', 'Age 6', 'Age 8', 'Age 10'], frames: [0.1, 0.3, 0.55, 0.8, 1].map(personIll) },
  { label: 'Fitness', desc: 'Same pose, same mirror, every week',
    when: ['Week 1', 'Week 4', 'Week 8', 'Week 12', 'Week 16'], frames: [0, 0.25, 0.5, 0.75, 1].map(fitIll) },
  { label: 'Plant', desc: 'Seedling to bloom',
    when: ['Week 1', 'Week 3', 'Week 6', 'Week 9', 'Week 12'], frames: [0.12, 0.35, 0.55, 0.8, 1].map(plantIll) }
];
// Placeholder ideas for the project name; a different one each time the sheet opens.
const NAME_IDEAS = ['Our house build', 'Kitchen renovation', 'Back garden through the year', "Baby's first year",
  'Beard growth', 'View from my window', 'Puppy growing up', 'Fitness progress', 'Vegetable patch', 'Attic conversion',
  'Street corner over the years', 'Tattoo healing', 'Hair growth', 'Treehouse build'];

function strip(frames) {
  return frames.map((f, j) => (j ? '<span class="ex-ar">›</span>' : '') + '<span class="ex-fr">' + f + '</span>').join('');
}
function renderExamples() {
  const el = $('exampleList');
  if (!el) return;
  el.innerHTML = EXAMPLES.map(e =>
    '<div class="ex"><span class="ex-anim">' +
    e.frames.map((f, j) => '<span class="ex-af' + (j ? '' : ' on') + '">' + f + '</span>').join('') + '</span>' +
    '<span class="ex-txt"><b>' + e.label + '</b><span>' + e.desc + '</span><span class="ex-when">' + e.when[0] + '</span></span></div>'
  ).join('');
  $('exampleDots').innerHTML = EXAMPLES.map((e, i) =>
    '<button class="ex-dot' + (i ? '' : ' on') + '" data-page="' + i + '" aria-label="' + e.label + '"></button>').join('');
}
/* The landing plays the house as a time-lapse, the same way the examples in
   New project do: one spot, only the change moves. It runs only while the
   landing is on screen. */
const ldDemo = { frame: 0, timer: null };
function renderLandingDemo() {
  const el = $('ldDemoAnim');
  if (!el) return;
  el.innerHTML = EXAMPLES[0].frames.map((f, j) => '<span class="ex-af' + (j ? '' : ' on') + '">' + f + '</span>').join('');
  ldDemo.frame = 0;
  ldDemoStep();
}
function ldDemoStep() {
  clearTimeout(ldDemo.timer);
  const n = EXAMPLES[0].frames.length, last = ldDemo.frame === n - 1;
  ldDemo.timer = setTimeout(() => {
    if (state.screen !== 'landing' || document.hidden) { ldDemo.timer = setTimeout(ldDemoStep, 1000); return; }
    ldDemo.frame = (ldDemo.frame + 1) % n;
    $('ldDemoAnim').querySelectorAll('.ex-af').forEach((f, j) => {
      const was = f.classList.contains('on');
      f.classList.toggle('on', j === ldDemo.frame);
      f.classList.toggle('was', was && j !== ldDemo.frame);
    });
    $('ldDemoWhen').textContent = EXAMPLES[0].when[ldDemo.frame];
    ldDemoStep();
  }, last ? 2200 : 1100);
}

/* --- Example pager: four swipeable pages, the visible one plays. --- */
const exPager = { page: 0, frame: 0, timer: null };
function exCards() { return $('exampleList').children; }
function exVisiblePage() {
  const list = $('exampleList'), cards = exCards();
  let best = 0;
  for (let i = 1; i < cards.length; i++) {
    if (Math.abs(cards[i].offsetLeft - list.scrollLeft) < Math.abs(cards[best].offsetLeft - list.scrollLeft)) best = i;
  }
  return best;
}
function exShowFrame(card, i) {
  const frs = card.querySelectorAll('.ex-af');
  frs.forEach((f, j) => {
    const was = f.classList.contains('on');
    f.classList.toggle('on', j === i);
    // The old frame stays under the new one until the new one has faded in.
    f.classList.toggle('was', was && j !== i);
  });
  const ex = EXAMPLES[[...exCards()].indexOf(card)];
  card.querySelector('.ex-when').textContent = ex.when[i];
}
function exSchedule() {
  clearTimeout(exPager.timer);
  const last = exPager.frame === EXAMPLES[exPager.page].frames.length - 1;
  // Hold the finished result a bit longer before starting over.
  exPager.timer = setTimeout(exStep, last ? 2200 : 1100);
}
function exStep() {
  if (!$('newModal').classList.contains('on')) { exPager.timer = null; return; }
  const card = exCards()[exPager.page];
  exPager.frame = (exPager.frame + 1) % EXAMPLES[exPager.page].frames.length;
  exShowFrame(card, exPager.frame);
  exSchedule();
}
function exStart() {
  const page = exVisiblePage();
  if (page !== exPager.page) {
    exShowFrame(exCards()[exPager.page], 0);
    exPager.page = page;
    $('exampleDots').querySelectorAll('.ex-dot').forEach((d, i) => d.classList.toggle('on', i === page));
  }
  exPager.frame = 0;
  exShowFrame(exCards()[page], 0);
  exSchedule();
}
function wireExamplePager() {
  const list = $('exampleList');
  let settle = null;
  list.addEventListener('scroll', () => {
    clearTimeout(settle);
    settle = setTimeout(() => { if (exVisiblePage() !== exPager.page) exStart(); }, 90);
  }, { passive: true });
  $('exampleDots').addEventListener('click', e => {
    const d = e.target.closest('[data-page]'); if (!d) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    list.scrollTo({ left: exCards()[+d.getAttribute('data-page')].offsetLeft, behavior: reduce ? 'auto' : 'smooth' });
  });
}

/* --- App state, theme and screen navigation. --- */
const state = { screen: 'landing', projectId: null, overlayMode: 'photo' };

// Light unless you chose otherwise in Settings (Auto follows the phone).
function themePref() { try { return localStorage.getItem('aligno_theme') || 'light'; } catch (e) { return 'light'; } }
function uiIsDark() {
  const t = themePref();
  if (t === 'dark') return true;
  if (t === 'light') return false;
  return !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
}
let darkSurface = false;
function setTheme(dark) {
  darkSurface = !!dark;
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.setAttribute('content', dark ? '#08080b' : (uiIsDark() ? '#0D0D12' : '#ffffff'));
}
function applyThemePref(t) {
  try { localStorage.setItem('aligno_theme', t); } catch (e) {}
  if (t === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', t);
  syncThemeSeg();
  setTheme(darkSurface);
}
function syncThemeSeg() {
  const t = themePref();
  document.querySelectorAll('[data-theme-opt]').forEach(b => b.classList.toggle('on', b.getAttribute('data-theme-opt') === t));
}

const screens = ['landing', 'home', 'project', 'camera', 'export', 'reminders', 'settings', 'aligner'];
// Going deeper slides in from the right, going back from the left, like
// native navigation; screens on the same level just fade.
const DEPTH = { landing: 0, home: 0, project: 1, settings: 1, export: 2, reminders: 2, camera: 2, aligner: 2 };
function show(name) {
  if (state.screen === 'camera' && name !== 'camera') stopCamera();
  if (state.screen === 'export' && name !== 'export') stopExportPreview();
  const from = DEPTH[state.screen], to = DEPTH[name];
  const dir = name === state.screen ? '' : to > from ? 'push' : to < from ? 'pop' : '';
  const fromEl = $('screen-' + state.screen), toEl = $('screen-' + name);
  // Page to page goes like iOS (navSlide); the camera and aligner keep their fade.
  const slide = !!dir && !nav.skip && navSlide(fromEl, toEl, dir);
  nav.skip = false;
  screens.forEach(s => {
    const el = $('screen-' + s);
    if (!el) return;
    const on = s === name;
    if (on && !el.classList.contains('active')) { el.classList.remove('push', 'pop', 'nav-done'); if (dir && !slide) el.classList.add(dir); }
    el.classList.toggle('active', on);
  });
  state.screen = name;
  setTheme(name === 'camera' || name === 'aligner');
  if (typeof syncHistory === 'function' && $('photoView')) syncHistory();
}

/* Navigation like iOS: a deeper page slides in over the whole width from the
   right while the page below moves a third to the left and darkens; back is
   the same path in reverse. With Aligno on an iPhone Home Screen you can also
   swipe back from the left edge: the page follows the finger, and a throw far
   enough completes it. */
const nav = { anim: null, done: null, skip: false, waiters: [] };
// Resolves once no page is sliding: heavy rendering waits for that, so it
// never interrupts a slide.
function navSettled() { return nav.anim ? new Promise(r => nav.waiters.push(r)) : Promise.resolve(); }
function navFlush() { const w = nav.waiters; nav.waiters = []; w.forEach(r => r()); }
const NAV_BACK = { project: 'home', settings: 'home', export: 'project', reminders: 'project' };
function navPlace(top, under, x, W) { // x: how far the top page is from its resting place
  top.style.transform = x > 0.5 ? 'translateX(' + x + 'px)' : '';
  under.style.transform = 'translateX(' + (-(W - x) * 0.3) + 'px)';
  under.style.setProperty('--shade', ((1 - x / W) * 0.18).toFixed(3));
}
function navCleanup(els) {
  els.forEach(el => { el.classList.remove('nav-top', 'nav-under', 'nav-keep'); el.classList.add('nav-done'); el.style.transform = ''; el.style.removeProperty('--shade'); });
}
function navSlide(fromEl, toEl, dir) {
  if (nav.done) nav.done(); // finish a slide that is still running
  if (!fromEl || !toEl || fromEl === toEl || reducedMotion() || !fromEl.classList.contains('screen') || !toEl.classList.contains('screen')) return false;
  const W = innerWidth, top = dir === 'push' ? toEl : fromEl, under = dir === 'push' ? fromEl : toEl;
  fromEl.classList.add('nav-keep');
  top.classList.add('nav-top'); under.classList.add('nav-under');
  const start = dir === 'push' ? W : 0, end = dir === 'push' ? 0 : W;
  navPlace(top, under, start, W);
  nav.done = () => { nav.done = null; if (nav.anim) { nav.anim.stop(); nav.anim = null; } navCleanup([fromEl, toEl]); navFlush(); };
  nav.anim = spring({ from: start, to: end, response: 0.42, onUpdate: x => navPlace(top, under, x, W),
    onDone: () => { nav.anim = null; if (nav.done) nav.done(); } });
  return true;
}
function wireEdgeBack() {
  // Only where the browser has no back gesture of its own (installed on iPhone).
  if (!IS_IOS || !isStandalone()) return;
  let id = null, x0 = 0, y0 = 0, on = false, vt = null, cur = null, under = null;
  document.addEventListener('pointerdown', e => {
    const back = NAV_BACK[state.screen];
    if (e.clientX > 18 || !back || openSheet() || $('photoView').classList.contains('on') || $('cmpView').classList.contains('on')) return;
    if (nav.done) nav.done();
    id = e.pointerId; x0 = e.clientX; y0 = e.clientY; on = false;
    vt = velocityTracker(); vt.add(e.clientX, e.timeStamp);
    cur = $('screen-' + state.screen); under = $('screen-' + back);
  }, true);
  document.addEventListener('pointermove', e => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - x0, dy = e.clientY - y0;
    vt.add(e.clientX, e.timeStamp);
    if (!on) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > dx) { id = null; return; }
      if (dx < 10) return;
      on = true;
      cur.classList.add('nav-top', 'nav-keep'); under.classList.add('nav-under', 'nav-keep');
      try { cur.setPointerCapture(id); } catch (er) {}
    }
    navPlace(cur, under, Math.max(0, dx), innerWidth);
  }, true);
  const end = e => {
    if (e.pointerId !== id) return;
    id = null;
    if (!on) return;
    const W = innerWidth, v = vt.get(), x = Math.max(0, e.clientX - x0), c = cur, u = under;
    const go = x + projectThrow(v, 0.99) > W * 0.5;
    nav.anim = spring({ from: x, to: go ? W : 0, v, response: 0.35, onUpdate: p => navPlace(c, u, p, W), onDone: () => {
      nav.anim = null;
      navCleanup([c, u]);
      if (go) { nav.skip = true; goBack(); }
      navFlush();
    } });
  };
  document.addEventListener('pointerup', end, true);
  document.addEventListener('pointercancel', end, true);
}

/* Sheets push the page back, like iOS: while a sheet is open the page behind
   shrinks a little with rounded corners; pulling the sheet down brings it
   forward along with the finger (--sheet-p, set in wireSheetDrag). */
function wireSheetDepth() {
  const sync = () => {
    const open = [...document.querySelectorAll('.modal-bg')].some(b => b.classList.contains('on') && !b.classList.contains('top'));
    document.body.classList.toggle('sheet-open', open);
    if (!open) document.body.style.removeProperty('--sheet-p');
  };
  const mo = new MutationObserver(sync);
  document.querySelectorAll('.modal-bg').forEach(el => mo.observe(el, { attributes: true, attributeFilter: ['class'] }));
}

/* Sheets are dialogs for screen readers and keyboards too: they announce
   themselves with their title, focus moves into the sheet when it opens and
   back to where it was when it closes, and everything behind the topmost
   sheet is inert (not reachable with Tab, not read out). */
function wireDialogs() {
  const bgs = [...document.querySelectorAll('.modal-bg')];
  bgs.forEach((bg, i) => {
    const sheet = bg.querySelector('.sheet'), h = sheet && sheet.querySelector('h2');
    if (!sheet) return;
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.tabIndex = -1;
    if (h) { if (!h.id) h.id = 'sheet-title-' + i; sheet.setAttribute('aria-labelledby', h.id); }
  });
  const back = [];
  const sync = () => {
    const open = bgs.filter(b => b.classList.contains('on'));
    const top = open.filter(b => b.classList.contains('top')).pop() || open.pop() || null;
    [...document.body.children].forEach(el => {
      if (el.matches('script, .toast, .update-pill')) return;
      el.inert = !!top && el !== top;
    });
    if (top && !top._focused) {
      top._focused = true;
      back.push(document.activeElement);
      // The sheet itself (no keyboard popping up), unless it already moved
      // focus inside, like Rename does with its field.
      const sheet = top.querySelector('.sheet');
      setTimeout(() => { if (!sheet.contains(document.activeElement)) sheet.focus({ preventScroll: true }); }, 80);
    }
    bgs.forEach(b => {
      if (!b.classList.contains('on') && b._focused) {
        b._focused = false;
        const el = back.pop();
        if (el && el.focus && document.contains(el) && !el.closest('[inert]')) el.focus({ preventScroll: true });
      }
    });
  };
  const mo = new MutationObserver(sync);
  bgs.forEach(b => mo.observe(b, { attributes: true, attributeFilter: ['class'] }));
}

/* Large titles, like iOS: a page starts with its name big at the top; once
   that scrolls away, the name appears small and centred in the bar. */
function wireLargeTitles() {
  document.querySelectorAll('.screen > .topbar > .ttl').forEach(ttl => {
    const content = ttl.closest('.screen').querySelector(':scope > .content');
    if (!content) return;
    const big = document.createElement('h1');
    big.className = 'large-title';
    big.setAttribute('aria-hidden', 'true');
    content.insertBefore(big, content.firstChild);
    const copy = () => { big.textContent = ttl.textContent; };
    copy();
    new MutationObserver(copy).observe(ttl, { childList: true, characterData: true, subtree: true });
  });
  document.addEventListener('scroll', e => {
    const c = e.target, big = c && c.querySelector && c.querySelector(':scope > .large-title');
    if (big) c.parentElement.classList.toggle('titled', c.scrollTop > big.offsetTop + big.offsetHeight - 8);
  }, { capture: true, passive: true });
}

/* --- Motion (DESIGN.md §8): everything you drag follows the finger 1:1 and,
   when let go, continues as a spring: from where it is right now, at the
   speed of the finger, to where the throw is heading. A spring can be
   grabbed again mid-way, so nothing ever has to finish before you can act. */
function reducedMotion() { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }
/* Springs as Apple describes them: response = roughly how many seconds to
   get there, damping 1 = no overshoot (the default), below 1 = a little
   bounce (only after a throw). Returns a handle: stop(), value, velocity.
   A timer finishes the job if frames stop running (page in the background),
   so a spring can never leave the interface stuck halfway. */
function spring(o) {
  const response = o.response || 0.35, damping = o.damping === undefined ? 1 : o.damping, to = o.to;
  const k = Math.pow(2 * Math.PI / response, 2), c = 4 * Math.PI * damping / response;
  const h = { value: o.from, velocity: o.v || 0, done: false, raf: 0, timer: 0 };
  const finish = () => {
    if (h.done) return;
    h.done = true; cancelAnimationFrame(h.raf); clearTimeout(h.timer);
    h.value = to; h.velocity = 0; o.onUpdate(to);
    if (o.onDone) o.onDone();
  };
  h.stop = () => { h.done = true; cancelAnimationFrame(h.raf); clearTimeout(h.timer); };
  if (reducedMotion() || o.from === to && !h.velocity) { finish(); return h; }
  const span = Math.max(1e-3, Math.abs(to - o.from), Math.abs(h.velocity) * 0.05);
  let last = performance.now();
  const step = now => {
    if (h.done) return;
    let dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
    // Small fixed steps keep the spring stable on any frame rate.
    while (dt > 0) {
      const s = Math.min(dt, 1 / 240), a = -k * (h.value - to) - c * h.velocity;
      h.velocity += a * s; h.value += h.velocity * s; dt -= s;
    }
    if (Math.abs(h.value - to) < span * 0.002 && Math.abs(h.velocity) < span * 0.02) { finish(); return; }
    o.onUpdate(h.value);
    h.raf = requestAnimationFrame(step);
  };
  h.raf = requestAnimationFrame(step);
  h.timer = setTimeout(finish, response * 4000 + 300);
  return h;
}
// Finger speed in px per second, from the last 80 ms of movement (not the
// average of the whole drag, which would ignore a quick flick at the end).
function velocityTracker() {
  const pts = [];
  return {
    add(x, t) { pts.push({ x, t }); while (pts.length > 2 && t - pts[0].t > 80) pts.shift(); },
    get() {
      if (pts.length < 2) return 0;
      const a = pts[0], b = pts[pts.length - 1];
      return b.t > a.t ? (b.x - a.x) / (b.t - a.t) * 1000 : 0;
    }
  };
}
// Where a throw would come to rest (Apple's scroll deceleration).
function projectThrow(v, rate) { rate = rate || 0.998; return (v / 1000) * rate / (1 - rate); }
// Past an edge the thing follows less and less: soft, never a hard stop.
function rubberband(over, dim) { const c = 0.55; return (over * dim * c) / (dim + c * Math.abs(over)); }
/* Haptics: a short tick on meaningful moments only (photo taken, a swipe
   that will delete, lined up). Android: the Vibration API. iPhone has none,
   but flipping a hidden switch (iOS 18 and later) gives the system tick; that
   only works during a tap, so on iPhone a tick without a tap stays silent. */
let hapticEl = null;
function haptic(ms) {
  if (navigator.vibrate) { try { navigator.vibrate(ms || 10); } catch (e) {} return; }
  if (!IS_IOS) return;
  try {
    if (!hapticEl) {
      hapticEl = document.createElement('label');
      hapticEl.className = 'haptic';
      hapticEl.setAttribute('aria-hidden', 'true');
      const i = document.createElement('input');
      i.type = 'checkbox'; i.setAttribute('switch', ''); i.tabIndex = -1;
      hapticEl.appendChild(i);
      hapticEl.addEventListener('click', e => e.stopPropagation());
      document.body.appendChild(hapticEl);
    }
    hapticEl.click();
  } catch (e) {}
}

/* --- Home: project list, due badges, swipe to delete. --- */
function reminderInterval(p) {
  return { daily: 1, weekly: 7, monthly: 30 }[String((p && p.reminder) || '').toLowerCase()] || 0;
}
function isDue(p, last) {
  const iv = reminderInterval(p);
  if (!iv) return false;
  if (!last) return true;
  return (Date.now() - last.ts) / 86400000 >= iv;
}

async function renderHome() {
  await navSettled(); // never rebuild the list while it slides into view
  const list = $('projectList');
  const projects = (await dbProjects()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  if (!projects.length) {
    list.innerHTML = '<div class="empty">' +
      '<div class="empty-strip">' + strip([buildIll(0), buildIll(2), buildIll(4)]) + '</div>' +
      '<h2>Start your first project</h2>' +
      '<p>One series of photos of the same subject, taken over time.</p></div>';
    return;
  }
  const cards = await Promise.all(projects.map(async (p, idx) => {
    const photos = await photosOf(p);
    const last = photos.length ? photos[photos.length - 1] : null;
    const thumb = last
      ? '<img class="pthumb" src="' + urlFor(last, 'thumb') + '" alt="">'
      : '<div class="pthumb"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19V8a2 2 0 0 0-2-2h-3l-2-3H8L6 6H3a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h18a2 2 0 0 0 2-2z"/><circle cx="12" cy="13" r="4"/></svg></div>';
    const n = photos.length;
    const due = isDue(p, last) ? '<span class="duechip">Due</span>' : '';
    return '<div class="pswipe" style="animation-delay:' + Math.min(idx * 40, 320) + 'ms">' +
      '<button class="pdel" data-del="' + p.id + '" aria-label="Delete ' + escapeHtml(p.name) + '"><span class="pdel-in"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg><span>Delete</span></span></button>' +
      '<div class="pcard" data-open="' + p.id + '" role="button" tabindex="0">' + thumb +
      '<div class="grow"><div class="nm">' + escapeHtml(p.name) + '</div>' +
      '<div class="mt">' + (n ? n + (n === 1 ? ' photo' : ' photos') + ' · ' + fmtAgo(last.ts) : 'No photos yet') + due + '</div></div>' +
      '<span class="chev"><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg></span></div></div>';
  }));
  list.innerHTML = cards.join('');
  setDueBadge(cards.filter(c => c.indexOf('class="duechip"') >= 0).length);
  list.querySelectorAll('.pswipe').forEach(wireSwipeCard);
  list.querySelectorAll('[data-del]').forEach(el => {
    el.addEventListener('click', () => deleteProjectFromHome(el.getAttribute('data-del')));
  });
}

/* Swipe to delete, like iOS Mail: the red layer lies behind the whole card,
   the card slides off it, and the trash icon grows with the drag (--p).
   A quick flick opens or closes; dragging past the button meets resistance. */
const SWIPE_W = 88;
// Puts the card at x (0 = closed, -SWIPE_W = open); the trash icon follows (--p).
function setSwipe(wrap, x) {
  const card = wrap.querySelector('.pcard');
  wrap._x = x;
  card.style.transition = 'none';
  wrap.style.setProperty('--p', Math.min(1, Math.max(0, -x / SWIPE_W)).toFixed(3));
  if (Math.abs(x) < 0.5) { card.style.transform = ''; wrap.classList.remove('sw'); }
  else { wrap.classList.add('sw'); card.style.transform = 'translateX(' + x + 'px)'; }
}
// Lets the card spring to open or closed, from where it is, at speed v (px/s).
function settleSwipe(wrap, open, v) {
  if (wrap._spring) wrap._spring.stop();
  wrap._swOpen = open;
  wrap._spring = spring({ from: wrap._x || 0, to: open ? -SWIPE_W : 0, v: v || 0, response: 0.32,
    damping: Math.abs(v || 0) > 400 ? 0.92 : 1, onUpdate: x => setSwipe(wrap, x) });
}
function closeOtherSwipes(except) {
  document.querySelectorAll('.pswipe').forEach(w => {
    if (w !== except && w._swOpen) settleSwipe(w, false, 0);
  });
}
function wireSwipeCard(wrap) {
  const link = wrap.querySelector('[data-open]');
  let startX = 0, startY = 0, baseX = 0, x = 0, dragging = false, moved = false, armed = false, id = null, vt = null;
  wrap._swOpen = false; wrap._x = 0;
  wrap.addEventListener('pointerdown', e => {
    if (e.target.closest('.pdel')) return;
    // Grabbed while still moving: continue from where it is now.
    if (wrap._spring) wrap._spring.stop();
    dragging = true; moved = false; id = e.pointerId;
    startX = e.clientX; startY = e.clientY; baseX = wrap._x || 0; x = baseX;
    armed = baseX < -SWIPE_W / 2;
    vt = velocityTracker(); vt.add(e.clientX, e.timeStamp);
    closeOtherSwipes(wrap);
  });
  wrap.addEventListener('pointermove', e => {
    if (!dragging || e.pointerId !== id) return;
    const dx = e.clientX - startX, dy = e.clientY - startY;
    if (!moved && Math.hypot(dx, dy) < 8) return;
    if (!moved && Math.abs(dy) > Math.abs(dx)) { dragging = false; return; }
    if (!moved) { moved = true; try { wrap.setPointerCapture(id); } catch (er) {} }
    let nx = baseX + dx;
    if (nx < -SWIPE_W) nx = -SWIPE_W + rubberband(nx + SWIPE_W, wrap.offsetWidth);
    if (nx > 0) nx = rubberband(nx, wrap.offsetWidth);
    x = nx;
    vt.add(e.clientX, e.timeStamp);
    const nowArmed = x < -SWIPE_W / 2;
    if (nowArmed !== armed) { armed = nowArmed; haptic(6); }
    setSwipe(wrap, x);
  });
  function endDrag(e) {
    if (!dragging || (e && e.pointerId !== id)) return;
    dragging = false;
    if (!moved) return;
    // Where the throw is heading decides, not where the finger let go.
    const v = vt.get();
    settleSwipe(wrap, x + projectThrow(v, 0.985) < -SWIPE_W / 2, v);
    // Swallow only the click that the drag itself may produce.
    link._justSwiped = true;
    setTimeout(() => { link._justSwiped = false; }, 250);
  }
  wrap.addEventListener('pointerup', endDrag);
  wrap.addEventListener('pointercancel', e => { if (dragging && e.pointerId === id) { dragging = false; settleSwipe(wrap, false, 0); } });
  link.addEventListener('click', (e) => {
    if (link._justSwiped) { link._justSwiped = false; e.preventDefault(); e.stopPropagation(); return; }
    if (wrap._swOpen) { settleSwipe(wrap, false, 0); return; }
    openProject(link.getAttribute('data-open'));
  });
}
// After a confirmed delete the card slides out and the list closes the gap.
function collapseCard(wrap) {
  return new Promise(resolve => {
    if (!wrap || !wrap.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) { resolve(); return; }
    const card = wrap.querySelector('.pcard');
    const h = wrap.offsetHeight, mb = parseFloat(getComputedStyle(wrap).marginBottom) || 0;
    card.style.transition = 'transform .24s cubic-bezier(.4,0,1,1)';
    card.style.transform = 'translateX(-110%)';
    wrap.style.setProperty('--p', 1);
    const a = wrap.animate([{ height: h + 'px', marginBottom: mb + 'px', opacity: 1 }, { height: '0px', marginBottom: '0px', opacity: 0 }],
      { duration: 260, delay: 160, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
    // Never let the delete wait on an animation (a hidden page may not run it).
    const t = setTimeout(resolve, 600);
    a.onfinish = () => { clearTimeout(t); resolve(); };
  });
}
// Removes a project with all its photos (legacy photos live inside the project record).
async function deleteProjectData(id) {
  const p = await dbGetProject(id);
  const photos = p ? await photosOf(p) : [];
  for (const ph of photos) {
    if (!ph.dataUrl) { try { await dbDelPhoto(ph.id); } catch (e) {} }
    dropUrls(ph.id);
  }
  await dbDelProject(id);
  if (state.projectId === id) state.projectId = null;
}
async function deleteProjectFromHome(id) {
  const p = await dbGetProject(id);
  const ok = await confirmSheet('Delete “' + ((p && p.name) || 'this project') + '”?', 'All its photos will be permanently removed from this device.', 'Delete project');
  if (!ok) { closeOtherSwipes(null); return; }
  const btn = document.querySelector('[data-del="' + id + '"]');
  await collapseCard(btn && btn.closest('.pswipe'));
  await deleteProjectData(id);
  renderHome();
}

/* --- Project screen: hero, photo grid, due banner. --- */
let projPhotos = [];

async function openProject(id) {
  state.projectId = id;
  const p = await dbGetProject(id);
  if (!p) { show('home'); renderHome(); return; }
  $('projTitle').textContent = p.name;
  const photos = await photosOf(p);
  projPhotos = photos;
  const last = photos.length ? photos[photos.length - 1] : null;

  $('dueBanner').innerHTML = isDue(p, last)
    ? '<div class="due-banner" id="dueGo">' +
      '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>' +
      '<span><b>Photo due.</b> Keep the series going with the next shot.</span>' +
      '<span class="go"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span></div>'
    : '';
  const dueGo = $('dueGo');
  if (dueGo) dueGo.addEventListener('click', openCamera);
  const iv = reminderInterval(p);
  if (iv && last && !isDue(p, last)) {
    const left = Math.ceil(iv - (Date.now() - last.ts) / 86400000);
    $('dueBanner').innerHTML = '<button class="nextchip" id="nextChip"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>' +
      'Next photo ' + (left <= 1 ? 'within a day' : 'in ' + left + ' days') + ' · ' + String(p.reminder).toLowerCase() + ' reminder</button>';
    $('nextChip').addEventListener('click', openReminders);
  }

  $('projMeta').textContent = photos.length >= 2 ? 'All photos' : (photos.length + (photos.length === 1 ? ' photo' : ' photos') + ' · chronological');
  renderProjectHero(photos);
  const grid = $('photoGrid');
  const empty = $('projEmpty');
  if (!photos.length) {
    grid.innerHTML = '';
    empty.innerHTML = '<div class="empty"><div class="ic"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19V8a2 2 0 0 0-2-2h-3l-2-3H8L6 6H3a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h18a2 2 0 0 0 2-2z"/><circle cx="12" cy="13" r="4"/></svg></div><h2>No photos yet</h2><p>Take your first photo below, or start from photos you already have.</p>' +
      '<div class="acts"><button class="btn ghost block" id="emptyImport"><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="9" r="1.8"/><path d="M21 15.5l-5.5-5.5L5 21"/></svg>Import existing photos</button></div></div>';
    $('emptyImport').addEventListener('click', () => beginImportForProject(id));
  } else {
    empty.innerHTML = '';
    grid.innerHTML = photos.map((ph, i) =>
      '<div class="ptile" data-i="' + i + '" role="button" tabindex="0" aria-label="Photo from ' + fmtFullDate(ph.ts) + '" style="animation-delay:' + Math.min(i * 30, 300) + 'ms"><img src="' + urlFor(ph, 'thumb') + '" alt=""><span class="day">' + srcIcon(ph) + fmtDate(ph.ts) + '</span></div>'
    ).join('');
  }
  show('project');
}

function renderProjectHero(photos) {
  const hero = $('projHero');
  if (!photos || photos.length < 2) { hero.innerHTML = ''; return; }
  const first = photos[0], last = photos[photos.length - 1];
  const days = Math.max(1, Math.round((last.ts - first.ts) / 86400000));
  hero.innerHTML =
    '<div class="hero"><div class="hero-row">' +
    '<figure class="hero-fig"><img src="' + urlFor(first, 'thumb') + '" alt=""><figcaption>' + srcIcon(first) + 'First</figcaption></figure>' +
    '<div class="hero-ar"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></div>' +
    '<figure class="hero-fig"><img src="' + urlFor(last, 'thumb') + '" alt=""><figcaption>' + srcIcon(last) + 'Latest</figcaption></figure>' +
    '</div><div class="hero-stats">' +
    '<div class="stat"><b>' + photos.length + '</b><span>photos</span></div>' +
    '<div class="stat"><b>' + days + '</b><span>' + (days === 1 ? 'day' : 'days') + '</span></div>' +
    '<div class="stat"><b>' + fmtDate(last.ts) + '</b><span>latest</span></div>' +
    '</div>' +
    '<button class="hero-cmp" id="heroCmp"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M12 4v16"/><path d="M8 10l-2 2 2 2M16 10l2 2-2 2"/></svg>Compare before &amp; after</button>' +
    '</div>';
  $('heroCmp').addEventListener('click', () => openCompare(0, photos.length - 1));
  hero.querySelector('.hero-row').addEventListener('click', () => openCompare(0, photos.length - 1));
}

/* --- Before/after compare: drag a divider across two photos of the series. --- */
const cmp = { a: 0, b: 0, slot: 'a', pos: 0.5, list: [], dragging: false };
function openCompare(a, b) {
  cmp.list = projPhotos.slice();
  if (cmp.list.length < 2) return;
  cmp.a = a; cmp.b = b; cmp.slot = 'b'; cmp.pos = 0.5;
  $('cmpStrip').innerHTML = cmp.list.map((ph, i) =>
    '<button class="cmp-th" data-ci="' + i + '"><img src="' + urlFor(ph, 'thumb') + '" alt=""><i class="ia">A</i><i class="ib">B</i></button>'
  ).join('');
  $('cmpView').classList.add('on');
  setTheme(true);
  cmpRender();
  const sel = $('cmpStrip').querySelector('.cmp-th.b');
  if (sel) sel.scrollIntoView({ block: 'nearest', inline: 'center' });
}
function closeCompare() {
  $('cmpView').classList.remove('on');
  setTheme(state.screen === 'camera' || state.screen === 'aligner');
}
function cmpFit() {
  const A = $('cmpA'), area = $('cmpArea'), st = $('cmpStage');
  const ar = (A.naturalWidth && A.naturalHeight) ? A.naturalWidth / A.naturalHeight : 3 / 4;
  const aw = area.clientWidth - 24, ah = area.clientHeight - 8;
  let w = aw, h = w / ar;
  if (h > ah) { h = ah; w = h * ar; }
  st.style.width = Math.max(50, Math.round(w)) + 'px';
  st.style.height = Math.max(50, Math.round(h)) + 'px';
  // A photo the other way round than "before" is shown whole, not cut off.
  [A, $('cmpB')].forEach(im => im.classList.toggle('fit', !!im.naturalWidth && turnedFor(im, w, h)));
}
function cmpSetPos(p) {
  cmp.pos = Math.max(0, Math.min(1, p));
  $('cmpB').style.clipPath = 'inset(0 0 0 ' + (cmp.pos * 100) + '%)';
  $('cmpLine').style.left = (cmp.pos * 100) + '%';
}
function cmpRender() {
  const A = cmp.list[cmp.a], B = cmp.list[cmp.b];
  const imA = $('cmpA');
  imA.onload = cmpFit;
  $('cmpB').onload = cmpFit;
  imA.src = urlFor(A, 'full');
  $('cmpB').src = urlFor(B, 'full');
  if (imA.complete) cmpFit();
  $('cmpSegA').textContent = fmtDate(A.ts);
  $('cmpSegB').textContent = fmtDate(B.ts);
  $('cmpSeg').querySelectorAll('[data-slot]').forEach(x => x.classList.toggle('on', x.getAttribute('data-slot') === cmp.slot));
  $('cmpStrip').querySelectorAll('.cmp-th').forEach(t => {
    const i = +t.getAttribute('data-ci');
    t.classList.toggle('a', i === cmp.a);
    t.classList.toggle('b', i === cmp.b);
  });
  cmpSetPos(cmp.pos);
}
function cmpPointer(e) {
  const r = $('cmpStage').getBoundingClientRect();
  cmpSetPos((e.clientX - r.left) / r.width);
}
async function shareCompare() {
  const A = cmp.list[cmp.a], B = cmp.list[cmp.b];
  if (!A || !B) return;
  try {
    const [ia, ib] = await Promise.all([loadImage(urlFor(A, 'full')), loadImage(urlFor(B, 'full'))]);
    const half = 720, ar = ia.naturalWidth / ia.naturalHeight || 0.75;
    const H = Math.round(Math.min(1280, half / ar)), gap = 8;
    const c = document.createElement('canvas'); c.width = half * 2 + gap; c.height = H;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, H);
    const drawHalf = (im, x) => {
      ctx.save(); ctx.beginPath(); ctx.rect(x, 0, half, H); ctx.clip();
      ctx.translate(x, 0); drawPhoto(ctx, im, half, H); ctx.restore();
    };
    drawHalf(ia, 0); drawHalf(ib, half + gap);
    const tag = (txt, x) => {
      ctx.font = '600 26px -apple-system, "Segoe UI", Roboto, sans-serif';
      const w = ctx.measureText(txt).width + 32;
      ctx.fillStyle = 'rgba(10,10,14,.6)';
      if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(x + 20, H - 70, w, 46, 23); ctx.fill(); } else ctx.fillRect(x + 20, H - 70, w, 46);
      ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x + 36, H - 47);
    };
    tag(fmtDate(A.ts), 0); tag(fmtDate(B.ts), half + gap);
    const blob = await toBlobP(c, 'image/jpeg', 0.9);
    const name = fileSafe($('projTitle').textContent) + '-before-after.jpg';
    const file = new File([blob], name, { type: 'image/jpeg' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Before & after' }).catch(() => {});
    } else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }
  } catch (e) { toast('Couldn’t make the before and after image. Try again.'); }
}
function wireCompare() {
  const st = $('cmpStage');
  st.addEventListener('pointerdown', e => { cmp.dragging = true; st.setPointerCapture && st.setPointerCapture(e.pointerId); cmpPointer(e); });
  st.addEventListener('pointermove', e => { if (cmp.dragging) cmpPointer(e); });
  ['pointerup', 'pointercancel'].forEach(t => st.addEventListener(t, () => { cmp.dragging = false; }));
  $('cmpClose').addEventListener('click', closeCompare);
  $('cmpShare').addEventListener('click', shareCompare);
  $('cmpSeg').addEventListener('click', e => {
    const b = e.target.closest('[data-slot]'); if (!b) return;
    cmp.slot = b.getAttribute('data-slot'); cmpRender();
  });
  $('cmpStrip').addEventListener('click', e => {
    const t = e.target.closest('[data-ci]'); if (!t) return;
    cmp[cmp.slot] = +t.getAttribute('data-ci'); cmpRender();
  });
  window.addEventListener('resize', () => { if ($('cmpView').classList.contains('on')) cmpFit(); });
}

/* --- Sheets: new project, confirm, project menu, rename. --- */
let newProjectAfterCreate = false;
function openNewProjectModal(thenCamera) {
  newProjectAfterCreate = !!thenCamera;
  $('projName').value = '';
  const ideas = NAME_IDEAS.filter(n => 'e.g. ' + n !== $('projName').placeholder);
  $('projName').placeholder = 'e.g. ' + ideas[Math.floor(Math.random() * ideas.length)];
  $('exampleList').scrollLeft = 0;
  $('newModal').classList.add('on');
  exStart();
}
function closeNewProjectModal() { $('newModal').classList.remove('on'); }
async function createProject() {
  const name = $('projName').value.trim() || 'Untitled project';
  const p = { id: uid(), name, createdAt: Date.now(), updatedAt: Date.now(), reminder: 'off' };
  await dbPutProject(p);
  closeNewProjectModal();
  state.projectId = p.id;
  if (newProjectAfterCreate) { openCamera(); } else { openProject(p.id); }
  renderHome();
}

let cfResolve = null;
function confirmSheet(title, msg, okLabel) {
  return new Promise(res => {
    cfResolve = res;
    $('cfTitle').textContent = title;
    $('cfMsg').textContent = msg;
    $('cfOk').textContent = okLabel || 'Confirm';
    $('cfModal').classList.add('on');
  });
}
function cfDone(v) {
  $('cfModal').classList.remove('on');
  if (cfResolve) { cfResolve(v); cfResolve = null; }
}

async function deleteCurrentProject() {
  if (!state.projectId) return;
  const ok = await confirmSheet('Delete this project?', 'All its photos will be permanently removed from this device.', 'Delete project');
  if (!ok) return;
  await deleteProjectData(state.projectId);
  show('home');
  renderHome();
}

function openProjectMore() {
  $('moreTitle').textContent = $('projTitle').textContent || 'Project';
  dbGetProject(state.projectId).then(p => {
    const r = String((p && p.reminder) || 'off');
    $('moreRemSub').textContent = r.charAt(0).toUpperCase() + r.slice(1).toLowerCase();
  });
  $('moreModal').classList.add('on');
}
function closeProjectMore() { $('moreModal').classList.remove('on'); }
function openRename() {
  $('renName').value = $('projTitle').textContent;
  $('renModal').classList.add('on');
  setTimeout(() => $('renName').focus(), 60);
}
async function saveRename() {
  const p = state.projectId ? await dbGetProject(state.projectId) : null;
  const nv = $('renName').value.trim();
  if (p && nv) {
    p.name = nv;
    p.updatedAt = Date.now();
    await dbPutProject(p);
    $('projTitle').textContent = nv;
    renderHome();
  }
  $('renModal').classList.remove('on');
}

/* --- Camera: live view, overlay modes (Fade, Edges, Blend), zoom, timer, level, capture. --- */
let stream = null, facing = 'environment', gridMode = 0, camHasOverlay = false;
let overlayRaw = null, overlayEdge = null;

function computeEdges(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxW = 900;
        const scale = Math.min(1, maxW / img.width);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, w, h);
        const s = ctx.getImageData(0, 0, w, h).data;
        const gray = new Float32Array(w * h);
        for (let i = 0, p = 0; i < s.length; i += 4, p++) gray[p] = 0.299 * s[i] + 0.587 * s[i + 1] + 0.114 * s[i + 2];
        const mag = new Float32Array(w * h);
        const ang = new Uint8Array(w * h);
        for (let y = 1; y < h - 1; y++) {
          for (let x = 1; x < w - 1; x++) {
            const i = y * w + x;
            const gx = -gray[i - 1 - w] + gray[i + 1 - w] - 2 * gray[i - 1] + 2 * gray[i + 1] - gray[i - 1 + w] + gray[i + 1 + w];
            const gy = -gray[i - w - 1] - 2 * gray[i - w] - gray[i - w + 1] + gray[i + w - 1] + 2 * gray[i + w] + gray[i + w + 1];
            mag[i] = Math.sqrt(gx * gx + gy * gy);
            let a = Math.atan2(gy, gx) * 180 / Math.PI; if (a < 0) a += 180;
            ang[i] = a < 22.5 || a >= 157.5 ? 0 : a < 67.5 ? 1 : a < 112.5 ? 2 : 3;
          }
        }
        const ea = new Uint8ClampedArray(w * h);
        const lo = 50, hi = 175, ER = 255, EG = 46, EB = 154;
        for (let y = 1; y < h - 1; y++) {
          for (let x = 1; x < w - 1; x++) {
            const i = y * w + x;
            const m = mag[i];
            if (m < lo) continue;
            const d = ang[i];
            let n1, n2;
            if (d === 0) { n1 = mag[i - 1]; n2 = mag[i + 1]; }
            else if (d === 1) { n1 = mag[i - w + 1]; n2 = mag[i + w - 1]; }
            else if (d === 2) { n1 = mag[i - w]; n2 = mag[i + w]; }
            else { n1 = mag[i - w - 1]; n2 = mag[i + w + 1]; }
            if (m < n1 || m < n2) continue;
            ea[i] = m >= hi ? 255 : Math.round((m - lo) / (hi - lo) * 255);
          }
        }
        const out = ctx.createImageData(w, h);
        const o = out.data;
        for (let y = 1; y < h - 1; y++) {
          for (let x = 1; x < w - 1; x++) {
            const i = y * w + x;
            let a = ea[i];
            const nb = Math.max(ea[i - 1], ea[i + 1], ea[i - w], ea[i + w]);
            if (nb * 0.85 > a) a = nb * 0.85;
            if (!a) continue;
            const p = i * 4;
            o[p] = ER; o[p + 1] = EG; o[p + 2] = EB; o[p + 3] = a;
          }
        }
        ctx.putImageData(out, 0, 0);
        resolve(c.toDataURL('image/png'));
      } catch (e) { reject(e); }
    };
    img.onerror = reject;
    img.src = dataUrl;
  });
}

function syncModeSeg() {
  $('omPhoto').classList.toggle('on', state.overlayMode === 'photo');
  $('omEdges').classList.toggle('on', state.overlayMode === 'edges');
  $('omDiff').classList.toggle('on', state.overlayMode === 'diff');
}
let overlaySource = 'project';
function hideOverlay() {
  overlayRaw = null; overlayEdge = null; camHasOverlay = false; overlaySource = 'project';
  const ov = $('overlay'); ov.removeAttribute('src'); ov.style.opacity = 0; ov.classList.remove('edges'); ov.classList.remove('diff');
  $('opRow').hidden = true; $('modeSeg').hidden = true;
  $('camLastThumb').hidden = true; $('camhint').hidden = hintDismissed('aligno_hint_spot');
  $('libChip').hidden = true;
  layoutCamera();
}
function setOverlay(raw, source) {
  overlayRaw = raw; overlayEdge = null; camHasOverlay = true;
  overlaySource = source || 'project';
  $('op').value = camPrefs.op; $('opv').textContent = camPrefs.op + '%';
  $('opRow').hidden = false; $('modeSeg').hidden = false;
  $('camLastThumb').src = raw; $('camLastThumb').hidden = false;
  $('camhint').hidden = true;
  $('libChip').hidden = overlaySource !== 'library';
  applyOverlay();
  layoutCamera();
}

/* Alignment score: a few times per second the live picture is compared with
   the last photo, both shrunk to 36×48 (brightness and outlines, normalised so
   that a lighter or darker day does not matter). The result fills the ring
   around the shutter; it turns green once the two line up. Plain arithmetic
   on pixels, no AI. Only while there is a photo to line up with. */
const ALIGN_W = 36, ALIGN_H = 48;
const align = { timer: 0, ref: null, refUrl: null, loading: null, ema: 0, ok: false, told: false, cv: null, cv2: null };
function alignFeatures(src, sx, sy, sw, sh) {
  if (!align.cv) {
    align.cv = Object.assign(document.createElement('canvas'), { width: ALIGN_W * 4, height: ALIGN_H * 4 });
    align.cv2 = Object.assign(document.createElement('canvas'), { width: ALIGN_W, height: ALIGN_H });
  }
  // Two steps down, so the small picture is a smooth average, not noise.
  const a = align.cv.getContext('2d'), b = align.cv2.getContext('2d', { willReadFrequently: true });
  a.drawImage(src, sx, sy, sw, sh, 0, 0, ALIGN_W * 4, ALIGN_H * 4);
  b.drawImage(align.cv, 0, 0, ALIGN_W, ALIGN_H);
  const d = b.getImageData(0, 0, ALIGN_W, ALIGN_H).data, n = ALIGN_W * ALIGN_H;
  const gray = new Float32Array(n), grad = new Float32Array(n);
  for (let i = 0; i < n; i++) gray[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  for (let y = 1; y < ALIGN_H - 1; y++) for (let x = 1; x < ALIGN_W - 1; x++) {
    const i = y * ALIGN_W + x;
    grad[i] = Math.hypot(gray[i + 1] - gray[i - 1], gray[i + ALIGN_W] - gray[i - ALIGN_W]);
  }
  return { gray, grad };
}
function ncc(p, q) {
  let mp = 0, mq = 0;
  for (let i = 0; i < p.length; i++) { mp += p[i]; mq += q[i]; }
  mp /= p.length; mq /= q.length;
  let s = 0, sp = 0, sq = 0;
  for (let i = 0; i < p.length; i++) { const a = p[i] - mp, b = q[i] - mq; s += a * b; sp += a * a; sq += b * b; }
  return sp && sq ? s / Math.sqrt(sp * sq) : 0;
}
function loadAlignRef() {
  const url = overlayRaw;
  if (!url || align.refUrl === url || align.loading === url) return;
  // A failed load is tried again, but not more than once a second.
  if (align.failUrl === url && Date.now() - align.failT < 1000) return;
  align.loading = url;
  const im = new Image();
  im.onload = () => {
    if (align.loading !== url) return;
    // Same centred cut the overlay shows: 3:4, or 4:3 for a landscape photo.
    const W = im.naturalWidth, H = im.naturalHeight, ar = W > H ? 4 / 3 : 3 / 4;
    let sw = W, sh = H;
    if (W / H > ar) sw = H * ar; else sh = W / ar;
    try { align.ref = alignFeatures(im, (W - sw) / 2, (H - sh) / 2, sw, sh); align.refUrl = url; } catch (e) { align.ref = null; }
    align.loading = null;
  };
  im.onerror = () => { if (align.loading === url) { align.loading = null; align.failUrl = url; align.failT = Date.now(); } };
  im.src = url;
}
/* How close the last certain measurement of the live guide says you are, as
   a weight: 0 = spot on, 1 = just off enough to mention (same units as the
   advice). Null without a recent certain measurement. */
function geoError() {
  const m = guide.sure;
  if (!m || Date.now() - m.t > 1500 || m.url !== overlayRaw) return null;
  const r = m.r;
  return Math.max(Math.abs(Math.log(r.s)) / 0.05, Math.abs(r.tx) / 0.04, Math.abs(r.ty) / 0.04, Math.abs(r.th) * 180 / Math.PI / 2.5);
}
/* Two measurements fill the ring: a quick comparison of the whole picture
   (several times a second, only high when you are very close), and the live
   guide's measurement of how far off you are (rises step by step as you get
   closer, and is not thrown by other light). The higher one counts; either
   one can turn it green. */
function alignTick() {
  const ring = $('alignRing'), v = $('video');
  const active = state.screen === 'camera' && camHasOverlay && !!stream && v.videoWidth > 0 && !document.hidden && !overlayTurned();
  if (!active) { ring.classList.remove('on', 'ok'); setShutterScore(null); align.ema = 0; align.ok = false; return; }
  loadAlignRef();
  // No (fresh) reference yet: show nothing rather than an old number.
  if (!align.ref || align.refUrl !== overlayRaw) { ring.classList.remove('on', 'ok'); setShutterScore(null); align.ema = 0; align.ok = false; return; }
  let raw;
  try {
    const k = viewCrop(v.videoWidth, v.videoHeight);
    const f = alignFeatures(v, k.sx, k.sy, k.sw, k.sh);
    raw = 0.5 * ncc(f.gray, align.ref.gray) + 0.5 * ncc(f.grad, align.ref.grad);
  } catch (e) { return; }
  align.ema = align.ema ? align.ema * 0.6 + raw * 0.4 : raw;
  const s = align.ema, ge = geoError();
  const ok = (align.ok ? s >= 0.74 : s >= 0.8) || (ge !== null && ge < (align.ok ? 0.8 : 0.5));
  if (ok && !align.ok) {
    haptic(10);
    if (!align.told) { align.told = true; camBadge('Lined up with your last photo'); }
  }
  align.ok = ok;
  let fill = Math.max(0.04, Math.min(1, (s - 0.3) / 0.5));
  if (ge !== null) fill = Math.max(fill, Math.min(1, Math.max(0.04, 1 - ge * 0.11)));
  ring.querySelector('circle').style.strokeDashoffset = String(100 - fill * 100);
  ring.classList.add('on');
  ring.classList.toggle('ok', ok);
  // Inside the shutter: how far along you are, a check once it lines up.
  const pct = Math.round(fill * 100);
  setShutterScore(ok ? 'ok' : pct + '%');
  $('shot').setAttribute('aria-label', ok ? 'Take photo, lined up with your last photo' : 'Take photo, lined up ' + pct + '%');
  // The first two times, say once what the ring means.
  if (!align.hinted && $('cbadge').hidden) {
    align.hinted = true;
    let n = 0; try { n = +localStorage.getItem('aligno_hint_ring') || 0; } catch (e) {}
    if (n < 2) {
      try { localStorage.setItem('aligno_hint_ring', String(n + 1)); } catch (e) {}
      camBadge('The ring shows how well you line up', 4000);
    }
  }
}
const CHECK_ICON = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
function setShutterScore(v) {
  const i = $('shot').querySelector('i');
  if (i._v === v) return;
  i._v = v;
  i.classList.toggle('ok', v === 'ok');
  i.innerHTML = v === 'ok' ? CHECK_ICON : (v || '');
}
function startAlignScore() { stopAlignScore(); align.timer = setInterval(alignTick, 200); guide.timer = setInterval(guideTick, 350); }
function stopAlignScore() {
  clearInterval(align.timer); align.timer = 0; align.ema = 0; align.ok = false; $('alignRing').classList.remove('on', 'ok');
  setShutterScore(null);
  clearInterval(guide.timer); guide.timer = 0; showGuide(null);
}

/* Live guide: says what to do to line up with the last photo ("Step back",
   "Move left", "Tilt right"), one thing at a time, the biggest first.
   Two sources, both only used when they are sure:
   - the motion sensor, compared with how the phone was tilted for the last
     photo: "Tilt left/right" (turned) and "Tilt up/down" (aimed higher or
     lower). A sensor reading is a fact, so this works on any scene.
   - the picture, compared with the last photo (see certain()): distance,
     sideways, and up/down. When the sensor says the aim is right, up/down
     means really moving the phone ("Move up"); when it is not, the tilt is
     the cause and "Tilt up/down" is said instead.
   Advice appears only when it comes out twice in a row; silent once the
   shutter ring is green. A tap hides it until the camera opens again. */
const LIVE_OPTS = { sMin: 0.8, sMax: 1.25, thMax: 10, shift: 10 };
const guide = { timer: 0, busy: false, refUrl: null, cand: null, streak: 0, shown: null, miss: 0, off: false, track: null, n: 0, refTilt: null };
const TILT_ROLL = 1.5, TILT_PITCH = 3; // degrees that count as "off"
const GUIDE_ARROW = d => '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
const GUIDES = {
  back: { t: 'Step back', i: GUIDE_ARROW('<path d="M4 4l5 5M20 4l-5 5M4 20l5-5M20 20l-5-5M9 5v4H5M15 5v4h4M9 19v-4H5M15 19v-4h4"/>') },
  closer: { t: 'Step closer', i: GUIDE_ARROW('<path d="M9 9L4 4M15 9l5-5M9 15l-5 5M15 15l5 5M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>') },
  left: { t: 'Move left', i: GUIDE_ARROW('<path d="M19 12H5M11 6l-6 6 6 6"/>') },
  right: { t: 'Move right', i: GUIDE_ARROW('<path d="M5 12h14M13 6l6 6-6 6"/>') },
  up: { t: 'Move up', i: GUIDE_ARROW('<path d="M12 19V5M6 11l6-6 6 6"/>') },
  down: { t: 'Move down', i: GUIDE_ARROW('<path d="M12 5v14M6 13l6 6 6-6"/>') },
  tiltR: { t: 'Tilt right', i: GUIDE_ARROW('<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v4h-4"/>') },
  tiltL: { t: 'Tilt left', i: GUIDE_ARROW('<path d="M4 12a8 8 0 1 0 2.3-5.7"/><path d="M4 4v4h4"/>') },
  tiltU: { t: 'Tilt up', i: GUIDE_ARROW('<path d="M4 19h16"/><path d="M12 16V5M8 9l4-4 4 4"/>') },
  tiltD: { t: 'Tilt down', i: GUIDE_ARROW('<path d="M4 5h16"/><path d="M12 8v11M8 15l4 4 4-4"/>') },
  turnSide: { t: 'Turn your phone sideways', i: GUIDE_ARROW('<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M21 10a7 7 0 0 0-3-5.5M21 4.5v2.4h-2.4"/>') },
  turnUp: { t: 'Hold your phone upright', i: GUIDE_ARROW('<rect x="3" y="7" width="18" height="10" rx="2"/><path d="M10 3a7 7 0 0 1 5.5 3M15.5 3.6v2.4h-2.4"/>') }
};
/* The last photo was taken the other way round (upright vs sideways): then
   it cannot be lined up, so the guide asks to turn the phone and the score
   stays off. */
function overlayTurned() {
  const o = $('overlay');
  // A computer cannot be turned, so it never asks (its camera stays 3:4).
  if (!matchMedia('(pointer: coarse)').matches) return false;
  return camHasOverlay && o.naturalWidth > 0 && (o.naturalWidth > o.naturalHeight) !== camLand();
}
function showGuide(k) {
  const el = $('guide');
  if (guide.shown === k) return;
  guide.shown = k;
  if (!k) { el.hidden = true; return; }
  el.innerHTML = GUIDES[k].i + '<span>' + GUIDES[k].t + '</span>';
  el.setAttribute('aria-label', GUIDES[k].t + '. Tap to hide');
  el.hidden = false;
}
// What the motion sensor says, compared with the last photo. Each entry has a
// weight e: 1 means just off enough to mention.
function tiltAdvice() {
  const ref = guide.refTilt, now = phoneTilt(), out = { roll: null, pitch: null };
  if (!ref || !now) return out;
  if (ref.roll !== null && ref.roll !== undefined && now.roll !== null) {
    let d = now.roll - ref.roll;
    d = ((d + 540) % 360) - 180;
    // Turned further clockwise than last time: tilt back to the left.
    if (Math.abs(d) < 30) out.roll = { k: d < 0 ? 'tiltL' : 'tiltR', e: Math.abs(d) / TILT_ROLL };
  }
  if (typeof ref.pitch === 'number') {
    const d = now.pitch - ref.pitch;
    // Aiming lower than last time: tilt up.
    if (Math.abs(d) < 40) out.pitch = { k: d > 0 ? 'tiltU' : 'tiltD', e: Math.abs(d) / TILT_PITCH };
  }
  return out;
}
// Which single piece of advice fits best; null when it is close enough.
// r is the picture measurement, or null when that was not certain.
function guideAdvice(r) {
  const t = tiltAdvice(), opts = [];
  if (t.roll) opts.push(t.roll);
  if (t.pitch) opts.push(t.pitch);
  if (r) {
    let tx = r.tx, th = r.th;
    // The front camera is shown mirrored: left and right swap on screen.
    if (facing === 'user') { tx = -tx; th = -th; }
    opts.push({ k: r.s > 1 ? 'back' : 'closer', e: Math.abs(Math.log(r.s)) / 0.05 });
    opts.push({ k: tx > 0 ? 'right' : 'left', e: Math.abs(tx) / 0.04 });
    // The sensor knows turning better than the picture; use the picture only without it.
    if (!t.roll) opts.push({ k: th > 0 ? 'tiltR' : 'tiltL', e: Math.abs(th) * 180 / Math.PI / 2.5 });
    // Up or down in the picture: a tilt when the sensor says so, else really move.
    if (!(t.pitch && t.pitch.e >= 1)) opts.push({ k: r.ty > 0 ? 'down' : 'up', e: Math.abs(r.ty) / 0.04 });
  }
  opts.sort((a, b) => b.e - a.e);
  return opts.length && opts[0].e >= 1 ? opts[0].k : null;
}
function guideResult(r) {
  if (!guide.timer) return;
  const sure = certain(r, 0.6);
  guide.track = sure ? r : null;
  // Also read by the shutter ring (geoError), so it keeps measuring even
  // while the pill itself has nothing to say.
  guide.sure = sure ? { r, t: Date.now(), url: guide.refUrl } : null;
  const mute = guide.off || align.ok || !$('cbadge').hidden || countdownT;
  const k = mute ? null : guideAdvice(sure ? r : null);
  if (!k) {
    guide.cand = null; guide.streak = 0;
    // Let go only after two quiet results, so the pill does not flicker.
    if (mute || ++guide.miss >= 2) showGuide(null);
    return;
  }
  guide.miss = 0;
  guide.streak = k === guide.cand ? guide.streak + 1 : 1;
  guide.cand = k;
  if (guide.streak >= 2) showGuide(k);
}
function guideTick() {
  const v = $('video');
  if (!camHasOverlay || !stream || !v.videoWidth || document.hidden) { guide.cand = null; guide.streak = 0; guide.sure = null; showGuide(null); return; }
  if (overlayTurned()) { guide.sure = null; guide.cand = null; guide.streak = 0; showGuide(guide.off ? null : (camLand() ? 'turnUp' : 'turnSide')); return; }
  if (guide.busy) return;
  guide.busy = true;
  (async () => {
    try {
      const ref = overlayRaw;
      if (guide.refUrl !== ref) {
        guide.sure = null;
        const im = await loadImage(ref);
        await awCall({ refKey: 'live', ref: grayPyramid(im, crop34(im.naturalWidth, im.naturalHeight)) });
        guide.refUrl = ref; guide.track = null;
      }
      // Follow a certain answer cheaply; search everything again every 2 seconds.
      const near = guide.track && (++guide.n % 6) ? guide.track : null;
      const k = viewCrop(v.videoWidth, v.videoHeight), c = crop34(k.sw, k.sh);
      const r = await awCall({ refKey: 'live', mov: grayPyramid(v, { sx: k.sx + c.sx, sy: k.sy + c.sy, sw: c.sw, sh: c.sh }), opts: near ? { near } : LIVE_OPTS });
      if (guide.refUrl === overlayRaw) guideResult(r);
    } catch (e) {} finally { guide.busy = false; }
  })();
}

/* Hints never block the camera: one quiet line under the mode tabs that
   fades after a few seconds (shown on the first visits and when you switch
   mode), and a first-photo tip that a single tap dismisses for good. */
const MODE_HINTS = {
  photo: 'Your last photo, see-through. Slide to make it stronger.',
  edges: 'Only the outlines of your last photo, in pink.',
  diff: 'The darker the picture, the better it lines up.'
};
function showModeHint(force) {
  let n = 0; try { n = +localStorage.getItem('aligno_modehint') || 0; } catch (e) {}
  if (!force && n >= 3) return;
  if (!force) { try { localStorage.setItem('aligno_modehint', String(n + 1)); } catch (e) {} }
  camBadge(MODE_HINTS[state.overlayMode] || '', 4000);
}
function hintDismissed(key) { try { return !!localStorage.getItem(key); } catch (e) { return false; } }
function dismissHint(el, key) {
  el.hidden = true;
  try { localStorage.setItem(key, '1'); } catch (e) {}
}
async function loadLibraryOverlay(file) {
  if (!file) return;
  const url = await new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = rej;
    r.readAsDataURL(file);
  });
  setOverlay(url, 'library');
  guide.refTilt = null; // unknown for a gallery photo
  camBadge('Aligning to your library photo');
}
async function resetOverlayToLast() {
  const p = state.projectId ? await dbGetProject(state.projectId) : null;
  if (!p) { hideOverlay(); return; }
  const photos = await photosOf(p);
  const last = photos.length ? photos[photos.length - 1] : null;
  if (last) setOverlay(urlFor(last, 'full'), 'project'); else hideOverlay();
  guide.refTilt = last && last.tilt || null;
}
async function applyOverlay() {
  const ov = $('overlay');
  if (!overlayRaw) return;
  ov.style.opacity = $('op').value / 100;
  ov.classList.toggle('diff', state.overlayMode === 'diff');
  if (state.overlayMode === 'edges') {
    if (!overlayEdge) {
      $('omEdges').textContent = 'Working…';
      try { overlayEdge = await computeEdges(overlayRaw); }
      catch (e) { overlayEdge = overlayRaw; }
      $('omEdges').textContent = 'Edges';
      if (state.overlayMode !== 'edges') return;
    }
    ov.src = overlayEdge; ov.classList.add('edges');
  } else {
    ov.src = overlayRaw; ov.classList.remove('edges');
  }
}

/* Overlay mode + opacity are remembered per project, so every session
   starts the way you left it. */
const camPrefs = { op: 50 };
function saveCamPrefs() {
  clearTimeout(saveCamPrefs._t);
  const pid = state.projectId, mode = state.overlayMode, op = Math.round(+$('op').value);
  camPrefs.op = op;
  saveCamPrefs._t = setTimeout(async () => {
    const p = pid ? await dbGetProject(pid) : null;
    if (!p) return;
    p.camMode = mode; p.camOp = op;
    await dbPutProject(p);
  }, 500);
}

/* Self-timer: 0 / 3 / 10 seconds, remembered across sessions. */
let timerSec = 0, countdownT = null;
try { timerSec = +localStorage.getItem('aligno_timer') || 0; } catch (e) {}
function syncTimerBtn() {
  const l = $('timerLbl');
  l.textContent = timerSec ? String(timerSec) : '';
  l.classList.toggle('on', !!timerSec);
  $('timerBtn').setAttribute('aria-label', timerSec ? 'Self-timer: ' + timerSec + ' seconds' : 'Self-timer: off');
}
function cycleTimer() {
  timerSec = timerSec === 0 ? 3 : timerSec === 3 ? 10 : 0;
  try { localStorage.setItem('aligno_timer', String(timerSec)); } catch (e) {}
  syncTimerBtn();
  camBadge(timerSec ? 'Self-timer: ' + timerSec + ' seconds' : 'Self-timer off');
}
function cancelCountdown() {
  clearTimeout(countdownT); countdownT = null;
  $('countdown').classList.remove('on'); $('countdown').innerHTML = '';
}
function shutterPressed() {
  if (countdownT) { cancelCountdown(); camBadge('Timer cancelled'); return; }
  if (!timerSec) { capturePhoto(); return; }
  let n = timerSec;
  const cd = $('countdown');
  cd.classList.add('on');
  const tick = () => {
    if (n <= 0) { cancelCountdown(); capturePhoto(); return; }
    cd.innerHTML = '<span>' + n + '</span>';
    if (n <= 3) haptic(8);
    n--;
    countdownT = setTimeout(tick, 1000);
  };
  tick();
}

/* Flash. Back camera: the phone's own lamp, where the browser lets a web app
   switch it (Chrome on Android, Safari from iOS 18): Off, Auto, On, and Light
   (stays on, handy for lining up in the dark). Front camera: the screen lights
   up warm white for the shot, like a selfie flash. A back camera without a
   usable lamp gets no flash button at all. Remembered per camera. */
const FLASH_MODES = { environment: ['off', 'auto', 'on', 'light'], user: ['off', 'auto', 'on'] };
const FLASH_NAMES = { off: 'Flash off', auto: 'Flash auto', on: 'Flash on', light: 'Light on' };
const BOLT = '<path d="M13 2L4.5 13.5H11L10 22l8.5-11.5H12z"/>';
const FLASH_ICONS = {
  off: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + BOLT + '<path d="M3 3l18 18"/></svg>',
  auto: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + BOLT + '</svg>',
  on: '<svg class="icon" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round">' + BOLT + '</svg>',
  light: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3h10v4l-2 3v11H9V10L7 7z"/><path d="M7 7h10"/><path d="M12 13v3"/></svg>'
};
const flashMode = { environment: 'off', user: 'off' };
try { Object.assign(flashMode, JSON.parse(localStorage.getItem('aligno_flash') || '{}')); } catch (e) {}
function hasTorch() { return !!camCaps().torch; }
function flashAvailable() { return !!stream && (facing === 'user' || hasTorch()); }
function curFlash() { const m = flashMode[facing]; return FLASH_MODES[facing].indexOf(m) >= 0 ? m : 'off'; }
function syncFlashBtn() {
  const b = $('flashBtn'), m = curFlash();
  b.hidden = !flashAvailable();
  b.innerHTML = FLASH_ICONS[m] + (m === 'auto' ? '<b class="tmr on">A</b>' : '');
  b.classList.toggle('act', m === 'on' || m === 'light');
  b.setAttribute('aria-label', FLASH_NAMES[m]);
}
async function setTorch(on) { if (hasTorch()) await applyCam({ torch: !!on }); }
function cycleFlash() {
  const list = FLASH_MODES[facing];
  const m = list[(list.indexOf(curFlash()) + 1) % list.length];
  flashMode[facing] = m;
  try { localStorage.setItem('aligno_flash', JSON.stringify(flashMode)); } catch (e) {}
  syncFlashBtn();
  if (facing === 'environment') setTorch(m === 'light');
  camBadge(FLASH_NAMES[m]);
}
// Auto: fire when the picture is dark (average brightness of a tiny copy).
function sceneIsDark() {
  try {
    const v = $('video'), c = document.createElement('canvas');
    c.width = c.height = 24;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(v, 0, 0, 24, 24);
    const d = x.getImageData(0, 0, 24, 24).data;
    let s = 0;
    for (let i = 0; i < d.length; i += 4) s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    return s / (d.length / 4) < 60;
  } catch (e) { return false; }
}
const wait = ms => new Promise(r => setTimeout(r, ms));
// Turns the flash on before the shot; returns how to turn it off again.
async function fireFlash() {
  const m = flashAvailable() ? curFlash() : 'off';
  if (m === 'off' || m === 'light' || (m === 'auto' && !sceneIsDark())) return null;
  if (facing === 'user') {
    $('screenFlash').classList.add('on');
    await wait(450); // the camera adjusts its exposure to the bright screen
    return () => $('screenFlash').classList.remove('on');
  }
  await setTorch(true);
  await wait(650);
  return () => setTorch(false);
}

/* Level: uses gravity from the motion sensor to show how far the phone is
   tilted, so every shot is taken at the same angle. Shown with the grid. */
let levelOn = false, levelRaf = 0, levelG = null;
const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
/* The motion sensor runs while the camera is open: for the level, and to
   remember how the phone was tilted for every photo (so the guide can say
   "Tilt left" or "Tilt up" next time). motion.g is smoothed, so a shaking
   hand does not count as tilting. */
const motion = { on: false, g: null, t: 0 };
function onMotion(e) {
  const g = e.accelerationIncludingGravity;
  if (!g || g.x === null || g.y === null) return;
  levelG = IS_IOS ? { x: -g.x, y: -g.y, z: -(g.z || 0) } : { x: g.x, y: g.y, z: g.z || 0 };
  const m = motion.g, k = 0.15;
  motion.g = m ? { x: m.x + (levelG.x - m.x) * k, y: m.y + (levelG.y - m.y) * k, z: m.z + (levelG.z - m.z) * k } : levelG;
  motion.t = Date.now();
  if (levelOn && !levelRaf) levelRaf = requestAnimationFrame(drawLevel);
}
function startMotion() { if (!motion.on) { window.addEventListener('devicemotion', onMotion); motion.on = true; } }
function stopMotion() { window.removeEventListener('devicemotion', onMotion); motion.on = false; motion.g = null; levelG = null; }
/* Phone tilt in degrees. roll: turned left or right (0 = upright; skipped
   when pointing at the floor or ceiling). pitch: aiming up or down
   (positive = the camera aims lower). Null without a recent sensor reading. */
function phoneTilt() {
  if (!motion.g || Date.now() - motion.t > 1000) return null;
  const { x, y, z } = motion.g, m = Math.hypot(x, y, z);
  if (m < 5) return null;
  const pitch = Math.asin(Math.max(-1, Math.min(1, z / m))) * 180 / Math.PI;
  const roll = Math.abs(z) / m > 0.85 ? null : Math.atan2(x, y) * 180 / Math.PI;
  return { roll: roll === null ? null : Math.round(roll * 10) / 10, pitch: Math.round(pitch * 10) / 10 };
}
function drawLevel() {
  levelRaf = 0;
  const lv = $('level');
  if (!levelOn || !levelG) { lv.classList.remove('on'); return; }
  const { x, y, z } = levelG;
  const mag = Math.hypot(x, y, z) || 9.8;
  let deg, flat = Math.abs(z) / mag > 0.9;
  if (flat) {
    deg = Math.acos(Math.min(1, Math.abs(z) / mag)) * 180 / Math.PI;
    $('lvLine').style.transform = 'none';
    $('lvDeg').textContent = deg < 1 ? 'Flat ✓' : 'Flat · ' + deg.toFixed(1) + '°';
  } else {
    deg = Math.atan2(x, y) * 180 / Math.PI;
    deg = deg - Math.round(deg / 90) * 90;
    $('lvLine').style.transform = 'rotate(' + deg.toFixed(1) + 'deg)';
    $('lvDeg').textContent = Math.abs(deg) < 1 ? 'Level ✓' : Math.abs(deg).toFixed(1) + '°';
  }
  lv.classList.toggle('ok', Math.abs(deg) < 1);
  lv.classList.add('on');
}
function setLevel(on) {
  levelOn = on;
  if (on) startMotion();
  else $('level').classList.remove('on');
}
// iPhone asks once for the motion sensor; it must be asked during a tap. A
// "no" is remembered, so it never asks again.
function requestMotionPermission() {
  try {
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
      if (localStorage.getItem('aligno_motion') === 'denied') return;
      DeviceMotionEvent.requestPermission().then(r => {
        try { localStorage.setItem('aligno_motion', r); } catch (e) {}
      }).catch(() => {});
    }
  } catch (e) {}
}

async function openCamera() {
  requestMotionPermission(); // first, while still inside the tap
  enterCameraFullscreen();
  const p = await dbGetProject(state.projectId);
  if (!p) return;
  $('camProjName').textContent = p.name;
  state.overlayMode = ['photo', 'edges', 'diff'].indexOf(p.camMode) >= 0 ? p.camMode : 'photo';
  camPrefs.op = typeof p.camOp === 'number' ? p.camOp : 50;
  cancelCountdown();
  syncTimerBtn();
  const photos = await photosOf(p);
  const last = photos.length ? photos[photos.length - 1] : null;
  syncModeSeg();
  if (last) setOverlay(urlFor(last, 'full')); else hideOverlay();
  zoom.last = last && typeof last.zoom === 'number' ? last.zoom : null;
  guide.refTilt = last && last.tilt || null;
  zoom.lens = 'main';
  align.told = false; align.hinted = false; guide.off = false;
  show('camera');
  layoutCamera();
  await startCamera();
  if (zoom.last) {
    await setZoom(zoom.last, true);
    if (zoom.last !== 1) camBadge('Zoom set to ' + zoomLabel(zoom.cur) + ', like your last photo');
  }
  // One message at a time: the zoom note wins over the mode explanation.
  if (last && !(zoom.last && zoom.last !== 1)) showModeHint(false);
}

function setGrid() {
  const g = $('gridlines'), btn = $('gridBtn');
  const names = ['off', 'thirds', 'fine'];
  btn.setAttribute('aria-label', 'Grid and level: ' + names[gridMode]);
  g.innerHTML = '';
  if (gridMode === 0) { g.classList.remove('on'); btn.classList.remove('act'); return; }
  g.classList.add('on'); btn.classList.add('act');
  const fracs = gridMode === 1 ? [33.333, 66.667] : [25, 50, 75];
  fracs.forEach(p => {
    const v = document.createElement('div'); v.className = 'gline v'; v.style.left = p + '%'; g.appendChild(v);
    const h = document.createElement('div'); h.className = 'gline h'; h.style.top = p + '%'; g.appendChild(h);
  });
  g.appendChild(Object.assign(document.createElement('div'), { className: 'gcross' }));
}
function syncGridLevel() { setLevel(gridMode !== 0 && state.screen === 'camera'); }

/* Zoom: fixed steps (1×, 2×, 3×, ...) instead of a slider, so the same zoom
   is one tap away months later. Pinching the viewfinder still allows any
   value in between; every photo stores its zoom, the camera opens at the zoom
   of the last photo, and a "match" button appears whenever you drift from it.
   Phones that don't expose optical zoom to the browser get the same steps as
   a digital crop, applied to the preview and the saved photo alike. */
/* Real lenses, not crops: phones with several back lenses also expose a
   combined camera (iOS: "Back Triple Camera", "Back Dual Wide Camera", "Back
   Dual Camera"; Android: the default logical camera). Zooming on that one makes
   the phone itself switch to the real ultra-wide, main or telephoto lens at
   the right zoom, exactly like the native camera app. Its zoom counts from the
   widest lens, so `scale` converts it to the familiar numbers (0.5×, 1×, 2×,
   3×, 5×). Only phones without such a camera fall back to a separate
   ultra-wide lens and a crop for the other steps. */
const zoom = { hw: false, track: null, min: 1, max: 1, cur: 1, scale: 1, last: null, lens: 'main', ultraId: null,
  multiId: null, multiScale: 1, multiFailed: false, lensesChecked: false, switching: false };
try {
  const saved = JSON.parse(localStorage.getItem('aligno_lenses') || 'null');
  if (saved) Object.assign(zoom, { ultraId: saved.ultraId || null, multiId: saved.multiId || null, multiScale: saved.multiScale || 1 });
} catch (e) {}
function usingMulti() { return facing === 'environment' && zoom.lens === 'main' && !!zoom.multiId && !zoom.multiFailed; }
const ZOOM_STEPS = [0.5, 1, 2, 3, 5, 10];
function zoomLabel(v) { const r = Math.round(v * 10) / 10; return (r % 1 ? r.toFixed(1) : String(r)) + '×'; }
// Returns false when the combined camera turns out to have no usable zoom;
// the caller then reopens the plain main camera instead.
function setupZoom() {
  if (zoom.lens === 'ultra') { zoom.cur = 0.5; renderZoomStops(); return true; }
  const multi = usingMulti();
  zoom.track = null; zoom.hw = false; zoom.min = 1; zoom.max = 3; zoom.cur = 1; zoom.scale = multi ? zoom.multiScale : 1;
  const track = stream && stream.getVideoTracks ? stream.getVideoTracks()[0] : null;
  let caps = null;
  try { caps = track && track.getCapabilities ? track.getCapabilities() : null; } catch (e) {}
  if (track && caps && caps.zoom && typeof caps.zoom.max === 'number' && caps.zoom.max > caps.zoom.min) {
    zoom.track = track; zoom.hw = true;
    // Safari (and Chrome on Android) already count from the main lens: the
    // ultra-wide shows up as a zoom below 1. Then the numbers are used as is.
    if (caps.zoom.min < 0.99) zoom.scale = 1;
    zoom.min = caps.zoom.min * zoom.scale; zoom.max = caps.zoom.max * zoom.scale;
    try { const s = track.getSettings(); if (typeof s.zoom === 'number') zoom.cur = s.zoom * zoom.scale; } catch (e) {}
  } else if (multi) {
    zoom.multiFailed = true;
    return false;
  } else {
    zoom.scale = 1;
  }
  renderZoomStops();
  return true;
}
function zoomStops() {
  const s = ZOOM_STEPS.filter(v => v >= zoom.min - 0.01 && v <= zoom.max + 0.01);
  if (s[0] !== 0.5 && hasUltraLens()) s.unshift(0.5);
  return s.length ? s : [zoom.min];
}
function renderZoomStops() {
  const box = $('zoomStops');
  const stops = zoomStops();
  if (stops.length < 2) { box.hidden = true; return; }
  let near = stops[0];
  stops.forEach(s => { if (Math.abs(Math.log(zoom.cur / s)) < Math.abs(Math.log(zoom.cur / near))) near = s; });
  let html = stops.map(s => '<button data-z="' + s + '"' + (s === near ? ' class="on"' : '') + ' aria-label="Zoom ' + zoomLabel(s) + '">' +
    zoomLabel(s === near ? zoom.cur : s) + '</button>').join('');
  const reachable = zoom.last && (zoom.last >= zoom.min - 0.01 || (zoom.last < 0.75 && hasUltraLens())) && zoom.last <= zoom.max + 0.01;
  if (reachable && Math.abs(zoom.last - zoom.cur) > 0.04) {
    html += '<button class="match" data-z="' + zoom.last + '" aria-label="Match the zoom of your last photo">' +
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>' + zoomLabel(zoom.last) + '</button>';
  }
  box.innerHTML = html;
  box.hidden = false;
}
function hasUltraLens() { return facing === 'environment' && !!zoom.ultraId && zoom.min > 0.5; }
/* Finds the back lenses by their names. Names are only readable once the
   camera is allowed, so this runs after the first stream started, and the
   result is remembered for next time. A combined camera wins: Triple (ultra-
   wide + main + tele) or Dual Wide (ultra-wide + main) count their zoom from
   the ultra-wide, so 2 on their scale is 1×; Dual (main + tele) counts from
   the main lens. */
async function detectLenses() {
  if (zoom.lensesChecked || !navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
  zoom.lensesChecked = true;
  try {
    const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput' && d.label);
    if (!cams.length) return;
    const back = cams.filter(d => !/front|user|face|true ?depth/i.test(d.label));
    const triple = back.find(d => /triple/i.test(d.label));
    const dualWide = back.find(d => /dual ?wide/i.test(d.label));
    const dual = back.find(d => /\bdual\b/i.test(d.label) && !/wide/i.test(d.label));
    const multi = triple || dualWide || dual;
    zoom.multiId = multi ? multi.deviceId : null;
    zoom.multiScale = multi && multi !== dual ? 0.5 : 1;
    const ultra = back.find(d => /ultra ?wide|ultrawide|0[.,]5/i.test(d.label));
    zoom.ultraId = ultra ? ultra.deviceId : null;
    localStorage.setItem('aligno_lenses', JSON.stringify({ multiId: zoom.multiId, multiScale: zoom.multiScale, ultraId: zoom.ultraId }));
  } catch (e) {}
}
function digitalZoom() { return zoom.lens === 'ultra' || zoom.hw ? 1 : zoom.cur; }
async function setZoom(v, quiet) {
  if (zoom.switching) return;
  v = Number(v) || 1;
  // The 0.5× ultra-wide is a separate lens on many phones: switch to it
  // below 0.75×, and back to the main lens above that.
  if (hasUltraLens() && (v < 0.75) !== (zoom.lens === 'ultra')) {
    zoom.switching = true;
    zoom.lens = v < 0.75 ? 'ultra' : 'main';
    await startCamera();
    zoom.switching = false;
    if (zoom.lens === 'ultra') { applyLiveTransform(); renderZoomStops(); return; }
  }
  if (zoom.lens === 'ultra') return;
  v = Math.max(zoom.min, Math.min(zoom.max, v));
  const near = zoomStops().find(s => Math.abs(s - v) / s < 0.04);
  if (near) v = near;
  zoom.cur = v;
  if (zoom.hw && zoom.track) { try { await zoom.track.applyConstraints({ advanced: [{ zoom: v / zoom.scale }] }); } catch (e) {} }
  applyLiveTransform();
  renderZoomStops();
  if (!quiet && zoom.last && Math.abs(zoom.last - v) <= 0.04) camBadge('Same zoom as your last photo');
}
let vfPinch = null;
/* Tap to focus and expose, where the browser lets a web app steer the camera
   (Chrome on Android): a tap sets focus and exposure on that spot, mapped
   through the same crop and mirroring as the live view. Where the camera also
   allows exposure compensation, a sun appears beside the square and dragging
   up or down on the picture makes it brighter or darker, like the iPhone
   camera. Nothing is shown where the browser allows none of this. */
function camCaps() {
  try { const t = stream && stream.getVideoTracks()[0]; return (t && t.getCapabilities && t.getCapabilities()) || {}; } catch (e) { return {}; }
}
function camControls() {
  const c = camCaps();
  let sup = {};
  try { sup = navigator.mediaDevices.getSupportedConstraints() || {}; } catch (e) {}
  const has = (k, v) => Array.isArray(c[k]) && c[k].indexOf(v) >= 0;
  const poi = !!sup.pointsOfInterest;
  const ev = c.exposureCompensation;
  return {
    focus: poi && has('focusMode', 'single-shot'),
    expo: poi && has('exposureMode', 'continuous'),
    ev: ev && typeof ev.max === 'number' && ev.max > ev.min ? ev : null
  };
}
function canTapFocus() { const k = camControls(); return k.focus || k.expo; }
const evState = { val: 0, drag: null, pending: false, next: null, fadeT: null };
function resetExposure() { evState.val = 0; evState.drag = null; }
function evLabel(v) { const r = Math.round(v * 10) / 10; return r === 0 ? '0' : (r > 0 ? '+' : '−') + Math.abs(r).toFixed(1); }
// Ring at a spot in the viewfinder: 'tap' pops and fades; 'hold' stays while
// you drag the exposure; 'fade' lets it go after a moment.
function showRing(x, y, how) {
  const ring = $('focusRing'), vf = $('vf');
  if (x !== null) {
    // The square stays whole inside the picture, also for a tap near the edge.
    x = Math.max(40, Math.min(vf.clientWidth - 40, x)); y = Math.max(40, Math.min(vf.clientHeight - 40, y));
    ring.style.left = x + 'px'; ring.style.top = y + 'px';
    ring.classList.toggle('ev-left', x > vf.clientWidth - 76);
  }
  ring.classList.toggle('has-ev', !!camControls().ev);
  $('evVal').textContent = evLabel(evState.val);
  ring.classList.remove('on', 'hold', 'fade'); void ring.offsetWidth;
  ring.classList.add(how);
}
async function applyCam(c) {
  try { await stream.getVideoTracks()[0].applyConstraints({ advanced: [c] }); } catch (e) {}
}
// One exposure change at a time; the newest value wins.
async function setExposure(v) {
  const ev = camControls().ev;
  if (!ev) return;
  const step = ev.step || 0.1;
  v = Math.max(ev.min, Math.min(ev.max, Math.round(v / step) * step));
  evState.val = v;
  $('evVal').textContent = evLabel(v);
  if (evState.pending) { evState.next = v; return; }
  evState.pending = true;
  await applyCam({ exposureCompensation: v });
  evState.pending = false;
  if (evState.next !== null) { const n = evState.next; evState.next = null; if (n !== v) setExposure(n); }
}
async function focusAt(clientX, clientY) {
  const k = camControls();
  if (!k.focus && !k.expo) return;
  const r = $('vf').getBoundingClientRect(), v = $('video');
  let nx = (clientX - r.left) / r.width, ny = (clientY - r.top) / r.height;
  if (facing === 'user') nx = 1 - nx;
  const crop = viewCrop(v.videoWidth, v.videoHeight);
  const fx = (crop.sx + nx * crop.sw) / v.videoWidth, fy = (crop.sy + ny * crop.sh) / v.videoHeight;
  const c = { pointsOfInterest: [{ x: fx, y: fy }] };
  if (k.focus) c.focusMode = 'single-shot';
  if (k.expo) c.exposureMode = 'continuous';
  // A new spot starts from normal brightness, like the native camera.
  if (k.ev && evState.val !== 0) { evState.val = 0; c.exposureCompensation = 0; }
  if (k.ev) {
    showRing(clientX - r.left, clientY - r.top, 'hold');
    clearTimeout(evState.fadeT);
    evState.fadeT = setTimeout(() => { if (!evState.drag) showRing(null, null, 'fade'); }, 1600);
  } else showRing(clientX - r.left, clientY - r.top, 'on');
  await applyCam(c);
}
function wireViewfinderPinch() {
  const vf = $('vf'), pts = new Map();
  vf.addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    pts.set(e.pointerId, e);
    if (pts.size === 1) vf._tap = { x: e.clientX, y: e.clientY, t: Date.now() };
    else { vf._tap = null; evState.drag = null; }
    if (pts.size === 2) { const [a, b] = [...pts.values()]; vfPinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), z: zoom.cur }; }
  });
  vf.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, e);
    if (pts.size === 2 && vfPinch) { const [a, b] = [...pts.values()]; setZoom(vfPinch.z * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / vfPinch.d, true); return; }
    // One finger dragging up or down: exposure, where the camera allows it.
    const tap = vf._tap, ev = pts.size === 1 && camControls().ev;
    if (!ev) return;
    if (!evState.drag && tap && Math.abs(e.clientY - tap.y) > 12 && Math.abs(e.clientY - tap.y) > Math.abs(e.clientX - tap.x)) {
      evState.drag = { y: e.clientY, v: evState.val };
      vf._tap = null;
      clearTimeout(evState.fadeT);
      const ring = $('focusRing'), r = vf.getBoundingClientRect();
      // Keep the ring where it was if it is still showing, else put it in the middle.
      const visible = ring.classList.contains('hold');
      showRing(visible ? null : r.width / 2, visible ? null : r.height / 2, 'hold');
    }
    if (evState.drag) {
      const span = vf.clientHeight * 0.8;
      setExposure(evState.drag.v + (evState.drag.y - e.clientY) / span * (ev.max - ev.min));
    }
  });
  const end = e => {
    const tap = vf._tap;
    if (e.type === 'pointerup' && tap && pts.size === 1 && Date.now() - tap.t < 350 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 10) focusAt(e.clientX, e.clientY);
    if (evState.drag && pts.size === 1) {
      evState.drag = null;
      clearTimeout(evState.fadeT);
      evState.fadeT = setTimeout(() => showRing(null, null, 'fade'), 600);
    }
    vf._tap = null;
    pts.delete(e.pointerId); if (pts.size < 2) vfPinch = null;
  };
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => vf.addEventListener(t, end));
  $('zoomStops').addEventListener('click', e => { const b = e.target.closest('[data-z]'); if (b) setZoom(+b.getAttribute('data-z')); });
}

/* --- Live view. The camera is asked for 4:3, the same shape as the
   viewfinder (3:4 when held upright). When the stream has that shape, the
   <video> element is shown directly: full frame rate, and it fits exactly
   whatever fit mode the browser applies (iOS ignores object-fit on camera
   streams). Only when a camera delivers another shape does a canvas take
   over, drawing each frame with the exact photo crop (viewCrop), so nothing
   is ever stretched or letterboxed. The canvas also holds the last frame,
   blurred, while switching camera or lens. --- */
/* Held sideways (on a phone or tablet), the camera turns landscape like any
   camera app: the viewfinder and the photo become 4:3 instead of 3:4. */
function camLand() {
  const c = $('screen-camera');
  return c.clientWidth > c.clientHeight && matchMedia('(pointer: coarse)').matches;
}
function camAR() { return camLand() ? 4 / 3 : 3 / 4; }
function viewCrop(vw, vh) {
  const ar = camAR(), dz = digitalZoom();
  let sw = vw, sh = vh;
  if (vw / vh > ar) sw = vh * ar; else sh = vw / ar;
  sw /= dz; sh /= dz;
  return { sx: (vw - sw) / 2, sy: (vh - sh) / 2, sw, sh };
}
const live = { mode: 'native', raf: 0, vfc: 0, frames: 0 };
function streamFitsViewfinder() {
  const v = $('video');
  return v.videoWidth > 0 && Math.abs(v.videoWidth / v.videoHeight - camAR()) < 0.02;
}
function paintCanvasFrame() {
  const v = $('video'), c = $('vfCanvas');
  const vw = v.videoWidth, vh = v.videoHeight;
  if (!vw || !vh || v.readyState < 2) return false;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.round(c.clientWidth * dpr), H = Math.round(c.clientHeight * dpr);
  if (!W || !H) return false;
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  const ctx = c.getContext('2d');
  const k = viewCrop(vw, vh);
  ctx.save();
  if (facing === 'user') { ctx.translate(W, 0); ctx.scale(-1, 1); }
  ctx.drawImage(v, k.sx, k.sy, k.sw, k.sh, 0, 0, W, H);
  ctx.restore();
  return true;
}
// Canvas mode only: draw each new camera frame (requestVideoFrameCallback
// where available, so nothing is drawn twice).
function canvasLoop() {
  const v = $('video');
  if (live.mode !== 'canvas') return;
  if (paintCanvasFrame()) live.frames++;
  if (v.requestVideoFrameCallback) live.vfc = v.requestVideoFrameCallback(canvasLoop);
  else live.raf = requestAnimationFrame(canvasLoop);
}
function stopCanvasLoop() {
  const v = $('video');
  if (live.vfc && v.cancelVideoFrameCallback) v.cancelVideoFrameCallback(live.vfc);
  cancelAnimationFrame(live.raf);
  live.vfc = 0; live.raf = 0;
}
// Native mode: mirroring and digital zoom are a GPU transform on the video.
function applyLiveTransform() {
  const z = digitalZoom(), m = facing === 'user' ? -1 : 1;
  $('video').style.transform = (z !== 1 || m !== 1) ? 'scale(' + (z * m) + ',' + z + ')' : '';
}
function chooseLiveMode() {
  const vf = $('vf');
  const mode = streamFitsViewfinder() ? 'native' : 'canvas';
  if (mode === live.mode && (mode === 'native' || live.vfc || live.raf)) return;
  stopCanvasLoop();
  live.mode = mode;
  vf.classList.toggle('canvas-mode', mode === 'canvas');
  if (mode === 'canvas') canvasLoop();
  applyLiveTransform();
}
function videoReady(v) {
  return new Promise(resolve => {
    const t = setTimeout(resolve, 2500);
    const done = () => { clearTimeout(t); resolve(); };
    if (v.readyState >= 2 && v.videoWidth) { setTimeout(done, 60); return; }
    v.addEventListener('loadeddata', () => setTimeout(done, 60), { once: true });
  });
}
// 4:3 at a size phones stream smoothly (about 1920×1440); much larger
// formats drop to a low frame rate on some phones.
function videoConstraints() {
  const base = { width: { ideal: 2560 }, height: { ideal: 1920 }, aspectRatio: { ideal: 4 / 3 }, frameRate: { ideal: 30 }, resizeMode: { ideal: 'none' } };
  if (zoom.lens === 'ultra' && zoom.ultraId) return Object.assign({ deviceId: { exact: zoom.ultraId } }, base);
  if (usingMulti()) return Object.assign({ deviceId: { exact: zoom.multiId } }, base);
  return Object.assign({ facingMode: { ideal: facing } }, base);
}
function currentDeviceId() {
  try { return stream.getVideoTracks()[0].getSettings().deviceId || ''; } catch (e) { return ''; }
}

async function startCamera(depth) {
  depth = typeof depth === 'number' ? depth : 0; // also called as a click handler
  const err = $('camerr');
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    $('camerrMsg').textContent = 'The camera only works over a secure https link. Open the app via the shared link.';
    err.classList.add('on'); return;
  }
  // Like a native camera: a fresh start stays black until the image is
  // ready; a switch freezes the last frame, blurred, until the new one is.
  const vf = $('vf');
  const switching = !!stream && $('video').videoWidth > 0;
  stopCanvasLoop();
  if (switching) { paintCanvasFrame(); vf.classList.add('switching'); } else vf.classList.remove('live');
  try {
    let newStream;
    try { newStream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints(), audio: false }); }
    catch (e) {
      if (e && (e.name === 'OverconstrainedError' || e.name === 'NotReadableError' || e.name === 'NotFoundError')) {
        // A remembered lens may be gone (other phone, new browser): forget it.
        if (usingMulti()) { zoom.multiFailed = true; zoom.lensesChecked = false; }
        newStream = await navigator.mediaDevices.getUserMedia({ video: zoom.lens === 'ultra' && zoom.ultraId ? { deviceId: { exact: zoom.ultraId } } : { facingMode: facing }, audio: false });
      } else throw e;
    }
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = newStream;
    const v = $('video');
    v.srcObject = stream;
    $('screen-camera').classList.toggle('mirror', facing === 'user');
    await v.play();
    if (zoom.lens === 'main' && facing === 'environment') {
      await detectLenses();
      // First time the lens names are known: move over to the combined camera.
      if (usingMulti() && currentDeviceId() && currentDeviceId() !== zoom.multiId && depth < 2) return startCamera(depth + 1);
    }
    if (!setupZoom() && depth < 2) return startCamera(depth + 1);
    // The combined camera starts on its widest lens; open at 1× like any camera.
    if (zoom.hw && usingMulti() && Math.abs(zoom.cur - 1) > 0.04) await setZoom(1, true);
    await videoReady(v);
    live.mode = '';
    chooseLiveMode();
    // Final layout first, then a redraw at that size, then show the picture.
    layoutCamera();
    sizeLiveVideo($('screen-camera')._vfW || vf.offsetWidth);
    vf.classList.remove('switching');
    vf.classList.add('live');
    keepAwake(true);
    syncGridLevel();
    resetExposure();
    syncFlashBtn();
    if (facing === 'environment' && curFlash() === 'light') setTorch(true);
    startMotion();
    startAlignScore();
    err.classList.remove('on');
  } catch (e) {
    const n = e && e.name;
    $('camerrMsg').textContent = (n === 'NotAllowedError' || n === 'SecurityError')
      ? 'Allow camera access in your browser and try again.'
      : (n === 'NotFoundError') ? 'No usable camera found, or it is in use by another app.'
      : (e && e.message) || 'Unknown error.';
    vf.classList.remove('switching');
    err.classList.add('on');
  }
}
function stopCamera() {
  exitCameraFullscreen();
  if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
  stopCanvasLoop();
  const c = $('vfCanvas'); c.getContext('2d').clearRect(0, 0, c.width, c.height);
  $('vf').classList.remove('live', 'switching', 'canvas-mode');
  keepAwake(false);
  zoom.track = null;
  cancelCountdown();
  setLevel(false);
  stopMotion();
  stopAlignScore();
}

/* Layout (DESIGN.md §14), the standard of every camera app: tools bar at the
   top, the 3:4 picture right below it, modes and the shutter row on black at
   the bottom. The picture is full width whenever the screen is tall enough;
   if not (a browser with toolbars), it gets narrower so that the shutter row
   never covers it. Only the zoom steps and the overlay slider lie on it.
   Held sideways, the same parts sit in a row: tools on the left, the 4:3
   picture in the middle, modes and the shutter column on the right. */
function layoutCamera() {
  const cam = $('screen-camera');
  if (!cam.classList.contains('active')) return;
  const land = camLand();
  cam.classList.toggle('land', land);
  const H = cam.clientHeight, Wd = cam.clientWidth;
  let w;
  cam.classList.remove('vf-narrow');
  if (land) {
    const L = cam.querySelector('.cam-top').offsetWidth, R = cam.querySelector('.cam-bottom').offsetWidth;
    w = Math.max(160, Math.floor(Math.min(Wd - L - R, H * 4 / 3)));
    if (w < (Wd - L - R) - 1 || Math.round(w * 3 / 4) < H - 1) cam.classList.add('vf-narrow');
  } else {
    const full = Math.min(Wd, 600);
    const fit = () => {
      const T = cam.querySelector('.cam-top').offsetHeight, B = cam.querySelector('.cam-bottom').offsetHeight;
      return Math.max(160, Math.floor(Math.min(full, (H - T - B) * 3 / 4)));
    };
    w = fit();
    if (w < full - 1) { cam.classList.add('vf-narrow'); w = fit(); }
  }
  const key = w + (land ? 'L' : 'P');
  if (key === cam._vfKey) return;
  cam._vfKey = key; cam._vfW = w;
  cam.style.setProperty('--vf-w', w + 'px');
  cam.style.setProperty('--vf-h', Math.round(w / camAR()) + 'px');
  sizeLiveVideo(w);
  // The stream turns with the phone: pick the live mode for the new shape.
  if (stream) chooseLiveMode();
}
/* iOS bug: a live camera <video> does not always follow a size change of its
   frame and keeps showing the picture at its first, smaller size. So the
   video gets explicit pixels and is made to redraw whenever the size changes. */
function sizeLiveVideo(w) {
  const v = $('video'), h = Math.round(w / camAR());
  v.style.width = w + 'px'; v.style.height = h + 'px';
  if (!v.srcObject) return;
  v.style.display = 'none'; void v.offsetWidth; v.style.display = '';
  v.play().catch(() => {});
}
/* In a browser on Android the camera goes full screen, so the toolbars
   don't take the picture's room. (iPhone browsers don't allow this; there,
   adding Aligno to the Home Screen gives the full-screen camera.) */
function enterCameraFullscreen() {
  try {
    const el = document.documentElement;
    if (isStandalone() || IS_IOS || !el.requestFullscreen || document.fullscreenElement) return;
    if (!matchMedia('(pointer: coarse)').matches) return;
    el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
  } catch (e) {}
}
function exitCameraFullscreen() {
  try { if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {}); } catch (e) {}
}

function toBlobP(canvas, type, q) { return new Promise(r => canvas.toBlob(r, type, q)); }

let capturing = false;
async function capturePhoto() {
  const v = $('video');
  if (!v.videoWidth || !state.projectId || capturing) return;
  capturing = true;
  // A photo that could not be saved must never look like it was.
  try { await takePhoto(v); }
  catch (e) { camBadge('Photo not saved. Free up space and try again.', 4000); }
  finally { capturing = false; }
}
/* Full photo (Chrome on Android): instead of a frame of the live video
   (about 1920×1440), the camera takes a real still at full sensor size, up
   to 4096 px, with the phone's real flash where it has one. Safari has no
   way to do this; there the video frame is used, as before. Any problem
   (slow, wrong shape, smaller than the video) falls back to the video frame. */
const PHOTO_MAX = 4096;
async function fullPhotoPlan() {
  if (typeof ImageCapture === 'undefined' || !stream) return null;
  try {
    const track = stream.getVideoTracks()[0];
    const ic = new ImageCapture(track);
    const pc = await Promise.race([ic.getPhotoCapabilities(), wait(1500).then(() => null)]);
    if (!pc) return null;
    const opts = {};
    if (pc.imageWidth && pc.imageWidth.max) opts.imageWidth = Math.min(pc.imageWidth.max, PHOTO_MAX);
    // The real flash, when the user wants one (not with the lamp left on).
    const m = flashAvailable() ? curFlash() : 'off', fl = pc.fillLightMode || [];
    let usesFlash = false;
    if (facing === 'environment' && m !== 'light' && fl.indexOf('flash') >= 0) {
      usesFlash = true;
      opts.fillLightMode = m === 'on' ? 'flash' : m === 'auto' && fl.indexOf('auto') >= 0 ? 'auto' : m === 'auto' ? (sceneIsDark() ? 'flash' : 'off') : 'off';
    }
    return { ic, opts, usesFlash };
  } catch (e) { return null; }
}
async function grabFullPhoto(plan, v) {
  try {
    const blob = await Promise.race([plan.ic.takePhoto(plan.opts), wait(6000).then(() => null)]);
    if (!blob) return null;
    const bm = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    // Same orientation as the live view and really larger, or not worth it.
    if ((bm.width > bm.height) !== (v.videoWidth > v.videoHeight) || bm.width * bm.height <= v.videoWidth * v.videoHeight) { bm.close(); return null; }
    return bm;
  } catch (e) { return null; }
}
async function takePhoto(v) {
  haptic(15);
  const f = $('flash'); f.style.transition = 'none'; f.style.opacity = '0.9';
  requestAnimationFrame(() => { f.style.transition = 'opacity .45s'; f.style.opacity = '0'; });

  const plan = await fullPhotoPlan();
  const flashOff = plan && plan.usesFlash ? null : await fireFlash();
  const full = plan ? await grabFullPhoto(plan, v) : null;
  const src = full || v;
  const W = full ? full.width : v.videoWidth, H = full ? full.height : v.videoHeight;

  // Save exactly what the viewfinder shows: the same crop the live view draws.
  const k = viewCrop(W, H);
  const c = document.createElement('canvas');
  c.width = Math.round(k.sw); c.height = Math.round(k.sh);
  c.getContext('2d').drawImage(src, k.sx, k.sy, k.sw, k.sh, 0, 0, c.width, c.height);
  if (full) full.close();
  if (flashOff) flashOff();
  // Some Android phones reset zoom and lamp after a full photo: put them back.
  if (plan) {
    if (zoom.hw && zoom.track) applyCam({ zoom: zoom.cur / zoom.scale });
    if (facing === 'environment' && curFlash() === 'light') setTorch(true);
  }

  const blob = await toBlobP(c, 'image/jpeg', 0.92);
  if (!blob) throw new Error('encode');
  const tw = 320, th = Math.max(1, Math.round(tw * c.height / c.width));
  const tc = document.createElement('canvas'); tc.width = tw; tc.height = th;
  tc.getContext('2d').drawImage(c, 0, 0, tw, th);
  const thumb = await toBlobP(tc, 'image/jpeg', 0.7);

  const p = await dbGetProject(state.projectId);
  if (!p) return;
  const ph = { id: uid(), projectId: p.id, ts: Date.now(), blob, src: 'camera' };
  if (thumb) ph.thumb = thumb;
  if (zoom.cur) ph.zoom = Math.round(zoom.cur * 100) / 100;
  const tilt = phoneTilt();
  if (tilt) ph.tilt = tilt;
  await dbAddPhoto(ph);
  p.updatedAt = Date.now();
  await dbPutProject(p);
  askPersistentStorage();

  const count = (await dbPhotoCount(p.id)) + ((p.photos && p.photos.length) || 0);
  zoom.last = ph.zoom || null;
  guide.refTilt = ph.tilt || null;
  renderZoomStops();
  setOverlay(urlFor(ph, 'full'));
  camBadge('Photo ' + count + ' saved');
}

function camBadge(text, ms) {
  const b = $('cbadge');
  b.textContent = text;
  b.hidden = false;
  b.style.animation = 'none';
  requestAnimationFrame(() => { b.style.animation = 'badgePop .3s ease'; });
  clearTimeout(window._bt); window._bt = setTimeout(() => { b.hidden = true; }, ms || 2400);
}
function alBadge(text) {
  const b = $('alBadge');
  b.textContent = text;
  b.hidden = false;
  b.style.animation = 'none';
  requestAnimationFrame(() => { b.style.animation = 'badgePop .3s ease'; });
  clearTimeout(window._abt); window._abt = setTimeout(() => { b.hidden = true; }, 2400);
}

/* --- Align from library: import several existing photos and manually
   center the same subject in each one, so the set plays back stabilized. --- */
// Output size: the long side follows the detail the frame really covers,
// between these two (a zoomed-in moon keeps 1080, a full photo up to 2048).
const AL_OUT_MIN = 1080, AL_OUT_MAX = 2048;
/* Output shapes. "Original" keeps the shape of the first photo of the
   import, upright or landscape, so nothing has to be cut off. */
const AL_SHAPES = [
  { id: 'orig', name: 'Original' },
  { id: '1:1', name: 'Square', ar: 1 },
  { id: '4:5', name: 'Portrait', ar: 4 / 5 },
  { id: '3:4', name: 'Portrait', ar: 3 / 4 },
  { id: '9:16', name: 'Story', ar: 9 / 16 },
  { id: '4:3', name: 'Landscape', ar: 4 / 3 },
  { id: '16:9', name: 'Widescreen', ar: 16 / 9 }
];
const alState = {
  projectId: null, files: [], index: 0, added: 0,
  scale: 1, rot: 0, tx: 0, ty: 0, flip: false, base: { w: 1, h: 1 }, nat: { w: 1, h: 1 }, frame: { w: 100, h: 100 },
  shape: '1:1', origAr: 0, subjectFrac: 0,
  ghostOn: true, ghostUrl: null, objUrl: null, pointers: new Map(), pinchStart: null
};
try { const s = localStorage.getItem('aligno_al_shape'); if (AL_SHAPES.some(x => x.id === s)) alState.shape = s; } catch (e) {}
function alShape() { return AL_SHAPES.find(x => x.id === alState.shape) || AL_SHAPES[1]; }
function alAr() { const sh = alShape(); return sh.ar || alState.origAr || alState.nat.w / alState.nat.h || 1; }
// A photo's shape as people say it: "4:3", "3:2", or "1.43:1" when it is none of the usual ones.
function ratioLabel(ar) {
  const known = [[1, 1], [4, 3], [3, 2], [16, 9], [5, 4], [3, 4], [2, 3], [9, 16], [4, 5]];
  const k = known.find(([a, b]) => Math.abs(a / b - ar) / ar < 0.01);
  return k ? k[0] + ':' + k[1] : ar >= 1 ? ar.toFixed(2) + ':1' : '1:' + (1 / ar).toFixed(2);
}
function alShapeLabel() { return alState.shape === 'orig' ? ratioLabel(alAr()) : alState.shape; }
// Held sideways on a phone, the controls move to a column on the right.
function alLand() { return matchMedia('(orientation: landscape) and (max-height: 560px)').matches; }

/* Sizes the crop frame (and the ghost guide on top of it) for the chosen
   output shape, as large as fits between the top bar and the controls. */
function alLayoutFrame() {
  const ar = alAr(), land = alLand();
  const panel = land ? $('screen-aligner').querySelector('.cam-panel').offsetWidth : 0;
  const maxW = land ? (window.innerWidth - panel) * 0.86 : Math.min(window.innerWidth * 0.84, 520);
  const maxH = land ? window.innerHeight - 2 * 64 : window.innerHeight * 0.5;
  let w = maxW, h = w / ar;
  if (h > maxH) { h = maxH; w = h * ar; }
  w = Math.round(w); h = Math.round(h);
  ['alFrame', 'alGhost'].forEach(id => { $(id).style.width = w + 'px'; $(id).style.height = h + 'px'; });
  alState.frame = { w, h };
  $('alShapeLbl').textContent = alShapeLabel();
}

/* The photo may be dragged until its edge reaches the crosshair, so even a
   subject near the border can be centered (uncovered area turns black). */
function alClampPan() {
  const rw = alState.base.w * alState.scale, rh = alState.base.h * alState.scale;
  const maxX = rw / 2, maxY = rh / 2;
  alState.tx = Math.max(-maxX, Math.min(maxX, alState.tx));
  alState.ty = Math.max(-maxY, Math.min(maxY, alState.ty));
}
function alRender() {
  alClampPan();
  $('alImg').style.transform = 'translate(calc(-50% + ' + alState.tx + 'px), calc(-50% + ' + alState.ty + 'px)) rotate(' + alState.rot + 'rad) scale(' + alState.scale + ')' + (alState.flip ? ' scaleX(-1)' : '');
  const deg = Math.round(alState.rot * 180 / Math.PI);
  $('alRotLbl').textContent = deg ? (deg > 0 ? '+' : '') + deg + '°' : '';
  $('alRotLbl').hidden = !deg;
}
/* Zoom goes up to 24× (a small moon in a wide shot); the slider is
   logarithmic so the useful 1–3× range keeps fine control. */
const AL_MAXZ = 24;
function alSetZoom(v) {
  alState.scale = Math.max(1, Math.min(AL_MAXZ, Number(v)));
  alRender();
  $('alZoom').value = Math.log(alState.scale) / Math.log(AL_MAXZ) * 100;
  $('alZoomv').textContent = alState.scale.toFixed(alState.scale < 10 ? 1 : 0) + '×';
}
function alFit() {
  const r = Math.max(alState.frame.w / alState.nat.w, alState.frame.h / alState.nat.h);
  alState.base = { w: alState.nat.w * r, h: alState.nat.h * r };
  const el = $('alImg');
  el.style.width = alState.base.w + 'px';
  el.style.height = alState.base.h + 'px';
}
function alReset() {
  alState.scale = 1; alState.rot = 0; alState.tx = 0; alState.ty = 0;
  alSetZoom(1);
}
/* Shape sheet: every shape as a row with a small outline of it. */
const SHAPE_CHECK = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>';
function shapeIcon(ar) {
  const w = ar >= 1 ? 18 : 18 * ar, h = ar >= 1 ? 18 / ar : 18;
  return '<svg class="shape-ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="' + f1(12 - w / 2) + '" y="' + f1(12 - h / 2) + '" width="' + f1(w) + '" height="' + f1(h) + '" rx="2"/></svg>';
}
function openShapeSheet() {
  const orig = alState.origAr || alState.nat.w / alState.nat.h || 1;
  $('alShapeOpts').innerHTML = AL_SHAPES.map(sh => {
    const ar = sh.ar || orig, on = sh.id === alState.shape;
    const sub = sh.id === 'orig' ? 'As taken, ' + ratioLabel(orig) : sh.id;
    return '<div class="optrow' + (on ? ' on' : '') + '" data-shape="' + sh.id + '" role="button" tabindex="0" aria-pressed="' + on + '">' + shapeIcon(ar) +
      '<span class="nm">' + sh.name + '<small>' + sub + '</small></span>' + (on ? SHAPE_CHECK : '') + '</div>';
  }).join('');
  $('alShapeModal').classList.add('on');
}
function alSetShape(id) {
  alState.shape = id;
  try { localStorage.setItem('aligno_al_shape', id); } catch (e) {}
  $('alShapeModal').classList.remove('on');
  alLayoutFrame();
  alFit();
  alRender();
  alBadge('Shape: ' + alShape().name + ', ' + alShapeLabel());
}
function alToggleMirror() {
  alState.flip = !alState.flip;
  $('alMirror').classList.toggle('act', alState.flip);
  $('alMirror').setAttribute('aria-pressed', String(alState.flip));
  alRender();
  alBadge(alState.flip ? 'Mirrored' : 'Not mirrored');
}

/* Auto-center: finds the largest bright region (the moon, a lamp, the sun…)
   and moves it under the crosshair, sized like the subject in the previous
   aligned photo. Plain thresholding (no AI), works best on dark backgrounds. */
function alFindBrightSubject(img) {
  const coarse = brightBlob(img, 0, 0, img.naturalWidth, img.naturalHeight, true);
  if (!coarse) return null;
  const half = coarse.r * 2.5;
  const sx = Math.max(0, coarse.cx - half), sy = Math.max(0, coarse.cy - half);
  const sw = Math.min(img.naturalWidth - sx, half * 2), sh = Math.min(img.naturalHeight - sy, half * 2);
  if (sw * sh > img.naturalWidth * img.naturalHeight * 0.5) return coarse;
  return brightBlob(img, sx, sy, sw, sh, false) || coarse;
}
/* Largest connected bright region inside a source rectangle, in image px. */
function brightBlob(img, sx, sy, sw, sh, strict) {
  const M = 256, k = Math.min(4, M / Math.max(sw, sh));
  const w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const L = new Float32Array(w * h);
  let max = 0, sum = 0;
  for (let i = 0, p = 0; p < L.length; i += 4, p++) { const v = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; L[p] = v; sum += v; if (v > max) max = v; }
  const mean = sum / L.length;
  if (max - mean < 40) return null;
  // Coarse pass: only the brightest quarter of the range, and regions are
  // scored so a bright, compact, round blob beats a long lit horizon or a
  // big region running off the edge of the photo.
  const T = strict ? max - (max - mean) * 0.25 : mean + (max - mean) * 0.5;
  const label = new Int32Array(w * h);
  let best = null, cur = 0;
  const stack = [];
  for (let s = 0; s < L.length; s++) {
    if (L[s] < T || label[s]) continue;
    cur++;
    let area = 0, ax = 0, ay = 0, lum = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
    stack.push(s); label[s] = cur;
    while (stack.length) {
      const q = stack.pop(), x = q % w, y = (q - x) / w;
      area++; ax += x; ay += y; lum += L[q];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && !label[q - 1] && L[q - 1] >= T) { label[q - 1] = cur; stack.push(q - 1); }
      if (x < w - 1 && !label[q + 1] && L[q + 1] >= T) { label[q + 1] = cur; stack.push(q + 1); }
      if (y > 0 && !label[q - w] && L[q - w] >= T) { label[q - w] = cur; stack.push(q - w); }
      if (y < h - 1 && !label[q + w] && L[q + w] >= T) { label[q + w] = cur; stack.push(q + w); }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    const elong = Math.max(bw, bh) / Math.min(bw, bh);
    const edge = strict && (x0 === 0 || y0 === 0 || x1 === w - 1 || y1 === h - 1) ? 0.15 : 1;
    const score = area * Math.pow(lum / area / max, 6) * edge / (elong * elong);
    if (!best || score > best.score) best = { score, area, cx: ax / area, cy: ay / area };
  }
  if (!best || best.area < 4 || (strict && best.area > L.length * 0.45)) return null;
  return { cx: sx + (best.cx + 0.5) / k, cy: sy + (best.cy + 0.5) / k, r: Math.sqrt(best.area / Math.PI) / k };
}
function alAutoCenter() {
  const img = $('alImg');
  if (!img.naturalWidth) return;
  const s = alFindBrightSubject(img);
  if (!s) { alBadge('No clear bright subject found'); return; }
  alState.autoSubject = s;
  const fw = alState.frame.w;
  const target = alState.subjectFrac || 0.4;
  const perNat = alState.base.w / alState.nat.w;
  alState.scale = Math.max(1, Math.min(AL_MAXZ, (target * fw) / (2 * s.r * perNat)));
  const k = perNat * alState.scale;
  const sx = alState.flip ? alState.nat.w - s.cx : s.cx;
  const dx = (sx - alState.nat.w / 2) * k, dy = (s.cy - alState.nat.h / 2) * k;
  const cos = Math.cos(alState.rot), sin = Math.sin(alState.rot);
  alState.tx = -(dx * cos - dy * sin);
  alState.ty = -(dx * sin + dy * cos);
  alSetZoom(alState.scale);
  alBadge('Centered the brightest subject');
}

/* Reads when a JPEG was actually taken (EXIF DateTimeOriginal), so imported
   and shared photos land at the right spot in the timeline even when the
   file's own date is the day it was copied or shared. */
async function exifTime(file) {
  try {
    const buf = new DataView(await file.slice(0, 196608).arrayBuffer());
    if (buf.getUint16(0) !== 0xFFD8) return 0;
    let p = 2;
    while (p + 4 < buf.byteLength) {
      const marker = buf.getUint16(p), len = buf.getUint16(p + 2);
      if (marker === 0xFFE1 && buf.getUint32(p + 4) === 0x45786966) {
        const t = p + 10, le = buf.getUint16(t) === 0x4949;
        const u16 = (o) => buf.getUint16(t + o, le), u32 = (o) => buf.getUint32(t + o, le);
        const readIfd = (off) => {
          const out = {}, n = u16(off);
          for (let i = 0; i < n; i++) {
            const e = off + 2 + i * 12, tag = u16(e), cnt = u32(e + 4);
            if (tag === 0x8769) out.exif = u32(e + 8);
            else if ((tag === 0x9003 || tag === 0x0132) && cnt >= 19) {
              let s = ''; const vo = u32(e + 8);
              for (let k = 0; k < 19; k++) s += String.fromCharCode(buf.getUint8(t + vo + k));
              out[tag] = s;
            }
          }
          return out;
        };
        const ifd0 = readIfd(u32(4));
        const sub = ifd0.exif ? readIfd(ifd0.exif) : {};
        const s = sub[0x9003] || ifd0[0x0132];
        const m = s && s.match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/);
        if (!m || m[1] === '0000') return 0;
        return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() || 0;
      }
      if ((marker & 0xFF00) !== 0xFF00 || marker === 0xFFDA) break;
      p += 2 + len;
    }
  } catch (e) {}
  return 0;
}

async function startAligner(projectId, fileList) {
  const files = Array.from(fileList || []).filter(f => f && f.type && f.type.indexOf('image/') === 0);
  if (!files.length || !projectId) return;
  await Promise.all(files.map(async f => { f._ts = (await exifTime(f)) || f.lastModified || Date.now(); }));
  files.sort((a, b) => a._ts - b._ts);
  alState.projectId = projectId;
  alState.files = files;
  alState.index = 0;
  alState.added = 0;
  alState.ghostUrl = null;
  alState.ghostOn = true;
  alState.subjectFrac = 0;
  alState.origAr = 0;
  alState.flip = false;
  $('alMirror').classList.remove('act');
  $('alMirror').setAttribute('aria-pressed', 'false');
  $('alGhostToggle').classList.add('act');
  show('aligner');
  alLayoutFrame();
  alLoadCurrent();
}

async function alLoadCurrent() {
  const f = alState.files[alState.index];
  if (!f) { alFinish(); return; }
  $('alCount').textContent = (alState.index + 1) + ' of ' + alState.files.length;
  $('alHint').hidden = alState.index !== 0 || hintDismissed('aligno_hint_align');

  if (alState.objUrl) { try { URL.revokeObjectURL(alState.objUrl); } catch (e) {} }
  const url = URL.createObjectURL(f);
  alState.objUrl = url;

  const el = $('alImg');
  const img = await new Promise((res, rej) => {
    el.onload = () => res(el);
    el.onerror = rej;
    el.src = url;
  }).catch(() => null);

  if (!img) { alSkipPhoto(); return; }

  alState.nat = { w: el.naturalWidth, h: el.naturalHeight };
  alState.autoSubject = null;
  // "Original" means the shape of the first photo, for the whole import.
  if (!alState.origAr) { alState.origAr = el.naturalWidth / el.naturalHeight; if (alState.shape === 'orig') alLayoutFrame(); }
  alFit();
  alReset();

  const ghost = $('alGhost');
  if (alState.ghostUrl && alState.ghostOn) { ghost.src = alState.ghostUrl; ghost.classList.add('on'); }
  else { ghost.classList.remove('on'); }

  $('alPrevThumb').hidden = !alState.ghostUrl;
  if (alState.ghostUrl) $('alPrevThumb').src = alState.ghostUrl;
}

function alPointerPos(e) { return { x: e.clientX, y: e.clientY }; }
function alPinchInfo() {
  const pts = Array.from(alState.pointers.values());
  return { dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y), ang: Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x) };
}
function alOnPointerDown(e) {
  $('alViewport').setPointerCapture && $('alViewport').setPointerCapture(e.pointerId);
  alState.pointers.set(e.pointerId, alPointerPos(e));
  if (alState.pointers.size === 2) {
    const pi = alPinchInfo();
    alState.pinchStart = { dist: pi.dist, ang: pi.ang, scale: alState.scale, rot: alState.rot };
  }
}
function alOnPointerMove(e) {
  if (!alState.pointers.has(e.pointerId)) return;
  const prev = alState.pointers.get(e.pointerId);
  const cur = alPointerPos(e);
  alState.pointers.set(e.pointerId, cur);
  if (alState.pointers.size >= 2 && alState.pinchStart) {
    const pi = alPinchInfo();
    let rot = alState.pinchStart.rot + (pi.ang - alState.pinchStart.ang);
    const deg = rot * 180 / Math.PI;
    if (Math.abs(deg - Math.round(deg / 90) * 90) < 2) rot = Math.round(deg / 90) * 90 * Math.PI / 180;
    alState.rot = rot;
    alSetZoom(alState.pinchStart.scale * (pi.dist / alState.pinchStart.dist));
  } else if (alState.pointers.size === 1) {
    alState.tx += cur.x - prev.x;
    alState.ty += cur.y - prev.y;
    alRender();
  }
}
function alOnPointerUp(e) {
  alState.pointers.delete(e.pointerId);
  if (alState.pointers.size < 2) alState.pinchStart = null;
}
function alOnWheel(e) {
  e.preventDefault();
  if (e.shiftKey) { alState.rot += (e.deltaY < 0 ? 1 : -1) * Math.PI / 180; alRender(); return; }
  alSetZoom(alState.scale + (e.deltaY < 0 ? 0.08 : -0.08) * alState.scale);
}

/* Bakes the current pan/zoom/rotation into a fixed-size image: the frame
   maps to the output canvas, and the photo is drawn with the same transform
   it has on screen. */
async function alBakeCurrent() {
  const img = $('alImg');
  const ar = alAr();
  // Photo pixels under the long side of the frame, kept between the limits.
  const natPerPx = alState.nat.w / (alState.base.w * alState.scale);
  const out = Math.round(Math.max(AL_OUT_MIN, Math.min(AL_OUT_MAX, Math.max(alState.frame.w, alState.frame.h) * natPerPx)));
  const OW = ar >= 1 ? out : Math.round(out * ar), OH = ar >= 1 ? Math.round(out / ar) : out;
  const k = OW / alState.frame.w;
  const c = document.createElement('canvas'); c.width = OW; c.height = OH;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, OW, OH);
  ctx.translate(OW / 2 + alState.tx * k, OH / 2 + alState.ty * k);
  ctx.rotate(alState.rot);
  if (alState.flip) ctx.scale(-1, 1);
  const dw = alState.base.w * alState.scale * k, dh = alState.base.h * alState.scale * k;
  ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
  const blob = await toBlobP(c, 'image/jpeg', 0.92);
  const tw = 320, th = Math.round(tw * OH / OW);
  const tc = document.createElement('canvas'); tc.width = tw; tc.height = th;
  tc.getContext('2d').drawImage(c, 0, 0, tw, th);
  const thumb = await toBlobP(tc, 'image/jpeg', 0.7);
  const s = alState.autoSubject;
  if (s) alState.subjectFrac = (2 * s.r * (alState.base.w / alState.nat.w) * alState.scale) / alState.frame.w;
  return { blob, thumb, dataUrl: c.toDataURL('image/jpeg', 0.8) };
}

async function alUsePhoto() {
  const f = alState.files[alState.index];
  if (!f) return;
  $('alUse').disabled = true;
  let saved = false;
  try {
    const baked = await alBakeCurrent();
    if (!baked.blob) throw new Error('encode');
    const ts = f._ts || f.lastModified || Date.now();
    const ph = { id: uid(), projectId: alState.projectId, ts, blob: baked.blob, thumb: baked.thumb, src: 'import' };
    await dbAddPhoto(ph);
    const p = await dbGetProject(alState.projectId);
    if (p) { p.updatedAt = Date.now(); await dbPutProject(p); }
    alState.added++;
    alState.ghostUrl = baked.dataUrl;
    haptic(15);
    alBadge('Aligned ' + alState.added + (alState.added === 1 ? ' photo' : ' photos'));
    saved = true;
  } catch (e) {
    // Stay on this photo: moving on would drop it without a word.
    alBadge('Photo not added. Free up space and try again.');
  }
  $('alUse').disabled = false;
  if (!saved) return;
  alState.index++;
  alLoadCurrent();
}
function alSkipPhoto() {
  alState.index++;
  alLoadCurrent();
}
async function alCloseAligner() {
  if (alState.added > 0) {
    const ok = await confirmSheet('Stop importing?', alState.added + (alState.added === 1 ? ' photo has' : ' photos have') + ' already been added and will be kept.', 'Stop');
    if (!ok) return;
  }
  alFinish();
}
async function alFinish() {
  if (alState.objUrl) { try { URL.revokeObjectURL(alState.objUrl); } catch (e) {} alState.objUrl = null; }
  const pid = alState.projectId;
  alState.projectId = null; alState.files = []; alState.pointers.clear(); alState.pinchStart = null;
  if (pid) await openProject(pid);
  renderHome();
}

let alPendingProjectId = null;
let alPendingCreateName = null;
function beginImportForProject(projectId) {
  alPendingProjectId = projectId;
  alPendingCreateName = null;
  $('alignFilesInput').click();
}
function createProjectAndImport() {
  const name = $('projName').value.trim() || 'Untitled project';
  closeNewProjectModal();
  alPendingProjectId = null;
  alPendingCreateName = name;
  $('alignFilesInput').click();
}

/* --- Photo viewer: swipe through the series, fix dates, share, delete. --- */
let viewList = [], viewIndex = 0;
/* Opens photo i. opts.from: the thumbnail it was tapped on, so the photo
   grows out of it (and later shrinks back into it). opts.enter + opts.v: a
   swipe brought it in from that side at that speed. */
function openPhotoViewAt(i, opts) {
  if (!viewList.length) return;
  opts = opts || {};
  const wasOpen = $('photoView').classList.contains('on'), prev = viewIndex;
  viewIndex = Math.max(0, Math.min(i, viewList.length - 1));
  if (pvZoomed() || pvz.anim) pvResetZoom();
  const img = $('photoViewImg');
  if (wasOpen && viewIndex !== prev) {
    const d = viewIndex > prev ? 1 : -1, w = $('pvStage').clientWidth || innerWidth;
    if (opts.enter) {
      // Continues the swipe: the new photo comes in from the edge at the finger's speed.
      if (pv.anim) pv.anim.stop();
      pv.anim = spring({ from: d * w, to: 0, v: opts.v || 0, response: 0.32, onUpdate: x => pvPlace(x, 0, 1) });
    } else if (img.animate && !reducedMotion()) {
      img.animate([{ opacity: 0, transform: 'translateX(' + (d * 48) + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.9,.25,1)' });
    }
  }
  if (!wasOpen) pvPlace(0, 0, 1);
  const ph = viewList[viewIndex];
  $('photoViewImg').src = urlFor(ph, 'full');
  $('photoViewImg').alt = 'Photo from ' + fmtFullDate(ph.ts);
  $('photoViewCap').innerHTML = (viewIndex + 1) + ' of ' + viewList.length + ' · ' + fmtFullDate(ph.ts) +
    ' <span class="pv-src">' + srcIcon(ph) + srcLabel(ph) + '</span>';
  $('pvPrev').hidden = viewIndex === 0;
  $('pvNext').hidden = viewIndex >= viewList.length - 1;
  $('photoView').classList.add('on');
  setTheme(true);
  if (!wasOpen && opts.from) pvZoom(true, opts.from);
}
function closePhotoView() {
  const tile = pvTile();
  if (tile && !pv.closing) { pvZoom(false, tile.getBoundingClientRect(), { x: pv.x, y: pv.y, s: pv.s }); return; }
  pvFinishClose();
}
function pvFinishClose() {
  if (pv.anim) { pv.anim.stop(); pv.anim = null; }
  pv.closing = false;
  pvResetZoom();
  $('photoView').classList.remove('on', 'zooming');
  pvPlace(0, 0, 1); pvFade(1);
  setTheme(state.screen === 'camera');
}

/* Viewer gestures, like the Photos app. Sideways: the photo follows the finger
   1:1 (resisting at the first and last), and a throw far enough moves to the
   next one, which continues at the finger's speed. Down: the photo follows
   the finger and shrinks a little while the black fades; far enough and it
   flies back into its thumbnail in the grid. Anything else springs back. */
const pv = { x: 0, y: 0, s: 1, anim: null, closing: false, busy: false };
function pvPlace(x, y, s, clip) {
  pv.x = x; pv.y = y; pv.s = s;
  const img = $('photoViewImg');
  img.style.transform = x || y || s !== 1 ? 'translate(' + x + 'px,' + y + 'px) scale(' + s + ')' : '';
  img.style.clipPath = clip || '';
}
function pvFade(a) {
  const v = $('photoView');
  v.style.setProperty('--pv-a', a.toFixed(3));
  v.style.setProperty('--pv-c', Math.max(0, a * 1.4 - 0.4).toFixed(3));
}
// The grid thumbnail of the photo on show, if it is on screen.
function pvTile() {
  if (viewList !== projPhotos || state.screen !== 'project') return null;
  const t = $('photoGrid').querySelector('[data-i="' + viewIndex + '"]');
  if (!t) return null;
  const r = t.getBoundingClientRect();
  return r.bottom > 0 && r.top < innerHeight && r.width ? t : null;
}
/* Grows the photo out of the thumbnail rect (open) or back into it (close).
   The photo is cropped to the square of the thumbnail while it is small, the
   way the grid shows it. `start`: where a drag left the photo. */
async function pvZoom(open, rect, start) {
  const view = $('photoView'), img = $('photoViewImg');
  if (reducedMotion()) { if (!open) pvFinishClose(); return; }
  view.classList.add('zooming');
  if (open) { pvFade(0); img.style.opacity = '0'; try { await img.decode(); } catch (e) {} img.style.opacity = ''; }
  pvPlace(0, 0, 1);
  const r = img.getBoundingClientRect();
  if (!r.width) { view.classList.remove('zooming'); pvFade(1); if (!open) pvFinishClose(); return; }
  const s = Math.max(rect.width / r.width, rect.height / r.height);
  const tx = rect.left + rect.width / 2 - (r.left + r.width / 2), ty = rect.top + rect.height / 2 - (r.top + r.height / 2);
  const ix = (r.width - rect.width / s) / 2, iy = (r.height - rect.height / s) / 2;
  const a = start || { x: 0, y: 0, s: 1 };
  const apply = p => { // p = 1: full photo (or where the drag left it), 0: in the thumbnail
    const q = 1 - p;
    pvPlace(a.x * p + tx * q, a.y * p + ty * q, a.s * p + s * q,
      'inset(' + (iy * q).toFixed(1) + 'px ' + (ix * q).toFixed(1) + 'px round ' + (12 * q / s).toFixed(1) + 'px)');
  };
  if (!open) pv.closing = true;
  const a0 = open ? 1 : Number(view.style.getPropertyValue('--pv-a') || 1);
  if (pv.anim) pv.anim.stop();
  pv.anim = spring({ from: open ? 0 : 1, to: open ? 1 : 0, response: 0.36, onUpdate: p => {
    apply(p);
    pvFade(open ? p : a0 * p);
  }, onDone: () => {
    pv.anim = null;
    if (open) { view.classList.remove('zooming'); pvPlace(0, 0, 1); pvFade(1); } else pvFinishClose();
  } });
}
/* Zoom in the viewer, like the Photos app: pinch (around the fingers),
   double-tap (around the tap) or the scroll wheel. Zoomed in, one finger
   moves the photo and its edges resist; swiping to the next photo and
   pulling down to close only work at normal size. Letting go below normal
   size or past the edges springs back. */
const pvz = { s: 1, x: 0, y: 0, anim: null };
const PV_MAX = 5;
function pvZoomed() { return pvz.s > 1.01; }
function pvResetZoom() { if (pvz.anim) { pvz.anim.stop(); pvz.anim = null; } pvz.s = 1; pvz.x = 0; pvz.y = 0; $('photoView').classList.remove('pz'); }
// How far the photo may move at zoom s before an edge comes inside the screen.
function pvLimits(s) {
  const img = $('photoViewImg'), st = $('pvStage');
  return { x: Math.max(0, (img.offsetWidth * s - st.clientWidth) / 2), y: Math.max(0, (img.offsetHeight * s - st.clientHeight) / 2) };
}
// Zoom to s while the point f (relative to the stage centre) stays under the finger.
function pvZoomAround(s, fx, fy, from) {
  const k = s / from.s;
  return { s, x: fx - (fx - from.x) * k, y: fy - (fy - from.y) * k };
}
function pvSet(z) {
  pvz.s = z.s; pvz.x = z.x; pvz.y = z.y; pvPlace(z.x, z.y, z.s);
  // Zoomed in, the photo stays inside its own area: the bars stay visible.
  $('photoView').classList.toggle('pz', z.s > 1.001);
}
// Springs to the nearest allowed state: between 1 and PV_MAX, edges outside.
function pvSettle(target) {
  const s = target ? target.s : Math.max(1, Math.min(PV_MAX, pvz.s));
  let t = target || pvz;
  if (!target && s !== pvz.s) t = pvZoomAround(s, 0, 0, pvz);
  const lim = pvLimits(s);
  const to = { s, x: s <= 1.001 ? 0 : Math.max(-lim.x, Math.min(lim.x, t.x)), y: s <= 1.001 ? 0 : Math.max(-lim.y, Math.min(lim.y, t.y)) };
  const from = { s: pvz.s, x: pvz.x, y: pvz.y };
  if (pvz.anim) pvz.anim.stop();
  pvz.anim = spring({ from: 0, to: 1, response: 0.32, onUpdate: p => pvSet({ s: from.s + (to.s - from.s) * p, x: from.x + (to.x - from.x) * p, y: from.y + (to.y - from.y) * p }),
    onDone: () => { pvz.anim = null; } });
}
function stagePoint(e) {
  const r = $('pvStage').getBoundingClientRect();
  return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 };
}
// Double-tap: zoom in to 2.5x around the tap, or back to normal.
function pvDoubleTap(e) {
  const f = stagePoint(e);
  pvSettle(pvZoomed() ? { s: 1, x: 0, y: 0 } : pvZoomAround(2.5, f.x, f.y, { s: 1, x: 0, y: 0 }));
}
function wireViewerGestures() {
  const stage = $('pvStage'), view = $('photoView');
  const pts = new Map();
  let id = null, x0 = 0, y0 = 0, mode = null, vx = null, vy = null, bx = 0, pinch = null, pan = null;
  // Taps are read here, not from click events (a browser may swallow the
  // second tap of a double-tap). One tap closes after a short wait, unless a
  // second one follows: that zooms. Zoomed in, a single tap does nothing.
  let lastTap = null, tapT = null;
  const tapped = e => {
    const now = Date.now();
    if (lastTap && now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40) {
      clearTimeout(tapT); tapT = null; lastTap = null;
      pvDoubleTap(e);
      return;
    }
    lastTap = { t: now, x: e.clientX, y: e.clientY };
    clearTimeout(tapT);
    tapT = setTimeout(() => { tapT = null; if (!pvZoomed() && !pv.closing) closePhotoView(); }, 320);
  };
  const pinchInfo = () => {
    const [a, b] = [...pts.values()], r = stage.getBoundingClientRect();
    return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2 - r.left - r.width / 2, my: (a.y + b.y) / 2 - r.top - r.height / 2 };
  };
  stage.addEventListener('pointerdown', e => {
    if (e.target.closest('button') || pv.closing) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { stage.setPointerCapture(e.pointerId); } catch (er) {}
    if (pvz.anim) { pvz.anim.stop(); pvz.anim = null; }
    if (pts.size === 2) {
      // Two fingers: zoom. Whatever one finger was doing stops here.
      if (pv.anim) { pv.anim.stop(); pv.anim = null; }
      if (mode === 'x' || mode === 'y') { pvPlace(0, 0, 1); pvFade(1); }
      id = null; mode = 'pinch'; pan = null;
      const i = pinchInfo();
      pinch = { d: i.d, mx: i.mx, my: i.my, from: { s: pvz.s, x: pvz.x, y: pvz.y } };
      return;
    }
    if (pts.size > 2 || id !== null) return;
    id = e.pointerId; x0 = e.clientX; y0 = e.clientY; mode = null;
    if (pvZoomed()) { mode = 'pan'; pan = { x: pvz.x, y: pvz.y }; vx = velocityTracker(); vy = velocityTracker(); vx.add(e.clientX, e.timeStamp); vy.add(e.clientY, e.timeStamp); return; }
    // Caught mid-way: continue from where the photo is now.
    if (pv.anim) { pv.anim.stop(); pv.anim = null; view.classList.remove('zooming'); }
    bx = pv.x;
    if (bx) mode = 'x';
    vx = velocityTracker(); vy = velocityTracker();
    vx.add(e.clientX, e.timeStamp); vy.add(e.clientY, e.timeStamp);
  });
  stage.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (mode === 'pinch' && pts.size >= 2 && pinch) {
      const i = pinchInfo();
      let s = pinch.from.s * i.d / pinch.d;
      // Past the limits it follows less and less.
      if (s > PV_MAX) s = PV_MAX + rubberband(s - PV_MAX, PV_MAX);
      if (s < 1) s = 1 - rubberband(1 - s, 1) * 0.6;
      const z = pvZoomAround(s, pinch.mx, pinch.my, pinch.from);
      pvSet({ s, x: z.x + (i.mx - pinch.mx), y: z.y + (i.my - pinch.my) });
      return;
    }
    if (e.pointerId !== id) return;
    const dx = e.clientX - x0, dy = e.clientY - y0;
    vx.add(e.clientX, e.timeStamp); vy.add(e.clientY, e.timeStamp);
    if (mode === 'pan') {
      const lim = pvLimits(pvz.s);
      const soft = (v, m, dim) => v > m ? m + rubberband(v - m, dim) : v < -m ? -m - rubberband(-m - v, dim) : v;
      pvSet({ s: pvz.s, x: soft(pan.x + dx, lim.x, stage.clientWidth), y: soft(pan.y + dy, lim.y, stage.clientHeight) });
      if (Math.hypot(dx, dy) > 10) view._dragged = true;
      return;
    }
    if (!mode) {
      if (Math.hypot(dx, dy) < 10) return;
      mode = Math.abs(dx) > Math.abs(dy) ? 'x' : dy > 0 ? 'y' : 'none';
    }
    if (mode === 'x') {
      const w = stage.clientWidth;
      let x = bx + dx;
      const atStart = viewIndex === 0, atEnd = viewIndex >= viewList.length - 1;
      if ((x > 0 && atStart) || (x < 0 && atEnd)) x = rubberband(x, w);
      pvPlace(x, 0, 1);
    } else if (mode === 'y') {
      const h = view.clientHeight, y = Math.max(0, dy);
      pvPlace(dx * 0.6, dy < 0 ? rubberband(dy, h) : dy, 1 - Math.min(0.35, y / h * 0.6));
      pvFade(Math.max(0, 1 - y / (h * 0.5)));
    }
  });
  const end = e => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (mode === 'pinch') {
      if (pts.size === 1) {
        // One finger left: it carries on moving the zoomed photo.
        const [k, p] = [...pts.entries()][0];
        id = k; x0 = p.x; y0 = p.y; mode = pvZoomed() ? 'pan' : 'none'; pan = { x: pvz.x, y: pvz.y };
        vx = velocityTracker(); vy = velocityTracker();
        view._dragged = true;
        setTimeout(() => { view._dragged = false; }, 300);
        if (!pvZoomed()) pvSettle();
        return;
      }
      if (!pts.size) { mode = null; id = null; pinch = null; pvSettle(); view._dragged = true; setTimeout(() => { view._dragged = false; }, 300); }
      return;
    }
    if (e.pointerId !== id) return;
    id = null;
    if (mode === 'pan' && Math.hypot(e.clientX - x0, e.clientY - y0) < 10) { mode = null; tapped(e); return; }
    if (mode === 'pan') {
      mode = null;
      // A throw keeps the photo moving a little, then the edges hold it.
      const v = { x: vx.get(), y: vy.get() };
      pvSettle({ s: pvz.s, x: pvz.x + projectThrow(v.x, 0.99) * 0.5, y: pvz.y + projectThrow(v.y, 0.99) * 0.5 });
      setTimeout(() => { view._dragged = false; }, 60);
      return;
    }
    if (!mode && Math.hypot(e.clientX - x0, e.clientY - y0) < 10) { tapped(e); return; }
    if (!mode || mode === 'none') return;
    view._dragged = true;
    setTimeout(() => { view._dragged = false; }, 60);
    if (mode === 'x') {
      const w = stage.clientWidth, v = vx.get(), aim = pv.x + projectThrow(v, 0.99);
      const dir = aim < -w * 0.35 ? 1 : aim > w * 0.35 ? -1 : 0;
      const next = viewIndex + dir;
      if (dir && next >= 0 && next < viewList.length) {
        // Out the side it is going, then the next photo carries on.
        pv.anim = spring({ from: pv.x, to: -dir * w, v, response: 0.25, onUpdate: x => pvPlace(x, 0, 1),
          onDone: () => { pv.anim = null; openPhotoViewAt(next, { enter: true, v }); } });
      } else {
        pv.anim = spring({ from: pv.x, to: 0, v, response: 0.3, onUpdate: x => pvPlace(x, 0, 1), onDone: () => { pv.anim = null; } });
      }
    } else {
      const h = view.clientHeight, v = vy.get();
      if (pv.y + projectThrow(v, 0.99) > h * 0.22) {
        const tile = pvTile();
        if (tile) pvZoom(false, tile.getBoundingClientRect(), { x: pv.x, y: pv.y, s: pv.s });
        else {
          pv.closing = true;
          const sx = pv.x, ss = pv.s, y0 = pv.y, a0 = Number(view.style.getPropertyValue('--pv-a') || 1);
          pv.anim = spring({ from: y0, to: h, v, response: 0.3, onUpdate: y => { pvPlace(sx, y, ss); pvFade(a0 * Math.max(0, 1 - (y - y0) / Math.max(1, h - y0))); }, onDone: pvFinishClose });
        }
      } else {
        const sx = pv.x, sy = pv.y, ss = pv.s, a0 = Number(view.style.getPropertyValue('--pv-a') || 1);
        pv.anim = spring({ from: 0, to: 1, response: 0.3, onUpdate: p => { pvPlace(sx * (1 - p), sy * (1 - p), ss + (1 - ss) * p); pvFade(a0 + (1 - a0) * p); },
          onDone: () => { pv.anim = null; } });
      }
    }
  };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);
  // Scroll wheel (and a trackpad pinch, which arrives as a wheel with ctrlKey): zoom around the pointer.
  stage.addEventListener('wheel', e => {
    e.preventDefault();
    if (pvz.anim) { pvz.anim.stop(); pvz.anim = null; }
    const f = stagePoint(e), s = Math.max(1, Math.min(PV_MAX, pvz.s * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002))));
    const z = pvZoomAround(s, f.x, f.y, pvz), lim = pvLimits(s);
    pvSet({ s, x: s <= 1.001 ? 0 : Math.max(-lim.x, Math.min(lim.x, z.x)), y: s <= 1.001 ? 0 : Math.max(-lim.y, Math.min(lim.y, z.y)) });
  }, { passive: false });
}
function localInputValue(ts) {
  const d = new Date(ts), z = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + 'T' + z(d.getHours()) + ':' + z(d.getMinutes());
}
function openDateEdit() {
  const ph = viewList[viewIndex];
  if (!ph) return;
  $('dateInput').value = localInputValue(ph.ts);
  $('dateInput').max = localInputValue(Date.now());
  $('dateModal').classList.add('on');
}
async function saveDateEdit() {
  const ph = viewList[viewIndex];
  const v = $('dateInput').value;
  $('dateModal').classList.remove('on');
  if (!ph || !v) return;
  const ts = new Date(v).getTime();
  if (!ts) return;
  if (ph.dataUrl) {
    const p = await dbGetProject(state.projectId);
    const rec = p && p.photos && p.photos.find(x => x.id === ph.id);
    if (rec) { rec.ts = ts; await dbPutProject(p); }
  } else {
    const rec = await reqP(store('photos', 'readonly').get(ph.id));
    if (rec) { rec.ts = ts; await dbAddPhoto(rec); }
  }
  await openProject(state.projectId);
  renderHome();
  viewList = projPhotos;
  const i = viewList.findIndex(x => x.id === ph.id);
  openPhotoViewAt(i < 0 ? 0 : i);
  toast('Date updated');
}
async function shareViewedPhoto() {
  const ph = viewList[viewIndex];
  if (!ph) return;
  const blob = ph.blob || (ph.dataUrl ? dataUrlToBlob(ph.dataUrl) : null);
  if (!blob) return;
  const name = fileSafe($('projTitle').textContent) + '-' + isoDay(ph.ts) + '.jpg';
  const file = new File([blob], name, { type: blob.type || 'image/jpeg' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); return; }
  } catch (e) { return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
/* Mirror: flips the photo left to right for good (and back with a second
   tap), so the camera overlay, compare and export all show it mirrored.
   Saved at a high JPEG quality, so flipping costs no visible detail. */
async function mirrorViewedPhoto() {
  const ph = viewList[viewIndex];
  if (!ph || !state.projectId || pv.busy) return;
  pv.busy = true;
  try {
    const src = ph.blob || (ph.dataUrl ? dataUrlToBlob(ph.dataUrl) : null);
    if (!src) return;
    const bm = await createImageBitmap(src);
    const flip = (w, h) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d'); x.translate(w, 0); x.scale(-1, 1); x.drawImage(bm, 0, 0, w, h);
      return c;
    };
    const big = flip(bm.width, bm.height);
    const blob = await toBlobP(big, 'image/jpeg', 0.95);
    const tw = 320, th = Math.max(1, Math.round(tw * bm.height / bm.width));
    const thumb = await toBlobP(flip(tw, th), 'image/jpeg', 0.7);
    bm.close();
    if (!blob) throw new Error('encode');
    if (ph.dataUrl) {
      const p = await dbGetProject(state.projectId);
      const rec = p && p.photos && p.photos.find(x => x.id === ph.id);
      if (rec) { rec.dataUrl = big.toDataURL('image/jpeg', 0.95); rec.mirrored = !rec.mirrored; await dbPutProject(p); }
    } else {
      const rec = await reqP(store('photos', 'readonly').get(ph.id));
      if (!rec) return;
      rec.blob = blob; if (thumb) rec.thumb = thumb; rec.mirrored = !rec.mirrored;
      await dbAddPhoto(rec);
    }
    dropUrls(ph.id);
    await openProject(state.projectId);
    renderHome();
    viewList = projPhotos;
    const i = viewList.findIndex(x => x.id === ph.id);
    openPhotoViewAt(i < 0 ? 0 : i);
    toast('Photo mirrored');
  } catch (e) {
    toast('Couldn’t mirror this photo. Try again.');
  } finally { pv.busy = false; }
}
function compareFromViewer() {
  if (viewList.length < 2) { toast('Add another photo to compare'); return; }
  const i = viewIndex;
  closePhotoView();
  openCompare(0, i === 0 ? viewList.length - 1 : i);
}

async function deleteViewedPhoto() {
  const ph = viewList[viewIndex];
  if (!ph || !state.projectId) return;
  const ok = await confirmSheet('Delete this photo?', 'It will be permanently removed from the series.', 'Delete photo');
  if (!ok) return;
  if (ph.dataUrl) {
    const p = await dbGetProject(state.projectId);
    if (p && p.photos) { p.photos = p.photos.filter(x => x.id !== ph.id); await dbPutProject(p); }
  } else {
    try { await dbDelPhoto(ph.id); } catch (e) {}
  }
  dropUrls(ph.id);
  const oldIndex = viewIndex;
  await openProject(state.projectId);
  renderHome();
  viewList = projPhotos;
  if (!viewList.length) { closePhotoView(); return; }
  openPhotoViewAt(Math.min(oldIndex, viewList.length - 1));
}

/* --- Alignment engine (align-worker.js): measures shift, turn and scale
   between two pictures. Both Stabilize and the live guide use it, and both
   only act on a measurement that is clearly certain; otherwise they leave
   things as they are. --- */
const AW = { worker: null, seq: 0, wait: new Map() };
function awCall(msg) {
  return new Promise(resolve => {
    try {
      if (!AW.worker) {
        AW.worker = new Worker('./align-worker.js');
        AW.worker.onmessage = e => { const r = AW.wait.get(e.data.id); if (r) { AW.wait.delete(e.data.id); r(e.data.result); } };
        AW.worker.onerror = () => { AW.wait.forEach(r => r({ ok: false, why: 'worker' })); AW.wait.clear(); AW.worker = null; };
      }
      const id = ++AW.seq;
      AW.wait.set(id, resolve);
      AW.worker.postMessage(Object.assign({ id }, msg));
    } catch (e) { resolve({ ok: false, why: 'worker' }); }
  });
}
// Centre 3:4 cut of a picture: the frame every measurement uses.
function crop34(iw, ih) {
  let sw = iw, sh = ih;
  if (iw / ih > 3 / 4) sw = ih * 3 / 4; else sh = iw * 4 / 3;
  return { sx: (iw - sw) / 2, sy: (ih - sh) / 2, sw, sh };
}
let pyrCv = null;
// Halves a gray picture: each pixel is the average of a 2×2 block.
function halve(g, w, h) {
  const W = w >> 1, H = Math.round(W * 4 / 3), out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const y0 = Math.min(h - 1, 2 * y) * w, y1 = Math.min(h - 1, 2 * y + 1) * w;
    for (let x = 0; x < W; x++) out[y * W + x] = (g[y0 + 2 * x] + g[y0 + 2 * x + 1] + g[y1 + 2 * x] + g[y1 + 2 * x + 1]) / 4;
  }
  return out;
}
/* Gray pictures at 32, 64 and 128 px wide. Reading pixels back from a canvas
   is the slow part, so only the 128 one is read; the smaller ones are
   averaged from it. */
function grayPyramid(src, k) {
  if (!pyrCv) pyrCv = [256, 128].map(w => Object.assign(document.createElement('canvas'), { width: w, height: Math.round(w * 4 / 3) }));
  const [big, c] = pyrCv;
  smooth(big.getContext('2d')).drawImage(src, k.sx, k.sy, k.sw, k.sh, 0, 0, big.width, big.height);
  const x = smooth(c.getContext('2d', { willReadFrequently: true }));
  x.drawImage(big, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height).data, g128 = new Float32Array(c.width * c.height);
  for (let i = 0; i < g128.length; i++) g128[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  const g64 = halve(g128, 128, c.height), g32 = halve(g64, 64, Math.round(64 * 4 / 3));
  return [g32, g64, g128];
}
/* "Certain" means all of this: enough detail in both pictures, a match that
   is clearly better than any other position (not a repeating pattern), not at
   the edge of what was searched, a good fit, and better than leaving it be. */
function certain(r, minFit) {
  return !!(r && r.ok && !r.edge && r.tex >= 6 && r.distinct >= 0.15 && r.v >= minFit && r.v >= r.id - 0.005);
}
/* Transforms are 3×3 matrices (row by row) on normalized coordinates:
   [vx·w, vy·w, w] = H·[ux, uy, 1]. A similarity (shift, turn, scale) has a
   bottom row of [0, 0, 1]; Stabilize may add a little perspective there. */
const T_ID = [1, 0, 0, 0, 1, 0, 0, 0, 1];
function tFrom(r) {
  const ar = r.s * Math.cos(r.th), ai = r.s * Math.sin(r.th);
  return [ar, -ai, r.tx, ai, ar, r.ty, r.px || 0, r.py || 0, 1];
}
// B after A: u -> B(A(u)).
function tCompose(B, A) {
  const o = new Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = B[i * 3] * A[j] + B[i * 3 + 1] * A[3 + j] + B[i * 3 + 2] * A[6 + j];
  return o;
}
function tInv(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, -(a * f - c * d) / det, C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
}
function tApply(m, ux, uy) {
  const w = m[6] * ux + m[7] * uy + m[8];
  return [(m[0] * ux + m[1] * uy + m[2]) / w, (m[3] * ux + m[4] * uy + m[5]) / w];
}
function tParts(m) { return { s: Math.hypot(m[0], m[3]), th: Math.atan2(m[3], m[0]), tx: m[2], ty: m[5] }; }
function tFlat(m) { return Math.abs(m[6]) < 1e-5 && Math.abs(m[7]) < 1e-5; }
function median(a) { const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }

/* --- Stabilize (Export): every photo is measured against the first one; if
   that is not certain (the scene changed over time), against the last photo
   that was lined up. The measuring ignores what changed (the subject itself)
   and corrects a slightly different tilt of the phone (perspective). Photos
   that stay uncertain, or would need too much cropping, are left exactly as
   taken and counted in the note. The output is centred on the typical
   position of the series and cropped just enough that no photo shows an
   empty edge. The photos themselves never change. --- */
const STAB_OPTS = { sMin: 0.85, sMax: 1.18, thMax: 8, shift: 8, trim: true, persp: true };
const STAB_ZMAX = 1.2;
const stab = { key: null, T: null, running: null, z: {}, frames: null, framesKey: null, done: 0, failed: 0 };
function setStabInfo(t) { $('stabInfo').textContent = t; }
const STAB_IDLE = 'Lines the photos up for you, so only your subject changes';
// How far the picture must be zoomed so that photo i covers the whole frame.
function zoomNeeded(T, iw, ih, W, H) {
  const k = Math.min(iw, ih * 3 / 4), r = Math.max(W / iw, H / ih);
  const fits = z => [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([sx, sy]) => {
    const v = tApply(T, sx * W / 2 / (r * k * z), sy * H / 2 / (r * k * z));
    const qx = iw / 2 + k * v[0], qy = ih / 2 + k * v[1];
    return qx >= -0.5 && qy >= -0.5 && qx <= iw + 0.5 && qy <= ih + 0.5;
  });
  if (fits(1)) return 1;
  if (!fits(2)) return Infinity;
  let lo = 1, hi = 2;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (fits(m)) hi = m; else lo = m; }
  return hi;
}
function stabZoom(W, H) {
  const key = W + 'x' + H;
  if (stab.z[key]) return stab.z[key];
  let z = 1;
  stab.T.forEach((T, i) => { const im = exp.thumbs[i]; if (T && im) z = Math.max(z, zoomNeeded(T, im.naturalWidth, im.naturalHeight, W, H)); });
  return (stab.z[key] = Math.min(z, 1.6));
}
/* Draws photo `src` into W×H through transform T, zoomed in by z. Without
   perspective the canvas does it in one go; with perspective every output
   pixel is looked up in the photo (a canvas cannot draw perspective). */
function drawStab(ctx, src, W, H, T, z) {
  const iw0 = src.naturalWidth || src.width, ih0 = src.naturalHeight || src.height;
  if (tFlat(T)) {
    const iw = iw0, ih = ih0, k = Math.min(iw, ih * 3 / 4), D = Math.max(W / iw, H / ih) * k * z;
    const det = T[0] * T[4] - T[1] * T[3], g = D / k;
    const m11 = g * T[4] / det, m12 = -g * T[1] / det, m21 = -g * T[3] / det, m22 = g * T[0] / det;
    const cx = iw / 2 + k * T[2], cy = ih / 2 + k * T[5];
    ctx.setTransform(m11, m21, m12, m22, W / 2 - (m11 * cx + m12 * cy), H / 2 - (m21 * cx + m22 * cy));
    ctx.drawImage(src, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    return;
  }
  // The photo at about one photo pixel per output pixel, so sampling stays smooth.
  const f = Math.min(1, Math.max(W / iw0, H / ih0) * z * 1.05);
  const iw = Math.max(1, Math.round(iw0 * f)), ih = Math.max(1, Math.round(ih0 * f));
  const sc = document.createElement('canvas'); sc.width = iw; sc.height = ih;
  const sx = smooth(sc.getContext('2d', { willReadFrequently: true }));
  sx.drawImage(src, 0, 0, iw, ih);
  const sd = sx.getImageData(0, 0, iw, ih).data;
  const k = Math.min(iw, ih * 3 / 4), D = Math.max(W / iw, H / ih) * k * z;
  const out = ctx.createImageData(W, H), od = out.data;
  for (let y = 0; y < H; y++) {
    const uy = (y + 0.5 - H / 2) / D;
    for (let x = 0; x < W; x++) {
      const ux = (x + 0.5 - W / 2) / D, w = T[6] * ux + T[7] * uy + T[8];
      const qx = iw / 2 + k * (T[0] * ux + T[1] * uy + T[2]) / w - 0.5, qy = ih / 2 + k * (T[3] * ux + T[4] * uy + T[5]) / w - 0.5;
      const o = (y * W + x) * 4;
      od[o + 3] = 255;
      if (qx < 0 || qy < 0 || qx > iw - 1 || qy > ih - 1) continue;
      const x0 = qx | 0, y0 = qy | 0, x1 = Math.min(iw - 1, x0 + 1), y1 = Math.min(ih - 1, y0 + 1), fx = qx - x0, fy = qy - y0;
      const i00 = (y0 * iw + x0) * 4, i10 = (y0 * iw + x1) * 4, i01 = (y1 * iw + x0) * 4, i11 = (y1 * iw + x1) * 4;
      for (let c = 0; c < 3; c++) {
        od[o + c] = (sd[i00 + c] * (1 - fx) + sd[i10 + c] * fx) * (1 - fy) + (sd[i01 + c] * (1 - fx) + sd[i11 + c] * fx) * fy;
      }
    }
  }
  ctx.putImageData(out, 0, 0);
}
async function computeStab() {
  const key = exp.photos.map(p => p.id).join(',');
  if (stab.key === key && stab.T) return true;
  if (stab.running && stab.running.key === key) return stab.running.p;
  const job = { key };
  job.p = (async () => {
    const n = exp.photos.length, ims = exp.thumbs;
    if (n < 2 || ims.some(im => !im)) return false;
    const pyr = i => grayPyramid(ims[i], crop34(ims[i].naturalWidth, ims[i].naturalHeight));
    const T = new Array(n).fill(null);
    T[0] = T_ID;
    await awCall({ refKey: 'stab-first', ref: pyr(0) });
    let prev = 0;
    for (let i = 1; i < n; i++) {
      if (stab.running !== job) return false;
      setStabInfo('Lining up photos… ' + i + ' of ' + (n - 1));
      const mov = pyr(i);
      const r = await awCall({ refKey: 'stab-first', mov, opts: STAB_OPTS });
      let t = certain(r, 0.6) ? (r.v - r.id < 0.005 ? T_ID : tFrom(r)) : null;
      if (!t && prev > 0) {
        const r2 = await awCall({ refKey: 'stab-prev', mov, opts: STAB_OPTS });
        if (certain(r2, 0.6)) t = tCompose(r2.v - r2.id < 0.005 ? T_ID : tFrom(r2), T[prev]);
      }
      T[i] = t;
      if (t) { await awCall({ refKey: 'stab-prev', ref: mov }); prev = i; }
    }
    // Centre on the typical position, so the crop stays as small as possible.
    const ok = T.map((t, i) => t ? i : -1).filter(i => i >= 0);
    const parts = ok.map(i => tParts(T[i]));
    const s = median(parts.map(p => p.s)), th = median(parts.map(p => p.th));
    const C = tFrom({ s, th, tx: median(parts.map(p => p.tx)), ty: median(parts.map(p => p.ty)) });
    // Output frame = the typical photo: photo i is reached through C⁻¹, then T.
    const Ci = tInv(C);
    const out = T.map(t => t ? tCompose(t, Ci) : null);
    // Photos that would need too much cropping stay as taken.
    out.forEach((t, i) => {
      const im = ims[i];
      if (t && zoomNeeded(t, im.naturalWidth, im.naturalHeight, im.naturalWidth, im.naturalHeight) > STAB_ZMAX) out[i] = null;
    });
    if (stab.running !== job) return false;
    stab.key = key; stab.T = out; stab.z = {}; stab.frames = null;
    stab.done = out.filter(Boolean).length; stab.failed = n - stab.done;
    return true;
  })();
  stab.running = job;
  const res = await job.p;
  if (stab.running === job) stab.running = null;
  return res;
}
function stabNote() {
  const n = exp.photos.length;
  if (!stab.T) return STAB_IDLE;
  if (stab.done <= 1) return 'Couldn’t find enough in common between the photos. They stay as taken.';
  if (!stab.failed) return 'All ' + n + ' photos lined up.';
  return stab.done + ' of ' + n + ' photos lined up. ' + stab.failed + (stab.failed === 1 ? ' was' : ' were') + ' too different to be sure and ' + (stab.failed === 1 ? 'stays' : 'stay') + ' as taken.';
}
function stabActive() { return exp.stab && stab.T && stab.key === exp.photos.map(p => p.id).join(',') && stab.done > 1; }
function stabTransform(i) { return (stab.T && stab.T[i]) || T_ID; }
async function syncStab() {
  if (!exp.stab || exp.photos.length < 2) { setStabInfo(STAB_IDLE); startExportPreview(); return; }
  if (!exp.thumbs.length) return;
  const ok = await computeStab();
  if (!exp.stab) return;
  setStabInfo(ok ? stabNote() : STAB_IDLE);
  startExportPreview();
}

/* --- Export: GIF or video, with shape, date stamp, crossfade and a hold on
   the last photo. The preview runs the exact same timeline and drawing code
   as the export, just on thumbnails. --- */
const exp = { photos: [], thumbs: [], name: 'aligno', fps: 3, format: 'gif', shape: 'original', dates: false, fade: false, hold: true, stab: false, raf: 0, t0: 0, busy: false };
try { Object.assign(exp, JSON.parse(localStorage.getItem('aligno_export') || '{}')); } catch (e) {}
exp.busy = false;
function saveExportPrefs() {
  try { localStorage.setItem('aligno_export', JSON.stringify({ fps: exp.fps, format: exp.format, shape: exp.shape, dates: exp.dates, fade: exp.fade, hold: exp.hold, stab: exp.stab })); } catch (e) {}
}
const VIDEO_TYPES = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
function videoType() {
  try {
    if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) return null;
    return VIDEO_TYPES.find(t => MediaRecorder.isTypeSupported(t)) || null;
  } catch (e) { return null; }
}
function expSize(maxLong) {
  let ar = 3 / 4;
  if (exp.shape === 'square') ar = 1;
  else if (exp.shape === 'story') ar = 9 / 16;
  else {
    const ims = exp.thumbs.filter(t => t && t.naturalWidth);
    const land = ims.filter(isLandscape).length * 2 > ims.length;
    const t = ims.find(im => isLandscape(im) === land);
    if (t) ar = t.naturalWidth / t.naturalHeight;
  }
  let W, H;
  if (ar >= 1) { W = maxLong; H = maxLong / ar; } else { H = maxLong; W = maxLong * ar; }
  return { W: Math.round(W / 2) * 2, H: Math.round(H / 2) * 2 };
}
function expTimeline() {
  const n = exp.photos.length, slot = 1 / exp.fps;
  const hold = exp.hold ? Math.max(1.2, slot * 2) : 0;
  return { n, slot, hold, total: n * slot + hold };
}
function frameAt(sec) {
  const { n, slot } = expTimeline();
  const k = Math.floor(sec / slot);
  if (k >= n - 1) return { i: n - 1, t: 0 };
  const local = sec / slot - k;
  let t = exp.fade ? Math.max(0, (local - 0.5) / 0.5) : 0;
  t = t * t * (3 - 2 * t);
  return { i: k, t };
}
function stampText(ts) { const d = new Date(ts); return MONTHS[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear(); }
function drawFrame(ctx, W, H, imA, imB, t, tsA, tsB) {
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  if (imA) drawPhoto(ctx, imA, W, H);
  if (imB && t > 0) { ctx.globalAlpha = t; drawPhoto(ctx, imB, W, H); ctx.globalAlpha = 1; }
  if (exp.dates) {
    const txt = stampText(t > 0.5 && tsB ? tsB : tsA);
    const s = Math.max(10, Math.round(Math.min(W, H) * 0.042));
    ctx.font = '600 ' + s + 'px -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.textBaseline = 'middle';
    const pad = s * 0.75, w = ctx.measureText(txt).width + pad * 2, h = s * 1.9;
    const x = s * 0.9, y = H - h - s * 0.9;
    ctx.fillStyle = 'rgba(0,0,0,.5)';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, h / 2); else ctx.rect(x, y, w, h);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(txt, x + pad, y + h / 2 + 1);
  }
}

async function openExport() {
  const p = await dbGetProject(state.projectId);
  if (!p) return;
  exp.photos = await photosOf(p);
  exp.name = p.name;
  const n = exp.photos.length;
  syncExpCount();
  $('gifResult').innerHTML = '';
  // Fewer than 2 photos: say so up front and gray out every setting.
  const few = n < 2;
  $('expNeed').hidden = !few;
  ['expFormat', 'expShape'].forEach(id => $(id).classList.toggle('is-disabled', few));
  document.querySelectorAll('#screen-export .optcard, #screen-export .content > .sectlbl').forEach(el => el.classList.toggle('is-disabled', few));
  if (!videoType()) {
    exp.format = 'gif';
    $('expFormat').querySelector('[data-v="video"]').disabled = true;
  }
  $('fps').value = exp.fps; $('fpsv').textContent = exp.fps + ' fps';
  $('expDates').checked = exp.dates; $('expFade').checked = exp.fade; $('expHold').checked = exp.hold;
  $('expStab').checked = exp.stab;
  setStabInfo(stab.T && stab.key === exp.photos.map(p => p.id).join(',') ? stabNote() : STAB_IDLE);
  syncExportUi();
  show('export');
  exp.thumbs = await Promise.all(exp.photos.map(ph => loadImage(urlFor(ph, 'thumb')).catch(() => null)));
  syncExpCount();
  await navSettled(); // start the moving preview once the page is in place
  startExportPreview();
  syncStab();
}
// The count under the preview, and how many photos are the other way round.
function syncExpCount() {
  const n = exp.photos.length;
  let txt = n === 0 ? 'No photos yet' : n === 1 ? '1 photo' : n + ' photos · live preview';
  if (n > 1 && exp.thumbs.length) {
    const { W, H } = expSize(100), k = exp.thumbs.filter(im => im && turnedFor(im, W, H)).length;
    if (k) txt += ' · ' + k + ' ' + (W > H ? 'upright' : 'sideways') + ', shown whole';
  }
  $('expCount').textContent = txt;
}
function syncExportUi() {
  $('expFormat').querySelectorAll('[data-v]').forEach(b => b.classList.toggle('on', b.getAttribute('data-v') === exp.format));
  $('expShape').querySelectorAll('[data-v]').forEach(b => b.classList.toggle('on', b.getAttribute('data-v') === exp.shape));
  const btn = $('makeGifBtn');
  btn.disabled = exp.photos.length < 2 || exp.busy;
  if (!exp.busy) btn.textContent = exp.format === 'video' ? 'Make video' : 'Make GIF';
}
// The preview draws thumbnails; with Stabilize on, each one is lined up
// once into a canvas of the preview size.
function previewFrames(W, H) {
  if (!stabActive()) return exp.thumbs;
  const key = stab.key + '|' + W + 'x' + H;
  if (stab.framesKey === key) return stab.frames;
  const z = stabZoom(W, H);
  stab.frames = exp.thumbs.map((im, i) => {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = smooth(c.getContext('2d'));
    x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
    if (im && turnedFor(im, W, H)) drawFit(x, im, W, H);
    else if (im) drawStab(x, im, W, H, stabTransform(i), z);
    return c;
  });
  stab.framesKey = key;
  return stab.frames;
}
function stopExportPreview() { cancelAnimationFrame(exp.raf); exp.raf = 0; }
function startExportPreview() {
  stopExportPreview();
  const cv = $('expCanvas');
  if (!exp.photos.length || !exp.thumbs.length) { cv.width = 1; cv.height = 1; return; }
  const { W, H } = expSize(560);
  cv.width = W; cv.height = H;
  const ctx = smooth(cv.getContext('2d'));
  const frames = previewFrames(W, H);
  exp.t0 = performance.now();
  const step = () => {
    const { total } = expTimeline();
    const sec = ((performance.now() - exp.t0) / 1000) % total;
    const f = frameAt(sec);
    const A = exp.photos[f.i], B = exp.photos[f.i + 1];
    drawFrame(ctx, W, H, frames[f.i], frames[f.i + 1], f.t, A && A.ts, B && B.ts);
    exp.raf = requestAnimationFrame(step);
  };
  step();
}

/* Renders every photo once, cover-cropped to the export size, as a small JPEG
   so memory stays flat no matter how long the series is. */
function smooth(ctx) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; return ctx; }
/* Big photos are halved step by step before the final resize: one huge
   downscale in a single drawImage skips pixels and looks jagged. */
function downscaled(im, W, H) {
  const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height;
  const tw = iw * Math.max(W / iw, H / ih);
  let src = im, w = iw, h = ih;
  while (w / 2 >= tw) {
    w = Math.round(w / 2); h = Math.round(h / 2);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    smooth(c.getContext('2d')).drawImage(src, 0, 0, w, h);
    src = c;
  }
  return src;
}
async function prepFrames(W, H, onStep) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = smooth(c.getContext('2d'));
  const out = [];
  for (let i = 0; i < exp.photos.length; i++) {
    const im = await loadImage(urlFor(exp.photos[i], 'full'));
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    if (turnedFor(im, W, H)) drawFit(ctx, downscaled(im, W, H), W, H);
    else if (stabActive()) { const z = stabZoom(W, H); drawStab(ctx, downscaled(im, W * z, H * z), W, H, stabTransform(i), z); }
    else drawCover(ctx, downscaled(im, W, H), W, H);
    out.push(await toBlobP(c, 'image/jpeg', 0.95));
    if (onStep) onStep(i + 1, exp.photos.length);
  }
  return out;
}
function blobBitmap(b) {
  if (window.createImageBitmap) return createImageBitmap(b);
  return loadImage(URL.createObjectURL(b));
}

/* Videos play the series at least 4 times, and short series repeat until the
   video lasts about 8 seconds, so two photos don't make a blink-and-gone clip
   on players that don't loop. */
function videoLoops(once) { return Math.max(4, Math.ceil(8 / Math.max(0.1, once))); }

async function makeVideo(setStatus) {
  const type = videoType();
  if (!type) throw new Error('Video isn’t supported in this browser');
  const { W, H } = expSize(1080);
  const blobs = await prepFrames(W, H, (i, n) => setStatus('Preparing photos… ' + i + '/' + n));
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = smooth(cv.getContext('2d'));
  const bmps = new Map();
  const getBmp = async (i) => {
    if (i < 0 || i >= blobs.length) return null;
    if (!bmps.has(i)) bmps.set(i, blobBitmap(blobs[i]));
    return bmps.get(i);
  };
  const first = await getBmp(0), second = await getBmp(1);
  drawFrame(ctx, W, H, first, second, 0, exp.photos[0].ts, exp.photos[1] && exp.photos[1].ts);
  const stream = cv.captureStream(30);
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8000000 });
  const chunks = [];
  rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise(r => { rec.onstop = r; });
  rec.start(500);
  const { n, total: once } = expTimeline();
  const total = once * videoLoops(once);
  let t0 = performance.now();
  await new Promise((resolve) => {
    const tick = async () => {
      const sec = (performance.now() - t0) / 1000;
      if (sec >= total) { resolve(); return; }
      const f = frameAt(sec % once);
      const wait0 = performance.now();
      const [a, b] = await Promise.all([getBmp(f.i), f.t > 0 ? getBmp(f.i + 1) : null]);
      t0 += performance.now() - wait0 > 40 ? performance.now() - wait0 : 0;
      drawFrame(ctx, W, H, a, b, f.t, exp.photos[f.i].ts, exp.photos[f.i + 1] && exp.photos[f.i + 1].ts);
      getBmp(f.i + 1); getBmp(f.i + 2);
      if (f.i >= n - 2) getBmp(0);
      // Photos 0 and 1 stay decoded: every repeat starts with them again.
      bmps.forEach((p, k) => { if (k > 1 && k < f.i - 1) { p.then(x => x && x.close && x.close()); bmps.delete(k); } });
      setStatus('Recording… ' + Math.min(99, Math.round(sec / total * 100)) + '%');
      setTimeout(tick, 1000 / 30);
    };
    tick();
  });
  rec.stop();
  await stopped;
  stream.getTracks().forEach(t => t.stop());
  bmps.forEach(p => p.then(x => x && x.close && x.close()));
  const base = type.split(';')[0];
  return { blob: new Blob(chunks, { type: base }), ext: base === 'video/mp4' ? 'mp4' : 'webm' };
}

/* GIFs allow only 256 colors. One palette for the whole GIF (sampled from
   every photo) keeps unchanged areas identical from frame to frame, and
   Floyd-Steinberg dithering hides the color steps that otherwise show up as
   bands and blocks in skies, walls and skin. */
// Samples each frame as it is rendered, so only the small sample buffer
// stays in memory (not every full frame: 100 photos would be ~270 MB).
function paletteSampler(nFrames) {
  const per = Math.max(1, Math.floor(400000 / nFrames));
  const sample = new Uint8Array(per * nFrames * 4);
  let o = 0;
  return {
    add(d) {
      const px = d.length / 4, step = Math.max(1, Math.floor(px / per));
      for (let p = 0; p < px && o < sample.length; p += step) {
        const i = p * 4;
        sample[o++] = d[i]; sample[o++] = d[i + 1]; sample[o++] = d[i + 2]; sample[o++] = 255;
      }
    },
    palette(quantize) { return quantize(sample.subarray(0, o), 256); }
  };
}
function ditherToPalette(data, W, H, palette, cache) {
  const out = new Uint8Array(W * H);
  const err = new Float32Array((W + 2) * 2 * 3);
  const nearest = (r, g, b) => {
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    let idx = cache[key];
    if (idx < 0) {
      let best = 1e9;
      for (let k = 0; k < palette.length; k++) {
        const c = palette[k], dr = r - c[0], dg = g - c[1], db = b - c[2];
        const dist = dr * dr * 2 + dg * dg * 4 + db * db * 3;
        if (dist < best) { best = dist; idx = k; }
      }
      cache[key] = idx;
    }
    return idx;
  };
  const S = 0.85; // a little less than full error spread: less visible grain
  for (let y = 0; y < H; y++) {
    const cur = (y & 1) * (W + 2) * 3, nxt = ((y + 1) & 1) * (W + 2) * 3;
    err.fill(0, nxt, nxt + (W + 2) * 3);
    const ltr = !(y & 1);
    for (let n = 0; n < W; n++) {
      const x = ltr ? n : W - 1 - n, dir = ltr ? 1 : -1;
      const i = (y * W + x) * 4, e = cur + (x + 1) * 3;
      const r = Math.max(0, Math.min(255, data[i] + err[e]));
      const g = Math.max(0, Math.min(255, data[i + 1] + err[e + 1]));
      const b = Math.max(0, Math.min(255, data[i + 2] + err[e + 2]));
      const k = nearest(r | 0, g | 0, b | 0), c = palette[k];
      out[y * W + x] = k;
      const er = (r - c[0]) * S, eg = (g - c[1]) * S, eb = (b - c[2]) * S;
      const a = e + dir * 3, bl = nxt + (x + 1 - dir) * 3, bm = nxt + (x + 1) * 3, br = nxt + (x + 1 + dir) * 3;
      err[a] += er * 7 / 16; err[a + 1] += eg * 7 / 16; err[a + 2] += eb * 7 / 16;
      err[bl] += er * 3 / 16; err[bl + 1] += eg * 3 / 16; err[bl + 2] += eb * 3 / 16;
      err[bm] += er * 5 / 16; err[bm + 1] += eg * 5 / 16; err[bm + 2] += eb * 5 / 16;
      err[br] += er / 16; err[br + 1] += eg / 16; err[br + 2] += eb / 16;
    }
  }
  return out;
}

async function makeGifBlob(setStatus) {
  const { GIFEncoder, quantize } = await loadGifenc();
  const { W, H } = expSize(720);
  const blobs = await prepFrames(W, H, (i, n) => setStatus('Preparing photos… ' + i + '/' + n));
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  smooth(ctx);
  const { n, slot, hold } = expTimeline();

  // First pass: render every frame once to build the shared palette.
  setStatus('Picking colors…');
  const sampler = paletteSampler(n);
  for (let i = 0; i < n; i++) {
    const bm = await blobBitmap(blobs[i]);
    drawFrame(ctx, W, H, bm, null, 0, exp.photos[i].ts);
    sampler.add(ctx.getImageData(0, 0, W, H).data);
    if (bm.close) bm.close();
  }
  const palette = sampler.palette(quantize);
  const cache = new Int16Array(32768).fill(-1);

  const enc = GIFEncoder();
  let first = true;
  const put = (delaySec) => {
    const data = ctx.getImageData(0, 0, W, H).data;
    const opts = { delay: Math.max(20, Math.round(delaySec * 1000)) };
    if (first) { opts.palette = palette; opts.repeat = 0; first = false; }
    enc.writeFrame(ditherToPalette(data, W, H, palette, cache), W, H, opts);
  };
  let prev = await blobBitmap(blobs[0]);
  for (let i = 0; i < n; i++) {
    const next = i + 1 < n ? await blobBitmap(blobs[i + 1]) : null;
    const last = i === n - 1;
    drawFrame(ctx, W, H, prev, null, 0, exp.photos[i].ts);
    put(last ? slot + hold : (exp.fade ? slot * 0.5 : slot));
    if (exp.fade && next) {
      for (const t of [0.2, 0.5, 0.8]) {
        drawFrame(ctx, W, H, prev, next, t * t * (3 - 2 * t), exp.photos[i].ts, exp.photos[i + 1].ts);
        put(slot * 0.5 / 3);
      }
    }
    if (prev && prev.close) prev.close();
    prev = next;
    setStatus('Encoding GIF… ' + Math.round((i + 1) / n * 100) + '%');
    await new Promise(r => setTimeout(r, 0));
  }
  enc.finish();
  return { blob: new Blob([enc.bytes()], { type: 'image/gif' }), ext: 'gif' };
}

async function makeExport() {
  if (exp.photos.length < 2 || exp.busy) return;
  exp.busy = true;
  const btn = $('makeGifBtn'), res = $('gifResult');
  btn.disabled = true;
  const setStatus = (s) => { btn.textContent = s; };
  setStatus('Working…');
  if (exp.stab) { setStatus('Lining up photos…'); await computeStab(); setStabInfo(stabNote()); }
  res.innerHTML = '';
  try {
    const out = exp.format === 'video' ? await makeVideo(setStatus) : await makeGifBlob(setStatus);
    const url = URL.createObjectURL(out.blob);
    const fname = fileSafe(exp.name) + '.' + out.ext;
    let media;
    if (out.ext === 'gif') { media = new Image(); media.src = url; media.alt = 'Your GIF'; }
    else { media = document.createElement('video'); media.src = url; media.controls = true; media.loop = true; media.muted = true; media.playsInline = true; media.autoplay = true; }
    media.className = 'exp-out';
    res.appendChild(media);
    const mb = out.blob.size / 1048576;
    const info = document.createElement('p'); info.className = 'exp-info';
    info.textContent = (out.ext === 'gif' ? 'GIF' : out.ext.toUpperCase() + ' video') + ' · ' + (mb >= 1 ? mb.toFixed(1) + ' MB' : Math.max(1, Math.round(out.blob.size / 1024)) + ' KB') +
      (out.ext === 'gif' ? ' · loops forever' : ' · series plays ' + videoLoops(expTimeline().total) + '×');
    res.appendChild(info);
    const row = document.createElement('div'); row.className = 'row';
    const a = document.createElement('a'); a.href = url; a.download = fname;
    a.className = 'btn ghost flex'; a.textContent = 'Save';
    row.appendChild(a);
    try {
      const file = new File([out.blob], fname, { type: out.blob.type });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        const sh = document.createElement('button'); sh.className = 'btn primary flex'; sh.textContent = 'Share';
        sh.onclick = () => navigator.share({ files: [file], title: exp.name }).catch(() => {});
        row.appendChild(sh);
      }
    } catch (e) {}
    res.appendChild(row);
    setTimeout(() => res.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  } catch (e) {
    res.innerHTML = '<p class="note">Couldn’t create the ' + (exp.format === 'video' ? 'video' : 'GIF') + ' (' + escapeHtml((e && e.message) || 'unknown error') + ').</p>';
  }
  exp.busy = false;
  syncExportUi();
}

async function loadImage(src) {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
}
let gifencMod = null;
async function loadGifenc() {
  if (gifencMod) return gifencMod;
  gifencMod = await import('./gifenc.js');
  return gifencMod;
}

function drawCover(ctx, im, W, H) {
  const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height;
  const r = Math.max(W / iw, H / ih);
  const dw = iw * r, dh = ih * r;
  ctx.drawImage(im, (W - dw) / 2, (H - dh) / 2, dw, dh);
}
function drawFit(ctx, im, W, H) {
  const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height;
  const r = Math.min(W / iw, H / ih);
  const dw = iw * r, dh = ih * r;
  ctx.drawImage(im, (W - dw) / 2, (H - dh) / 2, dw, dh);
}
/* A project can hold upright and sideways photos. One the other way round
   than the output (a landscape photo in an upright video) is shown whole,
   with black bars, instead of being cut down to a narrow strip. */
function isLandscape(im) { return (im.naturalWidth || im.width) > (im.naturalHeight || im.height); }
function turnedFor(im, W, H) { return Math.abs(W - H) > 2 && isLandscape(im) !== (W > H); }
function drawPhoto(ctx, im, W, H) { if (turnedFor(im, W, H)) drawFit(ctx, im, W, H); else drawCover(ctx, im, W, H); }
function fileSafe(name) {
  return String(name || '').trim().replace(/[^\w\- ]+/g, '').replace(/\s+/g, '-').toLowerCase() || 'aligno';
}


/* --- Reminders and Settings. --- */
const remOptions = ['Off', 'Daily', 'Weekly', 'Monthly'];
function renderRemOpts() {
  $('remOpts').innerHTML = remOptions.map(o => {
    const on = o === state._rem;
    return '<div class="optrow' + (on ? ' on' : '') + '" data-rem="' + o + '" role="button" tabindex="0" aria-pressed="' + on + '"><span class="nm">' + o + '</span>' +
      (on ? '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>' : '') + '</div>';
  }).join('');
}
async function openReminders() {
  const p = await dbGetProject(state.projectId);
  const cur = (p && p.reminder) ? p.reminder : 'Off';
  state._rem = remOptions.find(o => o.toLowerCase() === cur.toLowerCase()) || 'Off';
  renderRemOpts();
  $('remNote').textContent = 'When it’s time for the next photo, the project gets a “Due” badge. If you’ve installed Aligno on Android, you’ll also get a notification (your phone decides the exact moment, usually within a few hours).';
  show('reminders');
}
async function saveReminder() {
  const p = await dbGetProject(state.projectId);
  if (p) {
    p.reminder = state._rem || 'Off';
    await dbPutProject(p);
    if (p.reminder !== 'Off' && 'Notification' in window && Notification.permission === 'default') {
      try { await Notification.requestPermission(); } catch (e) {}
    }
    syncReminderJobs();
  }
  openProject(state.projectId);
  renderHome();
}

function statCard(v, l) { return '<div class="stat-card"><b>' + v + '</b><span>' + l + '</span></div>'; }
async function openSettings() {
  // Open at once; the numbers (which read every photo) follow once the page
  // has slid in, so they never hold up or interrupt the animation. Until
  // then the cards keep their size, so nothing jumps.
  $('verLbl').textContent = 'Aligno ' + APP_VERSION;
  if (!$('statGrid').children.length) $('statGrid').innerHTML = statCard(' ', 'projects') + statCard(' ', 'photos') + statCard(' ', 'MB used');
  show('settings');
  await navSettled();
  const projects = await dbProjects();
  let count = 0, bytes = 0;
  try {
    const all = await reqP(store('photos', 'readonly').getAll());
    count = all.length;
    all.forEach(ph => { bytes += (ph.blob ? ph.blob.size : 0) + (ph.thumb ? ph.thumb.size : 0); });
  } catch (e) {}
  projects.forEach(p => (p.photos || []).forEach(ph => { count++; bytes += Math.round((ph.dataUrl ? ph.dataUrl.length : 0) * 0.73); }));
  const mb = bytes / 1048576;
  const mbLabel = mb >= 10 ? String(Math.round(mb)) : mb.toFixed(1);
  $('statGrid').innerHTML = statCard(projects.length, 'projects') + statCard(count, 'photos') + statCard(mbLabel, 'MB used');
  renderBackupInfo();
}

async function wipeAllData() {
  const ok = await confirmSheet('Delete all data?', 'Every project and photo on this device will be permanently removed. This cannot be undone.', 'Delete everything');
  if (!ok) return;
  try { await reqP(store('photos', 'readwrite').clear()); } catch (e) {}
  try { await reqP(store('projects', 'readwrite').clear()); } catch (e) {}
  urlCache.forEach(u => { try { URL.revokeObjectURL(u); } catch (e) {} });
  urlCache.clear();
  try { localStorage.removeItem('aligno_seen'); } catch (e) {}
  state.projectId = null;
  await renderHome();
  show('landing');
}

/* --- Service worker updates: a new version takes over by itself. When you
   are browsing (home, a project, settings) the app simply reloads; in the
   middle of something (camera, export, an open sheet) it waits and shows the
   "Update ready" pill instead. --- */
let reloadedForUpdate = false;
function safeToReload() {
  return ['home', 'landing', 'project', 'settings', 'reminders'].indexOf(state.screen) >= 0 &&
    !openSheet() && !$('photoView').classList.contains('on') && !$('cmpView').classList.contains('on') && !exp.busy && !backupBusy;
}
function watchUpdates(reg) {
  if (!reg) return;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloadedForUpdate || !hadController) return;
    if (safeToReload()) { reloadedForUpdate = true; location.reload(); }
    else $('updatePill').classList.add('on');
  });
  setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  reg.addEventListener('updatefound', () => {
    const nw = reg.installing;
    if (!nw) return;
    nw.addEventListener('statechange', () => {
      if (nw.state === 'installed' && navigator.serviceWorker.controller) $('updatePill').classList.add('on');
    });
  });
}

/* --- Back button (Android hardware back, browser back, Escape): keep one
   "guard" history entry while anything is open on top of the home screen,
   and turn a back press into closing whatever is topmost. --- */
let skipPop = false;
function seenIntro() { try { return !!localStorage.getItem('aligno_seen'); } catch (e) { return false; } }
function openSheet() { return document.querySelector('.modal-bg.on'); }
function isRoot() {
  if (openSheet() || $('photoView').classList.contains('on') || $('cmpView').classList.contains('on')) return false;
  return state.screen === 'home' || (state.screen === 'landing' && !seenIntro());
}
function syncHistory() {
  if (skipPop) return;
  const guarded = !!(history.state && history.state.aligno === 'g');
  if (!isRoot() && !guarded) history.pushState({ aligno: 'g' }, '');
  else if (isRoot() && guarded) { skipPop = true; history.back(); }
}
function goBack() {
  if ($('cfModal').classList.contains('on')) { cfDone(false); return; }
  const sheet = openSheet();
  if (sheet) { sheet.classList.remove('on'); closeOtherSwipes(null); return; }
  if ($('photoView').classList.contains('on')) { closePhotoView(); return; }
  if ($('cmpView').classList.contains('on')) { closeCompare(); return; }
  switch (state.screen) {
    case 'camera': case 'reminders': openProject(state.projectId); break;
    case 'export': openProject(state.projectId); break;
    case 'aligner': alCloseAligner(); break;
    case 'project': case 'settings': case 'landing': show('home'); renderHome(); break;
  }
}
function wireHistory() {
  try { history.replaceState({ aligno: 'root' }, ''); } catch (e) {}
  window.addEventListener('popstate', () => {
    if (skipPop) { skipPop = false; syncHistory(); return; }
    goBack();
    setTimeout(syncHistory, 0);
  });
  const mo = new MutationObserver(() => Promise.resolve().then(syncHistory));
  document.querySelectorAll('.modal-bg, .photoview, .cmpview').forEach(el => mo.observe(el, { attributes: true, attributeFilter: ['class'] }));
  document.addEventListener('keydown', e => {
    if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName) && e.key !== 'Escape') return;
    const pv = $('photoView').classList.contains('on');
    if (e.key === 'Escape' && !isRoot()) { e.preventDefault(); goBack(); }
    else if (pv && e.key === 'ArrowLeft') openPhotoViewAt(viewIndex - 1);
    else if (pv && e.key === 'ArrowRight') openPhotoViewAt(viewIndex + 1);
    else if (state.screen === 'camera' && e.key === ' ' && e.target === document.body) { e.preventDefault(); shutterPressed(); }
  });
}

/* --- Backup & restore: everything goes into a plain .zip (stored, not
   compressed, JPEGs don't shrink anyway). Photos sit in one folder per
   project so the backup is also browsable by hand; aligno-backup.json holds
   the metadata needed to restore it. --- */
const CRC_T = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = CRC_T[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function dosTime(d) {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    date: ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
  };
}
/* ZIP64 takes over where the classic format runs out (4 GB, 65535 files),
   which a large library reaches: a few thousand full-size photos. Below
   that the file is a plain zip, like before. ZIP64_AT is that limit. */
const ZIP64_AT = 0xFFFFFFFF;
const u64 = (dv, at, n) => { dv.setUint32(at, n % 4294967296, true); dv.setUint32(at + 4, Math.floor(n / 4294967296), true); };
const r64 = (dv, at) => dv.getUint32(at, true) + dv.getUint32(at + 4, true) * 4294967296;
async function buildZip(entries, onStep) {
  const parts = [], central = [];
  let offset = 0;
  for (let i = 0; i < entries.length; i++) {
    const en = entries[i];
    // Read once for the checksum; the zip itself keeps the original Blob, so
    // the photos are never all in memory at the same time.
    const data = en.data instanceof Uint8Array ? en.data : new Uint8Array(await en.data.arrayBuffer());
    const name = new TextEncoder().encode(en.name);
    const crc = crc32(data), dt = dosTime(new Date(en.ts || Date.now())), size = data.length;
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, dt.time, true); lh.setUint16(12, dt.date, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, size, true); lh.setUint32(22, size, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    const far = offset >= ZIP64_AT;
    const ch = new DataView(new ArrayBuffer(46 + (far ? 12 : 0)));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, far ? 45 : 20, true); ch.setUint16(6, far ? 45 : 20, true); ch.setUint16(8, 0x0800, true);
    ch.setUint16(10, 0, true); ch.setUint16(12, dt.time, true); ch.setUint16(14, dt.date, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, size, true); ch.setUint32(24, size, true); ch.setUint16(28, name.length, true);
    ch.setUint16(30, far ? 12 : 0, true);
    ch.setUint32(42, far ? 0xFFFFFFFF : offset, true);
    // The extra field comes after the name: built separately and appended.
    const extra = far ? new DataView(new ArrayBuffer(12)) : null;
    if (extra) { extra.setUint16(0, 0x0001, true); extra.setUint16(2, 8, true); u64(extra, 4, offset); }
    parts.push(lh.buffer, name, en.data instanceof Uint8Array ? data : en.data);
    central.push(new Uint8Array(ch.buffer, 0, 46), name);
    if (extra) central.push(extra.buffer);
    offset += 30 + name.length + size;
    if (onStep) onStep(i + 1, entries.length);
  }
  const cdSize = central.reduce((s, p) => s + (p.byteLength || p.length), 0), n = entries.length;
  const tail = [];
  const big = n >= 0xFFFF || offset >= ZIP64_AT || cdSize >= ZIP64_AT;
  if (big) {
    const z = new DataView(new ArrayBuffer(56));
    z.setUint32(0, 0x06064b50, true); u64(z, 4, 44); z.setUint16(12, 45, true); z.setUint16(14, 45, true);
    u64(z, 24, n); u64(z, 32, n); u64(z, 40, cdSize); u64(z, 48, offset);
    const loc = new DataView(new ArrayBuffer(20));
    loc.setUint32(0, 0x07064b50, true); u64(loc, 8, offset + cdSize); loc.setUint32(16, 1, true);
    tail.push(z.buffer, loc.buffer);
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, big ? 0xFFFF : n, true); end.setUint16(10, big ? 0xFFFF : n, true);
  end.setUint32(12, big ? 0xFFFFFFFF : cdSize, true); end.setUint32(16, big ? 0xFFFFFFFF : offset, true);
  tail.push(end.buffer);
  return new Blob(parts.concat(central, tail), { type: 'application/zip' });
}
/* Reads a zip piece by piece (File.slice), so a backup of several GB never
   has to fit in memory. Understands plain zip and ZIP64. */
async function readZip(file) {
  const bytes = async (at, len) => new Uint8Array(await file.slice(at, at + len).arrayBuffer());
  const tailLen = Math.min(file.size, 66000 + 20);
  const tail = await bytes(file.size - tailLen, tailLen), tv = new DataView(tail.buffer);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) { if (tv.getUint32(i, true) === 0x06054b50) { eocd = i; break; } }
  if (eocd < 0) throw new Error('Not a zip file');
  let count = tv.getUint16(eocd + 10, true), cdSize = tv.getUint32(eocd + 12, true), cdAt = tv.getUint32(eocd + 16, true);
  if (eocd >= 20 && tv.getUint32(eocd - 20, true) === 0x07064b50) {
    const z = new DataView((await bytes(r64(tv, eocd - 12), 56)).buffer);
    if (z.getUint32(0, true) !== 0x06064b50) throw new Error('Damaged zip file');
    count = r64(z, 32); cdSize = r64(z, 40); cdAt = r64(z, 48);
  }
  const cd = await bytes(cdAt, cdSize), dv = new DataView(cd.buffer);
  const files = new Map();
  let p = 0;
  for (let i = 0; i < count && p + 46 <= cd.length; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    let csize = dv.getUint32(p + 20, true), off = dv.getUint32(p + 42, true);
    const nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const name = new TextDecoder().decode(cd.subarray(p + 46, p + 46 + nlen));
    // ZIP64 extra field: the 64-bit values, in this order, for each field set to all ones.
    for (let e = p + 46 + nlen; e + 4 <= p + 46 + nlen + elen;) {
      const id = dv.getUint16(e, true), len = dv.getUint16(e + 2, true);
      if (id === 0x0001) {
        let q = e + 4;
        if (dv.getUint32(p + 24, true) === 0xFFFFFFFF) q += 8;
        if (csize === 0xFFFFFFFF) { csize = r64(dv, q); q += 8; }
        if (off === 0xFFFFFFFF) off = r64(dv, q);
      }
      e += 4 + len;
    }
    files.set(name, { method, csize, off });
    p += 46 + nlen + elen + clen;
  }
  return {
    has: (n) => files.has(n),
    async get(n) {
      const f = files.get(n);
      if (!f) return null;
      const lh = new DataView((await bytes(f.off, 30)).buffer);
      const raw = await bytes(f.off + 30 + lh.getUint16(26, true) + lh.getUint16(28, true), f.csize);
      if (f.method === 0) return raw;
      if (f.method === 8 && typeof DecompressionStream !== 'undefined') {
        const s = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return new Uint8Array(await new Response(s).arrayBuffer());
      }
      throw new Error('Unsupported compression');
    }
  };
}
function isoDay(ts) {
  const d = new Date(ts), z = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate());
}
function toast(msg, ms) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(t._t);
  if (ms !== 0) t._t = setTimeout(() => t.classList.remove('on'), ms || 2600);
}
let backupBusy = false;
async function backupAll() {
  if (backupBusy) return;
  backupBusy = true;
  try {
    const projects = await dbProjects();
    const meta = { app: 'aligno', format: 1, exportedAt: Date.now(), projects: [], photos: [] };
    const entries = [];
    const usedFolders = new Set();
    for (const p of projects) {
      let folder = fileSafe(p.name), k = 2;
      while (usedFolders.has(folder)) folder = fileSafe(p.name) + '-' + (k++);
      usedFolders.add(folder);
      const rec = Object.assign({}, p); delete rec.photos;
      meta.projects.push(rec);
      const photos = await photosOf(p);
      photos.forEach((ph, i) => {
        const file = folder + '/' + String(i + 1).padStart(3, '0') + '_' + isoDay(ph.ts) + '.jpg';
        const blob = ph.blob || (ph.dataUrl ? dataUrlToBlob(ph.dataUrl) : null);
        if (!blob) return;
        meta.photos.push({ id: ph.id, projectId: p.id, ts: ph.ts, src: ph.src || 'camera', zoom: ph.zoom, tilt: ph.tilt, mirrored: ph.mirrored, file });
        entries.push({ name: file, data: blob, ts: ph.ts });
      });
    }
    if (!meta.photos.length && !meta.projects.length) { toast('Nothing to back up yet'); return; }
    entries.unshift({ name: 'aligno-backup.json', data: new TextEncoder().encode(JSON.stringify(meta)), ts: Date.now() });
    toast('Preparing backup…', 0);
    const zip = await buildZip(entries, (i, n) => { if (i % 5 === 0) toast('Preparing backup… ' + Math.round(i / n * 100) + '%', 0); });
    const name = 'aligno-backup-' + isoDay(Date.now()) + '.zip';
    const a = document.createElement('a'); a.href = URL.createObjectURL(zip); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    try { localStorage.setItem('aligno_last_backup', String(Date.now())); } catch (e) {}
    toast('Backup saved: ' + meta.photos.length + (meta.photos.length === 1 ? ' photo' : ' photos'));
    renderBackupInfo();
  } catch (e) {
    toast('Backup failed: ' + ((e && e.message) || 'unknown error'), 4000);
  } finally { backupBusy = false; }
}
async function restoreBackup(file) {
  if (!file) return;
  try {
    const zip = await readZip(file);
    const raw = await zip.get('aligno-backup.json');
    if (!raw) throw new Error('This zip isn’t an Aligno backup');
    const meta = JSON.parse(new TextDecoder().decode(raw));
    if (meta.app !== 'aligno') throw new Error('This zip isn’t an Aligno backup');
    const np = meta.projects.length, nph = meta.photos.length;
    const ok = await confirmSheet('Restore this backup?',
      np + (np === 1 ? ' project' : ' projects') + ' with ' + nph + (nph === 1 ? ' photo' : ' photos') + ' from ' + fmtFullDate(meta.exportedAt) +
      '. Your current projects stay; anything already on this device is kept as is.', 'Restore');
    if (!ok) return;
    toast('Restoring…', 0);
    const existing = new Set((await dbProjects()).map(p => p.id));
    for (const p of meta.projects) { if (!existing.has(p.id)) await dbPutProject(p); }
    let done = 0;
    for (const m of meta.photos) {
      const bytes = await zip.get(m.file);
      if (bytes) {
        const blob = new Blob([bytes], { type: 'image/jpeg' });
        let thumb = null;
        try {
          const im = await loadImage(URL.createObjectURL(blob));
          const tw = 320, th = Math.max(1, Math.round(tw * im.naturalHeight / im.naturalWidth));
          const tc = document.createElement('canvas'); tc.width = tw; tc.height = th;
          tc.getContext('2d').drawImage(im, 0, 0, tw, th);
          URL.revokeObjectURL(im.src);
          thumb = await toBlobP(tc, 'image/jpeg', 0.7);
        } catch (e) {}
        const ph = { id: m.id, projectId: m.projectId, ts: m.ts, blob, src: m.src || 'camera' };
        if (thumb) ph.thumb = thumb;
        if (typeof m.zoom === 'number') ph.zoom = m.zoom;
        if (m.tilt && typeof m.tilt.pitch === 'number') ph.tilt = m.tilt;
        if (m.mirrored) ph.mirrored = true;
        await dbAddPhoto(ph);
        dropUrls(m.id);
      }
      done++;
      if (done % 5 === 0) toast('Restoring… ' + Math.round(done / nph * 100) + '%', 0);
    }
    toast('Restored ' + np + (np === 1 ? ' project' : ' projects'));
    askPersistentStorage();
    await renderHome();
    openSettings();
  } catch (e) {
    toast((e && e.message) || 'Couldn’t read that file', 4000);
  }
}
function renderBackupInfo() {
  let last = 0; try { last = +localStorage.getItem('aligno_last_backup') || 0; } catch (e) {}
  $('backupSub').textContent = last ? 'Last backup ' + fmtAgo(last) : 'Not backed up yet';
}

/* --- Launch handling: app-icon shortcuts, notification taps and photos
   shared into Aligno from the gallery. --- */
let sharedFiles = [];
async function takeSharedFiles() {
  try {
    const c = await caches.open('aligno-share');
    const cnt = await c.match('./shared/count');
    const n = cnt ? +(await cnt.text()) : 0;
    const files = [];
    for (let i = 0; i < n; i++) {
      const r = await c.match('./shared/' + i);
      if (!r) continue;
      const b = await r.blob();
      files.push(new File([b], decodeURIComponent(r.headers.get('X-Name') || 'photo-' + i), { type: b.type || 'image/jpeg', lastModified: +r.headers.get('X-Modified') || Date.now() }));
    }
    await caches.delete('aligno-share');
    return files;
  } catch (e) { return []; }
}
async function openSharePicker(files) {
  sharedFiles = files;
  const n = files.length;
  $('shareTitle').textContent = 'Add ' + n + (n === 1 ? ' photo' : ' photos');
  const projects = (await dbProjects()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const rows = await Promise.all(projects.map(async p => {
    const photos = await photosOf(p);
    const last = photos[photos.length - 1];
    return '<button class="share-pick" data-pid="' + p.id + '">' + (last ? '<img src="' + urlFor(last, 'thumb') + '" alt="">' : '<i class="ph"></i>') +
      '<span class="grow"><b>' + escapeHtml(p.name) + '</b><span>' + photos.length + (photos.length === 1 ? ' photo' : ' photos') + '</span></span></button>';
  }));
  $('shareList').innerHTML = rows.join('');
  $('shareName').value = '';
  $('shareModal').classList.add('on');
}
async function handleLaunch() {
  const q = new URLSearchParams(location.search);
  if (!q.toString()) return;
  try { history.replaceState(history.state, '', location.pathname); } catch (e) {}
  try { localStorage.setItem('aligno_seen', '1'); } catch (e) {}
  if (q.get('share')) {
    const files = await takeSharedFiles();
    show('home');
    if (files.length) openSharePicker(files);
    return;
  }
  const pid = q.get('project');
  if (pid && await dbGetProject(pid)) { show('home'); await openProject(pid); return; }
  const action = q.get('action');
  if (action === 'new') { show('home'); openNewProjectModal(false); return; }
  if (action === 'camera') {
    const projects = (await dbProjects()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    show('home');
    if (projects[0]) { await openProject(projects[0].id); openCamera(); }
    else openNewProjectModal(true);
  }
}

/* Reminder notifications: register a periodic background sync while any
   project has a reminder (Android, installed app); the service worker does
   the actual check. The app icon also gets a badge with the due count. */
async function syncReminderJobs() {
  try {
    if (!('serviceWorker' in navigator)) return;
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg || !reg.periodicSync) return;
    const any = (await dbProjects()).some(p => reminderInterval(p) > 0);
    if (any) {
      const st = await navigator.permissions.query({ name: 'periodic-background-sync' }).catch(() => null);
      if (st && st.state === 'granted') await reg.periodicSync.register('aligno-due', { minInterval: 12 * 3600 * 1000 });
    } else {
      await reg.periodicSync.unregister('aligno-due');
    }
  } catch (e) {}
}
function setDueBadge(n) {
  try {
    if (!navigator.setAppBadge) return;
    if (n) navigator.setAppBadge(n).catch(() => {}); else navigator.clearAppBadge().catch(() => {});
  } catch (e) {}
}

function askPersistentStorage() {
  try {
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persisted().then(p => { if (!p) navigator.storage.persist().catch(() => {}); }).catch(() => {});
    }
  } catch (e) {}
}

/* Sheets can be pulled down to close, like on iOS and Android. A drag starts
   anywhere on the sheet while it is scrolled to the top (not on inputs or
   sliders); far or fast enough closes it the same way as tapping outside, so
   every sheet runs its own closing logic. */
/* Sheets follow the finger down (and resist upwards); the dimmed backdrop
   lightens along. On release the throw decides: heading far enough down
   closes it, otherwise it springs back, both from where it is now and at the
   finger's speed. Grabbing it again mid-way just continues the drag. */
function wireSheetDrag() {
  document.querySelectorAll('.modal-bg > .sheet').forEach(sheet => {
    const bg = sheet.parentElement;
    let y0 = 0, x0 = 0, dy = 0, base = 0, active = false, dragging = false, id = null, vt = null, anim = null;
    const place = y => {
      dy = y;
      sheet.style.transform = Math.abs(y) < 0.5 ? '' : 'translateY(' + y + 'px)';
      bg.style.opacity = y > 0 ? String(Math.max(0, 1 - y / Math.max(1, sheet.offsetHeight))) : '';
      // The page behind comes forward as the sheet goes down (wireSheetDepth).
      if (!bg.classList.contains('top')) document.body.style.setProperty('--sheet-p', Math.max(0, Math.min(1, 1 - y / Math.max(1, sheet.offsetHeight))).toFixed(3));
    };
    sheet.addEventListener('pointerdown', e => {
      if (e.target.closest('input, textarea, select') || sheet.scrollTop > 0) return;
      active = true; dragging = false; y0 = e.clientY; x0 = e.clientX; id = e.pointerId;
      base = anim && !anim.done ? anim.value : 0;
      if (anim) { anim.stop(); anim = null; if (base) { dragging = true; sheet.classList.add('dragging'); document.body.classList.add('sheet-drag'); } }
      vt = velocityTracker(); vt.add(e.clientY, e.timeStamp);
    });
    sheet.addEventListener('pointermove', e => {
      if (!active || e.pointerId !== id) return;
      const d = e.clientY - y0;
      if (!dragging) {
        if (Math.abs(e.clientX - x0) > 10) { active = false; return; }
        if (d < 8) return;
        dragging = true;
        sheet.classList.add('dragging'); document.body.classList.add('sheet-drag');
      }
      try { sheet.setPointerCapture(id); } catch (er) {}
      vt.add(e.clientY, e.timeStamp);
      const y = base + d;
      place(y < 0 ? rubberband(y, sheet.offsetHeight) : y);
    });
    const end = e => {
      if (!active || e.pointerId !== id) return;
      active = false;
      if (!dragging) return;
      const v = vt.get(), h = sheet.offsetHeight;
      sheet._dragged = true;
      setTimeout(() => { sheet._dragged = false; }, 50);
      if (dy + projectThrow(v, 0.99) > h * 0.4) {
        // Out the way it is going, then the sheet closes as usual (Cancel).
        anim = spring({ from: dy, to: h + 24, v, response: 0.3, onUpdate: place, onDone: () => {
          anim = null;
          bg.dispatchEvent(new MouseEvent('click', { bubbles: true }));
          // Reset once the backdrop has faded out.
          setTimeout(() => { sheet.classList.remove('dragging'); document.body.classList.remove('sheet-drag'); place(0); }, 340);
        } });
      } else {
        anim = spring({ from: dy, to: 0, v, response: 0.3, damping: Math.abs(v) > 400 ? 0.85 : 1, onUpdate: place,
          onDone: () => { anim = null; sheet.classList.remove('dragging'); document.body.classList.remove('sheet-drag'); } });
      }
    };
    sheet.addEventListener('pointerup', end);
    sheet.addEventListener('pointercancel', end);
    // A drag that started on a button must not also press it.
    sheet.addEventListener('click', e => { if (sheet._dragged) { e.stopPropagation(); e.preventDefault(); } }, true);
  });
}

/* --- Wiring: every event listener of the static markup. --- */
function wire() {
  wireEdgeBack(); wireSheetDepth(); wireLargeTitles(); wireDialogs();
  // Top bars turn into glass once content scrolls under them.
  document.addEventListener('scroll', e => {
    const c = e.target;
    if (c && c.classList && c.classList.contains('content') && c.parentElement) c.parentElement.classList.toggle('scrolled', c.scrollTop > 2);
  }, { capture: true, passive: true });
  // "Start a project" does what it says: Home, with the New project sheet open.
  $('startBtn').addEventListener('click', () => { try { localStorage.setItem('aligno_seen', '1'); } catch (e) {} show('home'); openNewProjectModal(false); });
  $('newProjectBtn').addEventListener('click', () => openNewProjectModal(false));
  $('newCancel').addEventListener('click', closeNewProjectModal);
  $('newCreate').addEventListener('click', createProject);
  $('newImportBtn').addEventListener('click', createProjectAndImport);
  $('projName').addEventListener('keydown', e => { if (e.key === 'Enter') createProject(); });
  $('newModal').addEventListener('click', e => { if (e.target === $('newModal')) closeNewProjectModal(); });
  renderExamples();
  wireExamplePager();
  renderLandingDemo();

  document.querySelectorAll('[data-nav="home"]').forEach(el => el.addEventListener('click', () => { show('home'); renderHome(); }));
  $('projMoreBtn').addEventListener('click', openProjectMore);
  $('moreCancel').addEventListener('click', closeProjectMore);
  $('moreModal').addEventListener('click', e => { if (e.target === $('moreModal')) closeProjectMore(); });
  $('moreImport').addEventListener('click', () => { closeProjectMore(); if (state.projectId) beginImportForProject(state.projectId); });
  $('moreRename').addEventListener('click', () => { closeProjectMore(); openRename(); });
  $('moreDelete').addEventListener('click', () => { closeProjectMore(); deleteCurrentProject(); });
  $('renCancel').addEventListener('click', () => $('renModal').classList.remove('on'));
  $('renSave').addEventListener('click', saveRename);
  $('renName').addEventListener('keydown', e => { if (e.key === 'Enter') saveRename(); });
  $('renModal').addEventListener('click', e => { if (e.target === $('renModal')) $('renModal').classList.remove('on'); });

  $('cfOk').addEventListener('click', () => cfDone(true));
  $('cfCancel').addEventListener('click', () => cfDone(false));
  $('cfModal').addEventListener('click', e => { if (e.target === $('cfModal')) cfDone(false); });

  $('newPhotoBtn').addEventListener('click', openCamera);
  $('exportBtn').addEventListener('click', openExport);
  $('reminderBtn').addEventListener('click', () => { closeProjectMore(); openReminders(); });
  $('settingsBtn').addEventListener('click', openSettings);
  $('introRow').addEventListener('click', () => { show('landing'); });
  $('wipeRow').addEventListener('click', wipeAllData);
  $('backupRow').addEventListener('click', backupAll);
  $('restoreRow').addEventListener('click', () => $('restoreInput').click());
  $('restoreInput').addEventListener('change', e => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    restoreBackup(f);
  });

  $('exportBack').addEventListener('click', () => { openProject(state.projectId); });
  $('remBack').addEventListener('click', () => openProject(state.projectId));
  $('remSave').addEventListener('click', saveReminder);
  $('remOpts').addEventListener('click', (e) => {
    const row = e.target.closest('[data-rem]'); if (!row) return;
    state._rem = row.getAttribute('data-rem'); renderRemOpts();
  });

  $('camClose').addEventListener('click', () => { openProject(state.projectId); });
  $('camLastThumb').addEventListener('click', () => { if (state.projectId) openProject(state.projectId); });
  $('libBtn').addEventListener('click', () => $('libInput').click());
  $('libInput').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    loadLibraryOverlay(f);
    e.target.value = '';
  });
  $('libReset').addEventListener('click', resetOverlayToLast);

  $('alignFilesInput').addEventListener('change', async (e) => {
    const files = e.target.files;
    const createName = alPendingCreateName;
    let pid = alPendingProjectId || state.projectId;
    alPendingProjectId = null;
    alPendingCreateName = null;
    if (!files || !files.length) { e.target.value = ''; return; }
    if (!pid && createName !== null) {
      const p = { id: uid(), name: createName, createdAt: Date.now(), updatedAt: Date.now(), reminder: 'off' };
      await dbPutProject(p);
      pid = p.id;
      state.projectId = pid;
      renderHome();
    }
    if (pid) startAligner(pid, files);
    e.target.value = '';
  });
  $('alClose').addEventListener('click', alCloseAligner);
  $('alSkip').addEventListener('click', alSkipPhoto);
  $('alUse').addEventListener('click', alUsePhoto);
  $('alGhostToggle').addEventListener('click', () => {
    alState.ghostOn = !alState.ghostOn;
    $('alGhostToggle').classList.toggle('act', alState.ghostOn);
    $('alGhost').classList.toggle('on', alState.ghostOn && !!alState.ghostUrl);
  });
  $('alZoom').addEventListener('input', function () { alSetZoom(Math.pow(AL_MAXZ, this.value / 100)); });
  $('alShapeBtn').addEventListener('click', openShapeSheet);
  $('alShapeOpts').addEventListener('click', e => { const r = e.target.closest('[data-shape]'); if (r) alSetShape(r.getAttribute('data-shape')); });
  $('alShapeModal').addEventListener('click', e => { if (e.target === $('alShapeModal')) $('alShapeModal').classList.remove('on'); });
  $('alMirror').addEventListener('click', alToggleMirror);
  $('alAuto').addEventListener('click', alAutoCenter);
  $('alResetBtn').addEventListener('click', alReset);
  window.addEventListener('resize', () => {
    if (state.screen !== 'aligner') return;
    alLayoutFrame(); alFit(); alRender();
  });
  const alViewport = $('alViewport');
  alViewport.addEventListener('pointerdown', alOnPointerDown);
  alViewport.addEventListener('pointermove', alOnPointerMove);
  alViewport.addEventListener('pointerup', alOnPointerUp);
  alViewport.addEventListener('pointercancel', alOnPointerUp);
  alViewport.addEventListener('pointerleave', alOnPointerUp);
  alViewport.addEventListener('wheel', alOnWheel, { passive: false });

  $('photoViewClose').addEventListener('click', closePhotoView);
  // Taps on the photo itself are handled by wireViewerGestures; a tap on the
  // black around it (outside the stage) closes.
  $('photoView').addEventListener('click', (e) => {
    if ($('photoView')._dragged) return; // the end of a swipe is not a tap
    if (e.target === $('photoView')) closePhotoView();
  });
  $('pvPrev').addEventListener('click', () => openPhotoViewAt(viewIndex - 1));
  $('pvNext').addEventListener('click', () => openPhotoViewAt(viewIndex + 1));
  $('pvDelete').addEventListener('click', deleteViewedPhoto);
  $('pvDate').addEventListener('click', openDateEdit);
  $('pvShare').addEventListener('click', shareViewedPhoto);
  $('pvCompare').addEventListener('click', compareFromViewer);
  $('pvMirror').addEventListener('click', mirrorViewedPhoto);
  $('dateCancel').addEventListener('click', () => $('dateModal').classList.remove('on'));
  $('dateSave').addEventListener('click', saveDateEdit);
  $('dateModal').addEventListener('click', e => { if (e.target === $('dateModal')) $('dateModal').classList.remove('on'); });
  wireViewerGestures();
  $('photoGrid').addEventListener('click', (e) => {
    const t = e.target.closest('[data-i]'); if (!t) return;
    viewList = projPhotos;
    openPhotoViewAt(+t.getAttribute('data-i'), { from: t.getBoundingClientRect() });
  });

  $('flipBtn').addEventListener('click', () => { facing = (facing === 'environment') ? 'user' : 'environment'; zoom.lens = 'main'; startCamera(); });
  $('camRetry').addEventListener('click', startCamera);
  $('gridBtn').addEventListener('click', () => {
    if (gridMode === 0) requestMotionPermission();
    gridMode = (gridMode + 1) % 3; setGrid(); syncGridLevel();
    camBadge(gridMode === 0 ? 'Grid off' : gridMode === 1 ? 'Grid: thirds, with level' : 'Grid: fine, with level');
  });
  $('modeSeg').addEventListener('click', (e) => {
    const b = e.target.closest('[data-om]'); if (!b) return;
    state.overlayMode = b.getAttribute('data-om');
    if (state.overlayMode === 'diff') { $('op').value = 100; $('opv').textContent = '100%'; }
    showModeHint(true);
    syncModeSeg(); applyOverlay(); saveCamPrefs();
  });
  $('shot').addEventListener('click', shutterPressed);
  $('timerBtn').addEventListener('click', cycleTimer);
  $('flashBtn').addEventListener('click', cycleFlash);
  $('guide').addEventListener('click', () => { guide.off = true; showGuide(null); camBadge('Tips hidden until you open the camera again'); });
  $('op').addEventListener('input', function () {
    $('opv').textContent = Math.round(this.value) + '%';
    if (camHasOverlay) $('overlay').style.opacity = this.value / 100;
    saveCamPrefs();
  });
  wireViewfinderPinch();
  // A rotated phone or a resized window can change the stream shape and the
  // room on screen: re-pick the live mode and the layout.
  $('video').addEventListener('resize', () => { if (state.screen === 'camera' && stream) chooseLiveMode(); });
  window.addEventListener('resize', layoutCamera);
  if (window.visualViewport) visualViewport.addEventListener('resize', layoutCamera);
  document.addEventListener('fullscreenchange', () => setTimeout(layoutCamera, 50));

  $('fps').addEventListener('input', function () {
    exp.fps = Math.round(this.value); $('fpsv').textContent = exp.fps + ' fps'; saveExportPrefs(); startExportPreview();
  });
  $('makeGifBtn').addEventListener('click', makeExport);
  $('expNeedBtn').addEventListener('click', openCamera);
  const segPick = (id, key) => $(id).addEventListener('click', e => {
    const b = e.target.closest('[data-v]'); if (!b || b.disabled) return;
    exp[key] = b.getAttribute('data-v'); saveExportPrefs(); syncExportUi(); syncExpCount(); startExportPreview();
    $('gifResult').innerHTML = '';
  });
  segPick('expFormat', 'format');
  segPick('expShape', 'shape');
  $('expStab').addEventListener('change', function () { exp.stab = this.checked; saveExportPrefs(); $('gifResult').innerHTML = ''; syncStab(); });
  [['expDates', 'dates'], ['expFade', 'fade'], ['expHold', 'hold']].forEach(([id, key]) => {
    $(id).addEventListener('change', function () { exp[key] = this.checked; saveExportPrefs(); startExportPreview(); });
  });

  $('updatePill').addEventListener('click', () => location.reload());

  document.addEventListener('visibilitychange', () => {
    if (state.screen !== 'camera') return;
    if (document.hidden) stopCamera();
    else if (!stream) startCamera();
  });
  wireCompare();
  wireHistory();
  wireSheetDrag();

  $('helpRow').addEventListener('click', () => $('camHelpModal').classList.add('on'));
  $('camhint').addEventListener('click', () => dismissHint($('camhint'), 'aligno_hint_spot'));
  $('alHint').addEventListener('click', () => dismissHint($('alHint'), 'aligno_hint_align'));
  $('camHelpOk').addEventListener('click', () => $('camHelpModal').classList.remove('on'));
  $('camHelpModal').addEventListener('click', e => { if (e.target === $('camHelpModal')) $('camHelpModal').classList.remove('on'); });

  // Keyboard: anything acting as a button also works with Enter / Space.
  document.querySelectorAll('.set-row').forEach(r => { r.setAttribute('role', 'button'); r.setAttribute('tabindex', '0'); });
  document.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.getAttribute && e.target.getAttribute('role') === 'button' && e.target.tagName !== 'BUTTON') {
      e.preventDefault(); e.target.click();
    }
  });

  $('shareCancel').addEventListener('click', () => { $('shareModal').classList.remove('on'); sharedFiles = []; });
  $('shareModal').addEventListener('click', e => { if (e.target === $('shareModal')) { $('shareModal').classList.remove('on'); sharedFiles = []; } });
  $('shareList').addEventListener('click', e => {
    const b = e.target.closest('[data-pid]'); if (!b) return;
    const files = sharedFiles; sharedFiles = [];
    $('shareModal').classList.remove('on');
    state.projectId = b.getAttribute('data-pid');
    startAligner(state.projectId, files);
  });
  const shareCreate = async () => {
    const files = sharedFiles; sharedFiles = [];
    const p = { id: uid(), name: $('shareName').value.trim() || 'Untitled project', createdAt: Date.now(), updatedAt: Date.now(), reminder: 'off' };
    await dbPutProject(p);
    $('shareModal').classList.remove('on');
    state.projectId = p.id;
    startAligner(p.id, files);
  };
  $('shareCreate').addEventListener('click', shareCreate);
  $('shareName').addEventListener('keydown', e => { if (e.key === 'Enter') shareCreate(); });
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', async e => {
      const pid = e.data && e.data.open;
      if (pid && await dbGetProject(pid)) openProject(pid); else { show('home'); renderHome(); }
    });
  }

  syncThemeSeg();
  $('themeSeg').addEventListener('click', e => {
    const b = e.target.closest('[data-theme-opt]'); if (b) applyThemePref(b.getAttribute('data-theme-opt'));
  });
  if (window.matchMedia) {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setTheme(darkSurface);
    if (mq.addEventListener) mq.addEventListener('change', onChange); else if (mq.addListener) mq.addListener(onChange);
  }

  let deferred = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; $('installBtn').hidden = false; });
  window.addEventListener('appinstalled', () => { deferred = null; $('installBtn').hidden = true; });
  $('installBtn').addEventListener('click', async () => {
    if (deferred) { deferred.prompt(); await deferred.userChoice; deferred = null; $('installBtn').hidden = true; return; }
    openInstallGuide();
  });
  $('installOk').addEventListener('click', () => $('installModal').classList.remove('on'));
  $('installModal').addEventListener('click', e => { if (e.target === $('installModal')) $('installModal').classList.remove('on'); });
  if (!isStandalone() && installGuide()) $('installBtn').hidden = false;

  wireAppFeel();
}

/* --- Install guide: the steps differ per browser and system, so they are
   picked from the user agent. Where the browser offers its own install
   prompt (Chrome and Edge on Android and computers), that prompt is used
   instead. Browsers that can't install web apps get no install button. --- */
const ICON_SHARE = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-label="Share"><path d="M12 3v13"/><path d="M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>';
const ICON_DOTS_V = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-label="menu"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>';
const ICON_DOTS_H = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-label="menu"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>';
const ICON_LINES = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-label="menu"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';

function installGuide() {
  const ua = navigator.userAgent;
  const android = /Android/i.test(ua);
  const ios = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (ios) {
    if (/FBAN|FBAV|Instagram|Line\/|Snapchat|TikTok|LinkedInApp|Twitter/i.test(ua)) {
      return { title: 'Open Aligno in your browser first', steps: [
        'Tap ' + ICON_DOTS_H + ' or the browser icon in this app.',
        'Choose <b>Open in Safari</b> (or your browser).',
        'Then come back here and tap the install button again.'] };
    }
    if (/CriOS/i.test(ua)) {
      return { title: 'Add Aligno to your Home Screen', steps: [
        'Tap ' + ICON_SHARE + ' in the address bar.',
        'Tap <b>Add to Home Screen</b>. You may need to scroll down.',
        'Tap <b>Add</b>.'] };
    }
    if (/FxiOS/i.test(ua)) {
      return { title: 'Add Aligno to your Home Screen', steps: [
        'Tap the menu ' + ICON_LINES + ' at the bottom.',
        'Tap <b>Share</b>, then <b>Add to Home Screen</b>.',
        'Tap <b>Add</b>.'] };
    }
    if (/EdgiOS|OPiOS|OPT\//i.test(ua)) {
      return { title: 'Add Aligno to your Home Screen', steps: [
        'Open the menu ' + ICON_DOTS_H + ' and tap <b>Share</b> ' + ICON_SHARE + '.',
        'Tap <b>Add to Home Screen</b>.',
        'Tap <b>Add</b>.'] };
    }
    return { title: 'Add Aligno to your Home Screen', steps: [
      'Tap ' + ICON_SHARE + ' in the Safari toolbar.',
      'Scroll down and tap <b>Add to Home Screen</b>.',
      'Tap <b>Add</b>.'] };
  }
  if (android) {
    if (/SamsungBrowser/i.test(ua)) {
      return { title: 'Add Aligno to your Home screen', steps: [
        'Tap the menu ' + ICON_LINES + ' at the bottom.',
        'Tap <b>Add page to</b>, then <b>Home screen</b>.',
        'Tap <b>Add</b>.'] };
    }
    if (/Firefox/i.test(ua)) {
      return { title: 'Add Aligno to your Home screen', steps: [
        'Tap the menu ' + ICON_DOTS_V + '.',
        'Tap <b>Install</b> or <b>Add to Home screen</b>.',
        'Confirm with <b>Add</b>.'] };
    }
    if (/EdgA/i.test(ua)) {
      return { title: 'Add Aligno to your Home screen', steps: [
        'Tap the menu ' + ICON_DOTS_H + ' at the bottom.',
        'Tap <b>Add to phone</b>.',
        'Tap <b>Install</b>.'] };
    }
    return { title: 'Add Aligno to your Home screen', steps: [
      'Tap the menu ' + ICON_DOTS_V + ' at the top right.',
      'Tap <b>Install app</b> or <b>Add to Home screen</b>.',
      'Tap <b>Install</b>.'] };
  }
  if (/Edg\//i.test(ua)) {
    return { title: 'Install Aligno', steps: [
      'Open the menu ' + ICON_DOTS_H + ' at the top right.',
      'Choose <b>Apps</b>, then <b>Install Aligno</b>.'] };
  }
  if (/Chrome\//i.test(ua) && !/OPR\//i.test(ua)) {
    return { title: 'Install Aligno', steps: [
      'Click the install icon at the right of the address bar.',
      'Or open the menu ' + ICON_DOTS_V + ' and choose <b>Install Aligno</b>.'] };
  }
  if (/Macintosh/i.test(ua) && /Version\/\d+.*Safari/i.test(ua)) {
    return { title: 'Add Aligno to your Dock', steps: [
      'In the menu bar, choose <b>File</b>.',
      'Choose <b>Add to Dock</b>.'] };
  }
  return null;
}
function openInstallGuide() {
  const g = installGuide();
  if (!g) return;
  $('installTitle').textContent = g.title;
  $('installSteps').innerHTML = g.steps.map(s => '<li>' + s + '</li>').join('');
  $('installModal').classList.add('on');
}

/* --- App feel: on the home screen Aligno behaves like a native app. No
   double-tap zoom, no long-press menus or text selection outside inputs, and
   the screen stays on while the camera is open. Pinch zoom stays available on
   the ordinary pages (people who need larger text rely on it, WCAG 1.4.4);
   the full-screen views (camera, aligner, viewer, compare) block it, because
   their own gestures use two fingers. --- */
function isStandalone() {
  return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
}
function wireAppFeel() {
  const fullScreen = t => !!(t && t.closest && t.closest('.cam, .photoview, .cmpview'));
  const ownPinch = t => !!t.closest('#alViewport, #cmpStage, #pvStage');
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(t => document.addEventListener(t, e => { if (fullScreen(e.target)) e.preventDefault(); }, { passive: false }));
  document.addEventListener('touchmove', e => { if (e.touches.length > 1 && fullScreen(e.target) && !ownPinch(e.target)) e.preventDefault(); }, { passive: false });
  window.addEventListener('wheel', e => { if (e.ctrlKey && fullScreen(e.target) && !ownPinch(e.target)) e.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', e => { if (!e.target.closest('input, textarea')) e.preventDefault(); });
  document.addEventListener('dragstart', e => { if (e.target.tagName === 'IMG') e.preventDefault(); });
  document.documentElement.classList.toggle('standalone', isStandalone());
}
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && navigator.wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) {
      const w = wakeLock; wakeLock = null; await w.release();
    }
  } catch (e) { wakeLock = null; }
}
function bootDone() {
  document.documentElement.classList.remove('booting');
  // Lists fade in only when the app opens (see .first-paint in the CSS).
  setTimeout(() => document.documentElement.classList.remove('first-paint'), 1500);
}

(async function init() {
  try {
    await openDB();
    try { await migrate(); } catch (e) {}
    wire();
    await renderHome();
    let seen = false; try { seen = !!localStorage.getItem('aligno_seen'); } catch (e) {}
    if (seen) show('home'); else setTheme(false);
    await handleLaunch();
    bootDone();
    askPersistentStorage();
    if ('serviceWorker' in navigator && location.hostname !== 'localhost') {
      navigator.serviceWorker.register('sw.js').then(reg => { watchUpdates(reg); syncReminderJobs(); }).catch(() => {});
    }
  } catch (e) {
    bootDone();
    document.body.innerHTML = '<div class="empty"><h2>Couldn’t start Aligno</h2><p>' + escapeHtml((e && e.message) || 'Unknown error') + '. Close the app and open it again.</p></div>';
  }
})();
