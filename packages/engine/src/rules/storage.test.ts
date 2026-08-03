import type { Motherboard } from "@anvil/schema";
import { describe, expect, it } from "vitest";
import { evaluateRule } from "../runner";
import { aBuild, aCase, aCooler, aMotherboard, aStorage } from "../testing/fixtures";
import { declaredReads, observedReads } from "../testing/reads";
import type { Build, Rule } from "../types";
import { STORAGE_RULES } from "./storage";

function byId(id: string): Rule {
  const rule = STORAGE_RULES.find((r) => r.id === id);
  if (!rule) throw new Error(`no rule ${id}`);
  return rule;
}

const sata = (ff: string) => aStorage({ interface: "SATA III", formFactor: ff });
const nvme = (ff = "2280") => aStorage({ interface: "PCIe 4.0 x4", formFactor: ff });

/** Single-slot board, parameterised. The schema field is `slotKey`, not `key`. */
const oneSlotBoard = (slot: {
  lengths: Motherboard["m2Slots"][number]["lengths"];
  protocols: ("nvme" | "sata")[];
  laneSource: "cpu" | "cpu_shared_x16" | "chipset";
  sharedWith?: string[];
}) =>
  aMotherboard({
    m2Slots: [
      {
        slotKey: "M",
        lengths: slot.lengths,
        protocols: slot.protocols,
        pcieGen: 5,
        laneSource: slot.laneSource,
        sharedWith: slot.sharedWith ?? [],
      },
    ],
  });

