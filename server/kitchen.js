/*
 * The restaurant's orders, stock and tokens, with their own small database (a Cloudflare Durable Object).
 * There is exactly one of these and it does one thing at a time. That is what stops two customers getting
 * the same token or both buying the last vada.
 */
import { DurableObject } from "cloudflare:workers";
import RESTAURANT from "../restaurant.js";

const MINUTE = 60000, DAY = 1440 * MINUTE;
const KEEP_DAYS = 6; // checked once a day, so names and numbers are always gone within 7 days, as the website promises
const SALES_DAYS = 400; // what was sold is kept longer, without names or numbers
const MOST = 20;     // of one dish in one order
const NEXT = { placed: ["accepted", "declined"], accepted: ["ready", "cancelled"], ready: ["collected", "cancelled"] };

/** The drawings a dish can have (see art.js), each with the colour a new dish gets. */
const PICTURES = { dosa: "#d98a2b", idli: "#ffffff", vada: "#b8661f", rice: "#e9a53a", bowl: "#c8501f", bread: "#e8bd78", fry: "#c23a1e", glass: "#a9683a", sweet: "#7e3514" };
const MOST_DISHES = 200;
/** Text a person typed: no line breaks or control characters, and not too long. null when it won't do. */
function clean(v, most) { const t = typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim() : ""; return t && t.length <= most ? t : null; }
const portions = (n) => n === null || (Number.isInteger(n) && n >= 0 && n <= 999);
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
      CREATE INDEX IF NOT EXISTS orders_day ON orders (day);
      CREATE TABLE IF NOT EXISTS counters (day TEXT, branch TEXT, n INTEGER, PRIMARY KEY (day, branch));
      CREATE TABLE IF NOT EXISTS stock (day TEXT, branch TEXT, dish TEXT, left INTEGER, PRIMARY KEY (day, branch, dish));
      CREATE TABLE IF NOT EXISTS details (id INTEGER PRIMARY KEY CHECK (id = 1), text TEXT);
      CREATE TABLE IF NOT EXISTS menu (id INTEGER PRIMARY KEY CHECK (id = 1), text TEXT);
      CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, until INTEGER);
      CREATE TABLE IF NOT EXISTS tries (kind TEXT, who TEXT, at INTEGER);`);
    // Added after the first version, so older databases get the column here.
    if (!this.rows("SELECT 1 FROM pragma_table_info('orders') WHERE name = 'by_customer'").length) this.sql.exec("ALTER TABLE orders ADD COLUMN by_customer INTEGER NOT NULL DEFAULT 0");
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

  /** The menu as the owner has changed it, or the one in restaurant.js. */
  menu() {
    const row = this.rows("SELECT text FROM menu")[0];
    return row ? JSON.parse(row.text) : structuredClone(RESTAURANT.menu);
  }
  dishes() { return this.menu().flatMap((g) => g.items); }
  saveMenu(menu) { this.sql.exec("INSERT OR REPLACE INTO menu VALUES (1, ?)", JSON.stringify(menu.filter((g) => g.items.length))); }

  /** Adds a dish, or changes one when dish.id is given. left: { branchId: portions or null } for the branches to set. */
  setDish({ dish, group, left = {} }) {
    const name = clean(dish?.name, 60), section = clean(group, 40), about = clean(dish?.about, 120) ?? "";
    if (!name) return fail("Please give the dish a name.");
    if (!section) return fail("Please choose a section.");
    if (!Number.isInteger(dish.price) || dish.price < 1 || dish.price > 99999) return fail("Please enter the price in whole rupees.");
    if (!Object.hasOwn(PICTURES, dish.picture) || typeof dish.veg !== "boolean") return fail("That dish couldn't be read.");
    if (!left || typeof left !== "object" || Object.entries(left).some(([b, n]) => !branchOf(b) || !portions(n))) return fail("Portions must be a number from 0 to 999.");
    const menu = this.menu();
    const from = dish.id ? menu.find((g) => g.items.some((d) => d.id === dish.id)) : null;
    if (dish.id && !from) return fail("That dish is no longer on the menu.", 404);
    if (!from && this.dishes().length >= MOST_DISHES) return fail(`The menu can hold ${MOST_DISHES} dishes.`);
    const at = from ? from.items.findIndex((d) => d.id === dish.id) : -1, old = from?.items[at];
    const saved = { ...old, id: old?.id ?? crypto.randomUUID(), name, about, price: dish.price, veg: dish.veg, leaf: dish.leaf === true,
      art: old?.art[0] === dish.picture ? old.art : [dish.picture, PICTURES[dish.picture]] };
    let to = menu.find((g) => g.group.toLowerCase() === section.toLowerCase());
    if (!to) menu.push(to = { group: section, items: [] });
    if (from === to) from.items[at] = saved;
    else { from?.items.splice(at, 1); to.items.push(saved); }
    this.ctx.storage.transactionSync(() => {
      this.saveMenu(menu);
      for (const [b, n] of Object.entries(left)) this.putLeft(b, saved.id, n);
    });
    this.changed();
    return { ok: true, id: saved.id };
  }
  removeDish(id) {
    const menu = this.menu();
    for (const g of menu) g.items = g.items.filter((d) => d.id !== id);
    this.saveMenu(menu);
    this.changed();
    return { ok: true };
  }
  /** "empty" to type in a new restaurant's own dishes, "sample" for the menu in restaurant.js. */
  startMenu(from) {
    if (from === "empty") this.saveMenu([]);
    else if (from === "sample") this.sql.exec("DELETE FROM menu");
    else return fail("That request couldn't be read.");
    this.changed();
    return { ok: true };
  }

  /** Portions left: what today's table says, otherwise the number in restaurant.js. null means it doesn't run out. */
  left(branchId, dish) {
    const row = this.rows("SELECT left FROM stock WHERE day = ? AND branch = ? AND dish = ?", today(), branchId, dish.id)[0];
    return row ? row.left : dish.stock?.[branchId] ?? null;
  }
  putLeft(branchId, dishId, left) { this.sql.exec("INSERT OR REPLACE INTO stock VALUES (?, ?, ?, ?)", today(), branchId, dishId, left); }
  stockOf(branchId) {
    const out = {};
    for (const d of this.dishes()) { const n = this.left(branchId, d); if (n !== null) out[d.id] = n; }
    return out;
  }
  /** What the website shows: this branch's stock, the menu, and the restaurant's name and addresses. */
  stock(branchId) { return branchOf(branchId) ? { stock: this.stockOf(branchId), details: this.details(), menu: this.menu() } : fail("Unknown branch."); }

  /** The name and addresses the owner typed in, or the ones in restaurant.js. */
  details() {
    const row = this.rows("SELECT text FROM details")[0];
    return row ? JSON.parse(row.text) : { name: RESTAURANT.name, branches: RESTAURANT.branches.map(({ id, name, address, hours }) => ({ id, name, address, hours })) };
  }
  setDetails(wanted) {
    if (wanted.reset === true) this.sql.exec("DELETE FROM details");
    else {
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
  forCustomer(o) { return { id: o.id, token: o.token, branchId: o.branch, lines: JSON.parse(o.lines), total: o.total, status: o.status, byCustomer: !!o.by_customer, day: o.day, at: o.at }; }
  orderFor(id) {
    const o = this.rows("SELECT * FROM orders WHERE id = ?", id)[0];
    return o ? this.forCustomer(o) : fail("Order not found.", 404);
  }

  async place(order, visitor) {
    const branch = branchOf(order.branchId);
    const name = typeof order.name === "string" ? order.name.replace(/[\u0000-\u001f\u007f]/g, " ").trim() : "";
    const { phone, lines, key } = order;
    const dishes = this.dishes(), dishOf = (id) => dishes.find((d) => d.id === id);
    if (!branch) return fail("Unknown branch.");
    if (!name || name.length > 40) return fail("Please enter your name.");
    if (typeof phone !== "string" || !/^[6-9]\d{9}$/.test(phone)) return fail("Please enter a 10-digit mobile number.");
    if (typeof key !== "string" || !/^[\w-]{20,40}$/.test(key)) return fail("That order couldn't be read.");
    if (!Array.isArray(lines) || !lines.length || lines.length > MOST_DISHES || new Set(lines.map((l) => l?.id)).size !== lines.length
      || lines.some((l) => !l || !Number.isInteger(l.qty) || l.qty < 1 || l.qty > MOST)) return fail("That order couldn't be read.");

    // The same press arriving twice (a slow connection, tried again) is one order.
    const before = this.rows("SELECT * FROM orders WHERE key = ?", key)[0];
    if (before) return this.forCustomer(before);
    if (this.tooMany("order", visitor, 30, 10)) return fail("Too many orders from this connection. Please wait a few minutes.", 429);
    if (this.rows("SELECT COUNT(*) n FROM orders WHERE phone = ? AND day = ? AND status = 'placed'", phone, today())[0].n >= 3) return fail("This number already has 3 orders waiting to be accepted.", 429);

    if (lines.some((l) => !dishOf(l.id))) return fail("The menu has just changed. Please check your order.", 409);
    // The customer agreed to the total they saw. If a price changed meanwhile, show them the new one first.
    if (order.total !== undefined && order.total !== lines.reduce((a, l) => a + l.qty * dishOf(l.id).price, 0)) return fail("A price has just changed. Please check the new total.", 409);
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
      return this.rows("INSERT INTO orders (id, key, day, branch, token, name, phone, lines, total, status, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'placed', ?) RETURNING *", crypto.randomUUID(), key, day, branch.id,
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
      menu: this.menu(),
      stock: Object.fromEntries(RESTAURANT.branches.map((b) => [b.id, this.stockOf(b.id)])),
    };
  }
  setStatus(id, status) {
    const o = this.rows("SELECT * FROM orders WHERE id = ?", String(id))[0];
    if (!o) return fail("Order not found.", 404);
    if (o.status === status) return { ok: true };
    if (!NEXT[o.status]?.includes(status)) return fail(o.by_customer ? "The customer has just cancelled this order." : "This order has already moved on.", 409);
    this.move(o, status);
    return { ok: true };
  }
  /** The customer may cancel until the restaurant accepts. Only their own page knows the order's long id. */
  cancelByCustomer(id) {
    const o = this.rows("SELECT * FROM orders WHERE id = ?", id)[0];
    if (!o) return fail("Order not found.", 404);
    if (o.status === "placed") this.move(o, "cancelled", 1);
    else if (o.status !== "cancelled") return fail("The restaurant has already accepted this order. Please ask at the counter.", 409);
    return this.orderFor(id);
  }
  move(o, status, byCustomer = 0) {
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("UPDATE orders SET status = ?, by_customer = ? WHERE id = ?", status, byCustomer, o.id);
      // Food that was never made goes back on sale, unless it was set aside on an earlier day.
      if ((status === "declined" || (status === "cancelled" && o.status !== "ready")) && o.day === today()) for (const l of JSON.parse(o.lines)) {
        const d = this.dishes().find((x) => x.id === l.id), left = d ? this.left(o.branch, d) : null;
        if (left !== null) this.putLeft(o.branch, l.id, left + l.qty);
      }
    });
    this.changed();
  }
  setStock(branchId, dishId, left) {
    if (!branchOf(branchId) || !this.dishes().some((d) => d.id === dishId)) return fail("Unknown dish or branch.");
    if (!portions(left)) return fail("Portions must be a number from 0 to 999.");
    this.putLeft(branchId, dishId, left);
    this.changed();
    return { ok: true };
  }

  /** Sales between two days, both included. Only collected orders count: that is when the customer pays. */
  sales(from, to, branchId) {
    const date = (t) => /^\d{4}-\d\d-\d\d$/.test(t ?? "") ? Date.parse(t) : NaN, a = date(from), b = date(to);
    if (!(a <= b) || b - a > 92 * DAY) return fail("Please choose up to 3 months.");
    if (branchId && !branchOf(branchId)) return fail("Unknown branch.");
    const all = this.rows("SELECT day, branch, token, lines, total, status, at FROM orders WHERE day BETWEEN ? AND ? AND (? = '' OR branch = ?) ORDER BY at DESC", from, to, branchId ?? "", branchId ?? "")
      .map((o) => ({ day: o.day, branchId: o.branch, token: o.token, lines: JSON.parse(o.lines), total: o.total, status: o.status, at: o.at }));
    const sold = all.filter((o) => o.status === "collected"), open = all.filter((o) => ["placed", "accepted", "ready"].includes(o.status));
    const sum = (list) => ({ total: list.reduce((n, o) => n + o.total, 0), count: list.length });
    const days = [];
    for (let t = a; t <= b; t += DAY) { const day = new Date(t).toISOString().slice(0, 10); days.push({ day, ...sum(sold.filter((o) => o.day === day)) }); }
    const dishes = new Map();
    for (const l of sold.flatMap((o) => o.lines)) {
      const d = dishes.get(l.id) ?? { name: l.name, qty: 0, total: 0 };
      d.qty += l.qty; d.total += l.qty * l.price; dishes.set(l.id, d);
    }
    return {
      ...sum(sold), open: sum(open), cancelled: all.filter((o) => o.status === "cancelled").length, declined: all.filter((o) => o.status === "declined").length, days,
      branches: RESTAURANT.branches.filter((x) => !branchId || x.id === branchId).map((x) => ({ id: x.id, ...sum(sold.filter((o) => o.branchId === x.id)) })),
      dishes: [...dishes.values()].sort((x, y) => y.total - x.total), orders: all.slice(0, 300), more: Math.max(0, all.length - 300),
    };
  }

  /** Once a day: erase customers' names and numbers from older orders. What was sold stays, for the sales page. */
  async alarm() {
    const before = Date.now() - KEEP_DAYS * DAY, day = new Date(before + 330 * MINUTE).toISOString().slice(0, 10);
    this.sql.exec("UPDATE orders SET name = '', phone = '' WHERE at < ? AND phone <> ''", before);
    this.sql.exec("DELETE FROM orders WHERE at < ?", Date.now() - SALES_DAYS * DAY);
    this.sql.exec("DELETE FROM tries WHERE at < ?", Date.now() - 60 * MINUTE);
    this.sql.exec("DELETE FROM stock WHERE day < ?", day);
    this.sql.exec("DELETE FROM counters WHERE day < ?", day);
    if (this.rows("SELECT COUNT(*) n FROM orders")[0].n) await this.ctx.storage.setAlarm(Date.now() + DAY);
  }
}
