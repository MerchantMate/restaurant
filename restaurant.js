/*
 * Everything about the restaurant is in this one file.
 * For a new customer: copy the folder, change this file, publish.
 * For a demo: leave it alone. The owner's page can change the name, branches and addresses on the spot.
 */
const RESTAURANT = {
  name: "Your Restaurant",
  kind: "South Indian kitchen",
  title: "Fill your leaf.",
  intro: "Tap a dish to put it on the leaf. Give your name and number, and we'll give you a token.",
  payment: "Pay at the counter when you collect.",

  // true: the token page says that this is a sample and no food will be made.
  demo: true,

  // One entry for each place in the chain. The letter starts every token from that place, so tokens never clash.
  branches: [
    { id: "main", letter: "A", name: "Main branch", address: "Your address here", hours: "7 am to 10:30 pm, every day" },
    { id: "second", letter: "B", name: "Second branch", address: "Your second address here", hours: "6 am to 11 pm, every day" },
  ],

  /*
   * stock: portions left at each branch. Leave a branch out when the dish doesn't run out. 0 means sold out.
   * art: [drawing, main colour]. Drawings: dosa, idli, vada, rice, bowl, bread, fry, glass, sweet.
   * leaf: true puts the dish on the leaf at the top of the page.
   */
  menu: [
    { group: "Tiffin", items: [
      { id: "masala-dosa", name: "Masala dosa", about: "Crisp dosa, potato filling, two chutneys", price: 90, veg: true, art: ["dosa", "#d98a2b"], leaf: true },
      { id: "ghee-karam-dosa", name: "Ghee karam dosa", about: "Red chilli paste and plenty of ghee", price: 110, veg: true, art: ["dosa", "#c65a22"] },
      { id: "idli", name: "Idli, 3 pieces", about: "Steamed rice cakes with sambar", price: 50, veg: true, art: ["idli", "#ffffff"], leaf: true },
      { id: "vada", name: "Medu vada, 2 pieces", about: "Urad dal, black pepper, curry leaves", price: 60, veg: true, art: ["vada", "#b8661f"], leaf: true, stock: { main: 4 } },
      { id: "pesarattu", name: "Pesarattu upma", about: "Green gram dosa folded over upma", price: 100, veg: true, art: ["dosa", "#9a9a35"], stock: { second: 0 } },
    ] },
    { group: "Rice and biryani", items: [
      { id: "veg-meals", name: "Andhra veg meals", about: "Rice, pappu, sambar, two curries, curd", price: 160, veg: true, art: ["rice", "#fff8e6"], leaf: true },
      { id: "chicken-biryani", name: "Chicken dum biryani", about: "Long-grain rice, with raita and salan", price: 260, veg: false, art: ["rice", "#e9a53a"], leaf: true, stock: { main: 12, second: 3 } },
      { id: "mutton-biryani", name: "Mutton dum biryani", about: "Slow-cooked on the bone", price: 340, veg: false, art: ["rice", "#cf7a2c"], stock: { main: 0, second: 8 } },
      { id: "pulihora", name: "Pulihora", about: "Tamarind rice with peanuts", price: 90, veg: true, art: ["rice", "#f2c530"] },
      { id: "curd-rice", name: "Curd rice", about: "Tempered with mustard and ginger", price: 80, veg: true, art: ["rice", "#ffffff"] },
    ] },
    { group: "Curries and starters", items: [
      { id: "gutti-vankaya", name: "Gutti vankaya", about: "Stuffed brinjal in peanut and sesame gravy", price: 180, veg: true, art: ["bowl", "#8a4a20"], leaf: true },
      { id: "paneer-butter", name: "Paneer butter masala", about: "Tomato and cashew gravy", price: 220, veg: true, art: ["bowl", "#e2662a"] },
      { id: "andhra-chicken", name: "Andhra chicken curry", about: "Hot, with fresh ground masala", price: 240, veg: false, art: ["bowl", "#a92f1b"] },
      { id: "chicken-65", name: "Chicken 65", about: "Fried with curry leaves and green chilli", price: 220, veg: false, art: ["fry", "#c23a1e"], leaf: true },
      { id: "gobi-65", name: "Gobi 65", about: "Cauliflower, fried crisp", price: 160, veg: true, art: ["fry", "#d9652a"] },
      { id: "parotta", name: "Parotta, 2 pieces", about: "Flaky layered bread", price: 60, veg: true, art: ["bread", "#e8bd78"] },
    ] },
    { group: "Sweets and drinks", items: [
      { id: "gulab-jamun", name: "Gulab jamun, 2 pieces", about: "Warm, in cardamom syrup", price: 70, veg: true, art: ["sweet", "#7e3514"] },
      { id: "filter-coffee", name: "Filter coffee", about: "Strong, in a steel tumbler", price: 35, veg: true, art: ["glass", "#a9683a"], leaf: true },
      { id: "majjiga", name: "Majjiga", about: "Spiced buttermilk, served cold", price: 30, veg: true, art: ["glass", "#fbfaf0"] },
    ] },
  ],

  // Shown at the very bottom, whatever name the demo is using. Set to null on a real restaurant's website.
  sample: "A demo website by Inkwink Labs. Orders here are not sent to a real restaurant.",
};

// The server reads this same file, so prices can't differ between the website and the bill.
if (typeof module !== "undefined") module.exports = RESTAURANT;
