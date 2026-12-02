// Offline test of refresh/rona_scan.js against a fake rona.ca on localhost (no request goes to rona.ca): full run, automatic download,
// second paste after the end, a lost tab resumed in a new one, takeover of a stalled tab, 12-hour expiry, and a 403 stop.
// Run from the repo: node refresh/tests/rona_scan.test.js refresh/rona_scan.js   (needs Playwright with Chromium; about 6 minutes)
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const SCRIPT = fs.readFileSync(process.argv[2], 'utf8');
const OUT = fs.mkdtempSync(path.join(require('os').tmpdir(), 'rona-test-')); fs.mkdirSync(OUT, { recursive: true });
const NSTORES = 80;
const stores = Array.from({ length: NSTORES }, (_, i) => ({ id: String(1000 + i), size: i % 7 === 0 ? 'BIG_BOX' : 'SMALL' }));
let reqs = 0; let block403 = false;
const deptIds = ['101', '102', '103', '104', '105', '106', '107', '108', '109'];

function tile(sku, price, reg, qty, code) {
  return `<div class="product-tile js-product-tile" data-sku="${sku}" data-price="${price}" data-price-regular="${reg}">
  <a href="https://www.rona.ca/en/product/item-${sku}?x=1">x</a><img src="https://cdn.rona.ca/images/${sku}.jpg?w=1">
  <div class="product-tile__title">Item ${sku}</div><div class="product-tile__brand">Brand${sku % 5}</div>
  <div class="plp-stock-message">${qty} in Store</div></div>
  <script>{"partNumber":"${sku}","n":1,"categoryHierarchies":[{"categories":[{"identifier":"${code}"}]}]}</script>`;
}
// Deterministic products for (store, list, page).
function listPage(storeId, list, page, dept) {
  const s = +storeId - 1000;
  if (dept) { // department map page at the reference store
    const di = deptIds.indexOf(dept); const code = 'C-' + (di >= 0 ? di : 'W' + dept);
    return { pages: 1, tiles: [tile(900000 + +dept, 5, 20, 2, code)] };
  }
  const pages = list === 'clearance' ? 1 + (s % 3 === 0 ? 1 : 0) : 1;
  const tiles = [];
  for (let k = 0; k < 6; k++) {
    const sku = (list === 'clearance' ? 100000 : 200000) + ((s * 7 + page * 13 + k * 31) % 60);
    const reg = 50 + (sku % 10) * 10;
    const price = k % 3 === 0 ? reg * 0.6 : reg * 0.4 - (s % 4); // some not 50% off
    const qty = k === 5 ? 0 : 1 + (s + k) % 4;                    // some out of stock
    tiles.push(tile(sku, price.toFixed(2), reg, qty, 'C-' + (sku % 9)));
  }
  if (s === 3 && list === 'weekly') tiles.push(tile(777777, 1, 100, 5, 'UNKNOWN-CODE')); // lands in "Other"
  return { pages, tiles };
}
const server = http.createServer((req, res) => {
  reqs++;
  const u = new URL(req.url, 'http://x');
  const ck = Object.fromEntries((req.headers.cookie || '').split('; ').filter(Boolean).map(c => [c.slice(0, c.indexOf('=')), c.slice(c.indexOf('=') + 1)]));
  const sel = ck['RonaWCCookie.stores.selected'] || 'none';
  const html = b => { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(b); };
  if (u.pathname.endsWith('RonaStoreSelectionSummary')) {
    const arr = stores.map(s => `{'id':'${s.id}','la':'43.${s.id}','ln':'-79.${s.id}','n':'Store \\u00e9 ${s.id}','c':'City${s.id}','p':'Ontario','b':'x','s':'${s.size}'`).join('},') + '}';
    return html(`var stores = [${arr},{'id':'9999','la':'45.1','ln':'-73.1','n':'QC','c':'Mtl','p':'Quebec','b':'x','s':'BIG_BOX'}];`);
  }
  if (u.pathname === '/en/promotions/clearance' || u.pathname === '/') {
    return html('<html><body>' + deptIds.map(d => `<a href="/webapp/wcs/stores/servlet/RonaPromoClearanceView?navDescriptors=${d}&page=1">Dept ${d} (${d})</a>`).join('') + '</body></html>');
  }
  if (u.pathname === '/en/promotions/weekly-deals') {
    return html('<html><body>' + [['101', 'Dept 101'], ['555', 'Sports']].map(([d, n]) => `<a href="/webapp/wcs/stores/servlet/RonaPromoFlyerView?navDescriptors=${d}">${n} (3)</a>`).join('') + '</body></html>');
  }
  if (block403 && sel === '1010') { res.writeHead(403); return res.end('blocked'); }
  if (/RonaPromo(Clearance|Flyer)View$/.test(u.pathname)) {
    const list = /Clearance/.test(u.pathname) ? 'clearance' : 'weekly';
    const p = listPage(sel, list, +u.searchParams.get('page'), u.searchParams.get('navDescriptors'));
    return html(`<html><head><script>var _selectedStoreId = "${sel}";</script></head><body><div data-page-count="${p.pages}"></div>${p.tiles.join('')}</body></html>`);
  }
  res.writeHead(404); res.end('no');
});

