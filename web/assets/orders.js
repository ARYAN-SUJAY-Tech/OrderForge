'use strict';
// orders.html        : the customer's order history
// orders.html?id=N   : one order with its payment, tracking timeline and actions
//                      (admins can open any order and move it through fulfilment)
(async () => {
  const { el, api, money, fmtDate, statusBadge, toast } = OF;
  await OF.init('orders');
  if (!OF.requireLogin()) return;
  const root = document.getElementById('orders');
  const id = parseInt(OF.qs('id'), 10);
  let shown = ''; // what the page currently displays, to skip needless redraws

  if (id > 0) {
    // Poll every 2 s while the order can still change (payment, packing, shipping).
    let timer = null;
    const refresh = async () => {
      const o = await showOrder(id);
      if (o && OF.isFinal(o.status) && timer) { clearInterval(timer); timer = null; }
    };
    await refresh();
    timer = setInterval(refresh, 2000);
  } else {
    await showList();
  }

  async function showList() {
    let data;
    try { data = await api('GET', '/orders'); } catch (e) { toast(e.message, 'error'); return; }
    if (!data.orders.length) {
      root.replaceChildren(el('h1', {}, 'Your orders'), el('div', { class: 'empty' },
        el('p', {}, 'You have not placed any orders yet.'), el('a', { href: '/', class: 'btn' }, 'Start shopping')));
      return;
    }
    root.replaceChildren(el('h1', {}, 'Your orders'), el('div', { class: 'table-wrap' }, el('table', {},
      el('thead', {}, el('tr', {}, el('th', {}, 'Order'), el('th', {}, 'Placed'), el('th', {}, 'Status'),
        el('th', { class: 'num' }, 'Items'), el('th', { class: 'num' }, 'Total'))),
      el('tbody', {}, data.orders.map((o) => el('tr', {},
        el('td', {}, el('a', { href: `/orders.html?id=${o.id}` }, `#${o.id}`)),
        el('td', {}, fmtDate(o.created_at)),
        el('td', {}, statusBadge(o.status)),
        el('td', { class: 'num' }, o.units),
        el('td', { class: 'num' }, money(o.total_paise))))))));
  }

  function held(o) { return `Your items are held for ${o.reservation_seconds_left} more seconds.`; }

  function paymentLine(o) {
    const p = o.payment;
    if (!p) return null;
    const text = {
      pending: 'Waiting for the payment gateway…',
      succeeded: 'Payment approved',
      declined: 'Payment declined: nothing was charged',
      timed_out: 'The payment gateway did not answer in time: nothing was charged',
      cancelled: 'Payment cancelled: nothing was charged',
      refunded: 'Payment refunded',
    }[p.status] || p.status;
    return el('section', { class: 'card payment' },
      el('h2', {}, 'Payment', statusBadge(p.status)),
      el('p', {}, text),
      el('p', { class: 'muted small' }, `${money(p.amount_paise)} · ${p.method}`),
      p.provider_ref ? el('p', { class: 'muted small mono' }, p.provider_ref) : null,
      p.note ? el('p', { class: 'muted small' }, p.note) : null,
      o.status === 'payment_pending' && o.reservation_seconds_left !== undefined
        ? el('p', { id: 'held', class: 'muted small' }, held(o)) : null);
  }

  async function act(orderId, label, fn) {
    try {
      await fn();
      toast(label, 'ok');
      await showOrder(orderId);
    } catch (e) { toast(e.message, 'error'); }
  }

  function actions(o) {
    const buttons = [];
    if (OF.isAdmin()) {
      for (const [to, label] of OF.adminNext(o.status)) {
        const b = el('button', { class: to === 'refunded' || to === 'cancelled' ? 'btn btn-danger' : 'btn' }, label);
        b.addEventListener('click', () => {
          if ((to === 'refunded' || to === 'cancelled') && !confirm(`${label} order #${o.id}?`)) return;
          act(o.id, `Order #${o.id}: ${to}`, () => api('POST', `/admin/orders/${o.id}/status`, { status: to }));
        });
        buttons.push(b);
      }
    } else if (['placed', 'payment_pending', 'paid'].includes(o.status)) {
      const label = o.status === 'paid' ? 'Cancel and refund' : 'Cancel order';
      const b = el('button', { class: 'btn btn-danger' }, label);
      b.addEventListener('click', () => {
        if (!confirm(`${label}?`)) return;
        act(o.id, 'Order cancelled', () => api('POST', `/orders/${o.id}/cancel`));
      });
      buttons.push(b);
    }
    return buttons.length ? el('div', { class: 'actions' }, buttons) : null;
  }

  async function showOrder(orderId) {
    let o;
    try { o = (await api('GET', `/orders/${orderId}`)).order; } catch (e) {
      if (shown && e.status !== 404) return null; // a brief outage: keep the page, try again
      shown = '';
      root.replaceChildren(el('div', { class: 'empty' }, el('p', {}, e.status === 404 ? 'Order not found.' : e.message),
        el('a', { href: '/orders.html', class: 'btn' }, 'Your orders')));
      return null;
    }
    // Redraw only when the order changed, so a refresh never takes the focus or a click.
    const state = JSON.stringify({ ...o, reservation_seconds_left: null });
    if (state === shown) {
      const line = document.getElementById('held');
      if (line && o.reservation_seconds_left !== undefined) line.textContent = held(o);
      return o;
    }
    shown = state;
    const placed = OF.qs('placed') === '1' && !['cancelled', 'refunded'].includes(o.status);
    // (replaceChildren would print a null as the text "null", so drop the absent parts)
    root.replaceChildren(...[
      el('p', { class: 'crumbs' }, el('a', { href: OF.isAdmin() ? '/admin/orders.html' : '/orders.html' }, '← All orders')),
      placed ? el('p', { class: 'notice' }, 'Thank you, your order is in.') : null,
      el('div', { class: 'title-row' },
        el('h1', {}, `Order #${o.id}`, statusBadge(o.status)), actions(o)),
      el('p', { class: 'muted' }, `Placed ${fmtDate(o.created_at)}`, OF.isAdmin() ? ` by ${o.email}` : ''),
      OF.orderSteps(o.status),
      el('div', { class: 'order-layout' },
        el('div', {},
          el('h2', {}, 'Items'),
          el('div', { class: 'table-wrap' }, el('table', {},
            el('thead', {}, el('tr', {}, el('th', {}, 'Product'), el('th', { class: 'num unit-price' }, 'Unit price'),
              el('th', { class: 'num' }, 'Quantity'), el('th', { class: 'num' }, 'Total'))),
            el('tbody', {}, o.items.map((i) => el('tr', {},
              el('td', {}, el('div', { class: 'item' }, OF.productArt(i, true),
                el('div', {}, el('strong', {}, i.name), el('div', { class: 'muted mono' }, i.sku)))),
              el('td', { class: 'num unit-price' }, money(i.unit_price_paise)),
              el('td', { class: 'num' }, i.qty),
              el('td', { class: 'num' }, money(i.unit_price_paise * i.qty))))))),
          el('h2', {}, 'Tracking'),
          el('ol', { class: 'timeline' }, o.events.map((ev) => el('li', {},
            el('div', {}, el('strong', {}, ev.to.replace('_', ' ')), ev.note ? `: ${ev.note}` : ''),
            el('div', { class: 'when' }, `${fmtDate(ev.at)} · ${ev.actor}`))))),
        el('div', {}, paymentLine(o),
          el('section', { class: 'card' }, el('div', { class: 'summary' },
            el('span', {}, 'Order total'), el('strong', {}, money(o.total_paise))))))].filter(Boolean));
    return o;
  }
})();
