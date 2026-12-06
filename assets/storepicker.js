// Searchable store picker shared by every deal page.
//   StorePicker.mount(selectEl, {always:true})   turn a <select> into a type-to-search list; the select stays in the page (hidden) as the
//                                 source of truth, so code that reads select.value or listens for "change" keeps working
//   StorePicker.refresh(selectEl) re-read the select's options after they were added or changed (Search all fills it as stores load)
//   StorePicker.sync(selectEl)    show the select's current value (after setting select.value from code)
// On a phone-width screen (640px or less) the plain drop-down menu is used instead: the picker is taken off, the <select> is
// shown, and the type-to-search list comes back when the screen is wider (rotating the phone, resizing a window).
// The first <option> is the "any store" choice. An option may carry data-sub="..." (its address); it is shown under the name,
// and typing matches the name, the address and the postcode (accents and capitals are ignored, every word must match).
(function () {
  const MAX = 60;  // rows drawn at once; typing narrows the rest
  const norm = (s) => String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  let uid = 0;

  const phone = window.matchMedia ? window.matchMedia('(max-width: 640px)') : { matches: false };
  const managed = new Set();

  function build(sel) {
    if (!sel) return null;
    if (sel._sp) { sel._sp.refresh(); return sel._sp; }
    const wrap = sel.closest('.sel') || sel.parentNode;
    const id = 'sp' + (++uid);
    const input = document.createElement('input');
    const list = document.createElement('ul');
    const clear = document.createElement('button');
    let opts = [], shown = [], act = -1, open = false;

    wrap.classList.add('sp');
    input.type = 'text'; input.className = 'sp-input'; input.autocomplete = 'off'; input.spellcheck = false;
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-controls', id + '-list');
    input.setAttribute('aria-label', sel.getAttribute('aria-label') || 'Location');
    list.id = id + '-list'; list.className = 'sp-list'; list.setAttribute('role', 'listbox'); list.hidden = true;
    clear.type = 'button'; clear.className = 'sp-clear'; clear.setAttribute('aria-label', 'Clear'); clear.textContent = '×'; clear.hidden = true;
    sel.classList.add('sp-native'); sel.tabIndex = -1; sel.setAttribute('aria-hidden', 'true');
    sel.insertAdjacentElement('afterend', input);
    input.insertAdjacentElement('afterend', clear);
    clear.insertAdjacentElement('afterend', list);

    const read = () => {
      opts = [...sel.options].map((o, i) => ({ v: o.value, t: o.textContent.trim(), sub: o.dataset.sub || '', k: norm(o.textContent + ' ' + (o.dataset.sub || '')), any: i === 0 }));
    };
    const cur = () => opts.find(o => o.v === sel.value) || opts[0];
    function paint() {
      const c = cur();
      input.placeholder = opts[0] ? opts[0].t : '';
      input.value = c && !c.any ? c.t : '';
      clear.hidden = !c || c.any;
    }
    function filter(q) {
      const terms = norm(q).split(/\s+/).filter(Boolean);
      return opts.filter(o => (o.any ? !terms.length : terms.every(t => o.k.includes(t))));
    }
    function draw() {
      const q = input.dataset.typed === '1' ? input.value : '';
      const all = filter(q);
      shown = all.slice(0, MAX);
      if (act >= shown.length) act = shown.length - 1;
      const sv = sel.value;
      list.innerHTML = shown.map((o, i) => `<li id="${id}-o${i}" class="sp-opt${i === act ? ' act' : ''}" role="option" data-i="${i}" aria-selected="${o.v === sv}"><span>${esc(o.t)}</span>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</li>`).join('') +
        (all.length > MAX ? `<li class="sp-more" aria-hidden="true">${(all.length - MAX).toLocaleString()} more. Keep typing to narrow the list.</li>` : '') +
        (!all.length ? '<li class="sp-more" role="presentation">No match. Try a city, a store name or a postcode.</li>' : '');
      if (act >= 0 && shown[act]) input.setAttribute('aria-activedescendant', `${id}-o${act}`); else input.removeAttribute('aria-activedescendant');
    }
    const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    function show() {
      if (open) return;
      open = true; list.hidden = false; input.setAttribute('aria-expanded', 'true');
      const i = shown.findIndex(o => o.v === sel.value);
      act = i;
      draw();
      const a = list.querySelector('.act') || list.querySelector('[aria-selected="true"]'); if (a) a.scrollIntoView({ block: 'nearest' });
    }
    function hide() {
      if (!open) return;
      open = false; list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant');
      input.dataset.typed = '0'; paint();
    }
    function choose(i) {
      const o = shown[i]; if (!o) return;
      const changed = sel.value !== o.v;
      sel.value = o.v;
      hide(); paint();
      if (changed) sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const move = (d) => {
      if (!shown.length) return;
      act = act < 0 ? (d > 0 ? 0 : shown.length - 1) : (act + d + shown.length) % shown.length;
      draw();
      const a = list.querySelector('.act'); if (a) a.scrollIntoView({ block: 'nearest' });
    };

    input.addEventListener('focus', () => { input.dataset.typed = '0'; input.select(); show(); });
    input.addEventListener('click', () => { if (!open) { input.dataset.typed = '0'; show(); } });
    input.addEventListener('input', () => { input.dataset.typed = '1'; if (!open) show(); act = 0; draw(); });
    input.addEventListener('blur', () => { hide(); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); if (!open) show(); else move(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); if (!open) show(); else move(-1); }
      else if (e.key === 'Enter') { if (open && act >= 0) { e.preventDefault(); choose(act); } }
      else if (e.key === 'Escape') { if (open) { e.preventDefault(); hide(); } }
      else if (e.key === 'Home' && open) { e.preventDefault(); act = 0; draw(); }
      else if (e.key === 'End' && open) { e.preventDefault(); act = shown.length - 1; draw(); }
    });
    // pointerdown (not click) so the input keeps focus and blur does not close the list first
    list.addEventListener('pointerdown', (e) => { const li = e.target.closest('.sp-opt'); e.preventDefault(); if (li) choose(+li.dataset.i); });
    list.addEventListener('mousemove', (e) => { const li = e.target.closest('.sp-opt'); if (li && +li.dataset.i !== act) { act = +li.dataset.i; list.querySelectorAll('.sp-opt').forEach((n, i) => n.classList.toggle('act', i === act)); } });
    clear.addEventListener('click', () => {
      if (sel.value !== opts[0].v) { sel.value = opts[0].v; paint(); sel.dispatchEvent(new Event('change', { bubbles: true })); }
      input.focus();
    });

    const api = {
      refresh() { read(); paint(); if (open) draw(); },
      sync() { paint(); if (open) draw(); },
      destroy() {
        input.remove(); clear.remove(); list.remove();
        wrap.classList.remove('sp');
        sel.classList.remove('sp-native'); sel.removeAttribute('tabindex'); sel.removeAttribute('aria-hidden');
        delete sel._sp;
      }
    };
    sel._sp = api;
    read(); paint();
    return api;
  }

  // opts.always: keep the type-to-search list on phones too (Search all, where the list has every store and city in Ontario).
  function mount(sel, opts) {
    if (!sel) return null;
    if (opts && opts.always) return build(sel);
    managed.add(sel);
    if (phone.matches) return null;  // phone: the native drop-down menu stays
    return build(sel);
  }
  function onScreen() {
    managed.forEach((sel) => {
      if (phone.matches) { if (sel._sp) sel._sp.destroy(); }
      else build(sel);
    });
  }
  if (phone.addEventListener) phone.addEventListener('change', onScreen); else if (phone.addListener) phone.addListener(onScreen);

  window.StorePicker = {
    mount,
    refresh: (sel) => { if (sel && sel._sp) sel._sp.refresh(); },
    sync: (sel) => { if (sel && sel._sp) sel._sp.sync(); }
  };
})();
