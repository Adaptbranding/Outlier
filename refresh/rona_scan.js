// RONA Ontario scan: every product at 45% off or more, per store. Run in a rona.ca tab (e.g. https://www.rona.ca/en/promotions/clearance).
// Starts a background job: window.__RA. Uses only the site's own pages, one request at a time with a 350 ms pause:
//   GET /webapp/wcs/stores/servlet/RonaStoreSelectionSummary   (store list, embedded as a JS array)
//   GET /en/promotions/clearance, /en/promotions/weekly-deals   (the departments of both lists, read once at a big-box store)
//   GET /webapp/wcs/stores/servlet/RonaPromoClearanceView      (the clearance list for the selected store, 96 per page, the most the site allows)
//   GET /webapp/wcs/stores/servlet/RonaPromoFlyerView&searchFilter=inStockStore
//                                                              (the weekly deals in stock at the selected store; added 2026-11-23)
// Clearance and weekly deals are where every discounted RONA product is listed (the site menu's Deals & Flyer section has only these two).
// Weekly deals are about 25,000 products, but with the site's own "In stock at <store>" filter a big store has about 1,700 (18 pages) and a
// small store a few hundred; deals here need stock anyway, so nothing is lost. Weekly-deal prices differ from store to store (checked
// 2026-11-23: Welland vs Etobicoke 89 of 96 the same, Bancroft vs Etobicoke 51 of 71), so every store's own list is read.
// Speed-up (2026-11-19): each store's clearance is read as ONE list across all departments instead of department by department
// (Welland: 19 pages instead of 30; a store with no clearance: 1 request instead of 18; about 2,000 pages for all 115 stores, roughly 50 minutes;
// the first full run did its first 101 stores, 1,451 pages, in 37 minutes with no errors).
// Every product on the list carries the site's category code (e.g. 01-131); page 1 of each department, read once at the start,
// maps those codes to the department names (each department is exactly one code, checked on all 18 at Welland).
// The selected store is the cookie RonaWCCookie.stores.selected (the site's own store picker sets the same cookie). It is set again before
// every request and checked on every page, so a store change from anywhere else (another rona.ca tab, the owner browsing) can never mix one
// store's items into another's. A store with a failed or mismatched page is retried once at the end and, if it still fails, listed as
// incomplete in the export. The original cookie values are restored when the job ends.
// If a request gets a challenge page or 403/429/503 the job stops; it never tries to get around it.
//
// Checkpoints and automatic file (added 2026-12-02). That night Chrome dropped the extension's tab group 100 stores into the scan: the scan
// kept running, but its results lived only in that tab's memory, which nothing could reach any more, so RONA was not refreshed. Now:
//  - every finished store is saved to IndexedDB 'ronaScan' (same origin, so any rona.ca tab can read it), and a heartbeat after every page;
//  - when the job ends, the export is saved there too and downloaded straight to Downloads (its name is __RA.file), so the file arrives even
//    when no one can reach the tab;
//  - pasting this script again in another rona.ca tab picks up from the checkpoint: if the first tab's scan is still running (heartbeat in the
//    last 3 minutes) the new paste stops at once without touching the store cookie (__RA.aborted says so: wait and paste again); if the scan
//    finished, the saved export is loaded (__raExport) and its file name shown (__RA.file); otherwise the scan resumes at the next unfinished
//    store, and the old tab, if it wakes up, sees that it was taken over and stops without touching the cookie;
//  - a checkpoint more than 12 hours old is discarded, so each night starts fresh (window.__RA_FRESH = true forces a fresh start).
// Resuming never reads a store twice, so a lost tab costs no extra requests to rona.ca.
// Ontario stores [id, lat, lng, name, city, size] as the site listed them on 2026-12-13; used only when the site's store list fails.
const RONA_STORES = [["00117",46.21235,-82.07212,"RONA Sonnenburg Hardware Ltd / Massey","Massey","PROXIMITY"],["00630",49.78737,-92.83762,"Rona Dryden","Dryden","PROXIMITY"],["01145",42.57897,-81.70525,"Rodney RONA","Rodney","PROXIMITY"],["01155",42.83024,-80.93457,"Springfield RONA","Springfield","PROXIMITY"],["01165",42.66914,-81.51001,"Dutton RONA","Dutton","PROXIMITY"],["01641",45.04545,-77.83424,"RONA Bancroft","Bancroft","PROXIMITY"],["01850",42.29545,-82.70967,"RONA Sauve\\'s Home Centre Ltd / Belle River","Belle River","PROXIMITY"],["01855",42.26342,-82.43253,"RONA Sauve\\'s Home Centre / Tilbury","Tilbury","PROXIMITY"],["01860",42.23492,-82.5549,"RONA Sauve\\'s Home Centre / Comber","Comber","PROXIMITY"],["02131",43.90751,-78.59125,"RONA The Hardware Store Inc. / Newcastle","Newcastle","PROXIMITY"],["02179",45.34257,-80.01002,"RONA Parry Sound","PARRY SOUND","PROXIMITY"],["02228",45.44192,-75.24081,"RONA J.Lalonde & Fils / Hammond","Hammond","PROXIMITY"],["02300",45.222,-75.70489,"RONA Manotick","Manotick","PROXIMITY"],["02444",45.53264,-75.30841,"RONA J.Lalonde & Fils / Rockland","Rockland","PROXIMITY"],["02851",44.48183,-76.69372,"RONA Verona Hardware Limited","Verona","PROXIMITY"],["03070",49.40775,-82.40333,"RONA Kapuskasing","Kapuskasing","PROXIMITY"],["04850",44.18071,-81.60954,"Kincardine RONA","Kincardine","PROXIMITY"],["04910",42.90616,-78.93709,"Fort Erie RONA","Fort Erie","PROXIMITY"],["04915",43.02124,-79.2493,"Welland RONA Building Centre","Welland","PROXIMITY"],["04920",45.08902,-81.43431,"Miller Lake RONA","Miller Lake","PROXIMITY"],["04930",45.04065,-79.30783,"Bracebridge RONA","Bracebridge","PROXIMITY"],["04945",44.10139,-78.93666,"Port Perry RONA","Port Perry",""],["06240",51.26114,-80.59955,"RONA GG\\'S Building Centre (Moose Factory)","Moose Factory","PROXIMITY"],["06245",51.27221,-80.64243,"RONA GG\\'S Building Centre (Moosonee)","Moosonee","PROXIMITY"],["06260",45.34316,-76.04613,"RONA Carp","Carp","PROXIMITY"],["06270",45.46072,-76.0742,"RONA Woodlawn","Woodlawn","PROXIMITY"],["06507",46.48284,-80.78558,"RONA Joël Builders Supplies Ltd. / Wahnapitae","Wahnapitae","PROXIMITY"],["06917",45.43192,-76.34108,"RONA M. Sullivan & Son Limited / Arnprior","Arnprior","PROXIMITY"],["06944",45.26953,-75.30298,"RONA La Coop Agricole d\\'Embrun Ltd","Embrun","PROXIMITY"],["07940",48.4677,-81.32935,"RONA Timmins","Timmins","PROXIMITY"],["08133",44.292,-77.56498,"RONA Rollins Building Supplies / Stirling","Stirling","PROXIMITY"],["08280",45.88859,-77.26053,"RONA Petawawa","Petawawa","PROXIMITY"],["08281",43.54701,-80.2753,"RONA Dawson Building Centres","Guelph","PROXIMITY"],["08285",43.43951,-79.6951,"RONA Oakville","Oakville","PROXIMITY"],["08290",43.69094,-80.41667,"RONA Elora Building Supplies","Elora","PROXIMITY"],["08315",45.96822,-81.91965,"RONA Tim\\'s And Co.Home Centre / Little Current","Little Current","PROXIMITY"],["08569",43.98185,-78.17573,"RONA Cobourg Building Supplies","Cobourg","PROXIMITY"],["08669",43.95319,-78.27267,"RONA Port Hope Building Supplies","Port Hope","PROXIMITY"],["08760",45.61893,-74.63454,"Groupe Matériaux Godin L\\'Orignal","L\\'Orignal","PROXIMITY"],["08885",46.31106,-79.44345,"RONA Lakeview Builders Supplies / North Bay","North Bay","PROXIMITY"],["08963",46.3158,-79.47053,"RONA North Bay Lakeview","North Bay","PROXIMITY"],["12820",42.99092,-81.32891,"RONA Moffatt & Powell / London","London","PROXIMITY"],["12830",43.45951,-81.18074,"RONA Moffatt & Powell / Mitchell","Mitchell","PROXIMITY"],["12870",42.87527,-80.72541,"RONA Moffatt & Powell / Tillsonburg","Tillsonburg","PROXIMITY"],["12910",43.36399,-81.48562,"RONA Moffatt & Powell / Exeter","Exeter","PROXIMITY"],["12920",42.95452,-81.61984,"Moffatt & Powell RONA Strathroy","Strathroy","PROXIMITY"],["12930",44.15615,-81.01272,"RONA Moffatt & Powell / Hanover","Hanover","PROXIMITY"],["12950",43.54704,-81.39798,"RONA Moffatt & Powell / Seaforth","Seaforth","PROXIMITY"],["13177",46.40053,-82.66718,"RONA Algoma Builders Supply / Elliot Lake","Elliot Lake","PROXIMITY"],["33040",43.1894,-79.83811,"RONA Hamilton (Rymal Road)","Hamilton","PROXIMITY"],["33080",46.6091,-81.03192,"RONA Val Caron","Val Caron","PROXIMITY"],["33150",42.04614,-82.62352,"RONA Leamington","Leamington","PROXIMITY"],["33180",44.34745,-78.76929,"RONA Lindsay","Lindsay","PROXIMITY"],["33220",44.08868,-79.13167,"RONA Uxbridge","Uxbridge","PROXIMITY"],["33240",44.13645,-77.58446,"RONA Trenton","Trenton","PROXIMITY"],["33270",47.50877,-79.6817,"RONA New Liskeard","New Liskeard","PROXIMITY"],["33290",44.73995,-79.91414,"RONA Midland","Midland","PROXIMITY"],["33320",44.29059,-77.80783,"RONA Campbellford","Campbellford","PROXIMITY"],["33420",42.85234,-80.30776,"RONA Simcoe","Simcoe","PROXIMITY"],["33430",42.78584,-81.17731,"RONA St-Thomas","St Thomas","PROXIMITY"],["33520",44.89034,-76.03257,"RONA Smiths Falls","Smiths Falls","PROXIMITY"],["33560",43.25324,-79.78561,"RONA Hamilton (Parkdale)","Hamilton","PROXIMITY"],["33570",42.40692,-82.17902,"RONA Chatham","Chatham","PROXIMITY"],["33610",42.5759,-82.38171,"RONA Wallaceburg","Wallaceburg","PROXIMITY"],["33690",45.13299,-76.11722,"RONA Carleton Place","Carleton Place","PROXIMITY"],["33730",43.01423,-79.22833,"Welland RONA","Welland","BIG_BOX"],["33740",43.16553,-79.20269,"RONA St-Catharines","St Catharines","PROXIMITY"],["33780",43.20391,-79.59298,"RONA Grimsby","Grimsby","BIG_BOX"],["33880",44.00157,-79.68307,"RONA Schomberg","Schomberg","PROXIMITY"],["55010",43.59365,-79.60017,"RONA Mississauga (Dundas)","Mississauga","PROXIMITY"],["55030",43.7644,-79.39929,"RONA North York (Sheppard)","North York","PROXIMITY"],["55050",43.87171,-79.28492,"RONA Markham","Unionville","PROXIMITY"],["55090",43.70238,-79.57696,"RONA Etobicoke (Martin Grove)","Etobicoke","PROXIMITY"],["55120",43.55119,-79.71789,"RONA Mississauga (Erin Mills)","Mississauga","BIG_BOX"],["55130",43.66904,-79.47003,"RONA+ Toronto Stockyards","Toronto","BIG_BOX"],["55200",44.33495,-79.67963,"RONA+ Barrie South","Barrie","BIG_BOX"],["55250",43.64865,-79.88276,"RONA Georgetown","Georgetown","PROXIMITY"],["55300",44.25911,-76.55102,"RONA+ Kingston (Princess St)","Kingston","BIG_BOX"],["55330",43.31383,-79.91285,"RONA+  Waterdown","Dundas","BIG_BOX"],["55340",43.81696,-79.29477,"Home & Garden RONA / Scarborough Midland","Scarborough","BIG_BOX"],["55550",45.33445,-75.73024,"RONA+ Merivale","Nepean","BIG_BOX"],["82413",43.24485,-79.77898,"RONA + Hamilton (Barton)","Hamilton","BIG_BOX"],["82492",43.15835,-80.23681,"RONA+ Brantford","Brantford","BIG_BOX"],["82493",43.72407,-79.76985,"RONA+ N. Brampton","Brampton","BIG_BOX"],["82494",43.83419,-79.25323,"RONA+ N. Scarborough","Scarborough","BIG_BOX"],["82631",43.67896,-79.72119,"RONA+ S. Brampton","Brampton","BIG_BOX"],["82632",43.86233,-79.50335,"RONA+ Maple","Maple","BIG_BOX"],["82633",43.7245,-79.28862,"RONA+ Golden Mile","Scarborough","BIG_BOX"],["82640",43.70062,-79.46109,"RONA+ York","York","BIG_BOX"],["82641",43.01291,-81.33551,"RONA+ North London","London","BIG_BOX"],["82642",44.07752,-79.48167,"RONA+ East Gwillimbury","East Gwillimbury","BIG_BOX"],["82741",43.87885,-78.8809,"RONA+ S. Oshawa","Oshawa","BIG_BOX"],["82872",44.19654,-77.40112,"RONA+ Belleville","Belleville","BIG_BOX"],["82888",43.92616,-78.91719,"RONA+ Whitby","Whitby","BIG_BOX"],["82889",43.43794,-80.56462,"RONA+ Waterloo West","Waterloo","BIG_BOX"],["82922",44.26254,-76.56956,"RONA+ Kingston (Gardiners Rd)","Kingston","BIG_BOX"],["82934",44.35626,-79.69318,"RONA+ Barrie North","Barrie","BIG_BOX"],["82971",43.20074,-80.01948,"RONA+ Ancaster","Ancaster","BIG_BOX"],["83010",42.25591,-82.96925,"RONA+ Windsor South","Windsor","BIG_BOX"],["83062",43.41364,-79.8129,"RONA+ N. Burlington","Burlington","BIG_BOX"],["83063",42.92903,-81.28128,"RONA+ South London","London","BIG_BOX"],["83066",42.9877,-82.35289,"RONA+ Sarnia","Sarnia","BIG_BOX"],["83085",46.4998,-80.94524,"RONA+ N. Sudbury","Sudbury","BIG_BOX"],["83089",45.33769,-75.71354,"RONA+ Nepean","Nepean","BIG_BOX"],["83092",43.07257,-79.12881,"RONA+ Niagara Falls","Niagara Falls","BIG_BOX"],["83096",43.62064,-79.54568,"RONA+ Etobicoke (Queensway)","Etobicoke","BIG_BOX"],["83162",43.59759,-79.68051,"RONA+ Central Mississauga","Mississauga","BIG_BOX"],["83201",43.84636,-79.06906,"RONA+ Pickering","Pickering","BIG_BOX"],["83224",43.40839,-80.3196,"RONA+ Cambridge","Cambridge","BIG_BOX"],["83327",43.51922,-79.87533,"RONA+ Milton","Milton","BIG_BOX"],["83708",45.41667,-75.59801,"RONA+ Gloucester","Gloucester","BIG_BOX"],["83710",43.42619,-80.48575,"RONA+ Kitchener","Kitchener","BIG_BOX"],["83712",42.31771,-82.94057,"RONA+ Windsor East","Windsor","BIG_BOX"],["88008",45.29003,-75.90614,"RONA+ Kanata","Stittsville","BIG_BOX"],["88009",45.4515,-75.51222,"RONA+  Orléans","Orleans","BIG_BOX"]];
{
  const w = new Worker(URL.createObjectURL(new Blob(['onmessage=e=>setTimeout(()=>postMessage(e.data.id),e.data.ms)'], { type: 'text/javascript' })));
  const waits = {}; let n = 0;
  w.onmessage = e => { const f = waits[e.data]; delete waits[e.data]; if (f) f(); };
  window.__rsleep = ms => new Promise(res => { const id = ++n; waits[id] = res; w.postMessage({ id, ms }); });
}
window.__raDownload = function (obj, name) {
  const blob = new Blob([JSON.stringify(obj)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
  return blob.size;
};
window.__raDB = (() => {
  const open = () => new Promise((res, rej) => { const r = indexedDB.open('ronaScan', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const run = async (mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction('kv', mode); let out; const q = fn(t.objectStore('kv'));
      if (q) q.onsuccess = () => { out = q.result; };
      t.oncomplete = () => { db.close(); res(out); }; t.onerror = t.onabort = () => { db.close(); rej(t.error); };
    });
  };
  return {
    get: k => run('readonly', st => st.get(k)), put: (k, v) => run('readwrite', st => st.put(v, k)),
    keys: () => run('readonly', st => st.getAllKeys()), clear: () => run('readwrite', st => st.clear())
  };
})();
(async () => {
  const R = window.__RA = { phase: 'stores', done: 0, total: 0, errs: [], finished: false, aborted: null, requests: 0, items: 0, incomplete: [], started: Date.now(), resumed: null, file: null };
  const pause = ms => window.__rsleep(ms);
  const DB = window.__raDB;
  const token = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const STALE = window.__RA_STALE_MS || 180000, MAX_AGE = 12 * 3600 * 1000;

  // ---- checkpoint: carry on from another tab's scan, or start fresh
  let ck = null, beat = null;
  try { ck = await DB.get('meta'); beat = await DB.get('beat'); } catch (e) { R.errs.push({ what: 'checkpoint', status: 'idb' }); }
  if (ck && (window.__RA_FRESH || !(Date.now() - ck.started < MAX_AGE))) { try { await DB.clear(); } catch (e) { } ck = null; beat = null; }
  if (ck && ck.finished) {
    let fin = null; try { fin = await DB.get('final'); } catch (e) { }
    // A scan that stopped on a block (403/429/503/challenge) is picked up again by the next paste: finished stores are kept, the
    // rest are scanned (owner, 2026-12-13: "try again immediately"). window.__RA_NO_RETRY = true loads the saved file instead.
    if (fin && ck.aborted && /^(blocked|challenge|store cookie)/.test(ck.aborted) && !window.__RA_NO_RETRY) {
      ck.finished = false; R.retriedAfter = ck.aborted; delete ck.aborted; delete ck.file; fin = null;
      try { await DB.put('final', null); } catch (e) { }
    }
    if (fin) {
      window.__raExport = () => fin;
      Object.assign(R, { resumed: 'final', file: ck.file || null, started: ck.started, items: fin.items.length, done: fin.storesScanned, total: fin.stores.length, incomplete: fin.incomplete.slice(), aborted: ck.aborted || null, finished: true, phase: 'done' });
      return;
    }
  }
  if (beat && Date.now() - beat.t < STALE) {
    Object.assign(R, { aborted: 'scan still running in another tab (last page ' + Math.round((Date.now() - beat.t) / 1000) + ' s ago): wait a few minutes and paste again', finished: true, phase: 'done' });
    return;
  }
  try { await DB.put('beat', { t: Date.now(), owner: token }); } catch (e) { }
  // Before every page: stop if another tab has taken over (it set itself as owner), otherwise write the heartbeat.
  const alive = async () => {
    if (R.takenOver) return false;
    try {
      const b = await DB.get('beat');
      if (b && b.owner !== token) { R.takenOver = true; R.aborted = 'taken over by another tab'; return false; }
      await DB.put('beat', { t: Date.now(), owner: token });
    } catch (e) { }
    return true;
  };

  const getCk = n => { const m = document.cookie.split('; ').find(c => c.startsWith(n + '=')); return m ? m.slice(n.length + 1) : null; };
  const setCk = (n, v) => { document.cookie = n + '=' + v + '; path=/'; };
  const orig = ck ? ck.orig : { sel: getCk('RonaWCCookie.stores.selected'), size: getCk('RonaWCCookie.storesize') };
  const restore = () => { if (orig.sel) setCk('RonaWCCookie.stores.selected', orig.sel); if (orig.size) setCk('RonaWCCookie.storesize', orig.size); };
  const select = s => { setCk('RonaWCCookie.stores.selected', s.id); setCk('RonaWCCookie.storesize', s.size); };
  const BASE = '/webapp/wcs/stores/servlet/RonaPromoClearanceView';
  const listUrl = (page, dept, view, inStock) => (view ? '/webapp/wcs/stores/servlet/' + view : BASE) + '?' + (dept ? 'navDescriptors=' + dept + '&' : '') + 'catalogId=10051&keywords=*&searchKey=&page=' + page + '&pageSize=96&langId=-1&storeId=10151' + (inStock ? '&searchFilter=inStockStore' : '');
  const LISTS = [['RonaPromoClearanceView', false, 'clearance'], ['RonaPromoFlyerView', true, 'weekly']];
  // A 403/429/503 or challenge page is retried once after 15 s (owner, 2026-12-13: "try again immediately"); a second one stops the job.
  // The job never tries to get past a challenge page; the owner can clear one in their own browser.
  const get = async (url, what, soft) => {
    let blocked = 0;
    for (let t = 0; t < 3; t++) {
      R.requests++;
      try {
        const r = await fetch(url, { credentials: 'include' });
        const h = r.ok ? await r.text() : '';
        const ch = r.ok && /captcha-delivery|geo\.captcha|datadome.*captcha/i.test(h.slice(0, 5000)) && h.length < 20000;
        if (r.status === 403 || r.status === 429 || r.status === 503 || ch) {
          R.errs.push({ what, status: ch ? 'challenge' : r.status });
          if (++blocked < 2) { await pause(15000); continue; }
          if (!soft) R.aborted = ch ? 'challenge page' : 'blocked ' + r.status;
          return null;
        }
        if (!r.ok) { R.errs.push({ what, status: r.status }); await pause(2000); continue; }
        return h;
      } catch (e) { R.errs.push({ what, status: 'net' }); await pause(2000); }
    }
    return null;
  };
  const codeRe = /"partNumber":"(\d+)"[^<]*?"categoryHierarchies":\[\{"categories":\[\{"identifier":"([^"]+)"/g;
  const pageCount = d => {
    const pc = d.querySelector('[data-page-count]'); if (pc && +pc.getAttribute('data-page-count') > 0) return +pc.getAttribute('data-page-count');
    const pm = /(\d+)\s*See All/.exec((d.querySelector('.pagination') || { textContent: '' }).textContent.replace(/\s+/g, ' ')); return pm ? +pm[1] : 1;
  };
  let stores = [], cats = [], codeCat = {}, meta = null;
  const items = {}; // sku -> {title, url, brand, img, cat, deals:[]}
  const doneSet = new Set();
  const saveMeta = async () => { try { meta.cats = cats; meta.owner = token; await DB.put('meta', meta); } catch (e) { R.errs.push({ what: 'checkpoint', status: 'meta' }); } };
  const saveStore = async si => {
    const rows = [];
    for (const k in items) { const it = items[k]; const d = it.deals.find(x => x[0] === si); if (d) rows.push([k, it.title, it.brand, it.url, it.img, it.cat, d[1], d[3], d[4]]); }
    try { await DB.put('store:' + si, rows); await saveMeta(); } catch (e) { R.errs.push({ what: 'checkpoint', status: 'store ' + si }); }
  };
  try {
    if (ck) {
      // ---- resume: stores, departments and category codes from the checkpoint; finished stores' deals back into items
      stores = ck.stores; cats = ck.cats; codeCat = ck.codeCat; meta = ck; R.started = ck.started; R.resumed = 'checkpoint';
      R.storesOn = stores.length; R.total = stores.length; R.depts = ck.depts; R.codesMapped = Object.keys(codeCat).length;
      for (const k of await DB.keys()) {
        const m = /^store:(\d+)$/.exec(k); if (!m) continue;
        const si = +m[1]; const rows = await DB.get(k); if (!Array.isArray(rows)) continue;
        for (const [sku, title, brand, url, img, cat, price, reg, qty] of rows) {
          const it = items[sku] || (items[sku] = { title, brand, url, img, cat, deals: [] });
          it.deals.push([si, price, null, reg, qty]);
        }
        doneSet.add(si);
      }
      R.resumedStores = doneSet.size;
      await saveMeta();  // this tab is now the owner
    } else {
      // ---- stores
      // The site's store list. On 2026-12-13 this one request was behind a challenge page while every list page still loaded, so when it
      // fails the job uses the list saved below (RONA_STORES) instead of stopping. It never tries to get past the challenge itself.
      const sh = await get('/webapp/wcs/stores/servlet/RonaStoreSelectionSummary?langId=-1&storeId=10151&catalogId=10051&latitudeOverlay=44.39&longitudeOverlay=-79.69&distance=100&lbAddress=Barrie&isAjax=1', 'stores', true);
      if (sh) for (const m of sh.matchAll(/\{'id':'(\d+)','la':'([\d.\-]+)','ln':'([\d.\-]+)','n':'((?:[^'\\]|\\.)*)','c':'((?:[^'\\]|\\.)*)','p':'((?:[^'\\]|\\.)*)','b':'[^']*','s':'([^']*)'/g)) {
        if (m[6] !== 'Ontario') continue;
        stores.push({ id: m[1], lat: +m[2], lng: +m[3], name: m[4].replace(/\\u([0-9A-F]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))), city: m[5], size: m[7] });
      }
      R.storesFrom = 'site';
      if (stores.length < 80) { stores = RONA_STORES.map(s => ({ id: s[0], lat: s[1], lng: s[2], name: s[3], city: s[4], size: s[5] })); R.storesFrom = 'saved list'; }
      else R.storesChanged = stores.length !== RONA_STORES.length || stores.some(s => !RONA_STORES.some(x => x[0] === s.id && x[5] === s.size));
      stores.sort((a, b) => a.id.localeCompare(b.id));
      R.storesOn = stores.length; R.total = stores.length;
      if (stores.length < 80) R.aborted = 'too few stores ' + stores.length;

      // ---- departments, and the category code of each (page 1 of every department at one big-box store)
      R.phase = 'depts';
      const ref = stores.find(s => s.size === 'BIG_BOX') || stores[0];
      if (ref) select(ref);
      const dh = R.aborted ? null : await get('/en/promotions/clearance', 'depts');
      await pause(350);
      const depts = [];
      if (dh) {
        const d = new DOMParser().parseFromString(dh, 'text/html');
        for (const a of d.querySelectorAll('a[href*="RonaPromoClearanceView"][href*="navDescriptors"]')) {
          const m = /^\s*(.+?)\s*\((\d+)\)\s*$/.exec(a.textContent.replace(/\s+/g, ' '));
          const id = /navDescriptors=(\d+)/.exec(a.getAttribute('href') || '');
          if (m && id && !depts.some(x => x.id === id[1])) depts.push({ id: id[1], name: m[1] });
        }
      }
      R.depts = depts.length;
      if (depts.length < 8) R.aborted = R.aborted || 'too few departments ' + depts.length;
      cats = depts.map(d => d.name);
      for (let di = 0; di < depts.length && !R.aborted; di++) {
        select(ref);
        const h = await get(listUrl(1, depts[di].id), 'dept-map');
        await pause(350);
        if (!h) continue;
        const seen = {};
        for (const m of h.matchAll(codeRe)) seen[m[2]] = (seen[m[2]] || 0) + 1;
        const top = Object.entries(seen).sort((a, b) => b[1] - a[1])[0];
        if (top && !(top[0] in codeCat)) codeCat[top[0]] = di;
      }
      // Weekly-deals departments: most are the clearance ones (same category codes); map the codes of the others (e.g. Sports, Recreation and Toys).
      if (ref) select(ref);
      const wh = R.aborted ? null : await get('/en/promotions/weekly-deals', 'weekly-depts');
      await pause(350);
      R.weeklyDepts = 0;
      if (wh) {
        const d = new DOMParser().parseFromString(wh, 'text/html');
        const wd = [];
        for (const a of d.querySelectorAll('a[href*="RonaPromoFlyerView"][href*="navDescriptors"]')) {
          const m = /^\s*(.+?)\s*\((\d+)\)\s*$/.exec(a.textContent.replace(/\s+/g, ' '));
          const id = /navDescriptors=(\d+)/.exec(a.getAttribute('href') || '');
          if (m && id && !wd.some(x => x.id === id[1])) wd.push({ id: id[1], name: m[1] });
        }
        R.weeklyDepts = wd.length;
        for (const w of wd) {
          if (R.aborted || cats.includes(w.name)) continue;
          select(ref);
          const h = await get(listUrl(1, w.id, 'RonaPromoFlyerView', false), 'weekly-dept-map');
          await pause(350);
          if (!h) continue;
          const seen = {};
          for (const m of h.matchAll(codeRe)) seen[m[2]] = (seen[m[2]] || 0) + 1;
          const top = Object.entries(seen).sort((a, b) => b[1] - a[1])[0];
          if (top && !(top[0] in codeCat)) { codeCat[top[0]] = cats.length; cats.push(w.name); }
        }
      }
      R.codesMapped = Object.keys(codeCat).length;
      meta = { v: 1, started: R.started, orig, stores, cats, codeCat, depts: depts.length, finished: false };
      if (!R.aborted) await saveMeta();
    }
    let other = cats.indexOf('Other');
    const catOf = code => { if (code in codeCat) return codeCat[code]; if (other < 0) { other = cats.length; cats.push('Other'); } return other; };

    // ---- per store: the whole clearance list and the weekly deals in stock there (all departments), 96 per page
    R.phase = 'scan';
    R.sample = null; R.pairsSeen = 0; R.mismatchStores = 0; R.pages = 0; R.pagesBy = { clearance: 0, weekly: 0 }; R.dealsBy = { clearance: 0, weekly: 0 }; R.capped = 0;
    const scanStore = async si => {
      const s = stores[si]; let ok = true;
      for (const k in items) items[k].deals = items[k].deals.filter(x => x[0] !== si);  // a retry replaces the earlier partial result
      const storeRe = new RegExp('_selectedStoreId\\s*=\\s*"' + s.id + '"');
      for (const [view, inStock, list] of LISTS) {
      if (!ok || R.aborted) break;
      let page = 1, pages = 1;
      while (page <= pages && !R.aborted) {
        if (!(await alive())) { ok = false; break; }
        select(s);
        const h = await get(listUrl(page, null, view, inStock), list);
        await pause(350);
        if (!h) { ok = false; break; }
        if (!storeRe.test(h)) {
          R.errs.push({ what: 'store-mismatch', status: s.id }); ok = false;
          if (++R.mismatchStores > 8) R.aborted = 'store cookie not honoured';
          break;
        }
        R.pages++; R.pagesBy[list]++;
        const d = new DOMParser().parseFromString(h, 'text/html');
        // The site stops returning products after about 100 pages of one list; no store's list is near that (largest about 30).
        if (page === 1) { pages = pageCount(d); if (pages > 100) { R.capped++; pages = 100; } }
        const codeOf = {}; for (const m of h.matchAll(codeRe)) codeOf[m[1]] = m[2];
        for (const t of d.querySelectorAll('.product-tile.js-product-tile')) {
          const sku = t.dataset.sku; const price = parseFloat(t.dataset.price); const reg = parseFloat(t.dataset.priceRegular);
          if (!sku || !(price >= 0) || !(reg > 0)) continue;
          R.pairsSeen++;
          if (price > reg * 0.55 + 0.005) continue;
          const sm = /(\d+)\s*in\s*Store/i.exec((t.querySelector('.plp-stock-message') || { textContent: '' }).textContent);
          const qty = sm ? +sm[1] : 0;
          if (qty <= 0) continue;
          let it = items[sku];
          if (!it) {
            const a = t.querySelector('a[href*="/en/product/"]');
            const im = [...t.querySelectorAll('img')].map(i => i.getAttribute('src') || '').find(x => /cdn\.rona\.ca\/images\//.test(x)) || '';
            it = items[sku] = {
              title: ((t.querySelector('.product-tile__title') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
              brand: ((t.querySelector('.product-tile__brand') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
              url: a ? a.getAttribute('href').replace(/^https:\/\/www\.rona\.ca/, '').replace(/[?#].*$/, '') : '',
              img: im.replace(/\?.*$/, ''), cat: catOf(codeOf[sku] || ''), deals: []
            };
          }
          const ex = it.deals.find(x => x[0] === si);
          if (!ex) { it.deals.push([si, price, null, reg, qty]); R.dealsBy[list]++; }
          else if (price < ex[1]) { ex[1] = price; ex[3] = reg; ex[4] = qty; }  // on both lists at this store: keep the lower price
          if (!R.sample) R.sample = { sku, store: s.id, price, reg, qty };
        }
        page++;
      }
      }
      return ok && !R.aborted;
    };
    for (let si = 0; si < stores.length && !R.aborted; si++) {
      if (doneSet.has(si)) { R.done = si + 1; continue; }
      if (!(await scanStore(si))) R.incomplete.push(si); else await saveStore(si);
      R.done = si + 1; R.items = Object.keys(items).length;
    }
    for (let si = R.done; si < stores.length; si++) R.incomplete.push(si);  // never reached (stopped early)
    if (R.incomplete.length && !R.aborted) {
      R.phase = 'retry'; await pause(30000);
      const again = R.incomplete.splice(0);
      for (const si of again) { if (R.aborted || !(await scanStore(si))) R.incomplete.push(si); else await saveStore(si); }
    }

    if (!R.takenOver) {
      const used = Object.keys(items).filter(k => items[k].url && items[k].title && items[k].deals.length);
      const exp = {
        generated: new Date(R.started).toISOString(),
        stores: stores.map(s => [Number(s.id), s.name, s.city + ', Ontario', s.lat, s.lng]),
        cats,
        items: used.map(k => { const it = items[k]; return [k, it.title, it.url, it.brand, k, [it.cat], 0, it.deals, it.img]; }),
        storesScanned: R.done, requests: R.requests, incomplete: R.incomplete.map(si => Number(stores[si].id))
      };
      window.__raExport = () => exp;
      R.items = used.length;
      if (meta && stores.length) {
        // Save the finished export, then download it straight to Downloads so the file arrives even if no one can reach this tab.
        R.file = 'rona-ontario-outliers-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.json';
        try { await DB.put('final', exp); meta.finished = true; meta.file = R.file; meta.aborted = R.aborted; await saveMeta(); await DB.put('beat', { t: 0, owner: token }); } catch (e) { R.errs.push({ what: 'checkpoint', status: 'final' }); }
        try { window.__raDownload(exp, R.file); } catch (e) { R.errs.push({ what: 'download', status: String(e && e.message).slice(0, 60) }); }
      }
    }
  } catch (e) {
    R.errs.push({ what: 'exception', status: String(e && e.message).slice(0, 80) }); R.aborted = R.aborted || 'exception';
  } finally {
    if (!R.takenOver) restore();  // a tab that was taken over leaves the cookie to the tab that now runs the scan
    R.finished = true; R.phase = 'done'; R.ended = Date.now();
  }
})();
