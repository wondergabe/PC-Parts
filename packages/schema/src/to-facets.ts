import type { CategoryDef } from "./category";

export type Facet =
  | { field: string; label: string; unit?: string; type: "range" }
  | { field: string; label: string; type: "select"; values: readonly string[] }
  | { field: string; label: string; type: "multiselect"; values: readonly string[] }
  | { field: string; label: string; type: "toggle" };

/**
 * Derives the browse-page filter configuration for a category, so filters can
 * never drift from the spec definitions.
 *
 * Declaration order is preserved: the order fields appear in the category is
 * the order they appear in the filter sidebar, which makes filter layout a
 * property of the schema rather than a separate thing to maintain.
 */
export function toFacets(category: CategoryDef): Facet[] {
  const facets: Facet[] = [];

  for (const [field, def] of Object.entries(category.fields)) {
    if (def.facetable === false) continue;

    switch (def.kind) {
      case "int":
      case "float":
        facets.push(
          def.unit === undefined
            ? { field, label: def.label, type: "range" }
            : { field, label: def.label, unit: def.unit, type: "range" },
        );
        break;
      case "enum":
        facets.push({ field, label: def.label, type: "select", values: def.values });
        break;
      case "textArray":
        // Without a declared value set there are no options to offer, and
        // deriving them from catalog data would make the filter list depend
        // on what happens to be loaded.
        if (def.values !== undefined) {
          facets.push({ field, label: def.label, type: "multiselect", values: def.values });
        }
        break;
      case "numericArray":
        // The values are ordered numbers, so a range reads better than a
        // checkbox list — "radiators up to 360mm" rather than one box per size.
        facets.push(
          def.unit === undefined
            ? { field, label: def.label, type: "range" }
            : { field, label: def.label, unit: def.unit, type: "range" },
        );
        break;
      case "bool":
        facets.push({ field, label: def.label, type: "toggle" });
        break;
      case "text":
      case "json":
      case "relation":
        break;
    }
  }

  return facets;
}
