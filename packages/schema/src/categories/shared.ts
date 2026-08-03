/**
 * Value sets shared across categories.
 *
 * Exported as `as const` arrays because P2's rule predicates import them for
 * typing and P3's extraction prompts use them as the closed vocabulary the
 * model must choose from. Defining them once is what keeps a socket named
 * "AM5" in the catalog from being matched against "Am5" in a rule.
 */

export const SOCKETS = ["AM5", "AM4", "LGA1851", "LGA1700", "sTR5"] as const;

export const FORM_FACTORS = ["E-ATX", "ATX", "Micro-ATX", "Mini-ITX"] as const;

export const PSU_FORM_FACTORS = ["ATX", "SFX", "SFX-L", "TFX"] as const;

export const MEMORY_TYPES = ["DDR4", "DDR5"] as const;

export const MODULE_CLASSES = ["UDIMM", "CUDIMM", "RDIMM", "LRDIMM", "SODIMM"] as const;

export const MOUNT_POSITIONS = ["top", "front", "side", "bottom", "rear"] as const;

export const M2_LENGTHS = ["2230", "2242", "2260", "2280", "22110"] as const;

export const M2_PROTOCOLS = ["nvme", "sata"] as const;

/**
 * Where an M.2 slot's lanes come from. `cpu_shared_x16` means populating the
 * slot drops the graphics card from x16 to x8; `chipset` means it shares the
 * chipset uplink and may disable SATA ports.
 */
export const LANE_SOURCES = ["cpu", "cpu_shared_x16", "chipset"] as const;

export const POWER_CONNECTOR_TYPES = [
  "eps8",
  "pcie6",
  "pcie8",
  "12v_2x6",
  "sata",
  "molex",
  "atx24",
] as const;

export const PANEL_MATERIALS = ["Mesh", "Tempered glass", "Steel", "Acrylic"] as const;

export const LIGHTING_CONNECTORS = ["argb_5v", "rgb_12v"] as const;
