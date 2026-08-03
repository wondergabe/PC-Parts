import { z } from "zod";
import { type InferSpec, defineCategory } from "../category";
import { bool, enumOf, float, int, json, numericArray, relation, text, textArray } from "../fields";
import {
  FORM_FACTORS,
  LANE_SOURCES,
  M2_LENGTHS,
  M2_PROTOCOLS,
  MEMORY_TYPES,
  SOCKETS,
} from "./shared";

export const motherboard = defineCategory({
  id: "motherboard",
  label: "Motherboard",
  tableName: "motherboards",
  fields: {
    socket: enumOf({
      label: "Socket",
      description: "The processor socket fitted to this board.",
      values: SOCKETS,
      group: "Platform",
      blocker: true,
    }),
    chipset: text({
      label: "Chipset",
      description:
        "The board's controller. Determines features like overclocking support and how many fast connections are available.",
      group: "Platform",
      blocker: true,
    }),
    formFactor: enumOf({
      label: "Size",
      description: "The board's physical size standard, which decides which cases it fits.",
      values: FORM_FACTORS,
      group: "Physical",
      blocker: true,
    }),
    dimensionsMm: json({
      label: "Dimensions",
      description:
        "Physical size. Width is the edge along the rear port panel; depth runs from that panel toward the front of the case.",
      schema: z.object({ width: z.number().int(), depth: z.number().int() }),
      group: "Physical",
      blocker: true,
    }),
    memoryType: enumOf({
      label: "Memory type",
      description: "The memory generation this board accepts.",
      values: MEMORY_TYPES,
      group: "Memory",
      blocker: true,
    }),
    memorySlots: int({
      label: "Memory slots",
      description: "How many sticks of memory can be fitted.",
      unit: "slots",
      min: 1,
      max: 8,
      group: "Memory",
      blocker: true,
    }),
    maxMemoryGb: int({
      label: "Max memory",
      description: "The most memory this board supports in total.",
      unit: "GB",
      group: "Memory",
      blocker: true,
    }),
    supportedSpeedsMts: numericArray({
      label: "Supported memory speeds",
      description: "Memory speeds this board is validated for.",
      unit: "MT/s",
      group: "Memory",
    }),
    sataPorts: int({
      label: "SATA ports",
      description: "How many traditional drives can be connected.",
      unit: "ports",
      min: 0,
      max: 12,
      group: "Storage",
      blocker: true,
    }),
    m2Slots: relation({
      label: "M.2 slots",
      description:
        "The slots for modern drives. Some share their connection with SATA ports or the graphics card slot, which turns those off when used.",
      table: "motherboard_m2_slots",
      group: "Storage",
      blocker: true,
      fields: {
        slotKey: text({ label: "Key", description: "The slot's keying, usually M." }),
        lengths: textArray({
          label: "Supported lengths",
          description: "Drive lengths this slot accepts.",
          values: M2_LENGTHS,
        }),
        protocols: textArray({
          label: "Protocols",
          description:
            "Whether the slot is wired for NVMe drives, SATA drives, or both. A SATA M.2 drive will not work in an NVMe-only slot.",
          values: M2_PROTOCOLS,
        }),
        pcieGen: int({
          label: "PCIe generation",
          description: "The slot's speed generation.",
          unit: "gen",
          min: 3,
          max: 6,
        }),
        laneSource: enumOf({
          label: "Lane source",
          description: "Where the slot's connection comes from.",
          values: LANE_SOURCES,
        }),
        sharedWith: textArray({
          label: "Disables",
          description: "Ports that stop working when this slot is used.",
        }),
      },
    }),
    pcieSlots: relation({
      label: "PCIe slots",
      description: "The expansion card slots on the board.",
      table: "motherboard_pcie_slots",
      group: "Expansion",
      blocker: true,
      fields: {
        physical: text({ label: "Physical size", description: "The slot's physical length." }),
        electrical: int({
          label: "Electrical lanes",
          description: "How many lanes are actually wired.",
          unit: "lanes",
        }),
        gen: int({ label: "Generation", description: "The slot's speed generation.", unit: "gen" }),
        bifurcation: bool({
          label: "Bifurcation",
          description: "Whether the slot can be split between two cards.",
        }),
      },
    }),
    cpuSupport: relation({
      label: "Supported processors",
      description:
        "Which processors this board runs, and the earliest firmware version that supports each.",
      table: "motherboard_cpu_support",
      group: "Platform",
      blocker: true,
      fields: {
        cpuMpn: text({
          label: "Processor part number",
          description: "The manufacturer part number of a supported processor.",
        }),
        minBiosVersion: text({
          label: "Minimum BIOS",
          description: "The earliest firmware version that runs this processor.",
        }),
      },
    }),
    shippedBiosVersion: text({
      label: "Shipped BIOS version",
      description:
        "The firmware version the board leaves the factory with. Empty means the manufacturer does not publish it.",
      group: "Platform",
      nullable: true,
      blocker: true,
      facetable: false,
    }),
    biosFlashback: bool({
      label: "BIOS Flashback",
      description:
        "Lets you update the board's firmware from a USB stick without a processor installed. The difference between a fixable problem and a dead build.",
      group: "Platform",
      blocker: true,
    }),
    internalHeaders: json({
      label: "Internal headers",
      description: "The connectors on the board that case cables plug into.",
      schema: z.object({
        usb2: z.number().int(),
        usb3: z.number().int(),
        usbCFront: z.number().int(),
        fan: z.number().int(),
        argb: z.number().int(),
        rgb: z.number().int(),
      }),
      group: "Connectivity",
      blocker: true,
    }),
    displayOutputs: textArray({
      label: "Video outputs",
      description:
        "Video ports on the back panel. Without these, a processor's built-in graphics cannot be used.",
      group: "Connectivity",
      blocker: true,
    }),
    epsConnectorsRequired: int({
      label: "CPU power cables required",
      description: "How many CPU power cables the board needs from the power supply.",
      unit: "cables",
      min: 1,
      max: 3,
      group: "Power",
      blocker: true,
    }),
    vrmPhases: int({
      label: "VRM phases",
      description: "How much power delivery hardware the board has. More means steadier power.",
      unit: "phases",
      group: "Power",
    }),
    wifiStandard: text({
      label: "Wi-Fi",
      description: "Built-in wireless, if fitted.",
      group: "Connectivity",
      nullable: true,
    }),
    ethernetGbps: float({
      label: "Ethernet speed",
      description: "The speed of the wired network port.",
      unit: "Gbps",
      group: "Connectivity",
    }),
  },
});

export type Motherboard = InferSpec<typeof motherboard>;
