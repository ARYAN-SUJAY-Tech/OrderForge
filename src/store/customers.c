/*
 * customers.c - customer information for administrators.
 *
 *   GET  /api/admin/customers                 list: search by name or email, paged
 *   GET  /api/admin/customers/{id}            one customer with their order history
 *   POST /api/admin/customers/{id}/unlock     clear a login lockout (audited)
 *
 * Read-mostly: figures are computed from orders on every request, so they are always
 * current. "Spent" counts the same orders as the revenue reports: paid, packed,
 * shipped and delivered. Only customer accounts are listed; an admin's id answers 404.
 */
#include "store/internal.h"

#include "common/util.h"

#include <stdio.h>
#include <string.h>

#define SEARCH_MAX 64
#define DETAIL_ORDERS 50

#define SOLD "('paid', 'packed', 'shipped', 'delivered')"

/* Columns shared by the list and the detail, in this order. */
#define CUSTOMER_COLS                                                                    \
    "u.id, u.email, u.name, " ISO("u.created_at") ", "                                   \
    "(SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id), "                           \
    "(SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id AND o.status IN " SOLD "), "  \
    "(SELECT COALESCE(SUM(o.total_paise), 0) FROM orders o "                             \
    "   WHERE o.user_id = u.id AND o.status IN " SOLD "), "                              \
    "(SELECT " ISO("MAX(o.created_at)") " FROM orders o WHERE o.user_id = u.id), "      \
    "u.locked_until IS NOT NULL AND u.locked_until > NOW(3), "                           \
    ISO("u.locked_until") ", u.failed_logins "

static void render_customer(buf_t *b, const db_res_t *r)
{
    buf_json_kv_int(b, "id", db_int(r, 0));
    buf_puts(b, ",");
    buf_json_kv_str(b, "email", db_str(r, 1));
    buf_puts(b, ",");
    buf_json_kv_str(b, "name", db_str(r, 2));
    buf_puts(b, ",");
    buf_json_kv_str(b, "created_at", db_str(r, 3));
    buf_puts(b, ",");
    buf_json_kv_int(b, "orders", db_int(r, 4));
    buf_puts(b, ",");
    buf_json_kv_int(b, "paid_orders", db_int(r, 5));
    buf_puts(b, ",");
    buf_json_kv_int(b, "spent_paise", db_int(r, 6));
    buf_puts(b, ",\"last_order_at\":");
    if (db_null(r, 7))
        buf_puts(b, "null");
    else
        buf_json_str(b, db_str(r, 7));
    buf_puts(b, ",");
    buf_json_kv_bool(b, "locked", db_int(r, 8) != 0);
    buf_puts(b, ",\"locked_until\":");
    if (db_int(r, 8) != 0 && !db_null(r, 9))
        buf_json_str(b, db_str(r, 9));
    else
        buf_puts(b, "null");
    buf_puts(b, ",");
    buf_json_kv_int(b, "failed_logins", db_int(r, 10));
}

