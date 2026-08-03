import { type InferSpec, defineCategory } from "../category";
import { enumOf, float, int, relation, text, textArray } from "../fields";
import { POWER_CONNECTOR_TYPES } from "./shared";

export const gpu = defineCategory({
  id: "gpu",
  label: "Graphics card",
  tableName: "gpus",
  fields: {
    chipset: text({
      label: "Chipset",
      description: "The graphics processor this card is built around.",
      group: "Platform",
    }),
    vramGb: int({
      label: "Memory",
      description: "Dedicated video memory. Higher resolutions and textures need more.",
      unit: "GB",
      group: "Memory",
    }),
    vramType: text({
      label: "Memory type",
      description: "The generation of memory fitted to the card.",
      group: "Memory",
    }),
    vramBusBits: int({
      label: "Memory bus",
      description: "How wide the path to the card's memory is. Wider moves more data at once.",
      unit: "bits",
      group: "Memory",
    }),
    boostClockMhz: int({
      label: "Boost clock",
      description: "The maximum speed the card reaches when it has thermal headroom.",
      unit: "MHz",
      group: "Clocks",
    }),
    tbpW: int({
      label: "Board power",
      description: "Total power the whole card draws under load, including its memory and fans.",
      unit: "W",
      group: "Power",
      blocker: true,
    }),
    transientMultiplier: float({
      label: "Power spike factor",
      description:
        "How far above its rated power the card briefly spikes. Cards that spike hard can trip a power supply that looks big enough on paper.",
      unit: "x",
      min: 1,
      max: 4,
      group: "Power",
      blocker: true,
    }),
    recommendedPsuW: int({
      label: "Recommended power supply",
      description: "The card maker's own minimum recommendation for the whole system.",
      unit: "W",
      group: "Power",
      blocker: true,
    }),
    lengthMm: int({
      label: "Length",
      description: "How long the card is. The most common reason a card does not fit a case.",
      unit: "mm",
      group: "Physical",
      blocker: true,
    }),
    heightMm: int({
      label: "Height",
      description:
        "How far the card stands off the motherboard. Tall cards can foul the side panel.",
      unit: "mm",
      group: "Physical",
      blocker: true,
    }),
    thicknessMm: int({
      label: "Thickness",
      description: "How thick the cooler is.",
      unit: "mm",
      group: "Physical",
    }),
    slotWidth: int({
      label: "Slot width",
      description: "How many expansion slot openings the card covers at the back of the case.",
      unit: "slots",
      min: 1,
      max: 5,
      group: "Physical",
      blocker: true,
    }),
    powerConnectors: relation({
      label: "Power connectors",
      description:
        "The power cables this card needs. Having enough watts is not the same as having the right cables.",
      table: "gpu_power_connectors",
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
    outputs: textArray({
      label: "Display outputs",
      description: "The video ports on the card.",
      group: "Connectivity",
    }),
    pcieInterface: text({
      label: "PCIe interface",
      description: "The slot generation and width the card expects.",
      group: "Platform",
    }),
    fanCount: int({
      label: "Fans",
      description: "How many fans the card's cooler has.",
      unit: "fans",
      min: 0,
      max: 4,
      group: "Cooling",
    }),
    connectorTypes: textArray({
      label: "Connector types",
      description: "Denormalised list of required connector types, for fast filtering.",
      values: POWER_CONNECTOR_TYPES,
      group: "Power",
      facetable: true,
    }),
  },
});

export type Gpu = InferSpec<typeof gpu>;
