# TODO

Goal: a demo to show restaurant owners. Customers order on the website; the owner runs the restaurant from an app.

## 1. Customer website
- [x] Menu with prices, veg and non-veg marks, veg-only filter
- [x] Pick a branch; each has its own stock ("Only 3 left", "Sold out")
- [x] Order with name and mobile number
- [x] Token for each order, numbered per branch and restarting daily
- [x] Token page with order status, and a button that opens WhatsApp with the restaurant name and token
- [x] Publish on GitHub Pages
- [ ] Telugu (and other languages), as on the salon website
- [ ] Stop orders outside opening hours

## 2. Shared server (needed before the website and app can talk)
Proposed: Cloudflare Workers with a D1 database, and a Durable Object per branch for live updates. Needs a Cloudflare account.
- [ ] Tables: restaurants, branches, dishes, stock, orders, order lines, staff logins
- [ ] The server gives out tokens and reduces stock in one step, so two phones can't get the same token or the last vada
- [ ] Prices and totals worked out on the server
- [ ] Live updates to the website and apps
- [ ] Limits on fake orders (for example, a code sent to the phone)
- [ ] Replace the inside of `store.js` with calls to the server
- [ ] How long customers' names and numbers are kept, and a privacy note on the website

## 3. Owner's Android app
- [ ] Owner sign-in
- [ ] New order alert with sound; accept or decline
- [ ] Ongoing orders: accepted, ready, collected
- [ ] Mark dishes sold out; change portions left; the website follows at once
- [ ] Inventory: ingredients, low-stock warnings
- [ ] All branches side by side; move food or stock from one to another

## 4. WhatsApp
- [ ] Restaurant sends the token by itself (needs a WhatsApp Business Platform account, an approved message template, and the customer's consent; messages are charged)
- [ ] "Your food is ready" message

## 5. Windows app for the owner
- [ ] Same server and same orders as the Android app

## To ask a real owner
- Eat in, take away, delivery, or all three? Table numbers?
- Pay at the counter, or online (UPI) first?
- Do they count portions, ingredients, or both?
- What moves between branches: cooked food, ingredients, or staff?
- Do they need GST bills and kitchen printouts?
- Who may accept orders: only the owner, or staff too?
