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

const gh = await call("stock?branch=main", null, { Origin: "https://merchantmate.github.io" }), other = await call("stock?branch=main", null, { Origin: "https://example.com" }), own = await call("owner/board", null, { Origin: "https://merchantmate.github.io" });
assert.ok(gh.headers.get("access-control-allow-origin")); assert.equal(other.headers.get("access-control-allow-origin"), null); assert.equal(own.headers.get("access-control-allow-origin"), null);
await call("owner/logout", {}); assert.equal((await call("owner/board")).code, 401);
cookie = ""; for (let i = 0; i < 5; i++) await call("owner/login", { pin: "no" });
assert.equal((await call("owner/login", { pin })).code, 429);
for (const f of ["server/kitchen.js", "wrangler.jsonc", "TODO.md", ".git/config", "tests/api.mjs", ".assetsignore"]) assert.equal((await fetch(`${base}/${f}`)).status, 404, f);
console.log("ok: sign-out, wrong-PIN lock, private files not published\nALL OK");
