import { describe, expect, test } from "bun:test";
import { buildGroceryList, type Ingredient } from "./grocery";

const ingredient = (name: string, quantity: number | null, unit: string): Ingredient => ({ name, quantity, unit });

describe("buildGroceryList", () => {
  test.each([
    {
      name: "combines matching names regardless of case and surrounding spaces",
      planned: [[ingredient(" Carrot ", 1, "kg")], [ingredient("carrot", 2, "kg")]],
      expected: [ingredient("Carrot", 3, "kg")],
    },
    {
      name: "combines units regardless of case and surrounding spaces",
      planned: [[ingredient("Flour", 100, "G")], [ingredient("flour", 50, " g ")]],
      expected: [ingredient("Flour", 150, "G")],
    },
    {
      name: "keeps different units as separate lines",
      planned: [[ingredient("Milk", 1, "l"), ingredient("milk", 200, "ml")]],
      expected: [ingredient("Milk", 1, "l"), ingredient("milk", 200, "ml")],
    },
    {
      name: "keeps quantity-less lines separate from numeric lines and collapses them together",
      planned: [[ingredient("Salt", null, "tsp"), ingredient("salt", 1, "tsp")], [ingredient(" salt ", null, " tsp ")]],
      expected: [ingredient("Salt", null, "tsp"), ingredient("salt", 1, "tsp")],
    },
    {
      name: "counts a recipe each time it is planned",
      planned: [[ingredient("Onion", 1, "")], [ingredient("Onion", 1, "")]],
      expected: [ingredient("Onion", 2, "")],
    },
    {
      name: "rounds ordinary decimal sums",
      planned: [[ingredient("Spice", 0.1, "g"), ingredient("spice", 0.2, "g")]],
      expected: [ingredient("Spice", 0.3, "g")],
    },
    { name: "returns an empty list for an empty plan", planned: [], expected: [] },
  ])("$name", ({ planned, expected }) => {
    expect(buildGroceryList(planned)).toEqual([...expected]);
  });

  test("every input ingredient is represented by a matching output line", () => {
    const planned = [[ingredient("Rice", 1, "kg"), ingredient("rice", 2, "bags"), ingredient("Pepper", null, "")]];
    const result = buildGroceryList(planned);
    for (const input of planned.flat()) {
      expect(
        result.some(
          (line) =>
            line.name.toLowerCase() === input.name.toLowerCase() &&
            line.unit.toLowerCase() === input.unit.toLowerCase() &&
            (line.quantity === null) === (input.quantity === null),
        ),
      ).toBe(true);
    }
  });
});
