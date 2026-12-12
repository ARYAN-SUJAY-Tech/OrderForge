'use strict';
(async () => {
  const { el, api, money, stockBadge, toast } = OF;
  const PER_PAGE = 12;
  const params = new URLSearchParams(location.search);
  const state = {
    q: params.get('q') || '',
    category: params.get('category') || '0',
    page: Math.max(1, parseInt(params.get('page') || '1', 10) || 1),
  };
  let categories = [];

  await OF.init('shop');

  const qInput = document.getElementById('q');
  const catSelect = document.getElementById('category');
  const chipsBox = document.getElementById('cat-chips');
  qInput.value = state.q;

  function renderChips() {
    const chip = (id, label) => {
      const a = el('a', { href: `/?category=${id}`, class: 'cat-chip' + (String(id) === state.category ? ' active' : '') }, label);
      a.addEventListener('click', (ev) => {
        ev.preventDefault();
        state.category = String(id);
        state.page = 1;
        catSelect.value = state.category;
        load();
      });
      return a;
    };
    chipsBox.replaceChildren(chip(0, 'All'), ...categories.map((c) => chip(c.id, c.name)));
  }

  try {
    ({ categories } = await api('GET', '/categories'));
    for (const c of categories) catSelect.append(el('option', { value: c.id }, `${c.name} (${c.products})`));
    catSelect.value = state.category;
    renderChips();
  } catch (e) { toast(e.message, 'error'); }

  document.getElementById('filters').addEventListener('submit', (ev) => {
    ev.preventDefault();
    state.q = qInput.value.trim();
    state.category = catSelect.value;
    state.page = 1;
    load();
  });
  catSelect.addEventListener('change', () => {
    state.category = catSelect.value;
    state.page = 1;
    load();
  });

  // The stock-dependent parts of a card, so a live refresh can update them in place.
  function stockParts(p, add) {
    add.disabled = p.stock <= 0;
    add.textContent = p.stock <= 0 ? 'Sold out' : 'Add to cart';
    return stockBadge(p.stock);
  }

  function card(p) {
    const add = el('button', { class: 'btn btn-sm' });
    let current = p;
    add.addEventListener('click', async () => {
      if (!OF.requireLogin()) return;
      add.disabled = true;
      try {
        await OF.addToCart(current.id, 1);
        toast(`Added ${current.name} to your cart`, 'ok');
      } catch (e) { toast(e.message, 'error'); }
      add.disabled = current.stock <= 0;
    });
    const badgeSlot = el('div', { class: 'badge-slot' }, stockParts(p, add));
    const node = el('div', { class: 'card product', dataset: { id: p.id } },
      el('a', { href: `/product.html?id=${p.id}`, class: 'thumb-link', 'aria-label': p.name }, OF.productArt(p)),
      el('span', { class: 'cat' }, p.category),
      el('h3', {}, el('a', { href: `/product.html?id=${p.id}` }, p.name)),
      badgeSlot,
      el('div', { class: 'row' }, el('span', { class: 'price' }, money(p.price_paise)), add));
    node.update = (q) => {
      if (q.stock === current.stock) return;
      current = q;
      badgeSlot.replaceChildren(stockParts(q, add));
      node.classList.add('changed');
      setTimeout(() => node.classList.remove('changed'), 1200);
    };
    return node;
  }

  function query() {
    const q = new URLSearchParams({ page: state.page, per_page: PER_PAGE });
    if (state.q) q.set('q', state.q);
    if (state.category !== '0') q.set('category', state.category);
    return q;
  }

  async function load() {
    const q = query();
    history.replaceState(null, '', '?' + q.toString());
    renderChips();
    const grid = document.getElementById('products');
    try {
      const data = await api('GET', '/products?' + q.toString());
      grid.replaceChildren(...data.products.map(card));
      if (!data.products.length) grid.replaceChildren(el('p', { class: 'empty' }, 'No products match your search.'));
      document.getElementById('result-count').textContent =
        `${data.total} product${data.total === 1 ? '' : 's'}`;

      const pages = Math.max(1, Math.ceil(data.total / PER_PAGE));
      const prev = el('button', { class: 'btn btn-ghost', disabled: state.page <= 1 }, '← Previous');
      const next = el('button', { class: 'btn btn-ghost', disabled: state.page >= pages }, 'Next →');
      prev.addEventListener('click', () => { state.page--; load(); });
      next.addEventListener('click', () => { state.page++; load(); });
      document.getElementById('pager').replaceChildren(prev, el('span', { class: 'muted' }, `Page ${state.page} of ${pages}`), next);
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  // Live stock: every 5 s, re-read this page of products and update only the stock
  // badges and buttons that changed (a sale in another browser shows up here).
  async function refreshStock() {
    if (document.hidden) return;
    try {
      const data = await api('GET', '/products?' + query().toString());
      for (const p of data.products) {
        const node = document.querySelector(`.product[data-id="${p.id}"]`);
        if (node && node.update) node.update(p);
      }
    } catch (_) { /* a missed refresh is harmless; the next one retries */ }
  }

  await load();
  setInterval(refreshStock, 5000);
})();
