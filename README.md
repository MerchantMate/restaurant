# Restaurant: an ordering website and owner's page

Customers see the menu and what's available at each branch, order with a name and mobile number, and get a token.
It is a demo to show restaurant owners, so the name is a placeholder. To show it to a restaurant, open the owner's page, choose
"Change restaurant name and address" and save. There is one demo: everyone who has it open sees the same name.

- Website: https://restaurant.merchantmate.workers.dev/ (also at https://merchantmate.github.io/restaurant/)
- Owner's page: https://restaurant.merchantmate.workers.dev/owner (needs the PIN)

What comes next is in [TODO.md](TODO.md).

| File | What it holds |
| --- | --- |
| `restaurant.js` | Everything about the restaurant: name, branches, dishes, prices, each morning's stock. The server starts from this; changes made in the app are kept on the server |
| `index.html`, `site.js`, `style.css`, `art.js` | The customers' website |
| `owner.html`, `owner.js`, `owner.css` | The owner's page |
| `poster.html`, `poster.js`, `poster.css` | QR codes to print, one page per branch, at `/poster` (`qrcode.js` is qrcode-generator by Kazuhiko Arase, MIT licence) |
| `store.js` | The only file on the website that talks to the server |
| `server/` | The server: a Cloudflare Worker, and a Durable Object that keeps orders, stock and tokens |

## Run, test, publish

```
npx wrangler dev --var OWNER_PIN:123456                    # on this computer: http://localhost:8787
node tests/api.mjs http://127.0.0.1:8787 123456            # checks the server's rules (local server only)
npx wrangler deploy                                        # publish to Cloudflare
npx wrangler secret put OWNER_PIN                          # change the PIN; signs everyone out
```

Pushing to `main` updates only the GitHub copy of the website. Run `npx wrangler deploy` as well.
When you change a `.js` or `.css` file, raise its `?v=` number in the HTML.

Customers' names and numbers are deleted within 7 days and are shown only to the owner. What was sold is kept for 400 days, without them.

No tracking. The typeface is Anek Latin (SIL Open Font License, see `fonts/OFL.txt`).
