import assert from "node:assert/strict";
import test from "node:test";
import { applyMaterialAliasNotes, resolveMaterialAliases, type MaterialAliasItem } from "../lib/material-aliases.ts";

function item(name: string, unit: string, aliases: string[]): MaterialAliasItem {
  return { item_name: name, item_type: "material", unit_code: unit, match_aliases: aliases };
}

test("brickies sand wording resolves deterministically to the approved paving bedding item", () => {
  const resolution = resolveMaterialAliases([
    item("Brickies sand for paving bedding", "m3", ["brickies sand", "bedding sand", "paving sand"]),
  ], "No excavation. Brickies sand 40mm for whole job. 4 metres of haunching.");
  assert.deepEqual(resolution, { matches: { bedding: "Brickies sand for paving bedding" }, ambiguousSlots: [] });
  assert.equal(applyMaterialAliasNotes("Nuovo Pave charcoal pavers.", resolution), "Nuovo Pave charcoal pavers.\nBedding: Brickies sand for paving bedding");
});

test("aliases use phrase boundaries instead of partial-word matches", () => {
  const resolution = resolveMaterialAliases([
    item("Brickies sand for paving bedding", "m3", ["brick sand"]),
  ], "Use brickwork sanded finish only.");
  assert.deepEqual(resolution, { matches: {}, ambiguousSlots: [] });
});

test("multiple matching aliases in the same material slot fail closed", () => {
  const resolution = resolveMaterialAliases([
    item("Brickies sand for paving bedding", "m3", ["bedding sand"]),
    item("Washed sand for paving bedding", "m3", ["bedding sand"]),
  ], "40mm bedding sand for whole job");
  assert.deepEqual(resolution.matches, {});
  assert.deepEqual(resolution.ambiguousSlots, ["bedding"]);
});

test("separate material slots can resolve together from one estimator description", () => {
  const resolution = resolveMaterialAliases([
    item("Atlas Nuovo Pave 190x190x60mm", "m2", ["nuovo pave"]),
    item("Crackerdust", "tonne", ["cracker dust"]),
    item("Brickies sand for paving bedding", "m3", ["brickies sand"]),
  ], "Nuovo Pave, 50mm cracker dust base and 40mm brickies sand bedding");
  assert.deepEqual(resolution, {
    matches: {
      paver: "Atlas Nuovo Pave 190x190x60mm",
      base: "Crackerdust",
      bedding: "Brickies sand for paving bedding",
    },
    ambiguousSlots: [],
  });
});
