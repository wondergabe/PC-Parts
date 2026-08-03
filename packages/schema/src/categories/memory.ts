import { type InferSpec, defineCategory } from "../category";
import { bool, enumOf, float, int, text } from "../fields";
import { MEMORY_TYPES, MODULE_CLASSES } from "./shared";

export const memory = defineCategory({
  id: "memory",
  label: "Memory",
  tableName: "memory_kits",
  fields: {
    type: enumOf({
      label: "Type",
      description: "The memory generation. Generations are not interchangeable.",
      values: MEMORY_TYPES,
      group: "Platform",
      blocker: true,
    }),
    moduleClass: enumOf({
      label: "Module class",
      description:
        "The physical and electrical class of module. Server memory will not start in a desktop board even when it physically fits.",
      values: MODULE_CLASSES,
      group: "Platform",
      blocker: true,
    }),
    speedMts: int({
      label: "Speed",
      description:
        "The rated speed. Reaching it usually requires switching on XMP or EXPO in the BIOS.",
      unit: "MT/s",
      group: "Performance",
      blocker: true,
    }),
    moduleCount: int({
      label: "Sticks",
      description: "How many sticks are in the kit.",
      unit: "sticks",
      min: 1,
      max: 8,
      group: "Capacity",
      blocker: true,
    }),
    moduleCapacityGb: int({
      label: "Capacity per stick",
      description: "How much memory each stick holds.",
      unit: "GB",
      group: "Capacity",
      blocker: true,
    }),
    casLatency: int({
      label: "CAS latency",
      description: "How quickly the memory responds. Lower is better at the same speed.",
      unit: "cycles",
      group: "Performance",
    }),
    timings: text({
      label: "Timings",
      description: "The full timing string, for reference.",
      group: "Performance",
      facetable: false,
    }),
    voltageV: float({
      label: "Voltage",
      description: "Operating voltage at the rated speed.",
      unit: "V",
      group: "Performance",
    }),
    ecc: bool({
      label: "ECC",
      description: "Error-correcting memory, used in workstations and servers.",
      group: "Platform",
    }),
    heightMm: int({
      label: "Height",
      description:
        "How tall the sticks are. Tall heat spreaders can foul a large air cooler that overhangs the memory slots.",
      unit: "mm",
      group: "Physical",
      blocker: true,
    }),
    heatSpreader: bool({
      label: "Heat spreader",
      description: "Whether the sticks have a metal cover.",
      group: "Physical",
    }),
    rgb: bool({
      label: "RGB lighting",
      description: "Whether the sticks have lighting.",
      group: "Physical",
    }),
    profileType: text({
      label: "Profile",
      description: "The one-click speed profile: XMP on Intel, EXPO on AMD.",
      group: "Performance",
    }),
  },
});

export type Memory = InferSpec<typeof memory>;