// Fixture board: 2 M.2 slots — slot 1 takes 2280 NVMe from the CPU; slot 2 takes
// 2280/2260 NVMe or SATA from the chipset and shares sata_5/sata_6. 4 SATA ports,
// 6 fan headers, 3 ARGB headers, 1 front USB-C header.
// Fixture case: 2× 2.5" bays, 2× 3.5" bays, front USB-C, 3 included fans.
const CASES: { rule: string; name: string; build: Build; fires: boolean }[] = [
  // M2_FORM_FACTOR
  { rule: "M2_FORM_FACTOR", name: "2280 drive in a 2280 slot", build: aBuild(), fires: false },
  {
    rule: "M2_FORM_FACTOR",
    name: "22110 drive with no slot long enough",
    build: aBuild({ storage: [nvme("22110")] }),
    fires: true,
  },
  {
    rule: "M2_FORM_FACTOR",
    name: "two 2260 drives, only one slot takes 2260",
    build: aBuild({ storage: [nvme("2260"), nvme("2260")] }),
    fires: true,
  },
  {
    rule: "M2_FORM_FACTOR",
    name: "M.2 SATA drive in an NVMe-only slot (A15)",
    build: aBuild({
      storage: [aStorage({ interface: "SATA III", formFactor: "2280" })],
      motherboard: oneSlotBoard({ lengths: ["2280"], protocols: ["nvme"], laneSource: "cpu" }),
    }),
    fires: true,
  },

  // M2_SLOT_COUNT — boundary at two slots
  {
    rule: "M2_SLOT_COUNT",
    name: "two drives, two slots",
    build: aBuild({ storage: [nvme(), nvme()] }),
    fires: false,
  },
  {
    rule: "M2_SLOT_COUNT",
    name: "three drives, two slots",
    build: aBuild({ storage: [nvme(), nvme(), nvme()] }),
    fires: true,
  },

  // SATA_PORT_COUNT — boundary at four ports
  {
    rule: "SATA_PORT_COUNT",
    name: "four SATA drives, four ports",
    build: aBuild({ storage: [sata('2.5"'), sata('2.5"'), sata('3.5"'), sata('3.5"')] }),
    fires: false,
  },
  {
    rule: "SATA_PORT_COUNT",
    name: "five SATA drives, four ports",
    build: aBuild({
      storage: [sata('2.5"'), sata('2.5"'), sata('3.5"'), sata('3.5"'), sata('3.5"')],
      motherboard: aMotherboard({ sataPorts: 4 }),
    }),
    fires: true,
  },

  // DRIVE_BAY_COUNT — 3.5" bays accept 2.5" drives, so spare large bays absorb small ones
  {
    rule: "DRIVE_BAY_COUNT",
    name: "two small, two large — exact fit",
    build: aBuild({ storage: [sata('2.5"'), sata('2.5"'), sata('3.5"'), sata('3.5"')] }),
    fires: false,
  },
  {
    rule: "DRIVE_BAY_COUNT",
    name: "three small drives, spare large bay absorbs one",
    build: aBuild({ storage: [sata('2.5"'), sata('2.5"'), sata('2.5"')] }),
    fires: false,
  },
  {
    rule: "DRIVE_BAY_COUNT",
    name: "three large drives, only two large bays",
    build: aBuild({ storage: [sata('3.5"'), sata('3.5"'), sata('3.5"')] }),
    fires: true,
  },

  // M2_DISABLES_SATA — second slot shares sata_5 and sata_6
  { rule: "M2_DISABLES_SATA", name: "one drive uses the CPU slot", build: aBuild(), fires: false },
  {
    rule: "M2_DISABLES_SATA",
    name: "second drive occupies the sharing slot",
    build: aBuild({ storage: [nvme(), nvme()] }),
    fires: true,
  },
  // The margin the plan deferred. Slot 1 takes 2280 only, so a lone 2260 drive
  // must land in slot 2 — the one that disables SATA ports. An assignment that
  // assumes slots fill in declared order reports slot 1 and stays silent, which
  // is a false negative on the highest-value rule in this file.
  {
    rule: "M2_DISABLES_SATA",
    name: "lone 2260 drive is forced into the sharing slot",
    build: aBuild({ storage: [nvme("2260")] }),
    fires: true,
  },

  // M2_REDUCES_GPU_LANES
  {
    rule: "M2_REDUCES_GPU_LANES",
    name: "no slot steals graphics lanes",
    build: aBuild(),
    fires: false,
  },
  {
    rule: "M2_REDUCES_GPU_LANES",
    name: "populated slot shares the graphics slot's lanes",
    build: aBuild({
      motherboard: oneSlotBoard({
        lengths: ["2280"],
        protocols: ["nvme"],
        laneSource: "cpu_shared_x16",
      }),
    }),
    fires: true,
  },

  // USB_C_HEADER_MISSING
  { rule: "USB_C_HEADER_MISSING", name: "board has the header", build: aBuild(), fires: false },
  {
    rule: "USB_C_HEADER_MISSING",
    name: "case has front USB-C, board has no header",
    build: aBuild({
      motherboard: aMotherboard({
        internalHeaders: { usb2: 2, usb3: 2, usbCFront: 0, fan: 6, argb: 3, rgb: 1 },
      }),
    }),
    fires: true,
  },
  {
    rule: "USB_C_HEADER_MISSING",
    name: "case has no front USB-C",
    build: aBuild({
      case: aCase({ frontIo: { usbA: 2, usbC: 0, audioJack: true } }),
      motherboard: aMotherboard({
        internalHeaders: { usb2: 2, usb3: 2, usbCFront: 0, fan: 6, argb: 3, rgb: 1 },
      }),
    }),
    fires: false,
  },

  // FAN_HEADER_SHORTAGE — fixture has 5 fans and 6 headers
  { rule: "FAN_HEADER_SHORTAGE", name: "enough headers", build: aBuild(), fires: false },
  {
    rule: "FAN_HEADER_SHORTAGE",
    name: "nine fans, six headers",
    build: aBuild({ case: aCase({ includedFans: 7 }), cooler: aCooler({ fanCount: 2 }) }),
    fires: true,
  },

  // ARGB_HEADER_SHORTAGE
  { rule: "ARGB_HEADER_SHORTAGE", name: "no RGB parts", build: aBuild(), fires: false },
  {
    rule: "ARGB_HEADER_SHORTAGE",
    name: "an AIO's lighting fits the three headers",
    build: aBuild({ cooler: aCooler({ type: "aio", radiatorSizeMm: 360, fanCount: 3 }) }),
    fires: false,
  },
  {
    rule: "ARGB_HEADER_SHORTAGE",
    name: "an AIO on a board with no ARGB headers",
    build: aBuild({
      cooler: aCooler({ type: "aio", radiatorSizeMm: 360, fanCount: 3 }),
      motherboard: aMotherboard({
        internalHeaders: { usb2: 2, usb3: 2, usbCFront: 1, fan: 6, argb: 0, rgb: 1 },
      }),
    }),
    fires: true,
  },

  // M2_HEATSINK_CLEARANCE
  { rule: "M2_HEATSINK_CLEARANCE", name: "bare drive", build: aBuild(), fires: false },
  {
    rule: "M2_HEATSINK_CLEARANCE",
    name: "tall aftermarket heatsink",
    build: aBuild({ storage: [aStorage({ heatsinkIncluded: true, heatsinkHeightMm: 22 })] }),
    fires: true,
  },
];

describe.each(CASES)("$rule: $name", ({ rule, build, fires }) => {
  it(fires ? "fires" : "passes", () => {
    expect(evaluateRule(build, byId(rule))).toHaveLength(fires ? 1 : 0);
  });
});

