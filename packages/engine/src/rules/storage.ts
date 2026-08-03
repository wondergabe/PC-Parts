import type { Motherboard, Storage } from "@anvil/schema";
import { bayCounts, m2DriveCount, sataDeviceCount } from "../build";
import { fanCount } from "../power";
import type { Build, PartOf, Rule, RuleResult } from "../types";

type M2Slot = Motherboard["m2Slots"][number];
type Drive = PartOf<Storage>;

/** The protocol an M.2 drive speaks, derived from its interface string. */
function protocolOf(drive: Drive): "nvme" | "sata" {
  return drive.specs.interface.startsWith("SATA") ? "sata" : "nvme";
}

/**
 * A15: a slot must accept both the drive's *length* and its *protocol*. A 2280
 * SATA drive does not work in an NVMe-only slot, so length alone cannot decide
 * fit — which also makes `storage.interface` a declared read of every rule that
 * assigns slots.
 */
function slotAccepts(slot: M2Slot, drive: Drive): boolean {
  // `some` rather than `includes`: the schema types `lengths` as the narrow M.2
  // length union, while `storage.formFactor` is a plain string that also covers
  // 2.5" and 3.5" — which `includes` rejects as a non-overlapping argument.
  return (
    slot.lengths.some((length) => length === drive.specs.formFactor) &&
    slot.protocols.includes(protocolOf(drive))
  );
}

const M2_FORM_FACTORS = new Set(["2230", "2242", "2260", "2280", "22110"]);

function m2Drives(build: Build): Drive[] {
  return build.storage.filter((d) => M2_FORM_FACTORS.has(d.specs.formFactor));
}

function slotsOf(build: Build): M2Slot[] {
  return build.motherboard?.specs.m2Slots ?? [];
}

interface Placement {
  drive: Drive;
  slot: M2Slot;
}

interface Assignment {
  placed: Placement[];
  unplaceable: Drive[];
}

/**
 * Assigns each M.2 drive to a slot that accepts it, most-constrained drive
 * first, and reports both the placements and anything left over.
 *
 * Two properties matter and neither is free:
 *
 * 1. A per-drive check is not sufficient. Two 2260 drives each individually fit
 *    a board with one 2260-capable slot, yet do not fit together.
 * 2. **Which** slot a drive lands in is load-bearing, not incidental. The plan
 *    derived occupancy as `slots.slice(0, driveCount)` — correct only when every
 *    drive fits every slot, which protocol filtering makes less likely. A lone
 *    2260 drive on a board whose first slot is 2280-only actually occupies the
 *    second slot, and if that slot mutes SATA ports, assuming declared order
 *    makes `M2_DISABLES_SATA` silent about ports that really do stop working.
 *
 * Most-constrained-first is what makes (1) correct without a full search: a
 * drive with one candidate slot claims it before a flexible drive takes it.
 */
function assignM2Drives(build: Build): Assignment {
  const slots = slotsOf(build);
  const candidates = (drive: Drive) => slots.filter((slot) => slotAccepts(slot, drive)).length;
  const drives = [...m2Drives(build)].sort((a, b) => candidates(a) - candidates(b));

  const taken = new Set<number>();
  const placed: Placement[] = [];
  const unplaceable: Drive[] = [];

  for (const drive of drives) {
    const index = slots.findIndex((slot, i) => !taken.has(i) && slotAccepts(slot, drive));
    const slot = index === -1 ? undefined : slots[index];
    if (slot === undefined) {
      unplaceable.push(drive);
    } else {
      taken.add(index);
      placed.push({ drive, slot });
    }
  }
  return { placed, unplaceable };
}

/** The slots the assignment actually chose. */
function occupiedSlots(build: Build): M2Slot[] {
  return assignM2Drives(build).placed.map((p) => p.slot);
}

/** Every distinct length any slot on this board accepts. */
function supportedLengths(build: Build): string[] {
  return [...new Set(slotsOf(build).flatMap((s) => s.lengths))];
}

