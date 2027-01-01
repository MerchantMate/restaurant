// Checks the server's rules. Run it only against a server on this computer: node tests/api.mjs http://127.0.0.1:8787 123456
import assert from "node:assert/strict";
const [base, pin] = process.argv.slice(2);
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(base)) throw new Error("This test makes many orders. Use a local server.");
let cookie = "";
const call = async (path, body, headers = {}) => {
  const r = await fetch(base + "/api/" + path, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", Cookie: cookie, ...headers }, body: body && JSON.stringify(body) });
  return { code: r.status, headers: r.headers, ...(await r.json()) };
};
let n = 0;
const order = (lines, more) => ({ branchId: "second", name: "Test", phone: `90000000${String(n++).padStart(2, "0")}`, key: crypto.randomUUID(), lines, ...more });

const many = await Promise.all(Array.from({ length: 8 }, () => call("orders", order([{ id: "chicken-biryani", qty: 1 }]))));
const won = many.filter((r) => r.code === 200);
assert.equal(won.length, 3); assert.ok(many.every((r) => [200, 409].includes(r.code)));
assert.deepEqual(won.map((o) => o.token).sort(), ["B-01", "B-02", "B-03"]);
console.log("ok: 8 at once for the last 3 portions, 3 served, tokens differ");

const same = order([{ id: "idli", qty: 2 }]);
const [a, b] = await Promise.all([call("orders", same), call("orders", same)]);
assert.equal(a.id, b.id); assert.equal(a.total, 100); assert.ok(!("phone" in a) && !("name" in a));
assert.ok(!("phone" in await call("orders/" + a.id)));
console.log("ok: a repeated press is one order; customer replies hold no name or number");

for (const bad of [{ name: "" }, { phone: "123" }, { phone: 9000000000 }, { branchId: "x" }, { lines: [] }, { lines: [{ id: "idli", qty: -1 }] }, { lines: [{ id: "idli", qty: 1.5 }] }, { lines: [{ id: "idli", qty: 1 }, { id: "idli", qty: 1 }] }, { lines: [null] }, { key: "x" }])
  assert.equal((await call("orders", order([{ id: "idli", qty: 1 }], bad))).code, 400, JSON.stringify(bad));
console.log("ok: bad orders refused");

for (const [p, body] of [["owner/board"], ["owner/status", { id: a.id, status: "accepted" }], ["owner/stock", { branchId: "main", dishId: "idli", left: 0 }]]) assert.equal((await call(p, body)).code, 401);
assert.equal((await call("owner/login", { pin: "wrong" })).code, 403);
const signed = await call("owner/login", { pin });
assert.equal(signed.code, 200); cookie = signed.headers.get("set-cookie").split(";")[0];
console.log("ok: owner calls need the PIN");

const st = async () => (await call("stock?branch=second")).stock["chicken-biryani"];
assert.equal(await st(), 0);
assert.equal((await call("owner/status", { id: won[0].id, status: "ready" })).code, 409);
assert.equal((await call("owner/status", { id: won[0].id, status: "declined" })).code, 200); assert.equal(await st(), 1);
await call("owner/status", { id: won[0].id, status: "declined" }); assert.equal(await st(), 1);
for (const s of ["accepted", "ready", "collected"]) assert.equal((await call("owner/status", { id: a.id, status: s })).code, 200);
assert.equal((await call("orders/" + a.id)).status, "collected");
assert.equal((await call("owner/stock", { branchId: "second", dishId: "idli", left: -1 })).code, 400);
console.log("ok: steps in order only; declined food returns once");

const shown = async () => (await call("stock?branch=main")).details, first = await shown();
const mineNow = { name: "Test & Co", branches: first.branches.map((b) => ({ ...b, address: "1 New Road" })) };
assert.equal((await call("owner/details", { ...mineNow, name: " " })).code, 400); assert.equal((await call("owner/details", { name: "Only a name" })).code, 400);
assert.equal((await call("owner/details", mineNow)).code, 200); assert.deepEqual(await shown(), mineNow);
await call("owner/details", { reset: true }); assert.deepEqual(await shown(), first);
const keepCookie = cookie; cookie = ""; assert.equal((await call("owner/details", mineNow)).code, 401); cookie = keepCookie;
console.log("ok: only the owner can change the name and addresses, and can change them back");

const menuNow = async () => (await call("stock?branch=main")).menu, start = await menuNow();
const add = { group: "New section", dish: { name: "Punugulu <b>", about: "", price: 75, veg: true, picture: "vada", leaf: true }, left: { main: 2 } };
const made = await call("owner/dish", add); assert.equal(made.code, 200);
let g = (await menuNow()).at(-1); assert.equal(g.group, "New section"); assert.equal(g.items[0].price, 75); assert.equal((await call("stock?branch=main")).stock[made.id], 2);
await call("owner/dish", { group: "tiffin", dish: { ...add.dish, id: made.id, price: 80 } });
g = await menuNow(); assert.equal(g.length, start.length); assert.equal(g[0].items.at(-1).price, 80);
const one = (total) => order([{ id: made.id, qty: 1 }], { branchId: "main", total });
assert.equal((await call("orders", one(75))).code, 409); assert.equal((await call("orders", one(80))).code, 200);
for (const bad of [{ price: 0 }, { price: 1.5 }, { price: "9" }, { name: "" }, { picture: "constructor" }, { picture: "<svg>" }, { veg: 1 }]) assert.equal((await call("owner/dish", { ...add, dish: { ...add.dish, ...bad } })).code, 400, JSON.stringify(bad));
assert.equal((await call("owner/dish", { ...add, dish: { ...add.dish, id: "gone" } })).code, 404); assert.equal((await call("owner/dish", { ...add, left: { main: -1 } })).code, 400);
await call("owner/dish/remove", { id: made.id }); assert.deepEqual(await menuNow(), start); assert.equal((await call("orders", one(80))).code, 409);
await call("owner/menu", { from: "empty" }); assert.deepEqual(await menuNow(), []); await call("owner/menu", { from: "sample" }); assert.deepEqual(await menuNow(), start);
console.log("ok: dishes added, changed, moved, removed; a changed price is shown before ordering");
const app = await call("owner/login", { pin, app: true }, { Cookie: "" }); assert.ok(app.session && !app.headers.get("set-cookie"));
assert.equal((await call("owner/board", null, { Cookie: "", Authorization: "Bearer " + app.session })).code, 200);
assert.equal((await call("owner/board", null, { Cookie: "", Authorization: "Bearer x" })).code, 401);
for (const p of ["dish", "dish/remove", "menu"]) assert.equal((await call("owner/" + p, {}, { Cookie: "" })).code, 401);
console.log("ok: the Android app signs in with a header");

const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10), sales = (q = "") => call(`owner/sales?from=${today}&to=${today}${q}`);
const sold = await sales(); assert.equal(sold.total, 100); assert.equal(sold.count, 1); assert.equal(sold.declined, 1);
assert.deepEqual(sold.dishes, [{ name: "Idli, 3 pieces", qty: 2, total: 100 }]); assert.deepEqual(sold.days, [{ day: today, total: 100, count: 1 }]);
assert.equal((await sales("&branch=main")).total, 0); assert.ok(!/phone|"name":"Test"/.test(JSON.stringify(sold)));
const had = await st(); assert.equal((await call("owner/status", { id: won[1].id, status: "cancelled" })).code, 409); // not accepted yet: decline instead
for (const s of ["accepted", "cancelled"]) assert.equal((await call("owner/status", { id: won[1].id, status: s })).code, 200);
assert.equal(await st(), had + 1); assert.equal((await call("orders/" + won[1].id)).status, "cancelled"); assert.equal((await call("owner/status", { id: won[1].id, status: "ready" })).code, 409);
for (const s of ["accepted", "ready", "cancelled"]) await call("owner/status", { id: won[2].id, status: s });
assert.equal(await st(), had + 1); // already cooked, so it doesn't go back on sale
const after = await sales(); assert.equal(after.total, 100); assert.equal(after.cancelled, 2);
for (const q of ["from=x&to=y", `from=${today}&to=2020-01-01`, `from=2020-01-01&to=${today}`]) assert.equal((await call("owner/sales?" + q)).code, 400);
assert.equal((await call(`owner/sales?from=${today}&to=${today}`, null, { Cookie: "" })).code, 401);
console.log("ok: cancelling; sales count only collected orders and hold no names or numbers");

