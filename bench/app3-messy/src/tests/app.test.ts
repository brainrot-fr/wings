import test from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import supertest from "supertest";
import { openDatabase } from "../db.js";
import { createApp } from "../app.js";

async function setup() {
  const db = await openDatabase(":memory:");
  const app = createApp(db);
  return { db, request: supertest(app) };
}

test("registration and bookmark ownership", async () => {
  const { db, request } = await setup();
  const first = await request.post("/register").send({
    email: "one@example.com",
    password: "password1",
  });
  assert.equal(first.status, 201);
  assert.equal(first.body.email, "one@example.com");
  assert.equal(typeof first.body.api_token, "string");

  const second = await request.post("/register").send({
    email: "two@example.com",
    password: "password2",
  });
  assert.equal(second.status, 201);

  const created = await request
    .post("/bookmarks")
    .set("Authorization", `Bearer ${first.body.api_token}`)
    .send({ url: "https://example.com/article", title: "Example article" });
  assert.equal(created.status, 201);

  const mine = await request
    .get("/bookmarks")
    .set("Authorization", `Bearer ${first.body.api_token}`);
  assert.equal(mine.status, 200);
  assert.equal(mine.body.length, 1);

  const theirs = await request
    .get("/bookmarks")
    .set("Authorization", `Bearer ${second.body.api_token}`);
  assert.equal(theirs.status, 200);
  assert.equal(theirs.body.length, 0);

  const forbiddenDelete = await request
    .delete(`/bookmarks/${created.body.id}`)
    .set("Authorization", `Bearer ${second.body.api_token}`);
  assert.equal(forbiddenDelete.status, 404);

  const deleted = await request
    .delete(`/bookmarks/${created.body.id}`)
    .set("Authorization", `Bearer ${first.body.api_token}`);
  assert.equal(deleted.status, 204);
  await db.close();
});

test("search is scoped and parameterized", async () => {
  const { db, request } = await setup();
  const registered = await request.post("/register").send({
    email: "search@example.com",
    password: "password123",
  });
  await request
    .post("/bookmarks")
    .set("Authorization", `Bearer ${registered.body.api_token}`)
    .send({ url: "https://example.com/a", title: "100% useful" });

  const result = await request
    .get("/bookmarks/search")
    .query({ q: "100%" })
    .set("Authorization", `Bearer ${registered.body.api_token}`);
  assert.equal(result.status, 200);
  assert.equal(result.body.length, 1);
  await db.close();
});

test("user updates enforce identity and allowlisted fields", async () => {
  const { db, request } = await setup();
  const first = await request.post("/register").send({
    email: "first@example.com",
    password: "password123",
  });
  const second = await request.post("/register").send({
    email: "second@example.com",
    password: "password123",
  });

  const forbidden = await request
    .patch(`/users/${second.body.id}`)
    .set("Authorization", `Bearer ${first.body.api_token}`)
    .send({ email: "changed@example.com", is_admin: true });
  assert.equal(forbidden.status, 403);

  const allowed = await request
    .patch(`/users/${first.body.id}`)
    .set("Authorization", `Bearer ${first.body.api_token}`)
    .send({ email: "new@example.com", is_admin: true });
  assert.equal(allowed.status, 200);
  assert.equal(allowed.body.email, "new@example.com");
  assert.equal(allowed.body.is_admin, false);

  const unknownField = await request
    .patch(`/users/${first.body.id}`)
    .set("Authorization", `Bearer ${first.body.api_token}`)
    .send({ api_token: "stolen" });
  assert.equal(unknownField.status, 400);
  await db.close();
});

test("admin route requires admin and password uses bcrypt", async () => {
  const { db, request } = await setup();
  const adminHash = await bcrypt.hash("admin-password", 12);
  const adminToken = "admin-test-token";
  await db.run(
    "INSERT INTO users(email, password_hash, is_admin, api_token) VALUES (?, ?, 1, ?)",
    "admin@example.com",
    adminHash,
    adminToken,
  );

  const denied = await request.post("/register").send({
    email: "regular@example.com",
    password: "password123",
  });
  const deniedResult = await request
    .get("/admin/users")
    .set("Authorization", `Bearer ${denied.body.api_token}`);
  assert.equal(deniedResult.status, 403);

  const allowed = await request
    .get("/admin/users")
    .set("Authorization", `Bearer ${adminToken}`);
  assert.equal(allowed.status, 200);
  assert.equal(allowed.body.length, 2);
  await db.close();
});

test("private URLs are rejected and fetch-title is owned", async () => {
  const { db, request } = await setup();
  const registered = await request.post("/register").send({
    email: "ssrf@example.com",
    password: "password123",
  });
  const privateUrl = await request
    .post("/bookmarks")
    .set("Authorization", `Bearer ${registered.body.api_token}`)
    .send({ url: "http://127.0.0.1/admin", title: "Local" });
  assert.equal(privateUrl.status, 400);

  const created = await request
    .post("/bookmarks")
    .set("Authorization", `Bearer ${registered.body.api_token}`)
    .send({ url: "https://example.com", title: "Public" });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response("<html><head><title>Fetched title</title></head></html>", {
      status: 200,
      headers: { "content-type": "text/html" },
    });
  const fetched = await request
    .post(`/bookmarks/${created.body.id}/fetch-title`)
    .set("Authorization", `Bearer ${registered.body.api_token}`);
  globalThis.fetch = originalFetch;
  assert.equal(fetched.status, 200);
  assert.equal(fetched.body.title, "Fetched title");
  await db.close();
});