const M2_FORM_FACTOR: Rule = {
  id: "M2_FORM_FACTOR",
  severity: "BLOCKER",
  requires: ["storage", "motherboard"],
  reads: [
    { category: "storage", field: "formFactor" },
    { category: "storage", field: "interface" },
    { category: "motherboard", field: "m2Slots" },
  ],
  evaluate: (build): RuleResult | null => {
    const mb = build.motherboard;
    if (!mb) return null;
    const { unplaceable } = assignM2Drives(build);
    const [drive] = unplaceable;
    if (!drive) return null;
    const lengths = supportedLengths(build);
    const sizes = lengths.join(", ");
    const extra =
      unplaceable.length > 1 ? `, and ${unplaceable.length} drives can't be placed` : "";
    return {
      title: "This drive won't fit any slot on the motherboard",
      detail:
        `The ${drive.name} is ${drive.specs.formFactor} size and speaks ` +
        `${protocolOf(drive) === "sata" ? "SATA" : "NVMe"}. The ${mb.name} has slots for ` +
        `${sizes}${extra}.`,
      parts: [mb.partId, ...unplaceable.map((d) => d.partId)],
      fixes: [
        {
          kind: "swap",
          category: "storage",
          description: `Choose a drive in ${sizes} size`,
          constraints: { formFactor: { oneOf: lengths } },
        },
      ],
    };
  },
};

const M2_SLOT_COUNT: Rule = {
  id: "M2_SLOT_COUNT",
  severity: "BLOCKER",
  requires: ["storage", "motherboard"],
  reads: [
    { category: "storage", field: "formFactor" },
    { category: "motherboard", field: "m2Slots" },
  ],
  evaluate: (build): RuleResult | null => {
    const mb = build.motherboard;
    if (!mb) return null;
    const drives = m2DriveCount(build);
    const slots = slotsOf(build).length;
    if (drives <= slots) return null;
    return {
      title: "You have more M.2 drives than slots",
      detail: `Your build has ${drives} M.2 drives, but the ${mb.name} has ${slots} M.2 slots.`,
      parts: [mb.partId, ...m2Drives(build).map((d) => d.partId)],
      fixes: [
        {
          kind: "remove",
          category: "storage",
          description: `Remove ${drives - slots} M.2 drive(s)`,
        },
        {
          kind: "swap",
          category: "motherboard",
          description: `Choose a board with at least ${drives} M.2 slots`,
        },
      ],
    };
  },
};

const SATA_PORT_COUNT: Rule = {
  id: "SATA_PORT_COUNT",
  severity: "BLOCKER",
  requires: ["storage", "motherboard"],
  reads: [
    { category: "storage", field: "interface" },
    { category: "motherboard", field: "sataPorts" },
  ],
  evaluate: (build): RuleResult | null => {
    const mb = build.motherboard;
    if (!mb) return null;
    const drives = sataDeviceCount(build);
    if (drives <= mb.specs.sataPorts) return null;
    return {
      title: "You have more SATA drives than ports",
      detail: `Your build has ${drives} SATA drives, but the ${mb.name} has ${mb.specs.sataPorts} ports.`,
      parts: [mb.partId],
      fixes: [
        {
          kind: "swap",
          category: "motherboard",
          description: `Choose a board with at least ${drives} SATA ports`,
          constraints: { sataPorts: { gte: drives } },
        },
      ],
    };
  },
};

const DRIVE_BAY_COUNT: Rule = {
  id: "DRIVE_BAY_COUNT",
  severity: "BLOCKER",
  requires: ["storage", "case"],
  reads: [
    { category: "storage", field: "formFactor" },
    { category: "case", field: "bays25" },
    { category: "case", field: "bays35" },
  ],
  evaluate: (build): RuleResult | null => {
    const pcCase = build.case;
    if (!pcCase) return null;
    const { small, large } = bayCounts(build);
    const { bays25, bays35 } = pcCase.specs;
    // 3.5" bays accept 2.5" drives, so spare large bays absorb small ones.
    const largeShort = Math.max(0, large - bays35);
    const spareLarge = Math.max(0, bays35 - large);
    const smallShort = Math.max(0, small - bays25 - spareLarge);
    if (largeShort === 0 && smallShort === 0) return null;
    const needed: string[] = [];
    if (largeShort > 0) needed.push(`${largeShort} more 3.5" bay${largeShort === 1 ? "" : "s"}`);
    if (smallShort > 0) needed.push(`${smallShort} more 2.5" bay${smallShort === 1 ? "" : "s"}`);
    return {
      title: "This case doesn't have enough drive bays",
      detail:
        `Your build needs ${needed.join(" and ")}. The ${pcCase.name} has ${bays35} 3.5" ` +
        `and ${bays25} 2.5" bays.`,
      parts: [pcCase.partId, ...build.storage.map((d) => d.partId)],
      fixes: [
        { kind: "swap", category: "case", description: "Choose a case with more drive bays" },
        {
          kind: "remove",
          category: "storage",
          description: "Remove a drive, or switch one to M.2",
        },
      ],
    };
  },
};

