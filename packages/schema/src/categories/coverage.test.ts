import { describe, expect, it } from "vitest";
import { type CategoryDef, blockerFields } from "../category";
import { toSnakeCase } from "../naming";
import { CATEGORIES, type CategoryId } from "./index";

/**
 * Every field marked B in PRD Appendix A, as executable data.
 *
 * A rule may not emit BLOCKER severity unless every field it reads is
 * VERIFIED, so these are exactly the fields the P3 deploy gate must prove
 * verified across the whole catalog. A missing one silently degrades a
 * blocker to a warning.
 */
const REQUIRED_BLOCKER_FIELDS: Record<CategoryId, string[]> = {
  cpu: [
    "socket",
    "ppt_w",
    "memory_types",
    "max_memory_gb",
    "integrated_graphics",
    "supported_module_classes",
  ],
  gpu: [
    "tbp_w",
    "transient_multiplier",
    "recommended_psu_w",
    "length_mm",
    "height_mm",
    "slot_width",
    "power_connectors",
  ],
  motherboard: [
    "socket",
    "chipset",
    "form_factor",
    "memory_type",
    "memory_slots",
    "max_memory_gb",
    "m2_slots",
    "sata_ports",
    "pcie_slots",
    "internal_headers",
    "bios_flashback",
    "dimensions_mm",
    "eps_connectors_required",
    "display_outputs",
    "cpu_support",
    "shipped_bios_version",
  ],
  memory: ["type", "speed_mts", "module_count", "module_capacity_gb", "height_mm", "module_class"],
  storage: ["interface", "form_factor", "double_sided", "heatsink_included", "heatsink_height_mm"],
  psu: ["wattage", "atx_version", "form_factor", "length_mm", "connectors"],
  case: [
    "motherboard_support",
    "max_gpu_length_mm",
    "max_gpu_length_with_front_fan_mm",
    "max_gpu_thickness_slots",
    "max_cooler_height_mm",
    "max_psu_length_mm",
    "max_motherboard_width_mm",
    "psu_form_factor_support",
    "radiator_support",
    "bays_25",
    "bays_35",
    "front_io",
    "expansion_slots",
    "lighting_connector",
    "cages_block_front_radiator",
  ],
  cooler: [
    "type",
    "height_mm",
    "socket_support",
    "radiator_size_mm",
    "radiator_thickness_mm",
    "fan_thickness_mm",
    "ram_clearance_mm",
    "ram_clearance_height_limit_mm",
  ],
};

describe("category coverage", () => {
  it("defines all eight MVP categories", () => {
    expect(Object.keys(CATEGORIES).sort()).toEqual([
      "case",
      "cooler",
      "cpu",
      "gpu",
      "memory",
      "motherboard",
      "psu",
      "storage",
    ]);
  });

  // Typed as CategoryId rather than string, so adding a ninth category fails to
  // compile until its blocker fields are listed here rather than silently
  // skipping the coverage assertion.
  for (const categoryId of Object.keys(REQUIRED_BLOCKER_FIELDS) as CategoryId[]) {
    it(`declares every PRD Appendix A blocker field for ${categoryId}`, () => {
      const required = REQUIRED_BLOCKER_FIELDS[categoryId];
      const category: CategoryDef = CATEGORIES[categoryId];
      const declared = blockerFields(category).map(toSnakeCase);
      for (const field of required) {
        expect(declared, `${categoryId}.${field} must be declared blocker: true`).toContain(field);
      }
    });
  }

  it("gives every field a label and a description", () => {
    for (const category of Object.values(CATEGORIES)) {
      for (const [name, field] of Object.entries(category.fields)) {
        expect(field.label, `${category.id}.${name} needs a label`).toBeTruthy();
        expect(field.description, `${category.id}.${name} needs a description`).toBeTruthy();
      }
    }
  });

  it("gives every numeric field a unit", () => {
    for (const category of Object.values(CATEGORIES)) {
      for (const [name, field] of Object.entries(category.fields)) {
        if (field.kind === "int" || field.kind === "float") {
          expect(field.unit, `${category.id}.${name} needs a unit`).toBeTruthy();
        }
      }
    }
  });

  it("uses relation() rather than json() for the structures the rules query", () => {
    const mustBeRelations: [CategoryId, string][] = [
      ["motherboard", "m2Slots"],
      ["motherboard", "pcieSlots"],
      ["motherboard", "cpuSupport"],
      ["gpu", "powerConnectors"],
      ["psu", "connectors"],
      ["case", "radiatorSupport"],
    ];
    for (const [categoryId, fieldName] of mustBeRelations) {
      const category: CategoryDef = CATEGORIES[categoryId];
      const field = category.fields[fieldName];
      expect(field?.kind, `${categoryId}.${fieldName} must be a relation, not json`).toBe(
        "relation",
      );
    }
  });

  it("gives every category a distinct table name", () => {
    const names = Object.values(CATEGORIES).map((c) => c.tableName);
    expect(new Set(names).size).toBe(names.length);
  });
});
