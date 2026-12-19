// Leon's (leons.ca) scan. Run in Chrome on any leons.ca page (signed out, any store).
// Leon's is a Shopify store. Every product's public feed (/collections/all/products.json, 250 per page) lists one variant per PRICE ZONE (the
// variant title is the zone code, e.g. ZOA) with that zone's price and compare-at (regular) price. Each Ontario store sits in one price zone,
// so one pass over the feed covers every store. refresh/leons_stores.json maps store -> zone (found by entering each store's postal code on the
// site and reading the zone it picks). Pages are about 4 MB each (about 75 pages), so the scan pauses 300 ms between pages.
// Starts a background job in window.__L and returns at once. Poll with:
//   JSON.stringify({phase:__L.phase,cur:__L.cur,pages:__L.pages,seen:__L.seen,keep:Object.keys(__L.items).length,errs:__L.errs.length,fin:__L.fin})
// Clearance items carry tags clearance-store:<store code> naming the stores that hold stock; each item keeps them in cs.
// Export with:  window.__download(window.__leonsExport(), 'leons-<date>-<time>.json')   (unique file name; paste keepalive.js first)
(function () {
  const ZONES = ['ZOA', 'ZOB', 'ZOC', 'ZOW', '169', 'FBB', 'FCD', 'FCH', 'FHV', 'FNO', 'FOR', 'FOS', 'FPB', 'FSF', 'FSO', 'FTR', 'FWS']; // price zones used by Ontario stores
  const FEEDS = ['all', 'clearance']; // "all" is the whole catalogue; "clearance" is read too in case paging of "all" shifts while it runs
  const Q = String.fromCharCode(63);
  const L = window.__L = { phase: 'all', cur: '', pages: 0, seen: 0, items: {}, ids: {}, errs: [], fin: false, started: Date.now() };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const img = (p) => { const s = (p.images && p.images[0] && p.images[0].src) || ''; const m = s.match(/\/files\/([^?]+)/); return m ? m[1] : ''; };
  const tag = (p, key) => { const t = (p.tags || []).find((x) => x.toLowerCase().indexOf(key + ':') === 0); return t ? t.slice(key.length + 1).trim() : ''; };

  function take(p) {
    if (L.ids[p.id]) return; L.ids[p.id] = 1; L.seen++;
    const z = {}; let best = 0;
    for (const v of p.variants) {
      const zone = String(v.title || '').trim(); if (ZONES.indexOf(zone) < 0) continue;
      const a = +v.price, c = +(v.compare_at_price || 0); if (!(a > 0 && a < 50000)) continue;
      const cur = z[zone]; if (!cur || a < cur[0]) z[zone] = [a, c > a ? c : 0, v.available ? 1 : 0, v.sku || ''];
    }
    for (const k in z) { const [a, c] = z[k]; if (c > a) best = Math.max(best, 1 - a / c); }
    if (best < 0.4495) return; // only 45%+ off at some store's price zone
    L.items[p.id] = { id: p.id, handle: p.handle, title: p.title, vendor: p.vendor || '', type: p.product_type || '', m1: tag(p, 'menu 1'), m2: tag(p, 'menu 2'), img: img(p), z, clear: (p.tags || []).indexOf('clearance') >= 0, cs: (p.tags || []).filter((x) => x.indexOf('clearance-store:') === 0).map((x) => x.slice(16)) };
  }

  async function crawl(handle) {
    L.cur = handle;
    for (let pg = 1; pg <= 260; pg++) {
      let j = null;
      for (let t = 0; t < 3 && !j; t++) {
        try { const r = await fetch('/collections/' + handle + '/products.json' + Q + 'limit=250&page=' + pg); if (r.status === 404) return; if (!r.ok) throw new Error('st' + r.status); j = await r.json(); }
        catch (e) { L.errs.push({ handle, pg, t, e: String(e && e.message || e).slice(0, 40) }); await sleep(2000 * (t + 1)); }
      }
      if (!j) { L.errs.push({ stop: handle, pg }); return; }
      L.pages++;
      if (!j.products.length) return;
      for (const p of j.products) take(p);
      if (j.products.length < 250) return;
      await sleep(300);
    }
  }

  (async () => {
    try {
      for (const h of FEEDS) { L.phase = h; await crawl(h); }
      L.phase = 'done'; L.fin = true;
    } catch (e) { L.errs.push({ ex: String(e && e.message || e) }); L.phase = 'error'; L.fin = true; }
  })();

  window.__leonsExport = () => JSON.stringify({ generated: new Date().toISOString(), stocktags: true, zones: ZONES, seen: L.seen, errs: L.errs.filter((e) => e.stop || e.ex).length, retries: L.errs.length, items: Object.values(L.items) });
  window.__download = window.__download || function (text, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); };
  return 'started';
})();
