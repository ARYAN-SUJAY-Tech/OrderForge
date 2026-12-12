'use strict';
(async () => {
  const { el, api, money, stockBadge, toast } = OF;
  await OF.init('shop');
  const root = document.getElementById('product');
  const id = parseInt(OF.qs('id'), 10);

  let p;
  try {
    p = (await api('GET', `/products/${id}`)).product;
  } catch (e) {
    root.replaceChildren(el('div', { class: 'card empty' },
      el('p', {}, e.status === 404 ? 'This product does not exist or is no longer on sale.' : e.message),
      el('a', { href: '/', class: 'btn' }, 'Back to the shop')));
    return;
  }
  document.title = `OrderForge – ${p.name}`;

  const qty = el('input', { type: 'number', min: 1, value: 1, 'aria-label': 'Quantity' });
  const add = el('button', { class: 'btn' });
  const badgeSlot = el('div', { class: 'badge-slot' });
  const liveNote = el('p', { class: 'muted small live-note', 'aria-live': 'polite' });

  // Everything that depends on stock, so the live refresh can redo it.
  function showStock() {
    badgeSlot.replaceChildren(stockBadge(p.stock));
    qty.max = Math.max(1, Math.min(100, p.stock));
    if (parseInt(qty.value, 10) > qty.max) qty.value = qty.max;
    add.disabled = p.stock <= 0;
    add.textContent = p.stock <= 0 ? 'Sold out' : 'Add to cart';
  }

  add.addEventListener('click', async () => {
    if (!OF.requireLogin()) return;
    const n = parseInt(qty.value, 10);
    if (!(n >= 1 && n <= 100)) { toast('Choose a quantity between 1 and 100', 'error'); return; }
    if (n > p.stock) { toast(`Only ${p.stock} left`, 'error'); return; }
    add.disabled = true;
    try {
      await OF.addToCart(p.id, n);
      toast(`Added ${n} × ${p.name} to your cart`, 'ok');
    } catch (e) { toast(e.message, 'error'); }
    add.disabled = p.stock <= 0;
  });

  showStock();
  root.replaceChildren(
    el('div', { class: 'detail' },
      el('div', { class: 'card product' }, OF.productArt(p, true)),
      el('div', { class: 'detail-info' },
        el('span', { class: 'cat' }, p.category),
        el('h1', {}, p.name),
        el('p', { class: 'muted mono' }, 'SKU ' + p.sku),
        el('div', { class: 'price' }, money(p.price_paise)),
        badgeSlot,
        el('p', { class: 'description' }, p.description),
        el('div', { class: 'qty-row' }, qty, add, el('a', { href: '/cart.html' }, 'View cart')),
        liveNote,
        el('ul', { class: 'assurances' },
          el('li', {}, 'Stock is reserved the moment you place the order'),
          el('li', {}, 'Unpaid orders release their stock automatically'),
          el('li', {}, 'Cancel before packing for a full refund')))));

  // Live stock: every 3 s while the page is visible.
  setInterval(async () => {
    if (document.hidden) return;
    try {
      const fresh = (await api('GET', `/products/${id}`)).product;
      if (fresh.stock !== p.stock) {
        const sold = p.stock - fresh.stock;
        p = fresh;
        showStock();
        liveNote.textContent = sold > 0
          ? `${sold} just sold elsewhere. Stock updated ${new Date().toLocaleTimeString('en-IN')}.`
          : `Restocked. Stock updated ${new Date().toLocaleTimeString('en-IN')}.`;
      }
    } catch (_) { /* the next refresh retries */ }
  }, 3000);
})();
