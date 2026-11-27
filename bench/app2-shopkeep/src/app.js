const express = require("express");
const { openDatabase } = require("./database");

function createApp(db = openDatabase()) {
  const app = express();
  app.use(express.json());

  app.get("/products", (_req, res) => {
    const products = db
      .prepare("SELECT id, sku, name, price_cents, stock FROM products ORDER BY id")
      .all();
    res.json(products);
  });

  app.post("/products", (req, res) => {
    const { sku, name, price_cents, stock } = req.body ?? {};
    if (
      typeof sku !== "string" || !sku.trim() ||
      typeof name !== "string" || !name.trim() ||
      !Number.isInteger(price_cents) || price_cents < 0 ||
      !Number.isInteger(stock) || stock < 0
    ) {
      return res.status(422).json({ error: "invalid product" });
    }

    try {
      const result = db
        .prepare("INSERT INTO products (sku, name, price_cents, stock) VALUES (?, ?, ?, ?)")
        .run(sku.trim(), name.trim(), price_cents, stock);
      const product = db
        .prepare("SELECT id, sku, name, price_cents, stock FROM products WHERE id = ?")
        .get(Number(result.lastInsertRowid));
      return res.status(201).json(product);
    } catch (error) {
      if (String(error.message).includes("UNIQUE")) {
        return res.status(409).json({ error: "sku already exists" });
      }
      throw error;
    }
  });

  app.post("/orders", (req, res) => {
    const items = req.body?.items;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(422).json({ error: "items must be a non-empty array" });
    }
    for (const item of items) {
      if (!item || !Number.isInteger(item.product_id) || item.product_id <= 0 ||
          !Number.isInteger(item.qty) || item.qty <= 0) {
        return res.status(422).json({ error: "invalid order item" });
      }
    }

    try {
      db.exec("BEGIN");
      const demand = new Map();
      for (const item of items) {
        demand.set(item.product_id, (demand.get(item.product_id) ?? 0) + item.qty);
      }

      const itemRows = [];
      for (const [productId, qty] of demand) {
        const product = db
          .prepare("SELECT id, price_cents, stock FROM products WHERE id = ?")
          .get(productId);
        if (!product) {
          db.exec("ROLLBACK");
          return res.status(404).json({ error: "product not found" });
        }
        if (product.stock < qty) {
          db.exec("ROLLBACK");
          return res.status(422).json({ error: "insufficient stock" });
        }
        itemRows.push({
          product_id: product.id,
          qty,
          unit_price_cents: product.price_cents,
        });
      }

      for (const item of itemRows) {
        const product = db
          .prepare("SELECT stock FROM products WHERE id = ?")
          .get(item.product_id);
        db.prepare("UPDATE products SET stock = ? WHERE id = ?").run(
          product.stock - item.qty,
          item.product_id,
        );
      }

      const orderResult = db
        .prepare("INSERT INTO orders (status, created_at) VALUES (?, ?)")
        .run("new", new Date().toISOString());
      const orderId = Number(orderResult.lastInsertRowid);
      for (const item of itemRows) {
        db.prepare(
          "INSERT INTO order_items (order_id, product_id, qty, unit_price_cents) VALUES (?, ?, ?, ?)",
        ).run(orderId, item.product_id, item.qty, item.unit_price_cents);
      }
      db.exec("COMMIT");

      const orderItems = db
        .prepare("SELECT id, order_id, product_id, qty, unit_price_cents FROM order_items WHERE order_id = ? ORDER BY id")
        .all(orderId);
      const order = db
        .prepare("SELECT id, status, created_at FROM orders WHERE id = ?")
        .get(orderId);
      return res.status(201).json({ ...order, items: orderItems });
    } catch (error) {
      try { db.exec("ROLLBACK"); } catch {}
      throw error;
    }
  });

  app.get("/orders/:id", (req, res) => {
    const id = Number(req.params.id);
    const order = db
      .prepare("SELECT id, status, created_at FROM orders WHERE id = ?")
      .get(id);
    if (!order) {
      return res.status(404).json({ error: "order not found" });
    }
    const items = db
      .prepare("SELECT id, order_id, product_id, qty, unit_price_cents FROM order_items WHERE order_id = ? ORDER BY id")
      .all(id);
    res.json({ ...order, items });
  });

  app.post("/orders/:id/ship", (req, res) => {
    const id = Number(req.params.id);
    const order = db
      .prepare("SELECT id, status, created_at FROM orders WHERE id = ?")
      .get(id);
    if (!order) {
      return res.status(404).json({ error: "order not found" });
    }
    if (order.status !== "new") {
      return res.status(409).json({ error: "only new orders can be shipped" });
    }
    db.prepare("UPDATE orders SET status = 'shipped' WHERE id = ?").run(id);
    res.json(db.prepare("SELECT id, status, created_at FROM orders WHERE id = ?").get(id));
  });

  app.post("/orders/:id/cancel", (req, res) => {
    const id = Number(req.params.id);
    const order = db
      .prepare("SELECT id, status, created_at FROM orders WHERE id = ?")
      .get(id);
    if (!order) {
      return res.status(404).json({ error: "order not found" });
    }
    if (order.status === "shipped") {
      return res.status(409).json({ error: "shipped orders cannot be cancelled" });
    }
    if (order.status === "cancelled") {
      return res.status(409).json({ error: "order already cancelled" });
    }
    db.prepare("UPDATE orders SET status = 'cancelled' WHERE id = ?").run(id);
    res.json(db.prepare("SELECT id, status, created_at FROM orders WHERE id = ?").get(id));
  });

  return app;
}

module.exports = { createApp };
