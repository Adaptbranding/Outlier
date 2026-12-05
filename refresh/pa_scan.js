// Princess Auto Canada (princessauto.com), Ontario stores. Run in a signed-out princessauto.com tab opened on /en/clearance (the page must have loaded its product list once, so the site's own search key is in the page's network log). Does not change the selected store.
// Data source: the site's own product feed (Constructor.io browse API, called by the page itself, no sign-in). One request at a time (300 ms pause).
//   https://princessauto.com/api/locations                      store list (address, province, coordinates): Ontario stores are kept
//   ac.cnstrc.com/browse/group_id/<department>?filters[clearance|on_sale|hotbuy]=True
//                                                              every clearance, on-sale and hot-buy product, department by department (the departments are the categories)
// Every product comes with its stock quantity at EVERY store (availabilityDetails), so no per-store requests are needed.
// Prices are the same at every store; what differs is which stores have stock. Kept: 45% off or more (sale or clearance price against the regular price) and in stock at 1+ Ontario stores. An item in stock at every Ontario store is left out.
// Result: window.__PA (progress) and window.__paExport() / window.__paDownload(obj, name).
(() => {
  if (window.__PA && window.__PA.running) return 'already running';
  const R = (window.__PA = { running: true, finished: false, phase: 'init', errs: [], started: Date.now(), done: 0, total: 0, stores: [], items: {}, fatal: null, feedTotals: {} });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const PAUSE = 300;
  const FLAGS = ['clearance', 'on_sale', 'hotbuy'];
  const isDeep = (cur, orig) => cur != null && cur >= 0.05 && orig > 0 && cur <= orig * 0.55 + 0.005;

  // The site's own Constructor request (any /browse/ call the page made): its key and fixed parameters.
  function baseParams() {
    const e = performance.getEntriesByType('resource').filter((x) => /ac\.cnstrc\.com\/browse\/(clearance|on_sale|hotbuy)\//.test(x.name)).pop();
    if (!e) throw new Error('no product feed request found: open /en/clearance and let it load first');
    const u = new URL(e.name);
    ['page', 'num_results_per_page', 'filters[availability]', '_dt', 's'].forEach((k) => u.searchParams.delete(k));
    return u.searchParams;
  }
  function feedUrl(bp, path, flag, page) {
    const u = new URL('https://ac.cnstrc.com/browse/' + path);
    bp.forEach((v, k) => u.searchParams.set(k, v));
    if (flag) u.searchParams.set('filters[' + flag + ']', 'True');
    u.searchParams.set('num_results_per_page', '100');
    u.searchParams.set('page', String(page));
    u.searchParams.set('_dt', String(Date.now()));
    return u.toString();
  }
  async function getJ(url, tries) {
    for (let t = 0; t < (tries || 3); t++) {
      let r;
      try { r = await fetch(url, { credentials: 'omit' }); } catch (e) { R.errs.push({ e: String(e).slice(0, 60) }); await sleep(2000 * (t + 1)); continue; }
      if (r.status === 200) { try { return await r.json(); } catch (e) { R.errs.push({ e: 'json' }); return null; } }
      R.errs.push({ s: r.status });
      if ([401, 403].includes(r.status)) { R.fatal = 'blocked ' + r.status; throw new Error('blocked ' + r.status); }
      await sleep(2000 * (t + 1));
    }
    return null;
  }

  (async () => {
    try {
      // 1. Ontario stores
      const loc = await getJ('/api/locations', 2);
      const edges = (loc && loc.inventory && loc.inventory.locations && loc.inventory.locations.edges) || [];
      const on = edges.map((x) => x.node).filter((n) => n && n.address && n.address.stateOrProvince === 'ON' && n.typeId === 'PHYSICAL');
      if (!on.length) throw new Error('no Ontario stores');
      R.stores = on.map((n) => ({ id: Number(n.entityId), name: (n.label || n.address.city || '').trim(), city: n.address.city, addr: [n.address.address1, n.address.city, 'ON', n.address.postalCode].filter(Boolean).join(', '), lat: n.address.latitude, lng: n.address.longitude }))
        .sort((a, b) => a.name.localeCompare(b.name));
      const sIdx = {}; R.stores.forEach((s, i) => (sIdx[s.id] = i));

      // 2. Departments (the categories): the site's group tree, top level
      const bp = baseParams();
      R.phase = 'groups';
      const gu = new URL('https://ac.cnstrc.com/browse/groups');
      for (const k of ['c', 'key', 'i']) if (bp.get(k)) gu.searchParams.set(k, bp.get(k));
      const gj = await getJ(gu.toString());
      const top = ((gj && gj.response && gj.response.groups && gj.response.groups[0] && gj.response.groups[0].children) || []).filter((g) => g.count > 0);
      if (!top.length) throw new Error('no departments');
      R.groups = top.map((g) => ({ id: g.group_id, name: g.display_name, count: g.count }));

      // 3. Products: each department x clearance / on sale / hot buy
      R.phase = 'products';
      R.total = top.length * FLAGS.length;
      for (const g of top) {
        for (const flag of FLAGS) {
          let pg = 1, total = null;
          while (true) {
            const j = await getJ(feedUrl(bp, 'group_id/' + g.group_id, flag, pg));
            await sleep(PAUSE);
            const res = j && j.response;
            if (!res) { R.errs.push({ g: g.group_id, f: flag, p: pg, e: 'nores' }); break; }
            total = res.total_num_results;
            const rs = res.results || [];
            for (const x of rs) {
              const d = x.data || {};
              const id = d.id; if (!id) continue;
              const orig = Number(d.list_price), cur = d.sale_price != null ? Number(d.sale_price) : (d.facet_price != null ? Number(d.facet_price) : null);
              if (!isDeep(cur, orig)) continue;
              if (R.items[id]) { (R.items[id].cats[g.group_id] = 1); continue; }
              const st = [];
              for (const a of (d.availabilityDetails || [])) { const id2 = Number(a.id); if (id2 in sIdx && a.qty > 0) st.push([id2, a.qty]); }
              R.items[id] = { id, t: x.value || d['metadata:product_name'] || '', u: d.url || '', brand: d['metadata:brand'] || '', sku: d.variation_id || '', img: d.image_url || '', orig, cur, st, cats: { [g.group_id]: 1 } };
            }
            if (!rs.length || pg * 100 >= total || pg >= 60) break;
            pg++;
          }
          R.feedTotals[g.group_id + ':' + flag] = total;
          R.done++;
        }
      }
      R.finished = true; R.ended = Date.now(); R.phase = 'done';
    } catch (e) { R.fatal = R.fatal || String((e && e.message) || e); }
    R.running = false;
  })();

  window.__paExport = function () {
    const ON = R.stores, sIdx = {}; ON.forEach((s, i) => (sIdx[s.id] = i));
    const gname = {}; (R.groups || []).forEach((g) => (gname[g.id] = g.name));
    const catList = [], catI = {}; const ci = (l) => { if (!(l in catI)) { catI[l] = catList.length; catList.push(l); } return catI[l]; };
    const items = []; let allStores = 0, noStock = 0, noPrice = 0;
    for (const id in R.items) {
      const p = R.items[id];
      if (!isDeep(p.cur, p.orig)) { noPrice++; continue; }
      if (!p.st.length) { noStock++; continue; }
      if (p.st.length >= ON.length) { allStores++; continue; }
      let path = ''; try { path = new URL(p.u).pathname; } catch (e) { path = ''; }
      const cats = Object.keys(p.cats).map((g) => gname[g]).filter(Boolean).filter((n) => !/^(Season's greetings|Sale$|Branded Items)/i.test(n)).map(ci);
      if (!cats.length) cats.push(ci('Other'));
      const deals = p.st.map((x) => [sIdx[x[0]], p.cur, null, p.orig, x[1]]).sort((a, b) => a[0] - b[0]);
      items.push([id, p.t, path, p.brand, String(p.sku || id), [...new Set(cats)], 0, deals, String(p.img || '').replace(/^https:\/\/cdn11\.bigcommerce\.com\/s-xq5b6wwjc4\/images\/stencil\/400w\//, '')]);
    }
    return { generated: new Date(R.started).toISOString(), storeCount: ON.length, storesScanned: ON.length, incomplete: [], excludedAllStores: allStores, dropped: { noStock, noPrice }, listed: Object.keys(R.items).length, errs: R.errs.length, stores: ON.map((s) => [s.id, s.name, s.addr, s.lat, s.lng]), cats: catList, items };
  };
  window.__paDownload = function (obj, name) {
    const blob = new Blob([JSON.stringify(obj)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000); return blob.size;
  };
  return 'princess auto scan started';
})();