const sleep = ms => new Promise(r => setTimeout(r, ms));
const state = page => page.evaluate(() => JSON.stringify({ phase: __RA.phase, done: __RA.done, total: __RA.total, items: __RA.items, errs: __RA.errs.length, inc: __RA.incomplete.length, aborted: __RA.aborted, fin: __RA.finished, resumed: __RA.resumed, resumedStores: __RA.resumedStores, file: __RA.file })).then(JSON.parse);
const waitFor = async (page, pred, ms = 300000) => { const t0 = Date.now(); for (;;) { const s = await state(page); if (pred(s)) return s; if (Date.now() - t0 > ms) throw new Error('timeout ' + JSON.stringify(s)); await sleep(500); } };
const cookie = page => page.evaluate(() => document.cookie);
const norm = exp => { // order-independent view of an export
  const m = {}; for (const it of exp.items) m[it[0]] = [it[1], it[2], it[3], exp.cats[it[5][0]], it[8], it[7].map(d => d.join(',')).sort().join(';')];
  return JSON.stringify(Object.keys(m).sort().map(k => [k, m[k]]));
};
let fails = 0; const check = (ok, msg) => { console.log((ok ? 'PASS ' : 'FAIL ') + msg); if (!ok) fails++; };

(async () => {
  await new Promise(r => server.listen(8765, r));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ acceptDownloads: true });
  const downloads = [];
  const open = async () => { const p = await ctx.newPage(); p.on('download', async d => { const f = path.join(OUT, d.suggestedFilename()); await d.saveAs(f); downloads.push(f); }); await p.goto('http://localhost:8765/en/promotions/clearance'); return p; };
  const paste = (p, pre) => p.evaluate(pre + SCRIPT + ';"started"');

  // A. full run
  const p1 = await open();
  await p1.evaluate(() => { document.cookie = 'RonaWCCookie.stores.selected=orig77; path=/'; document.cookie = 'RonaWCCookie.storesize=ORIG; path=/'; });
  await paste(p1, '');
  const a = await waitFor(p1, s => s.fin);
  await sleep(1500);
  const expA = await p1.evaluate(() => __raExport());
  check(a.done === NSTORES && a.inc === 0 && !a.aborted && a.errs === 0, 'A full run: ' + JSON.stringify(a));
  check(downloads.length === 1 && downloads[0].endsWith(a.file), 'A file downloaded by itself: ' + downloads.map(f => path.basename(f)));
  check(JSON.stringify(JSON.parse(fs.readFileSync(downloads[0], 'utf8'))) === JSON.stringify(expA), 'A downloaded file equals __raExport()');
  check(expA.stores.length === NSTORES && expA.stores[0][1] === 'Store é 1000' && expA.cats.includes('Sports') && expA.cats.includes('Other'), 'A stores/cats: ' + expA.cats.join('|'));
  check(expA.items.every(it => it[2].startsWith('/en/product/') && !it[2].includes('?') && it[8].startsWith('https://cdn.rona.ca/images/') && !it[8].includes('?')), 'A urls and images clean');
  check(/orig77/.test(await cookie(p1)) && /ORIG/.test(await cookie(p1)), 'A store cookie restored');
  console.log('   A items', expA.items.length, 'deals', expA.items.reduce((n, it) => n + it[7].length, 0), 'server requests', reqs);
  
  // B. paste again in a new tab: loads the saved export, no new requests
  let r0 = reqs;
  const p2 = await open(); r0++; // the page load itself
  await paste(p2, '');
  const b = await waitFor(p2, s => s.fin, 10000);
  check(b.resumed === 'final' && b.file === a.file && reqs === r0, 'B second paste loads the finished export: ' + JSON.stringify(b) + ' extra requests ' + (reqs - r0));
  check(norm(await p2.evaluate(() => __raExport())) === norm(expA), 'B export identical');
  await p1.close(); await p2.close();

  // C. lost tab: start fresh, close the tab after ~25 stores, paste in a new tab
  const p3 = await open();
  await paste(p3, 'window.__RA_FRESH = true;');
  await waitFor(p3, s => s.done >= 25);
  await p3.close();
  const p4 = await open();
  const ck4 = await cookie(p4);
  await paste(p4, '');
  const c1 = await waitFor(p4, s => s.fin, 10000);
  check(/still running in another tab/.test(c1.aborted || '') && (await cookie(p4)) === ck4, 'C paste right after the tab is lost waits (cookie untouched): ' + c1.aborted);
  await p4.close();
  r0 = reqs;
  const p5 = await open();
  await sleep(1500);
  await paste(p5, 'window.__RA_STALE_MS = 1000;');
  const c2 = await waitFor(p5, s => s.fin);
  await sleep(1500);
  const expC = await p5.evaluate(() => __raExport());
  check(c2.resumed === 'checkpoint' && c2.resumedStores >= 25 && c2.done === NSTORES && c2.inc === 0 && !c2.aborted, 'C resumed from checkpoint: ' + JSON.stringify(c2));
  check(norm(expC) === norm(expA), 'C resumed export identical to the full run');
  check(expC.generated !== expA.generated, 'C export keeps the resumed scan start time');
  check(downloads.some(f => f.endsWith(c2.file)), 'C file downloaded by itself');
  console.log('   C requests after resume', reqs - r0, '(full run made', expA.requests, ')');
  await p5.close();

  // D. takeover while the first tab is still alive (e.g. it stalled): the old tab stops, the new one finishes
  const p6 = await open();
  await paste(p6, 'window.__RA_FRESH = true;');
  await waitFor(p6, s => s.done >= 10);
  const p7 = await open();
  await paste(p7, 'window.__RA_STALE_MS = 1;');
  const d6 = await waitFor(p6, s => s.fin, 20000);
  const d7 = await waitFor(p7, s => s.fin);
  await sleep(1500);
  const expD = await p7.evaluate(() => __raExport());
  check(d6.aborted === 'taken over by another tab' && !(await p6.evaluate(() => typeof window.__raExport === 'function' && window.__RA.file)), 'D old tab stops when taken over: ' + JSON.stringify(d6));
  check(d7.resumed === 'checkpoint' && d7.done === NSTORES && d7.inc === 0 && norm(expD) === norm(expA), 'D new tab finishes with the same export: ' + JSON.stringify(d7));
  check(/orig77/.test(await cookie(p7)), 'D store cookie restored to the original');
  await p6.close(); await p7.close();

  // E. a checkpoint older than 12 hours is discarded: fresh start
  const p8 = await open();
  await p8.evaluate(async () => { const db = await new Promise(r => { const q = indexedDB.open('ronaScan', 1); q.onsuccess = () => r(q.result); }); await new Promise(r => { const t = db.transaction('kv', 'readwrite'); const st = t.objectStore('kv'); const g = st.get('meta'); g.onsuccess = () => { const m = g.result; m.started -= 13 * 3600e3; st.put(m, 'meta'); }; t.oncomplete = r; }); db.close(); });
  await paste(p8, '');
  await sleep(3000);
  const e = await state(p8);
  check(e.resumed === null && !e.fin && e.phase !== 'done', 'E old checkpoint ignored, fresh scan started: ' + JSON.stringify(e));
  await p8.close();

  // F. a block (403) stops the scan; the partial export is saved and downloaded; a later paste does not retry
  block403 = true; const nd = downloads.length;
  const p9 = await open();
  const f0 = await (async () => { await paste(p9, 'window.__RA_FRESH = true;'); return waitFor(p9, s => s.fin || s.phase !== 'stores', 10000); })();
  check(/still running in another tab/.test(f0.aborted || ''), 'F a forced fresh start still waits while another tab was scanning seconds ago: ' + f0.aborted);
  await sleep(1500);
  await p9.reload();
  await paste(p9, 'window.__RA_FRESH = true; window.__RA_STALE_MS = 1000;');
  const f1 = await waitFor(p9, s => s.fin);
  await sleep(1500);
  const expF = await p9.evaluate(() => __raExport());
  check(f1.aborted === 'blocked 403' && expF.incomplete.length === 70 && expF.incomplete[0] === 1010 && downloads.length === nd + 1, 'F block stops the scan, partial file downloaded: ' + JSON.stringify(f1) + ' incomplete ' + expF.incomplete.length);
  r0 = reqs;
  const p10 = await open(); r0++;
  await paste(p10, '');
  const f2 = await waitFor(p10, s => s.fin, 10000);
  check(f2.resumed === 'final' && f2.aborted === 'blocked 403' && reqs === r0, 'F later paste does not retry a blocked scan: ' + JSON.stringify(f2));
  await p9.close(); await p10.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
  await browser.close(); server.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
