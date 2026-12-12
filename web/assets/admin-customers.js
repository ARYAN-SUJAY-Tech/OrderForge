'use strict';
// Admin · Customers: a searchable list, and one customer's details at ?id=N.
(async () => {
  const { el, api, money, fmtDate, statusBadge, toast } = OF;
  await OF.init('admin');
  if (!OF.requireLogin()) return;
  const main = document.querySelector('main');
  if (!OF.isAdmin()) {
    main.replaceChildren(el('p', { class: 'empty' }, 'Admin access required.'));
    return;
  }
  main.prepend(OF.adminNav('customers'));

  const accountBadge = (c) => c.locked
    ? el('span', { class: 'badge acct-locked', title: `Locked until ${fmtDate(c.locked_until)}` }, 'Locked')
    : el('span', { class: 'badge acct-active' }, 'Active');

  const id = OF.qs('id');
  if (id) return showOne(id);

  // ---- list
  const PER_PAGE = 25;
  const qInput = document.getElementById('q');
  let page = 1;

  async function load() {
    const q = new URLSearchParams({ page, per_page: PER_PAGE });
    if (qInput.value.trim()) q.set('q', qInput.value.trim());
    let data;
    try { data = await api('GET', '/admin/customers?' + q); } catch (e) { toast(e.message, 'error'); return; }

    document.getElementById('count').textContent = `${data.total} customer${data.total === 1 ? '' : 's'}`;
    const rows = data.customers.map((c) => el('tr', {},
      el('td', {}, el('div', {}, c.name), el('div', { class: 'muted' }, c.email)),
      el('td', {}, fmtDate(c.created_at)),
      el('td', { class: 'num' }, c.orders),
      el('td', { class: 'num' }, money(c.spent_paise)),
      el('td', {}, c.last_order_at ? fmtDate(c.last_order_at) : el('span', { class: 'muted' }, 'none yet')),
      el('td', {}, accountBadge(c)),
      el('td', {}, el('a', { href: `/admin/customers.html?id=${c.id}`, class: 'btn btn-ghost btn-sm' }, 'View'))));
    const tbody = document.getElementById('rows');
    tbody.replaceChildren(...rows);
    if (!rows.length) tbody.replaceChildren(el('tr', {}, el('td', { colspan: 7, class: 'empty' }, 'No customers match.')));

    const pages = Math.max(1, Math.ceil(data.total / PER_PAGE));
    const prev = el('button', { class: 'btn btn-ghost', disabled: page <= 1 }, '← Previous');
    const next = el('button', { class: 'btn btn-ghost', disabled: page >= pages }, 'Next →');
    prev.addEventListener('click', () => { page--; load(); });
    next.addEventListener('click', () => { page++; load(); });
    document.getElementById('pager').replaceChildren(prev, el('span', { class: 'muted' }, `Page ${page} of ${pages}`), next);
  }

  document.getElementById('search-form').addEventListener('submit', (e) => { e.preventDefault(); page = 1; load(); });
  load();

  // ---- one customer
  async function showOne(cid) {
    document.getElementById('list').hidden = true;
    const box = document.getElementById('detail');
    box.hidden = false;
    let data;
    try { data = await api('GET', `/admin/customers/${encodeURIComponent(cid)}`); } catch (e) {
      box.replaceChildren(el('p', { class: 'empty' }, e.message), el('a', { href: '/admin/customers.html' }, '← All customers'));
      return;
    }
    const c = data.customer;
    document.getElementById('title').textContent = c.name;
    document.title = `OrderForge – Admin · ${c.name}`;

    const kpi = (label, value) => el('div', { class: 'kpi' }, el('div', { class: 'muted' }, label), el('div', { class: 'kpi-value' }, value));
    const account = el('div', { class: 'card' },
      el('h2', {}, 'Account'),
      el('p', {}, el('span', { class: 'muted' }, 'Email: '), c.email),
      el('p', {}, el('span', { class: 'muted' }, 'Customer since: '), fmtDate(c.created_at)),
      el('p', {}, el('span', { class: 'muted' }, 'Status: '), accountBadge(c),
        c.locked ? ` until ${fmtDate(c.locked_until)}, after ${c.failed_logins} failed logins` : ''));
    if (c.locked) {
      const unlock = el('button', { class: 'btn btn-sm' }, 'Unlock account');
      unlock.addEventListener('click', async () => {
        try {
          await api('POST', `/admin/customers/${c.id}/unlock`);
          toast(`${c.email} unlocked`, 'ok');
          showOne(c.id);
        } catch (e) { toast(e.message, 'error'); }
      });
      account.append(el('div', { class: 'actions' }, unlock));
    }

    const orderRows = data.orders.map((o) => el('tr', {},
      el('td', {}, el('a', { href: `/orders.html?id=${o.id}` }, `#${o.id}`)),
      el('td', {}, fmtDate(o.created_at)),
      el('td', {}, statusBadge(o.status)),
      el('td', { class: 'num' }, o.units),
      el('td', { class: 'num' }, money(o.total_paise))));
    const orders = el('div', { class: 'table-wrap' }, el('table', {},
      el('thead', {}, el('tr', {}, el('th', {}, 'Order'), el('th', {}, 'Placed'), el('th', {}, 'Status'),
        el('th', { class: 'num' }, 'Items'), el('th', { class: 'num' }, 'Total'))),
      el('tbody', {}, ...(orderRows.length ? orderRows
        : [el('tr', {}, el('td', { colspan: 5, class: 'empty' }, 'No orders yet.'))]))));

    if (!document.querySelector('.crumbs')) {
      document.getElementById('title').before(el('p', { class: 'crumbs' }, el('a', { href: '/admin/customers.html' }, '← All customers')));
    }
    box.replaceChildren(
      el('div', { class: 'kpis' },
        kpi('Orders', String(c.orders)),
        kpi('Paid orders', String(c.paid_orders)),
        kpi('Total spent', money(c.spent_paise)),
        kpi('Last order', c.last_order_at
          ? new Date(c.last_order_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '–')),
      account,
      el('h2', {}, data.orders.length >= 50 ? 'Latest 50 orders' : 'Orders'),
      orders);
  }
})();
