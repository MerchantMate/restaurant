# Aaku & Annam: a restaurant ordering website

Customers see the menu and what's available at each branch, order with a name and mobile number, and get a token.
Aaku & Annam ("leaf and rice") is a made-up restaurant.

Live: https://merchantmate.github.io/aaku-and-annam/

**This is the first step of a demo.** Orders are saved only in the visitor's own browser; they don't reach a restaurant yet.
What comes next is in [TODO.md](TODO.md).

| File | What it holds |
| --- | --- |
| `restaurant.js` | Everything about the restaurant: name, branches, dishes, prices, stock |
| `store.js` | The only file that knows where orders are kept. The shared server will plug in here |
| `site.js`, `style.css`, `art.js` | The page, its look, the food drawings |

To look at it on a computer: `python3 -m http.server` in this folder, then open http://localhost:8000

No tracking. The typeface is Anek Latin (SIL Open Font License, see `fonts/OFL.txt`).
