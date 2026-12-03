import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { Ingredient } from "./grocery";

export type Recipe = { id: number; name: string; ingredients: Ingredient[] };
export type PlanEntry = { id: number; weekday: number; recipeId: number };

// Every event the app records, named once. The server writes them and `bun run stats` reads them,
// so both import this list instead of typing the strings. Add your product's events here.
export const EVENT_TYPES = ["opened"] as const;
export type EventType = (typeof EVENT_TYPES)[number];

// One SQLite file holds the app's data. Tables are created here, and schema changes
// are additive: add a table or a column, never drop or rename one.
export function openDb(path: string): Database {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path, { create: true });
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(`CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL,
    at TEXT NOT NULL
  );`);
  db.exec(`CREATE TABLE IF NOT EXISTS recipes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    ingredients TEXT NOT NULL
  );`);
  db.exec(`CREATE TABLE IF NOT EXISTS plan_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
    recipe_id INTEGER NOT NULL REFERENCES recipes(id)
  );`);
  return db;
}

type RecipeRow = { id: number; name: string; ingredients: string };

function toRecipe(row: RecipeRow): Recipe {
  return { id: row.id, name: row.name, ingredients: JSON.parse(row.ingredients) as Ingredient[] };
}

export function listRecipes(db: Database): Recipe[] {
  return (db.query("SELECT id, name, ingredients FROM recipes ORDER BY id").all() as RecipeRow[]).map(toRecipe);
}

export function addRecipe(db: Database, name: string, ingredients: Ingredient[]): Recipe {
  const result = db.query("INSERT INTO recipes (name, ingredients) VALUES (?, ?)").run(name, JSON.stringify(ingredients));
  return { id: Number(result.lastInsertRowid), name, ingredients };
}

export function recipeExists(db: Database, id: number): boolean {
  return db.query("SELECT 1 FROM recipes WHERE id = ?").get(id) !== null;
}

export function listPlan(db: Database): PlanEntry[] {
  const rows = db.query("SELECT id, weekday, recipe_id FROM plan_entries ORDER BY id").all() as {
    id: number;
    weekday: number;
    recipe_id: number;
  }[];
  return rows.map((row) => ({ id: row.id, weekday: row.weekday, recipeId: row.recipe_id }));
}

export function addPlanEntry(db: Database, weekday: number, recipeId: number): PlanEntry {
  const result = db.query("INSERT INTO plan_entries (weekday, recipe_id) VALUES (?, ?)").run(weekday, recipeId);
  return { id: Number(result.lastInsertRowid), weekday, recipeId };
}

export function plannedIngredients(db: Database): Ingredient[][] {
  const rows = db
    .query(`SELECT recipes.ingredients
      FROM plan_entries
      JOIN recipes ON recipes.id = plan_entries.recipe_id
      ORDER BY plan_entries.id`)
    .all() as { ingredients: string }[];
  return rows.map((row) => JSON.parse(row.ingredients) as Ingredient[]);
}

export function recordEvent(db: Database, type: EventType, at = new Date()): void {
  db.query("INSERT INTO events (type, at) VALUES (?, ?)").run(type, at.toISOString());
}

/** How many events of each type were recorded. Types with none still appear, with 0. */
export function countEvents(db: Database): Record<EventType, number> {
  const counts = Object.fromEntries(EVENT_TYPES.map((t) => [t, 0])) as Record<EventType, number>;
  const rows = db.query("SELECT type, COUNT(*) AS n FROM events GROUP BY type").all() as { type: string; n: number }[];
  for (const row of rows) {
    if ((EVENT_TYPES as readonly string[]).includes(row.type)) counts[row.type as EventType] = row.n;
  }
  return counts;
}
