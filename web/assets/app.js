// OrderForge shared front-end helpers. Plain JS, no build step.
// All text is inserted with textContent (via el()), never innerHTML, so product names
// and other user data cannot inject markup.
'use strict';

const OF = (() => {
  let session = null; // { user: {id,email,name,role}, csrf_token }

  async function api(method, path, body, headers) {
    const opts = { method, headers: { ...(headers || {}) }, credentials: 'same-origin' };
    if (body !== undefined) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    if (method !== 'GET' && session) opts.headers['X-CSRF-Token'] = session.csrf_token;
    const res = await fetch('/api' + path, opts);
    let data = null;
    try { data = await res.json(); } catch (_) { /* empty or non-JSON body */ }
    if (!res.ok) {
      const err = new Error((data && data.error && data.error.message) || `HTTP ${res.status}`);
      err.status = res.status;
      err.code = data && data.error && data.error.code;
      throw err;
    }
    return data;
  }

  async function loadSession() {
    try { session = await api('GET', '/me'); } catch (_) { session = null; }
    return session;
  }

  function setSession(s) { session = s; }
  function user() { return session && session.user; }
  function isAdmin() { return !!(session && session.user.role === 'admin'); }

  // el('a', {href: '/x', class: 'btn', onclick: fn}, 'text', childNode, ...)
  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
      else if (k === 'class') node.className = v;
      else if (k === 'dataset') Object.assign(node.dataset, v);
      else if (v === true) node.setAttribute(k, '');
      else node.setAttribute(k, String(v));
    }
    for (const c of children.flat()) {
      if (c === null || c === undefined || c === false) continue;
      node.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return node;
  }

  function money(paise) {
    return '₹' + (paise / 100).toLocaleString('en-IN', {
      minimumFractionDigits: 2, maximumFractionDigits: 2,
    });
  }

  function fmtDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return isNaN(d) ? iso : d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  }

  function qs(name) { return new URLSearchParams(location.search).get(name); }

  function statusBadge(status) {
    return el('span', { class: 'badge status-' + status }, status.replace('_', ' '));
  }

  function stockBadge(stock) {
    if (stock <= 0) return el('span', { class: 'badge stock-out' }, 'Out of stock');
    if (stock <= 10) return el('span', { class: 'badge stock-low' }, `Only ${stock} left`);
    return el('span', { class: 'badge stock-ok' }, 'In stock');
  }

  // Product artwork: the category's illustration on one of six colour tones chosen by
  // product id, so neighbouring cards differ. Classes only: the site's CSP forbids
  // inline styles.
  const ART = { electronics: 'electronics', books: 'books', clothing: 'clothing',
    home: 'home', sports: 'sports' };
  function productArt(p, big) {
    const key = ART[String(p.category || '').toLowerCase().split(/[^a-z]/)[0]] || 'default';
    return el('div', { class: `thumb tone-${Math.abs(p.id || 0) % 6}${big ? ' thumb-big' : ''}` },
      el('img', { src: `/assets/img/cat-${key}.svg`, alt: '', width: 96, height: 96 }));
  }

  // The order's progress along the normal path, for the tracking page.
  const STEPS = [['placed', 'Placed'], ['payment_pending', 'Payment'], ['paid', 'Paid'],
    ['packed', 'Packed'], ['shipped', 'Shipped'], ['delivered', 'Delivered']];
  function orderSteps(status) {
    if (status === 'cancelled' || status === 'refunded') {
      return el('div', { class: 'steps-ended' }, statusBadge(status),
        el('span', { class: 'muted' }, status === 'cancelled'
          ? 'This order was cancelled and its stock returned. Nothing was charged.'
          : 'This order was refunded and its stock returned.'));
    }
    const at = STEPS.findIndex(([k]) => k === status);
    return el('ol', { class: 'steps', 'aria-label': 'Order progress' }, STEPS.map(([, label], i) =>
      el('li', { class: i < at || status === 'delivered' ? 'done' : i === at ? 'now' : null,
        'aria-current': i === at ? 'step' : null }, el('span', { class: 'dot' }), label)));
  }

  let toastTimer;
  function toast(msg, kind = 'info') {
    let t = document.getElementById('toast');
    if (!t) {
      t = el('div', { id: 'toast', role: 'status', 'aria-live': 'polite' });
      document.body.append(t);
    }
    t.textContent = msg;
    t.className = 'show ' + kind;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.className = ''; }, 3500);
  }

  // Only same-site relative paths are allowed as a post-login redirect.
  function safeNext(next) {
    return next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
  }

  function requireLogin() {
    if (!session) {
      location.href = '/login.html?next=' + encodeURIComponent(location.pathname + location.search);
      return false;
    }
    return true;
  }

  async function cartCount() {
    if (!session) return 0;
    try { return (await api('GET', '/cart')).units; } catch (_) { return 0; }
  }

  async function addToCart(productId, n) {
    const cart = await api('GET', '/cart');
    const line = cart.items.find((i) => i.product_id === productId);
    const qty = Math.min(100, (line ? line.qty : 0) + n);
    const res = await api('POST', '/cart/items', { product_id: productId, qty });
    renderCartCount(res.units);
    return res;
  }

  function renderCartCount(n) {
    const b = document.getElementById('cart-count');
    if (b) { b.textContent = n; b.hidden = !n; }
  }

  async function logout() {
    try { await api('POST', '/auth/logout'); } catch (_) { /* already gone */ }
    session = null;
    location.href = '/';
  }

  // Render the site header into <header id="site-header"> and load the session.
  async function init(active) {
    await loadSession();
    const h = document.getElementById('site-header');
    if (!h) return session;
    const link = (href, label, key) =>
      el('a', { href, class: active === key ? 'active' : null }, label);

    const nav = el('nav', { class: 'nav' },
      link('/', 'Shop', 'shop'),
      session ? el('a', { href: '/cart.html', class: active === 'cart' ? 'active' : null },
        'Cart ', el('span', { id: 'cart-count', class: 'count', hidden: true }, '0')) : null,
      session ? link('/orders.html', 'Orders', 'orders') : null,
      isAdmin() ? link('/admin/', 'Admin', 'admin') : null,
    );
    const right = el('div', { class: 'who' },
      session
        ? [el('span', { class: 'muted' }, session.user.name),
           el('button', { class: 'btn btn-ghost', onclick: logout }, 'Log out')]
        : el('a', { href: '/login.html', class: 'btn' }, 'Log in'));

    h.replaceChildren(el('div', { class: 'bar' },
      el('a', { href: '/', class: 'brand' }, el('span', { class: 'logo' }, 'OF'), 'OrderForge'),
      nav, right));

    if (session) cartCount().then(renderCartCount);
    if (!document.querySelector('footer.site-footer')) {
      document.body.append(el('footer', { class: 'site-footer' }, el('div', { class: 'bar' },
        el('span', {}, '© OrderForge'),
        el('span', { class: 'muted' }, 'Stock reserved atomically · payments signed · every order tracked'))));
    }
    return session;
  }

  // A fresh idempotency key: 32 random hex characters (works without a secure context).
  function newKey() {
    const b = new Uint8Array(16);
    crypto.getRandomValues(b);
    return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  }

  // Secondary navigation shared by the admin pages.
  function adminNav(active) {
    const items = [['/admin/', 'Products', 'products'], ['/admin/orders.html', 'Orders', 'orders'],
      ['/admin/customers.html', 'Customers', 'customers'], ['/admin/reports.html', 'Reports & health', 'reports']];
    return el('nav', { class: 'subnav' }, items.map(([href, label, key]) =>
      el('a', { href, class: key === active ? 'active' : null }, label)));
  }

  // Offer text as a file download (used for the CSV exports).
  function download(filename, text, type = 'text/csv') {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = el('a', { href: url, download: filename });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const FINAL = ['delivered', 'cancelled', 'refunded'];
  function isFinal(status) { return FINAL.includes(status); }

  // Admin moves allowed from each state (mirrors src/common/order_state.c).
  const ADMIN_NEXT = {
    placed: [['cancelled', 'Cancel']],
    payment_pending: [['cancelled', 'Cancel']],
    paid: [['packed', 'Mark packed'], ['refunded', 'Refund']],
    packed: [['shipped', 'Mark shipped'], ['refunded', 'Refund']],
    shipped: [['delivered', 'Mark delivered']],
  };
  function adminNext(status) { return ADMIN_NEXT[status] || []; }

  return {
    api, init, loadSession, setSession, user, isAdmin, el, money, fmtDate, qs,
    statusBadge, stockBadge, toast, safeNext, requireLogin, addToCart, renderCartCount,
    newKey, adminNav, download, isFinal, adminNext, productArt, orderSteps,
  };
})();
