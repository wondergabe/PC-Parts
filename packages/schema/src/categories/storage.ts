import { type InferSpec, defineCategory } from "../category";
import { bool, int, text } from "../fields";

export const storage = defineCategory({
  id: "storage",
  label: "Storage",
  tableName: "storage_drives",
  fields: {
    interface: text({
      label: "Interface",
      description:
        "How the drive connects, e.g. PCIe 4.0 x4 or SATA III. An M.2 SATA drive will not work in an NVMe-only slot even though it fits.",
      group: "Platform",
      blocker: true,
    }),
    formFactor: text({
      label: "Form factor",
      description:
        "The drive's physical size, e.g. 2280 for a typical M.2 stick or 2.5\" for a laptop-style SSD.",
      group: "Physical",
      blocker: true,
    }),
    capacityGb: int({
      label: "Capacity",
      description: "How much the drive holds.",
      unit: "GB",
      group: "Capacity",
    }),
    nandType: text({
      label: "Memory type",
      description: "The flash type used. Affects endurance and sustained write speed.",
      group: "Performance",
    }),
    dramCache: bool({
      label: "DRAM cache",
      description:
        "Whether the drive has its own cache chip. Drives without one slow down noticeably when full.",
      group: "Performance",
    }),
    seqReadMbs: int({
      label: "Sequential read",
      description: "Peak read speed for large files.",
      unit: "MB/s",
      group: "Performance",
    }),
    seqWriteMbs: int({
      label: "Sequential write",
      description: "Peak write speed for large files.",
      unit: "MB/s",
      group: "Performance",
    }),
    tbw: int({
      label: "Endurance",
      description: "Total data that can be written over the drive's warranty life.",
      unit: "TB",
      group: "Performance",
    }),
    doubleSided: bool({
      label: "Double sided",
      description:
        "Whether chips are mounted on both faces. Double-sided drives do not fit every slot, particularly under a motherboard heatsink.",
      group: "Physical",
      blocker: true,
    }),
    heatsinkIncluded: bool({
      label: "Heatsink included",
      description: "Whether the drive comes with its own heatsink attached.",
      group: "Physical",
      blocker: true,
    }),
    heatsinkHeightMm: int({
      label: "Heatsink height",
      description:
        "How tall the drive's heatsink is. Tall ones can foul a graphics card sitting directly above the slot.",
      unit: "mm",
      min: 0,
      group: "Physical",
      blocker: true,
    }),
  },
});

export type Storage = InferSpec<typeof storage>;
