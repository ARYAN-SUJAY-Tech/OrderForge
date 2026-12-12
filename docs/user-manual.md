# User manual

The site runs at <http://localhost:8080/> once it is installed (see
[install.md](install.md)). The demo data includes these accounts:

| Account | Password | Role |
|---|---|---|
| `alice@example.com` | `customer123` | customer |
| `bob@example.com` | `customer123` | customer |
| `admin@orderforge.local` | `admin12345` | administrator |

These passwords are public. Before anyone else uses the site, create your own admin
account (the password is read from standard input):

```sh
echo 'a-long-new-password' | ./build/debug/of-ctl useradd --admin you@example.com "Your Name"
```

The screenshots were taken from a demo database by `scripts/take-screenshots.py`.

## Customers

### Light and dark theme

The moon or sun button at the top right switches between the light and dark themes, on
every page. Until you choose, the site follows your device's setting. Your choice is
remembered in that browser.

![The shop in the dark theme](screenshots/15-dark-theme.png)

### Create an account or log in

Choose **Log in** at the top right.

- **New customers:** choose the **Create account** tab. Your name, email and a password of at
  least 8 characters are all you need, and you are logged in straight away.
- **Existing customers:** use the **Log in** tab. After five wrong passwords in a
  row, the account is locked for a short time.

![Log in and create-account forms](screenshots/01-login.png)

### Find products

The **Shop** page lists every product, 12 per page.

- The limited-edition keyboard at the top shows how many are left, live.
- Choose a category from the tabs above the products.
- Search from the box at the top of any shop page. It matches product names and SKUs
  across every category; the tabs then narrow the results.
- Each card shows the price and stock status: *In stock*, *Only N left* or
  *Out of stock*.
- Open a product to read its description and choose a quantity.
- **Stock is live.** The shop page refreshes its stock every 5 seconds and a product
  page every 3 seconds, without reloading. When another customer buys, the badge
  changes, the quantity limit follows, and the button becomes *Sold out* when nothing
  is left.

![The shop page](screenshots/02-shop.png)

![A product page](screenshots/03-product.png)

### Cart

**Add to cart** puts one unit in your cart from the Shop page, or the chosen quantity
from a product page. The **Cart** link in the header shows how many items you have.

On the cart page you can:

- change a quantity, from 1 to 100;
- remove a line;
- see the running total.

Prices always come from the store, so they cannot be changed in the browser.

![The cart, with the test-card choice](screenshots/04-cart.png)

### Place an order and pay

Choose a test card under **Pay with**, then choose **Place order**.

| Test card | Outcome |
|---|---|
| Always approved | The payment is approved |
| Always declined | The payment is declined |
| Gateway never answers | The gateway stays silent |
| Approved, reply sent twice | Approved, with the gateway's reply arriving twice |
| Random outcome | Any of the above |

No real card details are asked for or stored.

- **If an item has run out:** the order is not placed, and a message names the product
  and how many are left.
- **If the order is placed:** you go to its tracking page.
  - While the payment is processing, the page shows *Waiting for the payment gateway*
    and how many seconds your items stay reserved.
  - **Approved:** the order becomes *Paid*.
  - **Declined, or no answer in time:** the order is cancelled, nothing is charged,
    and the items go back on sale.
- **Clicking twice, or retrying after a network error,** never creates a second order.

![An order waiting for the payment gateway](screenshots/05-order-waiting.png)

### Track orders

**Orders** lists every order you have placed. Open one to see a progress bar (Placed →
Payment → Paid → Packed → Shipped → Delivered), its items, total, payment status and a
**Tracking** timeline of every status change. The page refreshes
itself every 2 seconds until the order is finished.

![The orders list](screenshots/07-my-orders.png)

![A delivered order with its full tracking timeline](screenshots/06-order-delivered.png)

### Cancel an order

On an order's page:

- **Before payment:** **Cancel order** cancels it.
- **Paid but not yet packed:** **Cancel and refund** refunds it.
- **Packed or later:** it can no longer be cancelled from the shop.

## Administrators

Log in with an admin account. An **Admin** link appears in the header.

### Products (Admin → Products)

