import { z } from "zod";
import { type InferSpec, defineCategory } from "../category";
import { bool, enumOf, int, json, numericArray, relation, text, textArray } from "../fields";
import {
  FORM_FACTORS,
  LIGHTING_CONNECTORS,
  MOUNT_POSITIONS,
  PANEL_MATERIALS,
  PSU_FORM_FACTORS,
} from "./shared";

/**
 * Exported as `pcCase` because `case` is a reserved word. Its `id` is "case".
 */
export const pcCase = defineCategory({
  id: "case",
  label: "Case",
  tableName: "cases",
  fields: {
    motherboardSupport: textArray({
      label: "Motherboard sizes",
      description: "The motherboard sizes that fit in this case.",
      values: FORM_FACTORS,
      group: "Compatibility",
      blocker: true,
    }),
    maxMotherboardWidthMm: int({
      label: "Max motherboard width",
      description:
        "The widest board that fits. Boards of the same named size vary, and some E-ATX boards are too wide for cases that claim E-ATX support.",
      unit: "mm",
      group: "Compatibility",
      blocker: true,
    }),
    maxGpuLengthMm: int({
      label: "Max graphics card length",
      description: "The longest graphics card that fits with the front of the case empty.",
      unit: "mm",
      group: "Clearance",
      blocker: true,
    }),
    maxGpuLengthWithFrontFanMm: int({
      label: "Max GPU length with front fans",
      description:
        "The longest graphics card that fits once front fans or a radiator are installed.",
      unit: "mm",
      group: "Clearance",
      blocker: true,
    }),
    maxGpuThicknessSlots: int({
      label: "Max graphics card thickness",
      description: "How many expansion slots the graphics card may occupy.",
      unit: "slots",
      min: 1,
      max: 6,
      group: "Clearance",
      blocker: true,
    }),
    maxCoolerHeightMm: int({
      label: "Max CPU cooler height",
      description: "The tallest air cooler that fits under the side panel.",
      unit: "mm",
      group: "Clearance",
      blocker: true,
    }),
    maxPsuLengthMm: int({
      label: "Max power supply length",
      description: "The longest power supply that fits in the bay.",
      unit: "mm",
      group: "Clearance",
      blocker: true,
    }),
    sidePanelClearanceMm: int({
      label: "Side panel clearance",
      description:
        "Space between the graphics card and the side panel. Modern power cables need room to bend.",
      unit: "mm",
      group: "Clearance",
      nullable: true,
    }),
    psuFormFactorSupport: textArray({
      label: "Power supply sizes",
      description: "The power supply form factors this case accepts.",
      values: PSU_FORM_FACTORS,
      group: "Compatibility",
      blocker: true,
    }),
    radiatorSupport: relation({
      label: "Radiator mounts",
      description:
        "Which radiator sizes fit at each mounting position, and how thick they may be with fans attached.",
      table: "case_radiator_mounts",
      group: "Cooling",
      blocker: true,
      fields: {
        position: enumOf({
          label: "Position",
          description: "Where in the case the radiator mounts.",
          values: MOUNT_POSITIONS,
        }),
        sizes: numericArray({
          label: "Sizes",
          description: "Radiator lengths this position accepts.",
          unit: "mm",
        }),
        maxThicknessMm: int({
          label: "Max thickness",
          description: "Total depth available for radiator plus fans.",
          unit: "mm",
        }),
      },
    }),
    cagesBlockFrontRadiator: bool({
      label: "Drive cages block front radiator",
      description: "Whether the drive cages must be removed to fit a radiator at the front.",
      group: "Cooling",
      blocker: true,
    }),
    bays25: int({
      label: '2.5" drive bays',
      description: "How many small drives (SSDs) can be mounted.",
      unit: "bays",
      min: 0,
      group: "Storage",
      blocker: true,
    }),
    bays35: int({
      label: '3.5" drive bays',
      description: "How many large drives (hard drives) can be mounted.",
      unit: "bays",
      min: 0,
      group: "Storage",
      blocker: true,
    }),
    frontIo: json({
      label: "Front ports",
      description: "The ports on the front of the case. These need matching motherboard headers.",
      schema: z.object({
        usbA: z.number().int(),
        usbC: z.number().int(),
        audioJack: z.boolean(),
      }),
      group: "Connectivity",
      blocker: true,
    }),
    lightingConnector: enumOf({
      label: "Lighting connector",
      description:
        "The type of lighting header the case's fans plug into. 5V and 12V connectors physically fit each other, and mixing them destroys the devices.",
      values: LIGHTING_CONNECTORS,
      group: "Cooling",
      nullable: true,
      blocker: true,
    }),
    expansionSlots: int({
      label: "Expansion slots",
      description: "How many cards can be installed at the back of the case.",
      unit: "slots",
      min: 1,
      max: 12,
      group: "Compatibility",
      blocker: true,
    }),
    includedFans: int({
      label: "Included fans",
      description: "How many fans come with the case.",
      unit: "fans",
      min: 0,
      group: "Cooling",
    }),
    volumeLitres: int({
      label: "Volume",
      description: "Overall size. Smaller cases are considerably harder to build in.",
      unit: "L",
      group: "Physical",
    }),
    frontPanelMaterial: enumOf({
      label: "Front panel",
      description:
        "What the front is made of. Mesh lets air in; solid panels restrict it and run hotter.",
      values: PANEL_MATERIALS,
      group: "Cooling",
    }),
    sidePanelMaterial: enumOf({
      label: "Side panel",
      description: "What the window is made of, if there is one.",
      values: PANEL_MATERIALS,
      group: "Physical",
    }),
    verticalGpuSupport: bool({
      label: "Vertical GPU mount",
      description: "Whether the graphics card can be mounted facing the window.",
      group: "Physical",
    }),
    colour: text({
      label: "Colour",
      description: "The primary exterior colour.",
      group: "Physical",
      facetable: false,
    }),
  },
});

export type PcCase = InferSpec<typeof pcCase>;
