import { z } from "zod";
import { type InferSpec, defineCategory } from "../category";
import { bool, enumOf, int, json, text, textArray } from "../fields";
import { MEMORY_TYPES, MODULE_CLASSES, SOCKETS } from "./shared";

export const cpu = defineCategory({
  id: "cpu",
  label: "CPU",
  tableName: "cpus",
  fields: {
    socket: enumOf({
      label: "Socket",
      description:
        "The physical socket this processor plugs into. It must match the motherboard exactly.",
      values: SOCKETS,
      group: "Platform",
      blocker: true,
    }),
    microarchitecture: text({
      label: "Architecture",
      description: "The internal design generation of the processor.",
      group: "Platform",
    }),
    codename: text({
      label: "Codename",
      description: "The manufacturer's internal name for this generation.",
      group: "Platform",
      facetable: false,
    }),
    pCores: int({
      label: "Performance cores",
      description: "Full-speed cores that handle demanding work like games.",
      unit: "cores",
      min: 1,
      max: 256,
      group: "Cores",
    }),
    eCores: int({
      label: "Efficiency cores",
      description: "Smaller cores that handle background tasks using less power.",
      unit: "cores",
      min: 0,
      max: 256,
      group: "Cores",
    }),
    threads: int({
      label: "Threads",
      description: "How many tasks the processor can work on at once.",
      unit: "threads",
      min: 1,
      max: 512,
      group: "Cores",
    }),
    baseClockMhz: int({
      label: "Base clock",
      description: "The guaranteed minimum speed under sustained load.",
      unit: "MHz",
      group: "Clocks",
    }),
    boostClockMhz: int({
      label: "Boost clock",
      description: "The maximum speed the processor reaches when it has thermal headroom.",
      unit: "MHz",
      group: "Clocks",
    }),
    tdpW: int({
      label: "TDP",
      description: "The manufacturer's nominal power rating, used for sizing a cooler.",
      unit: "W",
      group: "Power",
    }),
    pptW: int({
      label: "Max package power",
      description:
        "The real maximum power draw under full load. This is what the power supply must handle, and it is often much higher than the TDP.",
      unit: "W",
      group: "Power",
      blocker: true,
    }),
    l2CacheKb: int({
      label: "L2 cache",
      description: "Fast memory attached to each core.",
      unit: "KB",
      group: "Cache",
    }),
    l3CacheKb: int({
      label: "L3 cache",
      description: "A larger shared memory pool. Strongly affects gaming performance.",
      unit: "KB",
      group: "Cache",
    }),
    memoryTypes: textArray({
      label: "Supported memory",
      description: "The memory generations this processor can use.",
      values: MEMORY_TYPES,
      group: "Memory",
      blocker: true,
    }),
    supportedModuleClasses: textArray({
      label: "Supported memory types",
      description:
        "The physical class of memory module this processor accepts. Server memory is electrically different and will not start in a desktop.",
      values: MODULE_CLASSES,
      group: "Memory",
      blocker: true,
    }),
    maxMemorySpeedMts: int({
      label: "Max memory speed",
      description:
        "The fastest officially supported memory speed. Faster kits work but need XMP or EXPO switched on.",
      unit: "MT/s",
      group: "Memory",
    }),
    memoryChannels: int({
      label: "Memory channels",
      description: "How many memory paths the processor has. Filling all of them is faster.",
      unit: "channels",
      min: 1,
      max: 8,
      group: "Memory",
    }),
    maxMemoryGb: int({
      label: "Max memory",
      description: "The most memory this processor can address.",
      unit: "GB",
      group: "Memory",
      blocker: true,
    }),
    eccSupport: bool({
      label: "ECC support",
      description: "Supports error-correcting memory, used in workstations and servers.",
      group: "Memory",
    }),
    integratedGraphics: text({
      label: "Integrated graphics",
      description:
        "Built-in graphics. Without this, a separate graphics card is required to get a picture.",
      group: "Graphics",
      nullable: true,
      blocker: true,
    }),
    pcieVersion: text({
      label: "PCIe version",
      description: "The generation of expansion-slot bandwidth this processor provides.",
      group: "Platform",
    }),
    pcieLanes: int({
      label: "PCIe lanes",
      description: "How many high-speed connections the processor offers to cards and drives.",
      unit: "lanes",
      group: "Platform",
    }),
    includedCooler: bool({
      label: "Cooler included",
      description: "Whether a cooler is supplied in the box.",
      group: "Cooling",
    }),
    unlocked: bool({
      label: "Unlocked",
      description: "Whether the processor can be overclocked beyond its rated speed.",
      group: "Platform",
    }),
    lithographyNm: int({
      label: "Process node",
      description: "The manufacturing process size. Smaller is generally more efficient.",
      unit: "nm",
      group: "Platform",
      facetable: false,
    }),
    releaseNotes: json({
      label: "Release notes",
      description: "Unstructured notes captured during spec verification.",
      schema: z.record(z.string()),
      group: "Platform",
      nullable: true,
      facetable: false,
    }),
  },
});

export type Cpu = InferSpec<typeof cpu>;
