/* The owner's page: new orders, what's cooking, and what food is left. The Android app will use the same server calls. */
if (location.hostname.endsWith(".github.io")) location.replace(Store.server + "/owner"); // signing in works only on the server's own address

const $ = (name) => document.querySelector(`[data-${name}]`);
const money = (n) => "₹" + n.toLocaleString("en-IN");
function el(tag, text, props = {}) { const e = Object.assign(document.createElement(tag), props); if (text != null) e.textContent = text; return e; }
const branchOf = (id) => RESTAURANT.branches.find((b) => b.id === id);
const time = (at) => new Date(at).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
const plain = (s) => s.replace(/\s*&\s*/g, " and ").replace(/[#%+]/g, " ");

let pick = null, board = null, known = null, sound = null, watching = false;

const COLUMNS = [
  { status: "placed", title: "New", empty: "No new orders.", acts: [["Accept", "accepted"], ["Decline", "declined"]] },
  { status: "accepted", title: "Cooking", empty: "Nothing cooking.", acts: [["Food is ready", "ready"], ["Cancel", "cancelled"]] },
  { status: "ready", title: "Ready to collect", empty: "Nothing waiting.", acts: [["Collected", "collected"], ["Cancel", "cancelled"]] },
];
const TELL = { placed: "We have your order.", accepted: "Your order is accepted.", ready: "Your food is ready." };

function card(o, column) {
  const box = el("article", null, { className: "order" }), head = el("h3", o.token), list = el("ul"), acts = el("div", null, { className: "acts" });
  head.append(el("small", `${branchOf(o.branchId).name}, ${time(o.at)}`));
  list.append(...o.lines.map((l) => el("li", `${l.qty} × ${l.name}`)));
  // Opens the owner's WhatsApp with the message ready. Sending it without a press needs WhatsApp's business service.
  const text = `${plain(RESTAURANT.name)}, ${branchOf(o.branchId).name}\nToken number: ${o.token}\n${TELL[o.status]}`;
  const wa = el("a", "Send token on WhatsApp", { href: `https://wa.me/91${o.phone}?text=${encodeURIComponent(text)}`, target: "_blank", rel: "noopener" });
  acts.append(...column.acts.map(([label, status]) => {
    const b = el("button", label, { type: "button", className: ["declined", "cancelled"].includes(status) ? "no" : "" });
    b.setAttribute("aria-label", `${label}, ${o.token}`);
    b.onclick = () => {
      if (status === "cancelled" && b.textContent === label) { b.textContent = "Press again to cancel"; setTimeout(() => { b.textContent = label; }, 4000); return; }
      for (const x of acts.children) x.disabled = true; act("owner/status", { id: o.id, status });
    };
    return b;
  }));
  box.append(head, el("p", `${o.name}, ${o.phone}`), list, el("strong", money(o.total)), el("br"), wa, acts);
  return box;
}

function draw() {
  $("name").textContent = RESTAURANT.name;
  if (!$("about").open) fillAbout(); // leave it alone while someone may be typing
  const orders = board.orders.filter((o) => !pick || o.branchId === pick);
  const waiting = (id) => board.orders.filter((o) => o.status === "placed" && (!id || o.branchId === id)).length;
  $("pick").replaceChildren(...[null, ...RESTAURANT.branches].map((b) => {
    const id = b?.id ?? null, n = waiting(id), button = el("button", (b?.name ?? "All branches") + (n ? ` (${n} new)` : ""), { type: "button" });
    button.setAttribute("aria-pressed", id === pick);
    button.onclick = () => { pick = id; draw(); };
    return button;
  }));
  $("board").replaceChildren(...COLUMNS.map((c) => {
    const list = orders.filter((o) => o.status === c.status), box = el("section", null, { className: "column" + (c.status === "placed" && list.length ? " new" : "") });
    box.append(el("h2", list.length ? `${c.title} (${list.length})` : c.title), ...(list.length ? list.map((o) => card(o, c)) : [el("p", c.empty)]));
    return box;
  }));
  const done = orders.filter((o) => ["collected", "declined", "cancelled"].includes(o.status)).reverse();
  $("finished").replaceChildren(...(done.length ? done.map((o) => el("li", `${o.token}, ${o.name}, ${money(o.total)}: ${o.byCustomer ? "cancelled by the customer" : o.status}`)) : [el("li", "None yet.")]));
  if (!$("stock").contains(document.activeElement)) drawStock(); // never pull a box away while someone is typing in it
  document.title = (waiting() ? `(${waiting()} new) ` : "") + `Orders: ${RESTAURANT.name}`;
}

function drawStock() {
  const places = RESTAURANT.branches.filter((b) => !pick || b.id === pick), top = el("tr");
  top.append(el("th", "Portions left"), ...places.map((b) => el("th", b.name)));
  $("stock").replaceChildren(top, ...RESTAURANT.menu.flatMap((g) => g.items).map((d) => {
    const row = el("tr"); row.append(el("td", d.name));
    for (const b of places) {
      const left = board.stock[b.id][d.id], cell = el("td"), box = el("div");
      const input = el("input", null, { inputMode: "numeric", value: left ?? "", className: left === 0 ? "out" : "", maxLength: 3 });
      input.setAttribute("aria-label", `${d.name} left at ${b.name}`);
      input.onchange = () => {
        const text = input.value.trim();
        if (!/^\d*$/.test(text)) { $("problem").textContent = "Portions must be a whole number."; input.value = left ?? ""; return; }
        act("owner/stock", { branchId: b.id, dishId: d.id, left: text === "" ? null : Number(text) });
      };
      input.onkeydown = (e) => e.key === "Enter" && input.blur();
      input.onblur = () => setTimeout(() => $("stock").contains(document.activeElement) || drawStock());
      const out = el("button", "Sold out", { type: "button", disabled: left === 0 });
      out.setAttribute("aria-label", `${d.name} sold out at ${b.name}`);
      out.onclick = () => { out.blur(); act("owner/stock", { branchId: b.id, dishId: d.id, left: 0 }); };
      box.append(input, out); cell.append(box); row.append(cell);
    }
    return row;
  }));
}

function fillAbout() {
  document.querySelector("#rname").value = RESTAURANT.name;
  $("places").replaceChildren(...RESTAURANT.branches.map((b, i) => {
    const box = el("div");
    for (const [key, label, most] of [["name", `Branch ${i + 1} name`, 30], ["address", "Address", 120], ["hours", "Opening hours", 60]]) {
      const id = `${b.id}-${key}`;
      box.append(el("label", label, { htmlFor: id }), el("input", null, { id, value: b[key], maxLength: most, required: true }));
    }
    return box;
  }));
}
async function saveAbout(body) {
  $("saved").textContent = "";
  try { await Store.call("owner/details", body); await load(); fillAbout(); $("saved").textContent = "Saved. The website shows it now."; }
  catch (problem) { $("saved").textContent = problem.message; }
}
document.querySelector(".about form").onsubmit = (e) => {
  e.preventDefault();
  const value = (id) => document.getElementById(id).value;
  saveAbout({ name: value("rname"), branches: RESTAURANT.branches.map(({ id }) => ({ id, name: value(`${id}-name`), address: value(`${id}-address`), hours: value(`${id}-hours`) })) });
};
$("reset").onclick = () => saveAbout({ reset: true });
$("about").ontoggle = () => { $("saved").textContent = ""; if ($("about").open) fillAbout(); };

function ring() {
  if (sound?.state !== "running") return;
  [0, .25, .5].forEach((t) => { const o = sound.createOscillator(), g = sound.createGain(); o.frequency.value = 880; g.gain.value = .2; o.connect(g).connect(sound.destination); o.start(sound.currentTime + t); o.stop(sound.currentTime + t + .15); });
}
// Browsers allow sound only after a tap somewhere on the page.
addEventListener("pointerdown", () => { sound ??= new AudioContext(); sound.resume(); });

let latest = 0;
async function load() {
  const turn = ++latest;
  try {
    const got = await Store.call("owner/board");
    if (turn !== latest) return; // a newer answer is on its way
    board = got; Store.use(board);
    const fresh = board.orders.filter((o) => o.status === "placed").map((o) => o.id);
    if (known && fresh.some((id) => !known.has(id))) ring();
    known = new Set(fresh);
    $("signin").hidden = true; $("desk").hidden = false;
    $("live").textContent = `Updated ${time(Date.now())}`;
    draw();
    if (!watching) { watching = true; Store.watch(load); }
  } catch (problem) {
    if (problem.status === 401) { $("desk").hidden = true; $("signin").hidden = false; board = known = null; }
    else if (board) $("live").textContent = problem.message;
    else { $("signin").hidden = false; $("pinerror").textContent = problem.message; }
  }
}
async function act(path, body) {
  $("problem").textContent = "";
  try { await Store.call(path, body); } catch (problem) { $("problem").textContent = problem.message; }
  await load();
}

document.querySelector(".signin form").onsubmit = async (e) => {
  e.preventDefault();
  $("pinerror").textContent = "";
  const pin = document.querySelector("#pin");
  try { await Store.call("owner/login", { pin: pin.value.trim() }); pin.value = ""; await load(); }
  catch (problem) { $("pinerror").textContent = problem.message; }
};
$("logout").onclick = () => act("owner/logout", {});
load();