describe("storage rule quality", () => {
  it("names which SATA ports get disabled", () => {
    const build = aBuild({ storage: [nvme(), nvme()] });
    const [finding] = evaluateRule(build, byId("M2_DISABLES_SATA"));
    expect(finding?.detail).toContain("SATA 5");
    expect(finding?.detail).toContain("SATA 6");
  });

  it("keeps M2_HEATSINK_CLEARANCE a warning, not a blocker", () => {
    expect(byId("M2_HEATSINK_CLEARANCE").severity).toBe("WARNING");
  });

  it("does not define FAN_MOUNT_COUNT — it is deferred until fans are a category", () => {
    expect(STORAGE_RULES.find((r) => r.id === "FAN_MOUNT_COUNT")).toBeUndefined();
  });

  it("covers every rule the task promises", () => {
    expect(STORAGE_RULES.map((r) => r.id).sort()).toEqual([
      "ARGB_HEADER_SHORTAGE",
      "DRIVE_BAY_COUNT",
      "FAN_HEADER_SHORTAGE",
      "M2_DISABLES_SATA",
      "M2_FORM_FACTOR",
      "M2_HEATSINK_CLEARANCE",
      "M2_REDUCES_GPU_LANES",
      "M2_SLOT_COUNT",
      "SATA_PORT_COUNT",
      "USB_C_HEADER_MISSING",
    ]);
  });

  it("constrains a json subfield with a dotted path", () => {
    const build = aBuild({
      motherboard: aMotherboard({
        internalHeaders: { usb2: 2, usb3: 2, usbCFront: 0, fan: 6, argb: 3, rgb: 1 },
      }),
    });
    const [finding] = evaluateRule(build, byId("USB_C_HEADER_MISSING"));
    expect(finding?.fixes[0]?.constraints).toEqual({ "internalHeaders.usbCFront": { gte: 1 } });
  });

  it("offers at least one fix and names parts in every blocking finding", () => {
    for (const { rule, build } of CASES.filter((c) => c.fires)) {
      const [finding] = evaluateRule(build, byId(rule));
      expect(finding?.parts.length, `${rule} names no parts`).toBeGreaterThan(0);
      if (finding?.severity === "BLOCKER") {
        expect(finding.fixes.length, `${rule} has no fix`).toBeGreaterThan(0);
      }
    }
  });
});

/**
 * M.2 slot assignment is the highest-value logic in this file, and the place a
 * naive implementation gives a confidently wrong answer.
 *
 * A per-drive check is not enough: two 2260 drives can each individually fit a
 * board with one 2260-capable slot, yet not fit together. And assuming slots
 * fill in declared order misattributes which slot a drive occupies, which makes
 * M2_DISABLES_SATA name the wrong ports — or stay silent about real ones.
 */
describe("M.2 slot assignment", () => {
  it("places a drive in the only slot that accepts it, not the first slot", () => {
    // Slot 1 is 2280-only; slot 2 takes 2260 and shares sata_5/sata_6.
    const [finding] = evaluateRule(aBuild({ storage: [nvme("2260")] }), byId("M2_DISABLES_SATA"));
    expect(finding?.detail).toContain("SATA 5");
  });

  it("does not double-book one slot for two drives that both need it", () => {
    expect(
      evaluateRule(aBuild({ storage: [nvme("2260"), nvme("2260")] }), byId("M2_FORM_FACTOR")),
    ).toHaveLength(1);
  });

  it("places both drives when each has a distinct home", () => {
    // 2280 fits either slot, 2260 fits only slot 2 — a most-constrained-first
    // assignment must give slot 2 to the 2260 drive.
    expect(
      evaluateRule(aBuild({ storage: [nvme("2280"), nvme("2260")] }), byId("M2_FORM_FACTOR")),
    ).toEqual([]);
  });
});

/** AGENTS.md section 4 invariant 4. See platform.test.ts for the rationale. */
/**
 * AGENTS.md section 4 invariant 4, enforced by observing the predicate rather
 * than by restating its declaration. See `testing/reads.ts` for why a
 * hand-written expectation map is not a mechanism.
 */
describe("declared reads", () => {
  for (const rule of STORAGE_RULES) {
    const builds = CASES.filter((c) => c.rule === rule.id).map((c) => c.build);

    it(`${rule.id} declares every field its predicate reads`, () => {
      const declared = declaredReads(rule);
      for (const read of observedReads(rule, builds)) {
        expect(declared, `${rule.id} reads ${read} without declaring it`).toContain(read);
      }
    });

    it(`${rule.id} declares nothing its predicate never reads`, () => {
      const observed = new Set(observedReads(rule, builds));
      const unread = declaredReads(rule).filter((field) => !observed.has(field));
      expect(unread, `${rule.id} declares fields it never reads`).toEqual([]);
    });
  }

  it("exercises every registered rule", () => {
    const covered = new Set(CASES.map((c) => c.rule));
    expect([...covered].sort()).toEqual(STORAGE_RULES.map((r) => r.id).sort());
  });
});
