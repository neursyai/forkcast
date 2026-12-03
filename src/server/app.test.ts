import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Database } from "bun:sqlite";
import { createApp } from "./app";
import { openDb, recordEvent } from "./db";

let dir: string;
let db: Database;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "app-test-"));
  db = openDb(join(dir, "app.db"));
});

afterEach(() => {
  db.close(); // close before deleting: Windows refuses to delete an open file
  rmSync(dir, { recursive: true, force: true });
});

test("health answers ok", async () => {
  const res = await createApp(db).request("/health");
  expect(res.status).toBe(200);
  expect(await res.text()).toBe("ok");
});

test("events are counted by type, with zeros for types not seen", async () => {
  expect(await (await createApp(db).request("/api/events/count")).json()).toEqual({ opened: 0 });
  recordEvent(db, "opened");
  recordEvent(db, "opened");
  expect(await (await createApp(db).request("/api/events/count")).json()).toEqual({ opened: 2 });
});

test("stats prints the same format with no database at all", () => {
  const empty = mkdtempSync(join(tmpdir(), "stats-test-"));
  try {
    const p = Bun.spawnSync(["bun", "scripts/stats.ts"], { env: { ...process.env, DATA_DIR: empty }, stdout: "pipe" });
    expect(p.stdout.toString().trim()).toBe("opened 0");
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
});

const jsonRequest = (method: string, body: unknown) => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

test("recipes can be added and read back", async () => {
  const app = createApp(db);
  const response = await app.request(
    "/api/recipes",
    jsonRequest("POST", { name: "Soup", ingredients: [{ name: "Carrot", quantity: 2, unit: "pcs" }] }),
  );
  expect(response.status).toBe(201);
  expect(await response.json()).toEqual({
    id: 1,
    name: "Soup",
    ingredients: [{ name: "Carrot", quantity: 2, unit: "pcs" }],
  });
  expect(await (await app.request("/api/recipes")).json()).toEqual([
    { id: 1, name: "Soup", ingredients: [{ name: "Carrot", quantity: 2, unit: "pcs" }] },
  ]);
});

test.each([
  ["blank recipe name", { name: " ", ingredients: [{ name: "Carrot" }] }],
  ["no ingredients", { name: "Soup", ingredients: [] }],
  ["blank ingredient name", { name: "Soup", ingredients: [{ name: " " }] }],
  ["negative quantity", { name: "Soup", ingredients: [{ name: "Carrot", quantity: -1 }] }],
])("recipe validation rejects %s", async (_name, body) => {
  expect((await createApp(db).request("/api/recipes", jsonRequest("POST", body))).status).toBe(400);
});

test("recipe validation rejects a non-finite JSON quantity", async () => {
  const response = await createApp(db).request("/api/recipes", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: '{"name":"Soup","ingredients":[{"name":"Carrot","quantity":1e400}]}',
  });
  expect(response.status).toBe(400);
});

test("malformed JSON returns a client error", async () => {
  const response = await createApp(db).request("/api/recipes", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{",
  });
  expect(response.status).toBe(400);
});

test("planned recipes produce one combined grocery list", async () => {
  const app = createApp(db);
  const first = (await (
    await app.request(
      "/api/recipes",
      jsonRequest("POST", { name: "Pasta", ingredients: [{ name: " Tomato ", quantity: 2, unit: "pcs" }] }),
    )
  ).json()) as { id: number };
  const second = (await (
    await app.request(
      "/api/recipes",
      jsonRequest("POST", {
        name: "Salad",
        ingredients: [
          { name: "tomato", quantity: 1, unit: "PCS" },
          { name: "Tomato", quantity: 300, unit: "g" },
        ],
      }),
    )
  ).json()) as { id: number };

  for (const entry of [
    { weekday: 0, recipeId: first.id },
    { weekday: 0, recipeId: second.id },
    { weekday: 3, recipeId: first.id },
  ]) {
    expect((await app.request("/api/plan", jsonRequest("POST", entry))).status).toBe(201);
  }

  expect(await (await app.request("/api/plan")).json()).toHaveLength(3);
  expect(await (await app.request("/api/grocery")).json()).toEqual([
    { name: "Tomato", quantity: 5, unit: "pcs" },
    { name: "Tomato", quantity: 300, unit: "g" },
  ]);
});

test("planning rejects an unknown recipe", async () => {
  const response = await createApp(db).request("/api/plan", jsonRequest("POST", { weekday: 1, recipeId: 999 }));
  expect(response.status).toBe(404);
});

test("recipes, plan and grocery list persist when the database is reopened", async () => {
  const path = join(dir, "app.db");
  let app = createApp(db);
  const recipe = (await (
    await app.request(
      "/api/recipes",
      jsonRequest("POST", { name: "Toast", ingredients: [{ name: "Bread", quantity: 2, unit: "slices" }] }),
    )
  ).json()) as { id: number };
  await app.request("/api/plan", jsonRequest("POST", { weekday: 6, recipeId: recipe.id }));

  db.close();
  db = openDb(path);
  app = createApp(db);
  expect(await (await app.request("/api/recipes")).json()).toHaveLength(1);
  expect(await (await app.request("/api/plan")).json()).toEqual([{ id: 1, weekday: 6, recipeId: 1 }]);
  expect(await (await app.request("/api/grocery")).json()).toEqual([
    { name: "Bread", quantity: 2, unit: "slices" },
  ]);
});
