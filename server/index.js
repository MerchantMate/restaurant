/* The web address side: reads requests, checks who may ask, and passes the work to the kitchen (kitchen.js). */
import { Kitchen } from "./kitchen.js";
export { Kitchen };

const SITE_COPY = "https://merchantmate.github.io"; // the GitHub copy of the website may use the customer calls
const WEEK = 7 * 24 * 3600;

function reply(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}
const answer = (r, headers) => r.error ? reply({ error: r.error }, r.status ?? 400, headers) : reply(r, 200, headers);

async function bodyOf(request) {
  if (!request.headers.get("Content-Type")?.startsWith("application/json")) return null;
  const text = await request.text();
  if (text.length > 10000) return null;
  try { const v = JSON.parse(text); return v && typeof v === "object" ? v : null; } catch { return null; }
}
// The browser signs in with a cookie, the Android app with a header.
const sessionOf = (request) => /^Bearer ([\w-]+)$/.exec(request.headers.get("Authorization") ?? "")?.[1] ?? /(?:^|;\s*)owner=([\w-]+)/.exec(request.headers.get("Cookie") ?? "")?.[1] ?? "";

async function api(request, env, path, cors) {
  const kitchen = env.KITCHEN.get(env.KITCHEN.idFromName("main"), { locationHint: "apac" });
  const visitor = request.headers.get("CF-Connecting-IP") ?? "local";
  const get = request.method === "GET", post = request.method === "POST";

  // Customers
  if (path === "/api/live" && get) return request.headers.get("Upgrade") === "websocket" ? kitchen.fetch(request) : reply({ error: "Not found" }, 404);
  if (path === "/api/stock" && get) return answer(await kitchen.stock(new URL(request.url).searchParams.get("branch")), cors);
  if (path === "/api/orders" && post) {
    const body = await bodyOf(request);
    return body ? answer(await kitchen.place(body, visitor), cors) : reply({ error: "That order couldn't be read." }, 400, cors);
  }
  const mine = /^\/api\/orders\/([\w-]{36})$/.exec(path);
  if (mine && get) return answer(await kitchen.orderFor(mine[1]), cors);

  const stop = /^\/api\/orders\/([\w-]{36})\/cancel$/.exec(path);
  if (stop && post) return (await bodyOf(request)) ? answer(await kitchen.cancelByCustomer(stop[1]), cors) : reply({ error: "That request couldn't be read." }, 400, cors);

  // Owner. The cookie is SameSite=Strict and bodies must be JSON, so other websites can't act as the owner.
  if (!path.startsWith("/api/owner/")) return reply({ error: "Not found" }, 404, cors);
  const body = post ? await bodyOf(request) : null;
  if (post && !body) return reply({ error: "That request couldn't be read." }, 400);
  if (path === "/api/owner/login" && post) {
    const r = await kitchen.login(String(body.pin ?? ""), visitor);
    if (r.error) return answer(r);
    if (body.app === true) return reply({ session: r.session });
    const secure = new URL(request.url).protocol === "https:" ? " Secure;" : "";
    return reply({ ok: true }, 200, { "Set-Cookie": `owner=${r.session}; Path=/api; HttpOnly;${secure} SameSite=Strict; Max-Age=${WEEK}` });
  }
  const session = sessionOf(request);
  if (!(await kitchen.isOwner(session))) return reply({ error: "Please sign in." }, 401);
  if (path === "/api/owner/logout" && post) { await kitchen.logout(session); return reply({ ok: true }, 200, { "Set-Cookie": "owner=; Path=/api; HttpOnly; SameSite=Strict; Max-Age=0" }); }
  if (path === "/api/owner/board" && get) return answer(await kitchen.board());
  if (path === "/api/owner/sales" && get) {
    const q = new URL(request.url).searchParams;
    return answer(await kitchen.sales(q.get("from"), q.get("to"), q.get("branch")));
  }
  if (path === "/api/owner/status" && post) return answer(await kitchen.setStatus(body.id, body.status));
  if (path === "/api/owner/details" && post) return answer(await kitchen.setDetails(body));
  if (path === "/api/owner/dish" && post) return answer(await kitchen.setDish(body));
  if (path === "/api/owner/dish/remove" && post) return answer(await kitchen.removeDish(body.id));
  if (path === "/api/owner/menu" && post) return answer(await kitchen.startMenu(body.from));
  if (path === "/api/owner/stock" && post) return answer(await kitchen.setStock(body.branchId, body.dishId, body.left));
  return reply({ error: "Not found" }, 404);
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (!path.startsWith("/api/")) return env.ASSETS.fetch(request);
    const cors = { Vary: "Origin" };
    if (request.headers.get("Origin") === SITE_COPY && !path.startsWith("/api/owner/")) {
      Object.assign(cors, { "Access-Control-Allow-Origin": SITE_COPY, "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Allow-Methods": "GET, POST" });
    }
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    try { return await api(request, env, path, cors); }
    catch (e) { console.error(e.message); return reply({ error: "Something went wrong. Please try again." }, 500, cors); }
  },
};