const stop = (id) => call(`orders/${id}/cancel`, {}, { Cookie: "" }), before = await st();
const mine = await call("orders", order([{ id: "chicken-biryani", qty: 1 }])); assert.equal(await st(), before - 1);
const gone = await stop(mine.id); assert.equal(gone.status, "cancelled"); assert.ok(gone.byCustomer); assert.equal(await st(), before);
assert.equal((await stop(mine.id)).code, 200); assert.equal(await st(), before); // twice is harmless
assert.match((await call("owner/status", { id: mine.id, status: "accepted" })).error, /customer has just cancelled/);
const late = await call("orders", order([{ id: "idli", qty: 1 }])); await call("owner/status", { id: late.id, status: "accepted" });
assert.equal((await stop(late.id)).code, 409); assert.equal((await call("orders/" + late.id)).status, "accepted"); assert.equal((await stop(crypto.randomUUID())).code, 404);
const race = await call("orders", order([{ id: "idli", qty: 1 }])), both = await Promise.all([stop(race.id), call("owner/status", { id: race.id, status: "accepted" })]);
assert.equal(both.filter((r) => r.code === 200).length, 1);
console.log("ok: a customer can cancel only until the restaurant accepts, even at the same moment");

const gh = await call("stock?branch=main", null, { Origin: "https://merchantmate.github.io" }), other = await call("stock?branch=main", null, { Origin: "https://example.com" }), own = await call("owner/board", null, { Origin: "https://merchantmate.github.io" });
assert.ok(gh.headers.get("access-control-allow-origin")); assert.equal(other.headers.get("access-control-allow-origin"), null); assert.equal(own.headers.get("access-control-allow-origin"), null);
await call("owner/logout", {}); assert.equal((await call("owner/board")).code, 401);
cookie = ""; for (let i = 0; i < 5; i++) await call("owner/login", { pin: "no" });
assert.equal((await call("owner/login", { pin })).code, 429);
for (const f of ["server/kitchen.js", "wrangler.jsonc", "TODO.md", ".git/config", "tests/api.mjs", ".assetsignore"]) assert.equal((await fetch(`${base}/${f}`)).status, 404, f);
console.log("ok: sign-out, wrong-PIN lock, private files not published\nALL OK");
