import { useEffect, useState, type CSSProperties, type FormEvent } from "react";

type Ingredient = { name: string; quantity: number | null; unit: string };
type Recipe = { id: number; name: string; ingredients: Ingredient[] };
type PlanEntry = { id: number; weekday: number; recipeId: number };
type IngredientDraft = { name: string; quantity: string; unit: string };

const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const emptyIngredient = (): IngredientDraft => ({ name: "", quantity: "", unit: "" });
const fieldStyle: CSSProperties = { boxSizing: "border-box", minWidth: 0, width: "100%", padding: "0.6rem", border: "1px solid #aaa", borderRadius: 6 };
const buttonStyle: CSSProperties = { padding: "0.6rem 0.85rem", border: 0, borderRadius: 6, background: "#275d38", color: "white", cursor: "pointer" };
const sectionStyle: CSSProperties = { boxSizing: "border-box", maxWidth: "100%", background: "white", border: "1px solid #ddd", borderRadius: 10, padding: "1rem", marginBottom: "1rem" };

async function responseJson<T>(response: Response): Promise<T> {
  const body = (await response.json()) as T | { error?: string };
  if (!response.ok) throw new Error("error" in (body as object) ? (body as { error?: string }).error : "Request failed");
  return body as T;
}

export function App() {
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [plan, setPlan] = useState<PlanEntry[]>([]);
  const [grocery, setGrocery] = useState<Ingredient[]>([]);
  const [recipeName, setRecipeName] = useState("");
  const [ingredients, setIngredients] = useState<IngredientDraft[]>([emptyIngredient()]);
  const [selections, setSelections] = useState<Record<number, string>>({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void Promise.all([
      fetch("/api/recipes").then((response) => responseJson<Recipe[]>(response)),
      fetch("/api/plan").then((response) => responseJson<PlanEntry[]>(response)),
      fetch("/api/grocery").then((response) => responseJson<Ingredient[]>(response)),
    ])
      .then(([loadedRecipes, loadedPlan, loadedGrocery]) => {
        setRecipes(loadedRecipes);
        setPlan(loadedPlan);
        setGrocery(loadedGrocery);
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Could not load your plan"))
      .finally(() => setLoading(false));
  }, []);

  const changeIngredient = (index: number, field: keyof IngredientDraft, value: string) => {
    setIngredients((current) => current.map((ingredient, i) => (i === index ? { ...ingredient, [field]: value } : ingredient)));
  };

  const saveRecipe = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    try {
      const created = await responseJson<Recipe>(
        await fetch("/api/recipes", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            name: recipeName,
            ingredients: ingredients.map((ingredient) => ({
              name: ingredient.name,
              quantity: ingredient.quantity === "" ? null : Number(ingredient.quantity),
              unit: ingredient.unit,
            })),
          }),
        }),
      );
      setRecipes((current) => [...current, created]);
      setRecipeName("");
      setIngredients([emptyIngredient()]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save the recipe");
    }
  };

  const addToDay = async (weekday: number) => {
    const recipeId = Number(selections[weekday] ?? recipes[0]?.id);
    if (!recipeId) return;
    setError("");
    try {
      const created = await responseJson<PlanEntry>(
        await fetch("/api/plan", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ weekday, recipeId }),
        }),
      );
      setPlan((current) => [...current, created]);
      setGrocery(await responseJson<Ingredient[]>(await fetch("/api/grocery")));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update the plan");
    }
  };

  return (
    <main style={{ boxSizing: "border-box", width: "100%", fontFamily: "system-ui, sans-serif", maxWidth: 760, margin: "0 auto", padding: "1rem", color: "#17231b", overflowWrap: "anywhere" }}>
      <header style={{ marginBottom: "1.5rem" }}>
        <h1 style={{ marginBottom: "0.25rem" }}>Forkcast</h1>
        <p style={{ margin: 0 }}>Plan dinner. Get one grocery list.</p>
      </header>

      {error && <p role="alert" style={{ background: "#ffe8e8", border: "1px solid #c66", borderRadius: 6, padding: "0.75rem" }}>{error}</p>}
      {loading ? <p>Loading…</p> : null}

      <section style={sectionStyle} aria-labelledby="recipe-heading">
        <h2 id="recipe-heading" style={{ marginTop: 0 }}>Add recipe</h2>
        <form onSubmit={saveRecipe}>
          <label style={{ display: "grid", gap: "0.3rem", marginBottom: "1rem" }}>
            Recipe name
            <input value={recipeName} onChange={(event) => setRecipeName(event.target.value)} style={fieldStyle} required />
          </label>
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend style={{ fontWeight: 600, marginBottom: "0.5rem" }}>Ingredients</legend>
            {ingredients.map((ingredient, index) => (
              <div key={index} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(5.5rem, 1fr))", gap: "0.5rem", marginBottom: "0.75rem" }}>
                <label style={{ display: "grid", gap: "0.25rem", minWidth: 0 }}>
                  Name
                  <input value={ingredient.name} onChange={(event) => changeIngredient(index, "name", event.target.value)} style={fieldStyle} required />
                </label>
                <label style={{ display: "grid", gap: "0.25rem", minWidth: 0 }}>
                  Quantity
                  <input type="number" min="0" step="any" value={ingredient.quantity} onChange={(event) => changeIngredient(index, "quantity", event.target.value)} style={fieldStyle} />
                </label>
                <label style={{ display: "grid", gap: "0.25rem", minWidth: 0 }}>
                  Unit
                  <input value={ingredient.unit} onChange={(event) => changeIngredient(index, "unit", event.target.value)} style={fieldStyle} />
                </label>
              </div>
            ))}
          </fieldset>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
            <button type="button" onClick={() => setIngredients((current) => [...current, emptyIngredient()])} style={{ ...buttonStyle, background: "#526158" }}>Add ingredient</button>
            <button type="submit" style={buttonStyle}>Save recipe</button>
          </div>
        </form>
      </section>

      <section style={sectionStyle} aria-labelledby="week-heading">
        <h2 id="week-heading" style={{ marginTop: 0 }}>Week</h2>
        {days.map((day, weekday) => {
          const entries = plan.filter((entry) => entry.weekday === weekday);
          return (
            <article key={day} style={{ borderTop: weekday === 0 ? 0 : "1px solid #ddd", padding: "0.85rem 0" }}>
              <h3 style={{ margin: "0 0 0.4rem" }}>{day}</h3>
              {entries.length === 0 ? <p style={{ margin: "0 0 0.6rem", color: "#5b655e" }}>Nothing planned</p> : (
                <ul style={{ marginTop: 0 }}>{entries.map((entry) => <li key={entry.id}>{recipes.find((recipe) => recipe.id === entry.recipeId)?.name ?? "Unknown recipe"}</li>)}</ul>
              )}
              <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
                <label style={{ display: "grid", gap: "0.25rem", flex: "1 1 12rem" }}>
                  Recipe
                  <select value={selections[weekday] ?? recipes[0]?.id ?? ""} onChange={(event) => setSelections((current) => ({ ...current, [weekday]: event.target.value }))} style={fieldStyle} disabled={recipes.length === 0}>
                    {recipes.length === 0 ? <option value="">Add a recipe first</option> : null}
                    {recipes.map((recipe) => <option key={recipe.id} value={recipe.id}>{recipe.name}</option>)}
                  </select>
                </label>
                <button type="button" onClick={() => void addToDay(weekday)} disabled={recipes.length === 0} style={{ ...buttonStyle, alignSelf: "end" }}>Add</button>
              </div>
            </article>
          );
        })}
      </section>

      <section style={sectionStyle} aria-labelledby="grocery-heading">
        <h2 id="grocery-heading" style={{ marginTop: 0 }}>Grocery list</h2>
        {grocery.length === 0 ? <p>Your list will appear when you add a recipe to the week.</p> : (
          <ul>{grocery.map((line, index) => (
            <li key={`${line.name}-${line.unit}-${line.quantity === null ? "none" : "quantity"}-${index}`}>
              {[line.quantity, line.unit, line.name].filter((part) => part !== null && part !== "").join(" ")}
            </li>
          ))}</ul>
        )}
      </section>
    </main>
  );
}
