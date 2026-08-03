import { type InferSpec, defineCategory } from "../category";
import { bool, enumOf, float, int, textArray } from "../fields";
import { SOCKETS } from "./shared";

export const COOLER_TYPES = ["air", "aio", "custom"] as const;

export const cooler = defineCategory({
  id: "cooler",
  label: "CPU cooler",
  tableName: "coolers",
  fields: {
    type: enumOf({
      label: "Type",
      description:
        "Air tower, all-in-one liquid cooler, or a custom loop. Custom loops are assembled from separate parts we cannot check.",
      values: COOLER_TYPES,
      group: "Platform",
      blocker: true,
    }),
    socketSupport: textArray({
      label: "Supported sockets",
      description: "The processor sockets this cooler can mount on.",
      values: SOCKETS,
      group: "Platform",
      blocker: true,
    }),
    heightMm: int({
      label: "Height",
      description:
        "How tall the cooler stands. For air coolers this decides whether the side panel closes.",
      unit: "mm",
      min: 0,
      group: "Clearance",
      blocker: true,
    }),
    tdpRatingW: int({
      label: "Cooling capacity",
      description:
        "How much heat the cooler is rated to remove. Below the processor's sustained draw it will still run, but hotter and louder.",
      unit: "W",
      group: "Performance",
    }),
    radiatorSizeMm: int({
      label: "Radiator size",
      description: "Radiator length for liquid coolers. Zero for air coolers.",
      unit: "mm",
      min: 0,
      group: "Clearance",
      blocker: true,
    }),
    radiatorThicknessMm: int({
      label: "Radiator thickness",
      description: "How thick the radiator is, before fans are attached.",
      unit: "mm",
      min: 0,
      group: "Clearance",
      blocker: true,
    }),
    fanThicknessMm: int({
      label: "Fan thickness",
      description:
        "How thick the fans are. Radiator plus fans together must clear the case's mount.",
      unit: "mm",
      min: 0,
      group: "Clearance",
      blocker: true,
    }),
    ramClearanceMm: int({
      label: "Memory clearance",
      description: "Horizontal space left beside the memory slots.",
      unit: "mm",
      min: 0,
      group: "Clearance",
      blocker: true,
    }),
    ramClearanceHeightLimitMm: int({
      label: "Max memory height",
      description:
        "The tallest memory that fits under the cooler's overhang. Empty means the cooler does not overhang the memory slots at all.",
      unit: "mm",
      min: 0,
      group: "Clearance",
      nullable: true,
      blocker: true,
    }),
    offsetDesign: bool({
      label: "Offset design",
      description: "Whether the tower is shifted away from the memory slots to gain clearance.",
      group: "Clearance",
    }),
    noiseDba: float({
      label: "Noise",
      description: "Rated noise at full speed.",
      unit: "dBA",
      group: "Performance",
    }),
    fanCount: int({
      label: "Fans",
      description: "How many fans are included.",
      unit: "fans",
      min: 0,
      max: 6,
      group: "Cooling",
    }),
    fanSizeMm: int({
      label: "Fan size",
      description: "The diameter of the included fans.",
      unit: "mm",
      group: "Cooling",
    }),
    backplateRequired: bool({
      label: "Backplate required",
      description: "Whether the cooler needs its own backplate rather than using the board's.",
      group: "Platform",
    }),
  },
});

export type Cooler = InferSpec<typeof cooler>;
