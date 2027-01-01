# TODO

Goal: a demo to show restaurant owners. Customers order on the website; the owner runs the restaurant from an app.

## 1. Customer website
- [x] Menu with prices, veg and non-veg marks, veg-only filter
- [x] Pick a branch; each has its own stock ("Only 3 left", "Sold out")
- [x] Order with name and mobile number
- [x] Token for each order, numbered per branch and restarting daily
- [x] Token page with order status, and a button that opens WhatsApp with the restaurant name and token
- [x] QR code to print for each branch; scanning it opens that branch's menu
- [x] The customer can cancel until the restaurant accepts
- [x] Publish on GitHub Pages
- [ ] Telugu (and other languages), as on the salon website
- [ ] Stop orders outside opening hours

## 2. Shared server
On Cloudflare: a Worker, and one Durable Object with its own small database.
- [x] Gives out tokens and reduces stock in one step, so two phones can't get the same token or the last vada
- [x] Prices and totals worked out on the server
- [x] Live updates to the website and the owner's page
- [x] Limits on repeated orders; names and numbers deleted within 7 days
- [ ] Check the customer's number with a code sent to the phone
- [ ] Publish automatically when code is pushed
- [x] The menu and prices are kept on the server and changed from the Android app
- [ ] More than one restaurant at a time

## 2b. Owner's page in the browser
- [x] PIN sign-in; new orders with a sound; accept, decline, ready, collected
- [x] Portions left at every branch side by side; mark sold out
- [x] Open WhatsApp with the token message ready for the customer
- [x] Change the restaurant name, branch names, addresses and hours for a demo
- [ ] Separate sign-ins for owner and staff

## 3. Owner's Android app (separate private repository: restaurant-app)
- [x] Add, change and remove dishes; restaurant name and addresses
- [x] Cancel an accepted or ready order; the customer's page says so
- [x] Sales: today, yesterday, 7 and 30 days; by branch, day and dish; every order
- [x] Sign-in, using the same server as the owner's page
- [x] New order sound while the app is open; accept or decline
- [ ] New order alert when the app is closed (needs Firebase, free)
- [x] Ongoing orders: accepted, ready, collected
- [x] Mark dishes sold out; change portions left; the website follows at once
- [ ] Inventory: ingredients, low-stock warnings
- [ ] All branches side by side; move food or stock from one to another

## 4. WhatsApp
- [x] The app opens WhatsApp with the right message at every stage; the person presses send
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
