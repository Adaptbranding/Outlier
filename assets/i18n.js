// English / Español switch for the whole site.
// English is the source text. When a visitor picks Español, assets/i18n-es.js (the Spanish text) is loaded and the
// interface text on the page is swapped for its Spanish version, including text the page draws later (filters,
// sorting, pop-ups, the sign-in dialog). Product names, brands, store names and addresses come from the retailers
// and stay as they are. The choice is kept in this browser (localStorage "outlier-lang"); a link with ?lang=es or
// ?lang=en sets it too. Each page's <head> has a small snippet that hides the page for a moment while Spanish loads,
// so Spanish visitors do not see English flash first.
//
// How text is matched (see assets/i18n-es.js): numbers, month names and scan times are placeholders, so
// "All 42 stores" matches the entry "All {n} stores". Text that is not found whole is split on the " · " separators
// and into sentences, and each piece is looked up on its own; anything not in the dictionary is left in English.
(function () {
  const KEY = 'outlier-lang';
  const me = document.currentScript;
  const SRC = new URL(me ? me.src : location.href);   // the Spanish text uses the same ?v= as this file
  const DICT = new URL('i18n-es.js?v=' + (SRC.searchParams.get('v') || '1'), SRC).href;
  let lang = 'en';
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (q === 'es' || q === 'en') localStorage.setItem(KEY, q);
    if (localStorage.getItem(KEY) === 'es') lang = 'es';
  } catch (e) {}

  const html = document.documentElement;
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'CODE', 'PRE', 'svg', 'SVG']);
  // Retailer data shown as-is: product titles, brands, the store dialog's product name, itemized product names.
  const KEEP = '.card h2, .card .brand, #dtitle, .calcitems span, .acctemail, [translate="no"], .notranslate, [data-no-i18n]';
  const ATTRS = ['placeholder', 'aria-label', 'title', 'aria-valuetext'];
  const MON_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const MON_ES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const RE_D = /\d{4}-\d{2}-\d{2},? \d{1,2}:\d{2}(?::\d{2})? ?[ap]\.m\./g;   // scan time, e.g. 2026-12-02, 5:06:33 a.m.
  const RE_M = /\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/g;
  const RE_N = /\$?\d+(?:[.,]\d+)*/g;

  let T = null, RULES = [], cache = new Map(), observer = null;
  const orig = new WeakMap();      // text node -> [English, Spanish]
  const origAttr = new WeakMap();  // element -> { attribute: [English, Spanish] }

  function sentences(s) { return s.replace(/([.!?…])\s+(?=["“(¿¡A-Z])/g, '$1\u0000').split('\u0000'); }

  function keyOf(s, v) {
    return s.replace(RE_D, (m) => (v.d.push(m.replace(/([ap])\.m\./, '$1. m.')), '{d}'))
      .replace(RE_M, (m) => (v.m.push(MON_ES[MON_EN.indexOf(m)]), '{m}'))
      .replace(RE_N, (m) => (v.n.push(m), '{n}'));
  }
  function whole(s) {
    const v = { d: [], m: [], n: [] }, t = T[keyOf(s, v)];
    if (t == null) return null;
    const i = { d: 0, m: 0, n: 0 };
    return t.replace(/\{([dmn])\}/g, (_, c) => { const x = v[c][i[c]++]; return x == null ? '' : x; });
  }
  function rule(s) {
    for (const [re, to] of RULES) { if (re.test(s)) return s.replace(re, typeof to === 'function' ? (...a) => to(...a.slice(0, -2), tr) : to); }
    return null;
  }
  function bySentence(s) {
    const p = sentences(s); if (p.length < 2) return null;
    let hit = false;
    const out = p.map((x) => { const y = whole(x) ?? rule(x); if (y != null) hit = true; return y ?? x; });
    return hit ? out.join(' ') : null;
  }
  function piece(s) { return whole(s) ?? rule(s) ?? bySentence(s); }
  function bySeparator(s) {
    if (s.indexOf('·') < 0) return null;
    let hit = false;
    const out = s.split(/(\s*·\s*)/).map((x, i) => { if (i % 2 || !x) return x; const y = piece(x); if (y != null) hit = true; return y ?? x; });
    return hit ? out.join('') : null;
  }
  function byLabel(s) {   // "Canadian Tire: Ontario stores · 50% off or more" -> keep the name, translate the rest
    const m = /^([^:·]{2,40}): (.+)$/.exec(s); if (!m) return null;
    const t = bySeparator(m[2]) ?? piece(m[2]);
    return t == null ? null : m[1] + ': ' + t;
  }
  // Translate one string (null when nothing in it is known).
  function tr(raw) {
    const core = raw.trim().replace(/\s+/g, ' ');
    if (!core || !/[A-Za-z]/.test(core)) return null;
    if (cache.has(core)) { const c = cache.get(core); return c == null ? null : raw.match(/^\s*/)[0] + c + raw.match(/\s*$/)[0]; }
    const out = whole(core) ?? rule(core) ?? byLabel(core) ?? bySeparator(core) ?? bySentence(core);
    if (cache.size > 6000) cache = new Map();
    cache.set(core, out);
    return out == null ? null : raw.match(/^\s*/)[0] + out + raw.match(/\s*$/)[0];
  }

  function kept(el) {
    for (let p = el; p; p = p.parentElement) if (SKIP.has(p.tagName) || p.isContentEditable) return true;
    return !!(el && el.closest && el.closest(KEEP));
  }
  function doText(n) {
    const cur = n.data, rec = orig.get(n);
    if (rec && cur === rec[1]) return;
    if (!cur.trim() || !n.parentElement || kept(n.parentElement)) return;
    const out = tr(cur);
    if (out != null && out !== cur) { orig.set(n, [cur, out]); n.data = out; }
  }
  function doAttrs(el) {
    if (!el.getAttribute || kept(el)) return;
    for (const a of ATTRS) {
      const v = el.getAttribute(a); if (!v) continue;
      let rec = origAttr.get(el);
      if (rec && rec[a] && rec[a][1] === v) continue;
      const out = tr(v);
      if (out != null && out !== v) { if (!rec) origAttr.set(el, (rec = {})); rec[a] = [v, out]; el.setAttribute(a, out); }
    }
  }
  function walk(root) {
    if (root.nodeType === 3) return doText(root);
    if (root.nodeType !== 1 || SKIP.has(root.tagName)) return;
    doAttrs(root);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
      { acceptNode: (n) => (n.nodeType === 1 && SKIP.has(n.tagName) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    let n;
    while ((n = w.nextNode())) n.nodeType === 3 ? doText(n) : doAttrs(n);
  }
  function startObserver() {
    if (!observer) observer = new MutationObserver((muts) => {
      for (const m of muts) {
        if (m.type === 'childList') m.addedNodes.forEach(walk);
        else if (m.type === 'characterData') doText(m.target);
        else doAttrs(m.target);
      }
    });
    observer.observe(html, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  function restore() {
    if (observer) observer.disconnect();
    const w = document.createTreeWalker(html, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      if (n.nodeType === 3) { const r = orig.get(n); if (r && n.data === r[1]) n.data = r[0]; }
      else { const r = origAttr.get(n); if (r) for (const a in r) if (n.getAttribute(a) === r[a][1]) n.setAttribute(a, r[a][0]); }
    }
  }

  // Load the Spanish text once. Paragraph entries are also registered sentence by sentence, so a paragraph that is
  // later edited in English still shows every unchanged sentence in Spanish.
  let loading = null;
  function load() {
    if (T) return Promise.resolve(true);
    if (!loading) loading = new Promise((res) => {
      const done = () => res(!!window.OUTLIER_ES);
      if (window.OUTLIER_ES) return done();
      let s = document.getElementById('i18n-es');
      if (!s) { s = document.createElement('script'); s.id = 'i18n-es'; s.src = DICT; document.head.appendChild(s); }
      s.addEventListener('load', done); s.addEventListener('error', done);
    }).then((ok) => {
      if (!ok) return false;
      const d = window.OUTLIER_ES;
      T = Object.create(null);
      for (const k in d.t) {
        T[k] = d.t[k];
        const a = sentences(k), b = sentences(d.t[k]);
        if (a.length > 1 && a.length === b.length) a.forEach((x, i) => { if (!(x in T)) T[x] = b[i]; });
      }
      for (const k in d.cats) T[k + ' ({n})'] = d.cats[k] + ' ({n})';
      RULES = d.rules || [];
      return true;
    });
    return loading;
  }

  const GLOBE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18a14 14 0 0 1 0-18z"/></svg>';
  function paintButton() {
    const wrap = document.querySelector('header.site .wrap'); if (!wrap) return;
    let b = document.getElementById('langbtn');
    if (!b) {
      b = document.createElement('button'); b.type = 'button'; b.id = 'langbtn'; b.className = 'langbtn'; b.setAttribute('data-no-i18n', '');
      b.addEventListener('click', () => set(lang === 'es' ? 'en' : 'es'));
      wrap.appendChild(b);
    }
    const es = lang === 'es', label = es ? 'View the site in English' : 'Ver el sitio en español';
    b.innerHTML = GLOBE + '<span>' + (es ? 'English' : 'Español') + '</span>';
    b.lang = es ? 'en' : 'es';
    b.setAttribute('aria-label', label); b.title = label;
  }
  function reveal() { html.classList.remove('i18n-wait'); }

  function set(next) {
    lang = next;
    try { localStorage.setItem(KEY, next); } catch (e) {}
    paintButton();
    if (next === 'en') { restore(); html.lang = 'en'; reveal(); return; }
    html.lang = 'es';
    load().then((ok) => {
      if (!ok) { lang = 'en'; html.lang = 'en'; paintButton(); reveal(); return; }
      walk(html); startObserver(); reveal();
    });
  }

  window.I18n = { lang: () => lang, set, t: (s) => (lang === 'es' && T ? (tr(s) ?? s) : s) };
  paintButton();
  if (lang === 'es') set('es'); else reveal();
})();