const M2_DISABLES_SATA: Rule = {
  id: "M2_DISABLES_SATA",
  severity: "WARNING",
  requires: ["storage", "motherboard"],
  reads: [
    { category: "storage", field: "formFactor" },
    { category: "storage", field: "interface" },
    { category: "motherboard", field: "m2Slots" },
  ],
  evaluate: (build): RuleResult | null => {
    const mb = build.motherboard;
    if (!mb) return null;
    const disabled = [...new Set(occupiedSlots(build).flatMap((slot) => slot.sharedWith))];
    if (disabled.length === 0) return null;
    const readable = disabled.map((p) => p.replace(/^sata_/, "SATA ")).join(" and ");
    return {
      title: "Installing this M.2 drive switches off some SATA ports",
      detail: `On the ${mb.name}, the M.2 slot this drive uses shares its connection with ${readable}. Those ports stop working while the drive is installed. This is normal, but plan around it if you're using SATA drives.`,
      parts: [mb.partId, ...m2Drives(build).map((d) => d.partId)],
      fixes: [],
    };
  },
};

const M2_REDUCES_GPU_LANES: Rule = {
  id: "M2_REDUCES_GPU_LANES",
  severity: "WARNING",
  requires: ["storage", "motherboard"],
  reads: [
    { category: "storage", field: "formFactor" },
    { category: "storage", field: "interface" },
    { category: "motherboard", field: "m2Slots" },
  ],
  evaluate: (build): RuleResult | null => {
    const mb = build.motherboard;
    if (!mb) return null;
    const sharing = occupiedSlots(build).filter((s) => s.laneSource.includes("shared_x16"));
    if (sharing.length === 0) return null;
    return {
      title: "This M.2 drive halves the graphics card's connection speed",
      detail: `On the ${mb.name}, the M.2 slot this drive uses borrows lanes from the graphics card slot, dropping it from x16 to x8. Real-world impact is usually small — a few percent — but it's worth knowing.`,
      parts: [mb.partId],
      fixes: [],
    };
  },
};

const M2_HEATSINK_CLEARANCE: Rule = {
  id: "M2_HEATSINK_CLEARANCE",
  severity: "WARNING",
  requires: ["storage", "motherboard"],
  reads: [
    { category: "storage", field: "formFactor" },
    { category: "storage", field: "heatsinkIncluded" },
    { category: "storage", field: "heatsinkHeightMm" },
  ],
  evaluate: (build): RuleResult | null => {
    const [drive] = m2Drives(build).filter(
      (d) => d.specs.heatsinkIncluded && d.specs.heatsinkHeightMm > 15,
    );
    if (!drive) return null;
    return {
      title: "This drive's heatsink may not clear the graphics card",
      detail: `The ${drive.name} has a ${drive.specs.heatsinkHeightMm}mm heatsink. On boards where an M.2 slot sits directly under the graphics card, tall heatsinks don't fit. Check your motherboard's layout, or use the board's own M.2 heatsink instead.`,
      parts: [drive.partId],
      fixes: [
        {
          kind: "swap",
          category: "storage",
          description: "Choose a drive without a tall heatsink",
          constraints: { heatsinkHeightMm: { lte: 15 } },
        },
      ],
    };
  },
};

