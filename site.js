/* Draws the page from restaurant.js. Orders and stock go through store.js only. */
const $ = (name) => document.querySelector(`[data-${name}]`);
const money = (n) => "₹" + n.toLocaleString("en-IN");
function el(tag, text, props = {}) { const e = Object.assign(document.createElement(tag), props); if (text != null) e.textContent = text; return e; }
function drawing(dish) { const t = document.createElement("template"); t.innerHTML = art(...dish.art); return t.content.firstChild; }

// The menu can change while the page is open, so always look it up afresh.
const allDishes = () => RESTAURANT.menu.flatMap((g) => g.items);
const dishOf = (id) => allDishes().find((d) => d.id === id);
// The QR code at each branch opens the page with ?branch= and that branch's id.
const scanned = new URLSearchParams(location.search).get("branch");
let branch = RESTAURANT.branches.find((b) => b.id === scanned) ?? RESTAURANT.branches[0], stock = {}, vegOnly = false, loaded = false;
const cart = new Map(); // dish id -> how many
const MOST = 20; // of one dish in one order, to catch slips

const canHave = (id) => Math.min(stock[id] ?? MOST, MOST);
const count = () => [...cart.values()].reduce((a, n) => a + n, 0);
const total = () => [...cart].reduce((a, [id, n]) => a + n * dishOf(id).price, 0);

function change(id, by) {
  const n = Math.max(0, Math.min(canHave(id), (cart.get(id) ?? 0) + by));
  n ? cart.set(id, n) : cart.delete(id);
  draw(by > 0 ? id : null);
}

/** Redrawing replaces the buttons, so put the keyboard back on the same one (or its neighbour, if it has gone). */
function keepFocus(redraw) {
  const key = document.activeElement?.dataset?.key;
  redraw();
  if (!key) return;
  const find = (k) => [...document.querySelectorAll("[data-key]")].find((b) => b.dataset.key === k && !b.disabled);
  (find(key) ?? find(key.replace(/less$/, "more")) ?? find(key.replace(/more$/, "less")))?.focus({ preventScroll: true });
}

function stepper(dish, where) {
  const n = cart.get(dish.id) ?? 0, box = el("div", null, { className: "step" });
  const button = (text, by, label, extra = {}) => {
    const b = el("button", text, { type: "button", ...extra });
    b.dataset.key = `${where}/${dish.id}/${by > 0 ? "more" : "less"}`;
    b.setAttribute("aria-label", `${label} ${dish.name}`);
    b.onclick = () => change(dish.id, by);
    return b;
  };
  if (!n) box.append(button("Add", 1, "Add", { className: "add" }));
  else box.append(button("−", -1, "One less"), el("span", n), button("+", 1, "One more", { disabled: n >= canHave(dish.id) }));
  return box;
}

function mark(veg) {
  const t = document.createElement("template"), c = veg ? "#1b7a35" : "#8a3a1a";
  t.innerHTML = `<svg class="mark" viewBox="0 0 16 16" role="img" aria-label="${veg ? "Veg" : "Non-veg"}"><rect x="1" y="1" width="14" height="14" fill="#fff" stroke="${c}" stroke-width="2"/>${veg ? `<circle cx="8" cy="8" r="3.6" fill="${c}"/>` : `<path d="M8 4l4.2 7.5H3.8z" fill="${c}"/>`}</svg>`;
  return t.content.firstChild;
}

function drawLeaf(landed) {
  if (!loaded) return;
  const shown = allDishes().filter((d) => cart.has(d.id) || (d.leaf && (!vegOnly || d.veg)));
  $("leaf").replaceChildren(...shown.map((d) => {
    const n = cart.get(d.id) ?? 0, gone = canHave(d.id) === 0;
    const b = el("button", null, { type: "button", className: "dish" + (landed === d.id ? " landed" : "") + (gone ? " gone" : ""), disabled: n >= canHave(d.id) });
    b.dataset.key = `leaf/${d.id}`;
    b.append(drawing(d), el("b", d.name.split(",")[0]), el("small", gone ? "Sold out" : money(d.price)));
    if (n) b.append(el("i", n));
    b.setAttribute("aria-label", gone ? `${d.name}, sold out` : `Add ${d.name}, ${money(d.price)}${n ? `, ${n} in your order` : ""}`);
    b.onclick = () => change(d.id, 1);
    return b;
  }));
}

