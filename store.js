/*
 * The only file on the website that talks to the server (see server/).
 *
 *   Store.stock(branchId)     -> { dishId: portions left }; a dish that isn't listed doesn't run out
 *                                It also brings the current menu, name and addresses into RESTAURANT
 *   Store.use(got)            -> puts the server's menu, name and addresses into RESTAURANT
 *   Store.place(order)        -> the saved order, with its token
 *   Store.last()              -> this visitor's latest order from today, or null
 *   Store.cancel()            -> cancels that order; works only until the restaurant accepts it
 *   Store.watch(onChange)     -> calls back whenever stock or an order changes, for anyone
 *   Store.call(path, body)    -> any other call; the owner's page uses it
 */
const STEPS = ["placed", "accepted", "ready", "collected"]; // an order can also become "declined" or "cancelled"

const Store = (() => {
  const LIVE = "https://restaurant.merchantmate.workers.dev";
  const server = location.hostname.endsWith(".github.io") ? LIVE : location.origin;
  const KEY = "restaurant-last-order";
  const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  let mine = null; // also kept here, as some private windows refuse storage
  try { mine = JSON.parse(localStorage.getItem(KEY)); } catch { /* start with none */ }
  function keep(order) {
    mine = order;
    try { order ? localStorage.setItem(KEY, JSON.stringify(order)) : localStorage.removeItem(KEY); } catch { /* memory has it */ }
  }

  async function call(path, body) {
    let response, data;
    try {
      response = await fetch(server + "/api/" + path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) } : { signal: AbortSignal.timeout(15000) });
      data = await response.json();
    } catch { throw new Error("Can't reach the restaurant. Check your connection and try again."); }
    if (!response.ok) throw Object.assign(new Error(data.error), { status: response.status });
    return data;
  }

  // If an order is sent again unchanged after a lost connection, it carries the same key and the server makes only one.
  let attempt = { text: "", key: "" };

  function use({ details, menu }) {
    RESTAURANT.name = details.name;
    RESTAURANT.menu = menu;
    for (const b of details.branches) Object.assign(RESTAURANT.branches.find((x) => x.id === b.id) ?? {}, b);
  }

  return {
    server, call, use,
    async stock(branchId) {  const got = await call("stock?branch=" + encodeURIComponent(branchId)); use(got); return got.stock;  },
    async place(order) {
      const text = JSON.stringify(order);
      if (attempt.text !== text) attempt = { text, key: crypto.randomUUID() };
      const saved = await call("orders", { ...order, key: attempt.key });
      attempt = { text: "", key: "" };
      keep({ ...saved, name: order.name, phone: order.phone }); // the server doesn't send these back
      return mine;
    },
    async last() {
      if (mine && mine.day !== today()) keep(null);
      if (!mine) return null;
      const asked = mine;
      try { const now = await call("orders/" + asked.id); if (mine === asked) keep({ ...asked, ...now }); }
      catch (problem) { if (problem.status === 404 && mine === asked) keep(null); }
      return mine;
    },
    async cancel() {
      const asked = mine, now = await call(`orders/${asked.id}/cancel`, {});
      if (mine === asked) keep({ ...asked, ...now });
    },
    watch(onChange) {
      let wait = 1000;
      (function connect() {
        const socket = new WebSocket(server.replace(/^http/, "ws") + "/api/live");
        const beat = setInterval(() => socket.readyState === 1 && socket.send("ping"), 40000);
        socket.onopen = () => { wait = 1000; onChange(); }; // something may have changed while we were away
        socket.onmessage = (e) => e.data === "changed" && onChange();
        socket.onclose = () => { clearInterval(beat); setTimeout(connect, wait); wait = Math.min(wait * 2, 30000); };
      })();
      document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && onChange());
    },
  };
})();