const USB_C_HEADER_MISSING: Rule = {
  id: "USB_C_HEADER_MISSING",
  severity: "WARNING",
  requires: ["motherboard", "case"],
  reads: [
    { category: "motherboard", field: "internalHeaders" },
    { category: "case", field: "frontIo" },
  ],
  evaluate: (build): RuleResult | null => {
    const { motherboard: mb, case: pcCase } = build;
    if (!mb || !pcCase) return null;
    if (pcCase.specs.frontIo.usbC === 0) return null;
    if (mb.specs.internalHeaders.usbCFront > 0) return null;
    return {
      title: "The case's front USB-C port won't work",
      detail: `The ${pcCase.name} has a front USB-C port, but the ${mb.name} has no USB-C header to connect it to. Everything else works — that one port stays dead.`,
      parts: [mb.partId, pcCase.partId],
      fixes: [
        {
          kind: "swap",
          category: "motherboard",
          description: "Choose a board with a front USB-C header",
          // Dotted path: the comparison was against a scalar inside the
          // internalHeaders json field, so that is what P7 must query on.
          constraints: { "internalHeaders.usbCFront": { gte: 1 } },
        },
      ],
    };
  },
};

const FAN_HEADER_SHORTAGE: Rule = {
  id: "FAN_HEADER_SHORTAGE",
  severity: "WARNING",
  requires: ["motherboard"],
  reads: [
    { category: "motherboard", field: "internalHeaders" },
    { category: "case", field: "includedFans" },
    { category: "cooler", field: "fanCount" },
  ],
  evaluate: (build): RuleResult | null => {
    const mb = build.motherboard;
    if (!mb) return null;
    const fans = fanCount(build);
    const headers = mb.specs.internalHeaders.fan;
    if (fans <= headers) return null;
    return {
      title: "You have more fans than the motherboard can control",
      detail: `Your build has ${fans} fans but the ${mb.name} has ${headers} fan headers. A fan hub or splitter cable solves this for a few dollars.`,
      parts: [mb.partId],
      fixes: [{ kind: "add", category: "motherboard", description: "Add a fan hub or splitter" }],
    };
  },
};

const ARGB_HEADER_SHORTAGE: Rule = {
  id: "ARGB_HEADER_SHORTAGE",
  severity: "WARNING",
  requires: ["motherboard"],
  // The plan declared memory.rgb and did not declare the cooler fields the
  // predicate actually uses — an over-declaration and two undeclared reads at
  // once. Memory lights address the board directly rather than consuming a
  // header, so memory.rgb is genuinely not read here.
  reads: [
    { category: "motherboard", field: "internalHeaders" },
    { category: "cooler", field: "fanCount" },
    { category: "cooler", field: "type" },
  ],
  evaluate: (build): RuleResult | null => {
    const mb = build.motherboard;
    if (!mb) return null;
    const cooler = build.cooler;
    const devices = cooler && cooler.specs.type === "aio" && cooler.specs.fanCount > 0 ? 1 : 0;
    const headers = mb.specs.internalHeaders.argb;
    if (devices <= headers) return null;
    return {
      title: "You have more lighting devices than headers",
      detail:
        `Your build has ${devices} addressable lighting devices but the ${mb.name} has ` +
        `${headers} ARGB headers. A splitter solves this.`,
      parts: [mb.partId],
      fixes: [{ kind: "add", category: "motherboard", description: "Add an ARGB splitter" }],
    };
  },
};

// FAN_MOUNT_COUNT deliberately absent. It compares purchased fans against case
// mounts, but fans are not one of the eight MVP categories — the only fans in a
// build are case.includedFans and cooler.fanCount, both of which fit by
// definition. It becomes implementable when fans become a category.
export const STORAGE_RULES: Rule[] = [
  M2_FORM_FACTOR,
  M2_SLOT_COUNT,
  SATA_PORT_COUNT,
  DRIVE_BAY_COUNT,
  M2_DISABLES_SATA,
  M2_REDUCES_GPU_LANES,
  M2_HEATSINK_CLEARANCE,
  USB_C_HEADER_MISSING,
  FAN_HEADER_SHORTAGE,
  ARGB_HEADER_SHORTAGE,
];