function drawMenu() {
  if (!loaded) return;
  const groups = RESTAURANT.menu.map((g, i) => ({ ...g, key: `menu-${i + 1}`, items: g.items.filter((d) => !vegOnly || d.veg) })).filter((g) => g.items.length);
  $("groups").replaceChildren(...groups.map((g) => el("a", g.group, { href: `#${g.key}` })));
  if (!groups.length) return $("menu").replaceChildren(el("p", vegOnly ? "No veg dishes right now." : "The menu is being updated. Please look again soon.", { className: "nothing" }));
  $("menu").replaceChildren(...groups.map((g) => {
    const section = el("section", null, { id: g.key }), items = el("div", null, { className: "items" });
    items.append(...g.items.map((d) => {
      const left = stock[d.id], gone = left === 0;
      const row = el("div", null, { className: "item" + (gone ? " gone" : "") }), words = el("div");
      const title = el("h3"); title.append(mark(d.veg), d.name);
      const price = el("p", money(d.price), { className: "price" });
      if (left > 0 && left <= 5) price.append(el("em", `Only ${left} left`));
      words.append(title, ...(d.about ? [el("p", d.about)] : []), price);
      row.append(drawing(d), words, gone ? el("span", "Sold out", { className: "soldout" }) : stepper(d, "menu"));
      return row;
    }));
    section.append(el("h2", g.group), items);
    return section;
  }));
}

function drawOrder() {
  const n = count();
  $("bar").hidden = !n;
  $("sum").textContent = `${n} ${n === 1 ? "item" : "items"}, ${money(total())}`;
  $("from").textContent = `Collect from ${branch.name}`;
  $("total").textContent = money(total());
  $("lines").replaceChildren(...[...cart].map(([id, qty]) => {
    const d = dishOf(id), li = el("li");
    li.append(el("span", d.name), stepper(d, "order"), el("b", money(qty * d.price)));
    return li;
  }));
  if (!n && $("order").open) $("order").close();
}

/** The name and addresses can be changed on the owner's page. Until the first answer, leave them out rather than flash the wrong ones. */
function drawNames() {
  if (!loaded) return;
  $("name").textContent = RESTAURANT.name;
  document.title = `${RESTAURANT.name}: menu and orders`;
  $("places").replaceChildren(...RESTAURANT.branches.map((b) => { const d = el("div"); d.append(el("h3", b.name), el("p", b.address), el("p", b.hours)); return d; }));
}

function drawBranches() {
  if (!loaded) return;
  $("branches").replaceChildren(...RESTAURANT.branches.map((b) => {
    const button = el("button", b.name, { type: "button" });
    button.dataset.key = `branch/${b.id}`;
    button.setAttribute("aria-pressed", b === branch);
    button.onclick = async () => { branch = b; await refresh(); };
    return button;
  }));
}

function draw(landed = null) { keepFocus(() => { drawNames(); drawBranches(); drawLeaf(landed); drawMenu(); drawOrder(); }); }

/** Get the stock for this branch again. Anything that no longer fits comes off the order, and the page says so. */
async function refresh() {
  const wanted = branch;
  let got;
  try { got = await Store.stock(wanted.id); }
  catch (problem) { if (wanted === branch) { loaded = true; $("where").textContent = problem.message; draw(); } return; }
  if (wanted !== branch) return; // another branch was picked while this one loaded
  stock = got; loaded = true;
  const cut = [];
  for (const id of [...cart.keys()]) if (!dishOf(id)) { cart.delete(id); cut.push("a dish no longer on the menu"); }
  for (const [id, n] of [...cart]) if (n > canHave(id)) { cut.push(dishOf(id).name); canHave(id) ? cart.set(id, canHave(id)) : cart.delete(id); }
  $("where").textContent = cut.length ? `Changed in your order at ${branch.name}: ${cut.join("; ")}.` : `${branch.address}. ${branch.hours}`;
  draw();
}

/** Ten digits, or null. Accepts spaces, a leading 0 and +91. */
function mobile(text) {
  const n = text.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(n) ? n : null;
}

const STATUS = {
  placed: "Waiting for the restaurant to accept", accepted: "Accepted. Your food is being made",
  ready: "Ready. Show this token at the counter", collected: "Collected. Enjoy your meal", declined: "Sorry, the restaurant couldn't take this order",
  cancelled: "Sorry, the restaurant has cancelled this order. Please ask at the counter",
};
const STEP_NAMES = { placed: "Placed", accepted: "Accepted", ready: "Ready", collected: "Collected" };