/* GET /api/admin/customers?q=&page=&per_page= : newest first. */
void h_admin_customers(ctx_t *c)
{
    const char *qs = c->req->query;
    char term[SEARCH_MAX + 1] = "";
    if (of_query_get(qs, "q", term, sizeof term) != 0)
        term[0] = '\0';
    int64_t page = of_query_get_int(qs, "page", 1, 1, 100000);
    int64_t per_page = of_query_get_int(qs, "per_page", 25, 1, 100);

    char pattern[2 * SEARCH_MAX + 4];
    if (like_pattern(term, pattern, sizeof pattern) != 0) {
        resp_error(c, 400, "bad_query", "search term too long");
        return;
    }

    int64_t total = 0;
    if (db_query_int(c->db, &total,
                     "SELECT COUNT(*) FROM users u WHERE u.role = 'customer' "
                     "AND (u.email LIKE ? OR u.name LIKE ?)",
                     "ss", pattern, pattern) < 0) {
        resp_db_error(c);
        return;
    }

    db_res_t r;
    if (db_query(c->db, &r,
                 "SELECT " CUSTOMER_COLS "FROM users u WHERE u.role = 'customer' "
                 "AND (u.email LIKE ? OR u.name LIKE ?) ORDER BY u.id DESC LIMIT ? OFFSET ?",
                 "ssii", pattern, pattern, per_page, (page - 1) * per_page) != 0) {
        resp_db_error(c);
        return;
    }
    buf_t *b = &c->resp->body;
    buf_puts(b, "{\"customers\":[");
    for (int n = 0; db_fetch(&r) == 1; n++) {
        buf_puts(b, n ? ",{" : "{");
        render_customer(b, &r);
        buf_puts(b, "}");
    }
    db_res_free(&r);
    buf_puts(b, "],");
    buf_json_kv_int(b, "page", page);
    buf_puts(b, ",");
    buf_json_kv_int(b, "per_page", per_page);
    buf_puts(b, ",");
    buf_json_kv_int(b, "total", total);
    buf_puts(b, "}");
}

/* GET /api/admin/customers/{id}: the customer and their latest orders. */
void h_admin_customer_get(ctx_t *c)
{
    db_res_t r;
    if (db_query(c->db, &r,
                 "SELECT " CUSTOMER_COLS "FROM users u WHERE u.id = ? AND u.role = 'customer'",
                 "i", c->id) != 0) {
        resp_db_error(c);
        return;
    }
    if (db_fetch(&r) != 1) {
        db_res_free(&r);
        resp_error(c, 404, "not_found", "customer not found");
        return;
    }
    buf_t *b = &c->resp->body;
    buf_puts(b, "{\"customer\":{");
    render_customer(b, &r);
    buf_puts(b, "},");
    db_res_free(&r);

    if (db_query(c->db, &r,
                 "SELECT o.id, o.status, o.total_paise, " ISO("o.created_at") ", "
                 "  (SELECT COALESCE(SUM(qty), 0) FROM order_items WHERE order_id = o.id) "
                 "FROM orders o WHERE o.user_id = ? ORDER BY o.id DESC LIMIT ?",
                 "ii", c->id, (int64_t)DETAIL_ORDERS) != 0) {
        buf_reset(b);
        resp_db_error(c);
        return;
    }
    buf_puts(b, "\"orders\":[");
    for (int n = 0; db_fetch(&r) == 1; n++) {
        buf_puts(b, n ? ",{" : "{");
        buf_json_kv_int(b, "id", db_int(&r, 0));
        buf_puts(b, ",");
        buf_json_kv_str(b, "status", db_str(&r, 1));
        buf_puts(b, ",");
        buf_json_kv_int(b, "total_paise", db_int(&r, 2));
        buf_puts(b, ",");
        buf_json_kv_str(b, "created_at", db_str(&r, 3));
        buf_puts(b, ",");
        buf_json_kv_int(b, "units", db_int(&r, 4));
        buf_puts(b, "}");
    }
    db_res_free(&r);
    buf_puts(b, "]}");
}

/* POST /api/admin/customers/{id}/unlock: end a lockout after failed logins. */
void h_admin_customer_unlock(ctx_t *c)
{
    int64_t exists = 0;
    int rc = db_query_int(c->db, &exists, "SELECT 1 FROM users WHERE id = ? AND role = 'customer'",
                          "i", c->id);
    if (rc < 0) {
        resp_db_error(c);
        return;
    }
    if (rc == 0) {
        resp_error(c, 404, "not_found", "customer not found");
        return;
    }
    if (db_exec(c->db, "UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?", "i",
                c->id) < 0) {
        resp_db_error(c);
        return;
    }
    char target[48];
    snprintf(target, sizeof target, "user:%lld", (long long)c->id);
    audit(c, "customer_unlock", target, "lockout cleared");
    h_admin_customer_get(c);
}
