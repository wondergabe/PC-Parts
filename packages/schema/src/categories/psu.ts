import { type InferSpec, defineCategory } from "../category";
import { bool, enumOf, int, relation, text, textArray } from "../fields";
import { POWER_CONNECTOR_TYPES, PSU_FORM_FACTORS } from "./shared";

export const psu = defineCategory({
  id: "psu",
  label: "Power supply",
  tableName: "power_supplies",
  fields: {
    wattage: int({
      label: "Wattage",
      description: "How much power the unit can deliver continuously.",
      unit: "W",
      group: "Power",
      blocker: true,
    }),
    efficiencyRating: text({
      label: "Efficiency",
      description: "The 80 PLUS rating. Higher grades waste less power as heat.",
      group: "Power",
    }),
    atxVersion: text({
      label: "ATX version",
      description:
        "The standard the unit follows. ATX 3.x units are built to absorb the brief power spikes modern graphics cards produce.",
      group: "Power",
      blocker: true,
    }),
    formFactor: enumOf({
      label: "Size",
      description: "The unit's physical size standard.",
      values: PSU_FORM_FACTORS,
      group: "Physical",
      blocker: true,
    }),
    lengthMm: int({
      label: "Length",
      description: "How deep the unit is. Long units foul drive cages in small cases.",
      unit: "mm",
      group: "Physical",
      blocker: true,
    }),
    modularity: text({
      label: "Modularity",
      description: "Whether cables detach. Fully modular units are much easier to build with.",
      group: "Physical",
    }),
    connectors: relation({
      label: "Connectors",
      description:
        "The cables the unit provides. Having enough watts is not the same as having the right cables.",
      table: "psu_connectors",
      group: "Power",
      blocker: true,
      fields: {
        type: enumOf({
          label: "Connector",
          description: "The connector type.",
          values: POWER_CONNECTOR_TYPES,
        }),
        count: int({ label: "Count", description: "How many of this connector.", unit: "cables" }),
      },
    }),
    connectorTypes: textArray({
      label: "Connector types",
      description: "Denormalised list of provided connector types, for fast filtering.",
      values: POWER_CONNECTOR_TYPES,
      group: "Power",
    }),
    fanlessMode: bool({
      label: "Fanless mode",
      description: "Whether the fan stops entirely under light load.",
      group: "Cooling",
    }),
    warrantyYears: int({
      label: "Warranty",
      description: "Length of the manufacturer's warranty, a decent proxy for build quality.",
      unit: "years",
      group: "Quality",
    }),
    oemPlatform: text({
      label: "Platform",
      description: "Who actually builds the unit. Several brands share platforms.",
      group: "Quality",
      facetable: false,
    }),
    protections: textArray({
      label: "Protections",
      description: "Built-in safety cut-outs, such as over-current and over-voltage protection.",
      group: "Quality",
      facetable: false,
    }),
  },
});

export type Psu = InferSpec<typeof psu>;