- **Add a product:** choose **Add product**, then fill in the SKU, name, price in rupees, category, opening stock,
  reorder level and description. The SKU may contain only capital letters, digits
  and `-`.
- **Edit:** choose **Edit** on a row, change the fields, then **Save changes**.
- **Delete** (after a confirmation): hides the product from the shop and removes it from every cart.
  Past orders still show it. **Restore** brings it back.
- **Adjust stock:** enter an amount, then choose a reason.
  - **Restock** adds the amount.
  - **Adjust** can add or remove, for example after breakage or a recount.
  - Stock can never go below zero.
- **Show only low-stock products** lists the products at or below their reorder
  level.
- The **Stock** column refreshes itself every 5 seconds, so sales show up while the
  page is open.

Every change is recorded in the audit log and the stock ledger.

![Adding a product](screenshots/08-admin-add-product.png)

![The catalogue, with stock adjustment and edit/delete on every row](screenshots/09-admin-catalogue.png)

The admin pages have four tabs: **Products**, **Orders**, **Customers** and **Reports & health**.

### Orders (Admin → Orders)

Lists every order with its customer, status, item count and total. You can filter by
status, and the board refreshes itself every 5 seconds.

Each row shows only the moves allowed from its current state:

| Status | Buttons |
|---|---|
| Paid | **Mark packed**, **Refund** |
| Packed | **Mark shipped**, **Refund** |
| Shipped | **Mark delivered** |
| Unpaid | **Cancel** |

- Refunds and cancellations return the stock.
- Only the payment gateway can mark an order *Paid*.
- Open an order to see its payment and full timeline. The same buttons appear there.

![The order board](screenshots/10-admin-orders.png)

![A paid order, seen by an administrator](screenshots/11-admin-order.png)

### Customers (Admin → Customers)

Lists every customer account, newest first, 25 per page. Search by name or email.

| Column | Meaning |
|---|---|
| Joined | When the account was created |
| Orders | Every order the customer has placed, whatever its state |
| Spent | Paid, packed, shipped and delivered orders only (the same rule as the revenue report) |
| Last order | When the latest order was placed |
| Account | **Active**, or **Locked** after five wrong passwords in a row |

![The customer list](screenshots/13-admin-customers.png)

**View** opens one customer:
- order count, paid orders, total spent and last order;
- account details;
- their orders, newest first, each linking to its full page.

If the account is locked, **Unlock account** clears the lock at once, so the customer
can log in again without waiting. Unlocking is recorded in the audit log.

![One customer's page](screenshots/14-admin-customer.png)

### Reports & health (Admin → Reports & health)

- **Figures for the last 7, 30 or 90 days:** revenue, paid orders, units sold and
  average order value.
- **Daily revenue chart:** hover over a bar for the day's figures; choose *Show as a
  table* for the numbers.
- **Inventory levels** (live): products on sale, units on hand, stock value at current
  prices, low-stock and out-of-stock counts, and the same per category.
- **Lists:** top products, the low-stock list, and live counts of orders by status and
  payments by outcome.
- **Export CSV** downloads the latest report files written by of-report, or the live
  inventory levels.
- **System health** updates every 2 seconds. It shows:
  - the stock mode;
  - requests, queue depth and busy rejections;
  - CAS retries;
  - payment outcomes (sent, approved, declined, duplicates ignored, forged messages
    rejected, late payments refunded);
  - expired reservations.

![Reports and system health](screenshots/12-admin-reports.png)

## Operators

The daemons run under `of-supervisor` (`scripts/run.sh`), which restarts any that
crash. Customers notice a crash of the engine only as a second or two of "please retry".
A retried checkout never creates a second order.

| Command | What it does |
|---|---|
| `of-ctl status` | Each daemon's state and restarts, live traffic and latency, payment outcomes, write-ahead-log activity and crash-recovery counters |
| `of-ctl invariants` | Proves stock, payments and timelines are consistent |
| `of-ctl stuck` | Lists any order that should have moved on |
| `of-ctl reload` | Applies configuration changes (log level, timeouts, gateway behaviour, report interval) and retries a daemon marked failed |
| `of-ctl stop` | Shuts everything down cleanly, finishing requests in progress |
