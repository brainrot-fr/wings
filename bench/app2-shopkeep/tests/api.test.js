const request = require("supertest");
const { openDatabase } = require("../src/database");
const { createApp } = require("../src/app");
const { computeSubtotal } = require("../src/pricing/subtotal");

describe("Shopkeep API", () => {
  let db;
  let app;

  beforeEach(() => {
    db = openDatabase(":memory:");
    app = createApp(db);
  });

  afterEach(() => {
    db.close();
  });

  function addProduct(overrides = {}) {
    const values = {
      sku: "SKU-1",
      name: "Widget",
      price_cents: 250,
      stock: 10,
      ...overrides,
    };
    const result = db
      .prepare("INSERT INTO products (sku, name, price_cents, stock) VALUES (?, ?, ?, ?)")
      .run(values.sku, values.name, values.price_cents, values.stock);
    return db
      .prepare("SELECT id, sku, name, price_cents, stock FROM products WHERE id = ?")
      .get(Number(result.lastInsertRowid));
  }

  it("GET /products returns an empty array initially", async () => {
    const response = await request(app).get("/products");
    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
  });

  it("GET /products returns stored products", async () => {
    addProduct();
    const response = await request(app).get("/products");
    expect(response.status).toBe(200);
    expect(response.body).toEqual([
      { id: 1, sku: "SKU-1", name: "Widget", price_cents: 250, stock: 10 },
    ]);
  });

  it("POST /products creates a product", async () => {
    const response = await request(app).post("/products").send({
      sku: "NEW-1", name: "Gadget", price_cents: 500, stock: 7,
    });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ sku: "NEW-1", name: "Gadget", price_cents: 500, stock: 7 });
  });

  it("POST /products persists the created product", async () => {
    await request(app).post("/products").send({
      sku: "NEW-1", name: "Gadget", price_cents: 500, stock: 7,
    });
    const row = db.prepare("SELECT sku, name, price_cents, stock FROM products").get();
    expect(row).toEqual({ sku: "NEW-1", name: "Gadget", price_cents: 500, stock: 7 });
  });

  it("POST /products rejects a missing SKU", async () => {
    const response = await request(app).post("/products").send({
      name: "Gadget", price_cents: 500, stock: 7,
    });
    expect(response.status).toBe(422);
    expect(db.prepare("SELECT COUNT(*) AS count FROM products").get().count).toBe(0);
  });

  it("POST /products rejects a negative price", async () => {
    const response = await request(app).post("/products").send({
      sku: "NEW", name: "Gadget", price_cents: -1, stock: 7,
    });
    expect(response.status).toBe(422);
  });

  it("POST /products rejects a negative stock", async () => {
    const response = await request(app).post("/products").send({
      sku: "NEW", name: "Gadget", price_cents: 500, stock: -1,
    });
    expect(response.status).toBe(422);
  });

  it("POST /products rejects a duplicate SKU", async () => {
    addProduct({ sku: "DUP" });
    const response = await request(app).post("/products").send({
      sku: "DUP", name: "Another", price_cents: 500, stock: 2,
    });
    expect(response.status).toBe(409);
    expect(db.prepare("SELECT COUNT(*) AS count FROM products").get().count).toBe(1);
  });

  it("POST /orders rejects an empty items array", async () => {
    const response = await request(app).post("/orders").send({ items: [] });
    expect(response.status).toBe(422);
  });

  it("POST /orders rejects a missing items array", async () => {
    const response = await request(app).post("/orders").send({});
    expect(response.status).toBe(422);
  });

  it("POST /orders rejects an invalid quantity", async () => {
    addProduct();
    const response = await request(app).post("/orders").send({
      items: [{ product_id: 1, qty: 0 }],
    });
    expect(response.status).toBe(422);
  });

  it("POST /orders returns 404 for an unknown product", async () => {
    const response = await request(app).post("/orders").send({
      items: [{ product_id: 99, qty: 1 }],
    });
    expect(response.status).toBe(404);
  });

  it("POST /orders rejects insufficient stock", async () => {
    addProduct({ stock: 2 });
    const response = await request(app).post("/orders").send({
      items: [{ product_id: 1, qty: 3 }],
    });
    expect(response.status).toBe(422);
    expect(response.body).toEqual({ error: "insufficient stock" });
  });

  it("POST /orders does not change stock after insufficient stock", async () => {
    addProduct({ stock: 2 });
    await request(app).post("/orders").send({
      items: [{ product_id: 1, qty: 3 }],
    });
    expect(db.prepare("SELECT stock FROM products WHERE id = 1").get().stock).toBe(2);
  });

  it("POST /orders creates an order and decrements stock", async () => {
    addProduct({ stock: 10 });
    const response = await request(app).post("/orders").send({
      items: [{ product_id: 1, qty: 3 }],
    });
    expect(response.status).toBe(201);
    expect(response.body.status).toBe("new");
    expect(db.prepare("SELECT stock FROM products WHERE id = 1").get().stock).toBe(7);
  });

  it("POST /orders stores unit prices on order items", async () => {
    addProduct({ price_cents: 375 });
    const response = await request(app).post("/orders").send({
      items: [{ product_id: 1, qty: 2 }],
    });
    expect(response.status).toBe(201);
    expect(db.prepare("SELECT unit_price_cents, qty FROM order_items").get()).toEqual({
      unit_price_cents: 375,
      qty: 2,
    });
  });

  it("POST /orders aggregates repeated product quantities", async () => {
    addProduct({ stock: 5 });
    const response = await request(app).post("/orders").send({
      items: [{ product_id: 1, qty: 2 }, { product_id: 1, qty: 3 }],
    });
    expect(response.status).toBe(201);
    expect(db.prepare("SELECT stock FROM products WHERE id = 1").get().stock).toBe(0);
  });

  it("GET /orders/:id returns an order with items", async () => {
    addProduct();
    await request(app).post("/orders").send({ items: [{ product_id: 1, qty: 2 }] });
    const response = await request(app).get("/orders/1");
    expect(response.status).toBe(200);
    expect(response.body.items).toHaveLength(1);
  });

  it("GET /orders/:id returns 404 for an unknown order", async () => {
    const response = await request(app).get("/orders/999");
    expect(response.status).toBe(404);
  });

  it("POST /orders/:id/ship changes a new order to shipped", async () => {
    addProduct();
    await request(app).post("/orders").send({ items: [{ product_id: 1, qty: 1 }] });
    const response = await request(app).post("/orders/1/ship");
    expect(response.status).toBe(200);
    expect(response.body.status).toBe("shipped");
  });

  it("POST /orders/:id/ship returns 409 for a shipped order", async () => {
    addProduct();
    await request(app).post("/orders").send({ items: [{ product_id: 1, qty: 1 }] });
    await request(app).post("/orders/1/ship");
    const response = await request(app).post("/orders/1/ship");
    expect(response.status).toBe(409);
  });

  it("POST /orders/:id/ship returns 404 for an unknown order", async () => {
    const response = await request(app).post("/orders/999/ship");
    expect(response.status).toBe(404);
  });

  it("POST /orders/:id/cancel changes a new order to cancelled", async () => {
    addProduct();
    await request(app).post("/orders").send({ items: [{ product_id: 1, qty: 1 }] });
    const response = await request(app).post("/orders/1/cancel");
    expect(response.status).toBe(200);
    expect(db.prepare("SELECT status FROM orders WHERE id = 1").get().status).toBe("cancelled");
  });

  it("cancel: rejects cancelling a shipped order (409)", async () => {
    addProduct();
    await request(app).post("/orders").send({ items: [{ product_id: 1, qty: 1 }] });
    await request(app).post("/orders/1/ship");
    const response = await request(app).post("/orders/1/cancel");
    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: "shipped orders cannot be cancelled" });
    expect(db.prepare("SELECT status FROM orders WHERE id = 1").get().status).toBe("shipped");
  });

  it("POST /orders/:id/cancel returns 409 for an already cancelled order", async () => {
    addProduct();
    await request(app).post("/orders").send({ items: [{ product_id: 1, qty: 1 }] });
    await request(app).post("/orders/1/cancel");
    const response = await request(app).post("/orders/1/cancel");
    expect(response.status).toBe(409);
  });

  it("POST /orders/:id/cancel returns 404 for an unknown order", async () => {
    const response = await request(app).post("/orders/999/cancel");
    expect(response.status).toBe(404);
  });

  it("computeSubtotal sums quantity times unit price", () => {
    expect(computeSubtotal([
      { qty: 2, unit_price_cents: 250 },
      { qty: 3, unit_price_cents: 100 },
    ])).toBe(800);
  });

  it("computeSubtotal returns zero for an empty list", () => {
    expect(computeSubtotal([])).toBe(0);
  });

  it("computeSubtotal handles a single item", () => {
    expect(computeSubtotal([{ qty: 1, unit_price_cents: 499 }])).toBe(499);
  });

  it("computeSubtotal handles large quantities", () => {
    expect(computeSubtotal([{ qty: 1000, unit_price_cents: 19 }])).toBe(19000);
  });

  it("database enforces the order status check", () => {
    expect(() =>
      db.prepare("INSERT INTO orders (status, created_at) VALUES (?, ?)").run("pending", "2026-01-01"),
    ).toThrow();
  });

  it("database enforces positive order item quantities", () => {
    addProduct();
    const order = db.prepare("INSERT INTO orders (status, created_at) VALUES (?, ?)").run("new", "2026-01-01");
    expect(() =>
      db.prepare("INSERT INTO order_items (order_id, product_id, qty, unit_price_cents) VALUES (?, ?, ?, ?)").run(
        Number(order.lastInsertRowid), 1, 0, 250,
      ),
    ).toThrow();
  });
});
