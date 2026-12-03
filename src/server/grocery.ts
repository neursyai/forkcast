export type Ingredient = { name: string; quantity: number | null; unit: string };
export type GroceryLine = Ingredient;

/** Build one deterministic list. Each inner array is one occurrence of a planned recipe. */
export function buildGroceryList(planned: readonly (readonly Ingredient[])[]): GroceryLine[] {
  const lines = new Map<string, GroceryLine>();

  for (const ingredients of planned) {
    for (const ingredient of ingredients) {
      const name = ingredient.name.trim();
      const unit = ingredient.unit.trim();
      const quantityKind = ingredient.quantity === null ? "none" : "quantity";
      const key = `${name.toLowerCase()}\0${unit.toLowerCase()}\0${quantityKind}`;
      const existing = lines.get(key);

      if (!existing) {
        lines.set(key, { name, quantity: ingredient.quantity, unit });
      } else if (existing.quantity !== null && ingredient.quantity !== null) {
        existing.quantity = Math.round((existing.quantity + ingredient.quantity) * 1_000_000) / 1_000_000;
      }
    }
  }

  return [...lines.values()];
}
