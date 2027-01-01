/*
 * The only file that knows where orders and stock are kept.
 *
 * Today: this browser's own storage, so the website can be shown without a server.
 * Next: the same four functions calling the shared server, which the owner's Android and Windows apps also use.
 * The page calls nothing else, so it will not need to change.
 *
 *   Store.stock(branchId)     -> { dishId: portions left }; a dish that isn't listed doesn't run out
 *   Store.place(order)        -> the saved order, with its token
 *   Store.last()              -> this visitor's latest order from today, or null
 *   Store.watch(onChange)     -> calls back when stock or an order's status changes
 */
const STEPS = ["placed", "accepted", "ready", "collected"]; // an order can also become "declined"

const Store = (() => {
  const KEY = "aaku-orders";
  /** The date in India, so that tokens start again from 1 each day wherever the visitor is. */
  const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const fresh = () => ({ day: today(), counters: {}, sold: {}, last: null });
  let memory = fresh(); // used when the browser refuses storage, as some private windows do

  function read() {
    try { memory = JSON.parse(localStorage.getItem(KEY)) ?? memory; } catch { /* keep what we have */ }
    if (memory.day !== today()) memory = fresh();
    return memory;
  }
  function write(data) {
    memory = data;
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* memory still has it */ }
  }

  const dishes = RESTAURANT.menu.flatMap((g) => g.items);
  function left(data, branchId) {
    const out = {};
    for (const d of dishes) {
      const start = d.stock?.[branchId];
      if (start !== undefined) out[d.id] = Math.max(0, start - (data.sold[`${branchId}/${d.id}`] ?? 0));
    }
    return out;
  }

  return {
    async stock(branchId) { return left(read(), branchId); },

    /** order: { branchId, name, phone, lines: [{ id, qty }] }. Prices come from the menu, never from the page. */
    async place({ branchId, name, phone, lines }) {
      const data = read(), stock = left(data, branchId);
      const branch = RESTAURANT.branches.find((b) => b.id === branchId);
      const full = lines.map(({ id, qty }) => {
        const d = dishes.find((x) => x.id === id);
        if (qty > (stock[id] ?? Infinity)) throw new Error(stock[id] ? `Only ${stock[id]} left: ${d.name}. Please lower the number.` : `${d.name} has just sold out. Please remove it.`);
        return { id, qty, name: d.name, price: d.price };
      });
      const n = (data.counters[branchId] ?? 0) + 1;
      data.counters[branchId] = n;
      for (const l of full) data.sold[`${branchId}/${l.id}`] = (data.sold[`${branchId}/${l.id}`] ?? 0) + l.qty;
      data.last = {
        token: `${branch.letter}-${String(n).padStart(2, "0")}`, branchId, name, phone, lines: full,
        total: full.reduce((a, l) => a + l.qty * l.price, 0), status: "placed", at: Date.now(),
      };
      write(data);
      return data.last;
    },

    async last() { return read().last; },
    watch(onChange) { addEventListener("storage", (e) => { if (e.key === KEY) onChange(); }); },
  };
})();
