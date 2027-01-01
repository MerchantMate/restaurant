/* A page to print for each branch. Scanning its code opens the menu with that branch already chosen. */
const $ = (name) => document.querySelector(`[data-${name}]`);
function el(tag, text, props = {}) { const e = Object.assign(document.createElement(tag), props); if (text != null) e.textContent = text; return e; }

function code(link) {
  const qr = qrcode(0, "M"); qr.addData(link); qr.make();
  const n = qr.getModuleCount(), edge = 4; // the white edge scanners need
  let path = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) path += `M${x + edge} ${y + edge}h1v1h-1z`;
  const t = document.createElement("template");
  t.innerHTML = `<svg viewBox="0 0 ${n + 2 * edge} ${n + 2 * edge}" role="img" aria-label="QR code" shape-rendering="crispEdges"><path d="${path}" fill="#000"/></svg>`;
  return t.content.firstChild;
}

async function draw() {
  try { await Store.stock(RESTAURANT.branches[0].id); } // brings the current name and addresses
  catch (problem) { if (!$("posters").children.length) $("posters").replaceChildren(el("p", problem.message, { className: "tools" })); return; }
  $("posters").replaceChildren(...RESTAURANT.branches.map((b) => {
    const link = `${Store.server}/?branch=${encodeURIComponent(b.id)}`, page = el("section", null, { className: "poster" }), steps = el("ol");
    steps.append(...["Scan with your phone camera", "Choose your food and order", "Show your token to collect"].map((s) => el("li", s)));
    page.append(el("h1", RESTAURANT.name), el("p", `${b.name}, ${b.address}`, { className: "where" }), el("p", "Scan to order", { className: "scan" }), code(link), steps, el("p", link.replace(/^https?:\/\//, ""), { className: "link" }));
    return page;
  }));
}
$("print").onclick = () => print();
draw(); Store.watch(draw);
