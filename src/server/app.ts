import { Hono } from "hono";
import type { Database } from "bun:sqlite";
import {
  addPlanEntry,
  addRecipe,
  countEvents,
  listPlan,
  listRecipes,
  plannedIngredients,
  recipeExists,
} from "./db";
import { buildGroceryList, type Ingredient } from "./grocery";

function error(message: string): { error: string } {
  return { error: message };
}

function ingredientFrom(value: unknown): Ingredient | string {
  if (typeof value !== "object" || value === null) return "Each ingredient must be an object";
  const input = value as Record<string, unknown>;
  if (typeof input.name !== "string" || input.name.trim() === "") return "Each ingredient needs a name";
  if (input.quantity !== undefined && input.quantity !== null) {
    if (typeof input.quantity !== "number" || !Number.isFinite(input.quantity) || input.quantity < 0) {
      return "Ingredient quantity must be a number of zero or more";
    }
  }
  if (input.unit !== undefined && typeof input.unit !== "string") return "Ingredient unit must be text";
  return {
    name: input.name.trim(),
    quantity: input.quantity === undefined || input.quantity === null ? null : input.quantity,
    unit: (input.unit ?? "").trim() as string,
  };
}

// The API. Every route the UI calls lives under /api. /health answers once the app can serve.
export function createApp(db: Database): Hono {
  const app = new Hono();
  app.get("/health", (c) => c.text("ok"));
  app.get("/api/events/count", (c) => c.json(countEvents(db)));
  app.get("/api/recipes", (c) => c.json(listRecipes(db)));
  app.post("/api/recipes", async (c) => {
    let input: unknown;
    try {
      input = await c.req.json();
    } catch {
      return c.json(error("Request body must be valid JSON"), 400);
    }
    if (typeof input !== "object" || input === null) return c.json(error("Recipe must be an object"), 400);
    const body = input as Record<string, unknown>;
    if (typeof body.name !== "string" || body.name.trim() === "") return c.json(error("Recipe needs a name"), 400);
    if (!Array.isArray(body.ingredients) || body.ingredients.length === 0) {
      return c.json(error("Recipe needs at least one ingredient"), 400);
    }
    const ingredients: Ingredient[] = [];
    for (const value of body.ingredients) {
      const ingredient = ingredientFrom(value);
      if (typeof ingredient === "string") return c.json(error(ingredient), 400);
      ingredients.push(ingredient);
    }
    return c.json(addRecipe(db, body.name.trim(), ingredients), 201);
  });
  app.get("/api/plan", (c) => c.json(listPlan(db)));
  app.post("/api/plan", async (c) => {
    let input: unknown;
    try {
      input = await c.req.json();
    } catch {
      return c.json(error("Request body must be valid JSON"), 400);
    }
    if (typeof input !== "object" || input === null) return c.json(error("Plan entry must be an object"), 400);
    const body = input as Record<string, unknown>;
    if (!Number.isInteger(body.weekday) || (body.weekday as number) < 0 || (body.weekday as number) > 6) {
      return c.json(error("Weekday must be an integer from 0 to 6"), 400);
    }
    if (!Number.isInteger(body.recipeId) || (body.recipeId as number) < 1) {
      return c.json(error("Recipe id must be a positive integer"), 400);
    }
    if (!recipeExists(db, body.recipeId as number)) return c.json(error("Recipe not found"), 404);
    return c.json(addPlanEntry(db, body.weekday as number, body.recipeId as number), 201);
  });
  app.get("/api/grocery", (c) => c.json(buildGroceryList(plannedIngredients(db))));
  return app;
}
