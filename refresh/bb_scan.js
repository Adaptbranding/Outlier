// Best Buy Canada (bestbuy.ca), Ontario stores. Run in a signed-out bestbuy.ca tab (any page). Does not change the selected store.
// Uses the site's own endpoints, one request at a time (400 ms pause), same-origin:
//   /api/v2/json/locations     store list (postal code + radius)
//   /api/v2/json/search        products "40% Off or More" (the site has no 45% step; items under 45% are dropped here) AND "Sold & Shipped By: Best Buy" (marketplace sellers are left out)
//   /ecomm-api/availability/products   pickup stock (quantityOnHand) per store for up to 40 products x all Ontario stores
// Prices are the same at every store; what differs is which stores have stock. An item in stock at every Ontario store is left out.
// Open Box items are left out. Result: window.__BB (progress) and window.__bbExport() / window.__bbDownload(obj, name).
(() => {
  if (window.__BB && window.__BB.running) return 'already running';
  const R = (window.__BB = { running: true, finished: false, phase: 'stores', errs: [], started: Date.now(), done: 0, total: 0, stores: [], items: {}, cat: {}, stock: {}, fatal: null });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const PAUSE = 400;
  const SEARCH = '/api/v2/json/search?categoryid=&currentRegion=ON&include=facets&lang=en-CA&pageSize=100&query=&exp=&sortBy=relevance&sortDir=desc';
  const BASE_PATH = 'discount0enrchstring:40% Off or More;soldandshippedby0enrchstring:Best Buy';
  const searchUrl = (path, page) => SEARCH + '&path=' + encodeURIComponent(path) + '&page=' + page;

  async function getJ(url, tries) {
    for (let t = 0; t < (tries || 2); t++) {
      let r;
      try { r = await fetch(url, { headers: { accept: 'application/json' }, credentials: 'include' }); } catch (e) { R.errs.push({ u: url.slice(0, 60), e: String(e).slice(0, 60) }); await sleep(1500); continue; }
      if (r.status === 200) { try { return await r.json(); } catch (e) { R.errs.push({ u: url.slice(0, 60), e: 'json' }); return null; } }
      R.errs.push({ u: url.slice(0, 60), s: r.status });
      if ([403, 429, 503].includes(r.status)) { R.fatal = 'blocked ' + r.status; throw new Error('blocked ' + r.status); }
      await sleep(1500);
    }
    return null;
  }

  (async () => {
    try {
      // 1. Ontario stores: ask from several postal codes with a wide radius and keep region ON
      const pcs = ['M5G2C3', 'K1P1J1', 'N6A3K7', 'N9A6S4', 'P3E4P5', 'P7B5E1', 'L4M4Z1', 'K7L3N6', 'L8P4X3', 'N2G1H6', 'P6A6W3', 'L3V3N4'];
      const m = {};
      for (const pc of pcs) {
        const j = await getJ('/api/v2/json/locations?lang=en-CA&postalCode=' + pc + '&radius=300');
        for (const s of ((j && (Array.isArray(j) ? j : j.locations)) || [])) if (s.region === 'ON' && s.locationId != null && s.type !== 'ExpressKiosk') m[String(s.locationId)] = s;
        await sleep(PAUSE);
      }
      R.storeTypes = [...new Set(Object.values(m).map((s) => s.type))];
      R.stores = Object.values(m).sort((a, b) => String(a.name).localeCompare(String(b.name))).map((s) => ({ id: Number(s.locationId), name: s.name || s.city, addr: [s.address1, s.city, s.region, s.postalCode].filter(Boolean).join(', '), lat: s.lat, lng: s.lng }));

      // 2. The list: the site's "40% Off or More" filter, then only items 45% off or more are kept, sold by Best Buy
      R.phase = 'list';
      const first = await getJ(searchUrl(BASE_PATH, 1));
      if (!first) throw new Error('no list');
      R.listTotal = first.total;
      const take = (d) => { for (const p of (d.products || [])) { if (p.isMarketplace || p.seller || /open box/i.test(p.name || '')) continue; if (!(p.regularPrice > 0 && p.salePrice > 0 && p.salePrice <= p.regularPrice * 0.55 + 0.005)) continue; if (!R.items[p.sku]) R.items[p.sku] = { t: p.name, u: p.productUrl, reg: p.regularPrice, sale: p.salePrice, i: p.thumbnailImage || '' }; } };
      take(first);
      for (let pg = 2; pg <= first.totalPages; pg++) { const d = await getJ(searchUrl(BASE_PATH, pg)); if (d) take(d); await sleep(PAUSE); }

      // 3. Departments: the same list narrowed to each top-level category
      R.phase = 'cats';
      const cf = (first.facets || []).find((f) => f && f.name === 'Categories');
      for (const f of (cf ? cf.filters : [])) {
        if (!f.count) continue;
        const path = decodeURIComponent(f.path.replace(/\+/g, ' '));  // facet paths use "+" for spaces
        for (let pg = 1; pg <= Math.ceil(f.count / 100); pg++) {
          const d = await getJ(searchUrl(path, pg)); if (!d) break;
          for (const p of (d.products || [])) (R.cat[p.sku] = R.cat[p.sku] || {})[f.name] = 1;
          await sleep(PAUSE);
        }
      }

      // 4. Stock: 40 products at a time, all Ontario stores at once
      R.phase = 'stock';
      const skus = Object.keys(R.items);
      const ids = R.stores.map((s) => s.id).join('%7C');
      R.total = Math.ceil(skus.length / 40);
      for (let i = 0; i < skus.length; i += 40) {
        const b = skus.slice(i, i + 40);
        const d = await getJ('/ecomm-api/availability/products?accept=application%2Fvnd.bestbuy.standardproduct.v1%2Bjson&accept-language=en-CA&locations=' + ids + '&postalCode=M5G2C3&skus=' + b.join('%7C'));
        for (const a of ((d && d.availabilities) || [])) {
          const L = (a.pickup && a.pickup.locations) || [];
          R.stock[a.sku] = L.filter((l) => l.hasInventory && l.quantityOnHand > 0).map((l) => [Number(l.locationKey), l.quantityOnHand]);
        }
        R.done++;
        await sleep(PAUSE);
      }
      R.finished = true; R.ended = Date.now(); R.phase = 'done';
    } catch (e) { R.fatal = R.fatal || String((e && e.message) || e); }
    R.running = false;
  })();

  window.__bbExport = function () {
    const ON = R.stores, sIdx = {}; ON.forEach((s, i) => (sIdx[s.id] = i));
    const catList = [], catI = {}; const ci = (l) => { if (!(l in catI)) { catI[l] = catList.length; catList.push(l); } return catI[l]; };
    const items = []; let allStores = 0, noStock = 0, noPrice = 0;
    for (const sku in R.items) {
      const p = R.items[sku];
      if (!(p.reg > 0 && p.sale > 0 && p.sale <= p.reg * 0.55 + 0.005)) { noPrice++; continue; }
      const st = (R.stock[sku] || []).filter((x) => x[0] in sIdx);
      if (!st.length) { noStock++; continue; }
      if (st.length >= ON.length) { allStores++; continue; }
      const cats = Object.keys(R.cat[sku] || {}).map(ci); if (!cats.length) cats.push(ci('Other'));
      const deals = st.map((x) => [sIdx[x[0]], p.sale, null, p.reg, x[1]]).sort((a, b) => a[0] - b[0]);
      items.push([sku, p.t || '', p.u || '', '', sku, [...new Set(cats)], 0, deals, String(p.i || '').replace('https://multimedia.bbycastatic.ca/', '')]);
    }
    return { generated: new Date(R.started).toISOString(), storeCount: ON.length, storesScanned: ON.length, incomplete: [], excludedAllStores: allStores, dropped: { noStock, noPrice }, listTotal: R.listTotal, listed: Object.keys(R.items).length, errs: R.errs.length, stores: ON.map((s) => [s.id, s.name, s.addr, s.lat, s.lng]), cats: catList, items };
  };
  window.__bbDownload = function (obj, name) {
    const blob = new Blob([JSON.stringify(obj)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000); return blob.size;
  };
  return 'best buy scan started';
})();
