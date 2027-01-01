/*
 * The restaurant's orders, stock and tokens, with their own small database (a Cloudflare Durable Object).
 * There is exactly one of these and it does one thing at a time. That is what stops two customers getting
 * the same token or both buying the last vada.
 */
import { DurableObject } from "cloudflare:workers";
import RESTAURANT from "../restaurant.js";

const MINUTE = 60000, DAY = 1440 * MINUTE;
const KEEP_DAYS = 6; // checked once a day, so names and numbers are always gone within 7 days, as the website promises
const MOST = 20;     // of one dish in one order
const NEXT = { placed: ["accepted", "declined"], accepted: ["ready"], ready: ["collected"] };

const dishes = RESTAURANT.menu.flatMap((g) => g.items);
const dishOf = (id) => dishes.find((d) => d.id === id);
const branchOf = (id) => RESTAURANT.branches.find((b) => b.id === id);
/** The date in India: tokens and stock start again each day. */
const today = () => new Date(Date.now() + 330 * MINUTE).toISOString().slice(0, 10);
const fail = (error, status = 400) => ({ error, status });

async function digest(text) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export class Kitchen extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, key TEXT UNIQUE, day TEXT, branch TEXT, token TEXT, name TEXT, phone TEXT,
        lines TEXT, total INTEGER, status TEXT, at INTEGER, UNIQUE (day, token));
      CREATE TABLE IF NOT EXISTS counters (day TEXT, branch TEXT, n INTEGER, PRIMARY KEY (day, branch));
      CREATE TABLE IF NOT EXISTS stock (day TEXT, branch TEXT, dish TEXT, left INTEGER, PRIMARY KEY (day, branch, dish));
      CREATE TABLE IF NOT EXISTS details (id INTEGER PRIMARY KEY CHECK (id = 1), text TEXT);
      CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, until INTEGER);
      CREATE TABLE IF NOT EXISTS tries (kind TEXT, who TEXT, at INTEGER);`);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }
  rows(query, ...values) { return this.sql.exec(query, ...values).toArray(); }

  // Live updates: everyone is told only "changed", and asks again for what they are allowed to see.
  async fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }
  webSocketMessage() {}
  webSocketClose(ws) { try { ws.close(); } catch { /* already closed */ } }
  changed() { for (const ws of this.ctx.getWebSockets()) try { ws.send("changed"); } catch { /* it has gone */ } }

  /** True when this visitor has done this too often. Kept in the database so that a restart doesn't forget. */
  tooMany(kind, who, most, minutes) {
    this.sql.exec("DELETE FROM tries WHERE at < ?", Date.now() - 60 * MINUTE);
    return this.rows("SELECT COUNT(*) n FROM tries WHERE kind = ? AND (? = '' OR who = ?) AND at > ?", kind, who, who, Date.now() - minutes * MINUTE)[0].n >= most;
  }
  note(kind, who) { this.sql.exec("INSERT INTO tries VALUES (?, ?, ?)", kind, who, Date.now()); }

  /** Portions left: what today's table says, otherwise the number in restaurant.js. null means it doesn't run out. */
  left(branchId, dish) {
    const row = this.rows("SELECT left FROM stock WHERE day = ? AND branch = ? AND dish = ?", today(), branchId, dish.id)[0];
    return row ? row.left : dish.stock?.[branchId] ?? null;
  }
  putLeft(branchId, dishId, left) { this.sql.exec("INSERT OR REPLACE INTO stock VALUES (?, ?, ?, ?)", today(), branchId, dishId, left); }
  stockOf(branchId) {
    const out = {};
    for (const d of dishes) { const n = this.left(branchId, d); if (n !== null) out[d.id] = n; }
    return out;
  }
  /** What the website shows: this branch's stock, and the restaurant's name and addresses. */
  stock(branchId) { return branchOf(branchId) ? { stock: this.stockOf(branchId), details: this.details() } : fail("Unknown branch."); }

  /** The name and addresses the owner typed in, or the ones in restaurant.js. */
  details() {
    const row = this.rows("SELECT text FROM details")[0];
    return row ? JSON.parse(row.text) : { name: RESTAURANT.name, branches: RESTAURANT.branches.map(({ id, name, address, hours }) => ({ id, name, address, hours })) };
  }
  setDetails(wanted) {
    if (wanted.reset === true) this.sql.exec("DELETE FROM details");
    else {
      const clean = (v, most) => { const t = typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim() : ""; return t && t.length <= most ? t : null; };
      const name = clean(wanted.name, 40);
      const branches = RESTAURANT.branches.map((b) => {
        const w = Array.isArray(wanted.branches) ? wanted.branches.find((x) => x?.id === b.id) : null;
        return { id: b.id, name: clean(w?.name, 30), address: clean(w?.address, 120), hours: clean(w?.hours, 60) };
      });
      if (!name || branches.some((b) => !b.name || !b.address || !b.hours)) return fail("Please fill in every box.");
      this.sql.exec("INSERT OR REPLACE INTO details VALUES (1, ?)", JSON.stringify({ name, branches }));
    }
    this.changed();
    return { ok: true };
  }

  /** What the customer may see again later: no name or number, in case a link is passed round. */
  forCustomer(o) { return { id: o.id, token: o.token, branchId: o.branch, lines: JSON.parse(o.lines), total: o.total, status: o.status, day: o.day, at: o.at }; }
  orderFor(id) {
    const o = this.rows("SELECT * FROM orders WHERE id = ?", id)[0];
    return o ? this.forCustomer(o) : fail("Order not found.", 404);
  }

  async place(order, visitor) {
    const branch = branchOf(order.branchId);
    const name = typeof order.name === "string" ? order.name.replace(/[\u0000-\u001f\u007f]/g, " ").trim() : "";
    const { phone, lines, key } = order;
    if (!branch) return fail("Unknown branch.");
    if (!name || name.length > 40) return fail("Please enter your name.");
    if (typeof phone !== "string" || !/^[6-9]\d{9}$/.test(phone)) return fail("Please enter a 10-digit mobile number.");
    if (typeof key !== "string" || !/^[\w-]{20,40}$/.test(key)) return fail("That order couldn't be read.");
    if (!Array.isArray(lines) || !lines.length || lines.length > dishes.length || new Set(lines.map((l) => l?.id)).size !== lines.length
      || lines.some((l) => !dishOf(l?.id) || !Number.isInteger(l.qty) || l.qty < 1 || l.qty > MOST)) return fail("That order couldn't be read.");

    // The same press arriving twice (a slow connection, tried again) is one order.
    const before = this.rows("SELECT * FROM orders WHERE key = ?", key)[0];
    if (before) return this.forCustomer(before);
    if (this.tooMany("order", visitor, 30, 10)) return fail("Too many orders from this connection. Please wait a few minutes.", 429);
    if (this.rows("SELECT COUNT(*) n FROM orders WHERE phone = ? AND day = ? AND status = 'placed'", phone, today())[0].n >= 3) return fail("This number already has 3 orders waiting to be accepted.", 429);

    for (const l of lines) {
      const d = dishOf(l.id), left = this.left(branch.id, d);
      if (left !== null && l.qty > left) return fail(left ? `Only ${left} left: ${d.name}. Please lower the number.` : `${d.name} has just sold out. Please remove it.`, 409);
    }
    const saved = this.ctx.storage.transactionSync(() => {
      const day = today();
      const n = this.rows("INSERT INTO counters VALUES (?, ?, 1) ON CONFLICT DO UPDATE SET n = n + 1 RETURNING n", day, branch.id)[0].n;
      const full = lines.map(({ id, qty }) => {
        const d = dishOf(id), left = this.left(branch.id, d);
        if (left !== null) this.putLeft(branch.id, id, left - qty);
        return { id, qty, name: d.name, price: d.price };
      });
      const total = full.reduce((a, l) => a + l.qty * l.price, 0);
      this.note("order", visitor);
      return this.rows("INSERT INTO orders VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'placed', ?) RETURNING *", crypto.randomUUID(), key, day, branch.id,
        `${branch.letter}-${String(n).padStart(2, "0")}`, name, phone, JSON.stringify(full), total, Date.now())[0];
    });
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + DAY);
    this.changed();
    return this.forCustomer(saved);
  }

  // Owner
  async login(pin, visitor) {
    if (!this.env.OWNER_PIN) return fail("No owner PIN has been set on the server.", 503);
    if (this.tooMany("pin", visitor, 5, 15) || this.tooMany("pin", "", 30, 60)) return fail("Too many wrong PINs. Please wait 15 minutes.", 429);
    this.note("pin", visitor); // counted before checking, so that many tries at once can't slip past
    if ((await digest(pin)) !== (await digest(this.env.OWNER_PIN))) return fail("That PIN isn't right.", 403);
    this.sql.exec("DELETE FROM tries WHERE kind = 'pin' AND who = ?", visitor);
    const session = crypto.randomUUID() + crypto.randomUUID();
    this.sql.exec("DELETE FROM sessions WHERE until < ?", Date.now());
    // The PIN is part of the hash: changing the PIN signs everyone out.
    this.sql.exec("INSERT INTO sessions VALUES (?, ?)", await digest(session + this.env.OWNER_PIN), Date.now() + 7 * DAY);
    return { session };
  }
  async isOwner(session) { return !!session && this.rows("SELECT 1 FROM sessions WHERE hash = ? AND until > ?", await digest(session + this.env.OWNER_PIN), Date.now()).length > 0; }
  async logout(session) { this.sql.exec("DELETE FROM sessions WHERE hash = ?", await digest(session + this.env.OWNER_PIN)); }

  board() {
    const orders = this.rows("SELECT * FROM orders WHERE day = ? OR status IN ('placed', 'accepted', 'ready') ORDER BY at", today());
    return {
      orders: orders.map((o) => ({ ...this.forCustomer(o), name: o.name, phone: o.phone })),
      details: this.details(),
      stock: Object.fromEntries(RESTAURANT.branches.map((b) => [b.id, this.stockOf(b.id)])),
    };
  }
  setStatus(id, status) {
    const o = this.rows("SELECT * FROM orders WHERE id = ?", String(id))[0];
    if (!o) return fail("Order not found.", 404);
    if (o.status === status) return { ok: true };
    if (!NEXT[o.status]?.includes(status)) return fail("This order has already moved on.", 409);
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("UPDATE orders SET status = ? WHERE id = ?", status, o.id);
      // Declined food goes back on sale, unless it was set aside on an earlier day.
      if (status === "declined" && o.day === today()) for (const l of JSON.parse(o.lines)) {
        const d = dishOf(l.id), left = d ? this.left(o.branch, d) : null;
        if (left !== null) this.putLeft(o.branch, l.id, left + l.qty);
      }
    });
    this.changed();
    return { ok: true };
  }
  setStock(branchId, dishId, left) {
    if (!branchOf(branchId) || !dishOf(dishId)) return fail("Unknown dish or branch.");
    if (left !== null && (!Number.isInteger(left) || left < 0 || left > 999)) return fail("Portions must be a number from 0 to 999.");
    this.putLeft(branchId, dishId, left);
    this.changed();
    return { ok: true };
  }

  /** Once a day: delete old orders, and with them customers' names and numbers. */
  async alarm() {
    const before = Date.now() - KEEP_DAYS * DAY, day = new Date(before + 330 * MINUTE).toISOString().slice(0, 10);
    this.sql.exec("DELETE FROM orders WHERE at < ?", before);
    this.sql.exec("DELETE FROM tries WHERE at < ?", Date.now() - 60 * MINUTE);
    this.sql.exec("DELETE FROM stock WHERE day < ?", day);
    this.sql.exec("DELETE FROM counters WHERE day < ?", day);
    if (this.rows("SELECT COUNT(*) n FROM orders")[0].n) await this.ctx.storage.setAlarm(Date.now() + DAY);
  }
}