/** Plain words only: some versions of WhatsApp cut a message short at signs such as &. */
const plain = (s) => s.replace(/\s*&\s*/g, " and ").replace(/[#%+]/g, " ");

function showToken(order) {
  const from = RESTAURANT.branches.find((b) => b.id === order.branchId);
  $("tname").textContent = `${RESTAURANT.name}, ${from.name}`;
  $("tnumber").textContent = order.token;
  $("tstatus").textContent = order.byCustomer ? "You cancelled this order" : STATUS[order.status];
  $("cancelbox").hidden = order.status !== "placed";
  const off = ["declined", "cancelled"].includes(order.status);
  $("steps").hidden = $("tpay").hidden = off;
  $("tstatus").classList.toggle("off", off);
  $("steps").replaceChildren(...STEPS.map((s, i) => el("li", STEP_NAMES[s], { className: i <= STEPS.indexOf(order.status) ? "done" : "" })));
  $("tlines").replaceChildren(...order.lines.map((l) => { const li = el("li"); li.append(el("span", `${l.qty} × ${l.name}`), el("b", money(l.qty * l.price))); return li; }));
  $("ttotal").textContent = money(order.total);
  const text = `${plain(RESTAURANT.name)}, ${from.name}\nToken number: ${order.token}\nName: ${plain(order.name)}\nTotal: Rs ${order.total}`;
  // Opens the customer's own chat. The owner's page can also send it from the restaurant.
  $("wa").href = `https://wa.me/91${order.phone}?text=${encodeURIComponent(text)}`;
  $("shop").hidden = true; $("token").hidden = false;
}

async function route() {
  const order = await Store.last();
  $("mytoken").hidden = !order;
  if (order) $("mytoken").textContent = `Token ${order.token}`;
  if (location.hash === "#token" && order) return showToken(order);
  $("token").hidden = true; $("shop").hidden = false;
}

const form = document.querySelector("dialog form");
form.onsubmit = async (e) => {
  e.preventDefault();
  const name = form.elements.name.value.trim(), phone = mobile(form.elements.phone.value);
  form.elements.name.setAttribute("aria-invalid", !name);
  form.elements.phone.setAttribute("aria-invalid", !phone);
  $("error").textContent = !name ? "Please enter your name." : !phone ? "Please enter a 10-digit mobile number." : "";
  if (!name || !phone) return form.elements[name ? "phone" : "name"].focus();
  $("submit").disabled = true; // one press, one order
  try {
    await Store.place({ branchId: branch.id, name, phone, lines: [...cart].map(([id, qty]) => ({ id, qty })), total: total() });
    cart.clear(); $("order").close(); form.reset();
    await refresh();
    $("cancelnote").textContent = ""; askCancel(false);
    location.hash = "token"; await route();
    scrollTo({ top: 0, behavior: "instant" }); $("tnumber").focus({ preventScroll: true });
  } catch (problem) {
    await refresh();
    if ($("order").open) $("error").textContent = problem.message;
    else $("where").textContent = problem.message; // everything in the order had sold out
  } finally { $("submit").disabled = false; }
};

$("open").onclick = () => { $("error").textContent = ""; $("order").showModal(); };
$("close").onclick = () => $("order").close();
$("mytoken").onclick = () => { location.hash = "token"; };
/** Two presses, so that a slip of the thumb doesn't cancel the food. */
function askCancel(asking) { $("cancel").hidden = asking; $("sure").hidden = !asking; }
$("cancel").onclick = () => { askCancel(true); $("keep").focus(); };
$("keep").onclick = () => { askCancel(false); $("cancel").focus(); };
$("yes").onclick = async () => {
  $("yes").disabled = true; $("cancelnote").textContent = "";
  try { await Store.cancel(); } catch (problem) { $("cancelnote").textContent = problem.message; }
  await route();
  $("yes").disabled = false; askCancel(false);
};
$("again").onclick = () => { location.hash = "top"; };
document.querySelector("#vegonly").onchange = (e) => { vegOnly = e.target.checked; draw(); };
addEventListener("hashchange", route);
Store.watch(async () => { await refresh(); route(); });

$("title").textContent = RESTAURANT.title;
$("intro").textContent = RESTAURANT.intro;
$("payment").textContent = $("tpay").textContent = RESTAURANT.payment;
$("demo").textContent = RESTAURANT.demo ? "Sample website: no food will be made for this order." : "";
$("foot").textContent = RESTAURANT.sample ?? "";
$("veins").innerHTML = Array.from({ length: 22 }, (_, i) => { const x = 90 + i * 50; return `<path d="M${x} 213Q${x + 34} 110 ${x + 78} 24M${x} 213Q${x + 34} 310 ${x + 78} 396"/>`; }).join("");
draw(); refresh().then(route);
