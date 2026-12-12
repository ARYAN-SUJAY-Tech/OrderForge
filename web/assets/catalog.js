'use strict';
(async () => {
  const { el, api, money, stockBadge, toast } = OF;
  const PER_PAGE = 12;
  const FEATURED = 'HOT-001'; // the limited drop shown at the top
  const params = new URLSearchParams(location.search);
  const state = {
    q: params.get('q') || '',
    category: params.get('category') || '0',
    page: Math.max(1, parseInt(params.get('page') || '1', 10) || 1),
  };
  let categories = [];

  await OF.init('shop');

  const qInput = document.getElementById('q');
  const chipsBox = document.getElementById('cat-chips');
  const featureBox = document.getElementById('feature');
  qInput.value = state.q;
  let featured = null;

  function renderChips() {
    const chip = (id, label) => {
      const on = String(id) === state.category;
      const a = el('a', { href: `/?category=${id}`, class: 'cat-chip' + (on ? ' active' : ''), 'aria-current': on ? 'true' : null }, label);
      a.addEventListener('click', (ev) => {
        ev.preventDefault();
        state.category = String(id);
        state.page = 1;
        load();
      });
      return a;
    };
    chipsBox.replaceChildren(chip(0, 'All'), ...categories.map((c) => chip(c.id, c.name)));
  }

  try {
    ({ categories } = await api('GET', '/categories'));
    renderChips();
  } catch (e) { toast(e.message, 'error'); }

  document.getElementById('filters').addEventListener('submit', (ev) => {
    ev.preventDefault();
    state.q = qInput.value.trim();
    state.category = '0'; // a new search looks everywhere; the tabs then narrow it
    state.page = 1;
    load();
  });

  // The featured product, with its real stock. Only on the shop's front page.
  function renderFeature() {
    featureBox.hidden = !featured || !!state.q || state.category !== '0' || state.page !== 1;
    if (featureBox.hidden) return;
    const p = featured;
    featureBox.className = 'feature';
    featureBox.replaceChildren(
      el('div', { class: 'feature-text' },
        el('h1', {}, p.name),
        el('p', {}, p.description.split('. ')[0].replace(/\.$/, '') + '.'),
        el('div', { class: 'feature-buy' },
          el('a', { href: `/product.html?id=${p.id}`, class: 'btn' }, p.stock > 0 ? `Buy for ${money(p.price_paise)}` : 'See details'),
          el('div', { class: 'feature-stock' },
            el('strong', {}, p.stock > 0 ? p.stock : 'Sold out'),
            p.stock > 0 ? el('span', {}, 'left in stock') : null))),
      OF.productArt(p));
  }
  async function loadFeature() {
    try {
      const { products } = await api('GET', '/products?per_page=1&q=' + FEATURED);
      const next = products[0] || null;
      if (featured && next && next.stock === featured.stock) return;
      featured = next;
      renderFeature();
    } catch (_) { /* the shop works without it */ }
  }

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
    renderFeature();
    const cat = categories.find((c) => String(c.id) === state.category);
    document.getElementById('shop-title').textContent = state.q
      ? `Results for “${state.q}”${cat ? ` in ${cat.name}` : ''}` : cat ? cat.name : 'All products';
    const grid = document.getElementById('products');
    try {
      const data = await api('GET', '/products?' + q.toString());
      grid.replaceChildren(...data.products.map(card));
      if (!data.products.length) {
        const all = el('button', { class: 'btn btn-ghost' }, 'Show all products');
        all.addEventListener('click', () => { state.q = ''; qInput.value = ''; state.category = '0'; state.page = 1; load(); });
        grid.replaceChildren(el('div', { class: 'empty' }, el('p', {}, 'Nothing matches that search.'), all));
      }
      document.getElementById('result-count').textContent =
        `${data.total} product${data.total === 1 ? '' : 's'}`;

      const pages = Math.max(1, Math.ceil(data.total / PER_PAGE));
      const turn = (by) => { state.page += by; load(); document.getElementById('shop-title').scrollIntoView(); };
      const prev = el('button', { class: 'btn btn-ghost', disabled: state.page <= 1 }, '← Previous');
      const next = el('button', { class: 'btn btn-ghost', disabled: state.page >= pages }, 'Next →');
      prev.addEventListener('click', () => turn(-1));
      next.addEventListener('click', () => turn(1));
      document.getElementById('pager').replaceChildren(prev, el('span', { class: 'muted' }, `Page ${state.page} of ${pages}`), next);
      document.getElementById('pager').hidden = pages === 1;
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  // Live stock: every 5 s, re-read this page of products and update only the stock
  // badges and buttons that changed (a sale in another browser shows up here).
  async function refreshStock() {
    if (document.hidden) return;
    if (!featureBox.hidden) loadFeature();
    try {
      const data = await api('GET', '/products?' + query().toString());
      for (const p of data.products) {
        const node = document.querySelector(`.product[data-id="${p.id}"]`);
        if (node && node.update) node.update(p);
      }
    } catch (_) { /* a missed refresh is harmless; the next one retries */ }
  }

  await Promise.all([load(), loadFeature()]);
  setInterval(refreshStock, 5000);
})();
