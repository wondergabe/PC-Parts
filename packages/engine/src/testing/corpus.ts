import type { PcCase } from "@anvil/schema";
import type { Build } from "../types";
import {
  aBuild,
  aCase,
  aCooler,
  aCpu,
  aGpu,
  aMemory,
  aMotherboard,
  aPsu,
  aStorage,
  unverify,
} from "./fixtures";

export interface CorpusCase {
  name: string;
  /** Why this build is in the corpus — a real failure, not a synthetic one. */
  rationale: string;
  build: Build;
  /** Rule IDs that MUST fire, at BLOCKER or WARNING. Exact set. */
  expect: string[];
}

const nvme = (ff = "2280") => aStorage({ interface: "PCIe 4.0 x4", formFactor: ff });
const sata = (ff: string) => aStorage({ interface: "SATA III", formFactor: ff });
const aio = (size: number, thickness = 27) =>
  aCooler({
    type: "aio",
    radiatorSizeMm: size,
    radiatorThicknessMm: thickness,
    fanThicknessMm: 25,
    heightMm: 0,
  });

const frontOnly: PcCase["radiatorSupport"] = [
  { position: "front", sizes: ["360"], maxThicknessMm: 60 },
];

/** An Intel-platform build, kept internally consistent. */
const intel = (overrides: Partial<Build> = {}): Build =>
  aBuild({
    cpu: aCpu({ socket: "LGA1851", microarchitecture: "Arrow Lake" }),
    motherboard: aMotherboard({ socket: "LGA1851", chipset: "Z890" }),
    ...overrides,
  });

/**
 * The golden corpus.
 *
 * Every case states *why* it is here. A corpus case without a rationale is one
 * nobody can safely change later — they accumulate, someone edits a rule, a
 * case goes red, and there is no way to tell whether the rule or the case is
 * wrong. Several of these exist specifically to guard a bug that was found and
 * fixed, and those name it.
 */
export const CORPUS: CorpusCase[] = [
  // ---------------------------------------------------------------- valid ---
  {
    name: "valid: AM5 ATX air-cooled baseline",
    rationale:
      "The reference build. If this ever reports a finding, a rule or the fixture is wrong.",
    build: aBuild(),
    expect: [],
  },
  {
    name: "valid: LGA1851 ATX air-cooled",
    rationale: "The other socket family, to catch rules that only ever see AM5.",
    build: intel(),
    expect: [],
  },
  {
    name: "valid: 360mm AIO on the top mount",
    rationale: "Liquid cooling with a clear front — the arrangement layout feasibility prefers.",
    build: aBuild({ cooler: aio(360) }),
    expect: [],
  },
  {
    name: "valid: 240mm AIO",
    rationale: "A smaller radiator that fits more mounts.",
    build: aBuild({ cooler: aio(240) }),
    expect: [],
  },
  {
    name: "valid: iGPU only, board has display outputs",
    rationale: "GRAPHICS_PRESENT must stay silent when there is a working display path.",
    build: aBuild({ gpu: undefined }),
    expect: [],
  },
  {
    name: "valid: Micro-ATX board in an ATX case",
    rationale: "Smaller boards fit larger cases. A naive equality check would block this.",
    build: aBuild({ motherboard: aMotherboard({ formFactor: "Micro-ATX" }) }),
    expect: [],
  },
  {
    name: "valid: Mini-ITX board in an ATX case",
    rationale: "Same, two sizes down.",
    build: aBuild({ motherboard: aMotherboard({ formFactor: "Mini-ITX", memorySlots: 2 }) }),
    expect: [],
  },
  {
    name: "valid: single NVMe drive",
    rationale: "The most common storage configuration there is.",
    build: aBuild({ storage: [nvme()] }),
    expect: [],
  },
  {
    name: "valid: NVMe plus two SATA drives in their bays",
    rationale: "Mixed storage that fits ports, bays and PSU cables.",
    build: aBuild({ storage: [nvme(), sata('3.5"'), sata('2.5"')] }),
    expect: [],
  },
  {
    name: "valid: four 3.5-inch drives is too many, three is not",
    rationale: "Guards the bay arithmetic that lets spare 3.5-inch bays absorb 2.5-inch drives.",
    build: aBuild({ storage: [sata('3.5"'), sata('3.5"'), sata('2.5"')] }),
    expect: [],
  },
  {
    name: "valid: four DIMMs at the CPU's official speed",
    rationale: "A5 and MEM_4DIMM_HIGH_SPEED — four sticks are fine when the speed is conservative.",
    build: aBuild({ memory: [aMemory({ moduleCount: 4, moduleCapacityGb: 16 })] }),
    expect: [],
  },
  {
    name: "valid: three DIMMs on a dual-channel CPU",
    rationale:
      "A5, the deleted false blocker. Three sticks run in flex mode and work. This must never block.",
    build: aBuild({ memory: [aMemory({ moduleCount: 3, moduleCapacityGb: 16 })] }),
    expect: [],
  },
  {
    name: "valid: cooler exactly at the case height limit",
    rationale: "170mm in a 170mm case fits. Off-by-one here is a false blocker.",
    build: aBuild({ cooler: aCooler({ heightMm: 170 }) }),
    expect: [],
  },
  {
    name: "valid: GPU exactly at the with-front-fans limit",
    rationale: "330mm against a 330mm soft limit passes; 331 would warn.",
    build: aBuild({ gpu: aGpu({ lengthMm: 330 }) }),
    expect: [],
  },
  {
    name: "valid: PSU exactly at the case length limit",
    rationale: "200mm in a 200mm bay. Boundary.",
    build: aBuild({ psu: aPsu({ lengthMm: 200 }) }),
    expect: [],
  },
  {
    name: "valid: memory exactly at the cooler's clearance",
    rationale: "44mm under a cooler that clears 44mm. Boundary.",
    build: aBuild({ memory: [aMemory({ heightMm: 44 })] }),
    expect: [],
  },
  {
    name: "valid: SFX power supply in an ATX case",
    rationale: "A10 — SFX ships with an ATX bracket. Blocking this was a false blocker.",
    build: aBuild({ psu: aPsu({ formFactor: "SFX", lengthMm: 130 }) }),
    expect: [],
  },
  {
    name: "valid: high-end build with a 1000W supply",
    rationale: "A 400W card and a 200W CPU on ample power — headroom without being oversized.",
    build: aBuild({
      cpu: aCpu({ pptW: 200 }),
      cooler: aCooler({ tdpRatingW: 280 }),
      gpu: aGpu({ tbpW: 400, recommendedPsuW: 1000 }),
      psu: aPsu({ wattage: 1000 }),
    }),
    expect: [],
  },
  {
    name: "valid: budget build on an entry chipset with a locked CPU",
    rationale: "CHIPSET_NO_CPU_OC must not fire when the processor cannot overclock anyway.",
    build: aBuild({
      cpu: aCpu({ unlocked: false, pptW: 65 }),
      motherboard: aMotherboard({ chipset: "A620" }),
      gpu: aGpu({ tbpW: 180, recommendedPsuW: 550 }),
      psu: aPsu({ wattage: 650 }),
    }),
    expect: [],
  },
  {
    name: "valid: card needing three 8-pin cables on a supply that has them",
    rationale: "Connector counting is the half of PSU compatibility other tools skip.",
    build: aBuild({
      gpu: aGpu({ powerConnectors: [{ type: "pcie8", count: 2 }], connectorTypes: ["pcie8"] }),
    }),
    expect: [],
  },
  {
    name: "valid: partial build — CPU and motherboard only",
    rationale: "A3. Completeness checks must not shout at someone who has picked two parts.",
    build: { cpu: aCpu(), motherboard: aMotherboard(), memory: [], storage: [] },
    expect: [],
  },
  {
    name: "valid: partial build — CPU only",
    rationale: "The very first mutation in the builder. Must be silent.",
    build: { cpu: aCpu(), memory: [], storage: [] },
    expect: [],
  },
  {
    name: "valid: empty build",
    rationale: "The builder's initial state.",
    build: { memory: [], storage: [] },
    expect: [],
  },
  {
    name: "valid: unverified data on a build with no faults",
    rationale:
      "Confidence gating must not invent findings — it only ever lowers the severity of one that fired.",
    build: (() => {
      const build = aBuild();
      const cooler = build.cooler;
      if (cooler) build.cooler = unverify(cooler, "heightMm");
      return build;
    })(),
    expect: [],
  },
  {
    name: "valid: no discrete GPU and no radiator",
    rationale: "The layout solver must be feasible when there is nothing to arrange.",
    build: aBuild({ gpu: undefined, cooler: aCooler({ heightMm: 120 }) }),
    expect: [],
  },

  // --------------------------------------------------------------- faulted ---
  {
    name: "fault: CPU and motherboard sockets differ",
    rationale: "The most common single mistake a first-time builder makes.",
    build: aBuild({ motherboard: aMotherboard({ socket: "LGA1851" }) }),
    expect: ["SOCKET_CPU_MB"],
  },
  {
    name: "fault: cooler does not mount this socket",
    rationale: "Sockets match but the cooler bracket does not.",
    build: aBuild({ cooler: aCooler({ socketSupport: ["LGA1700"] }) }),
    expect: ["COOLER_SOCKET_SUPPORT"],
  },
  {
    name: "fault: DDR4 memory on a DDR5 platform",
    rationale: "Generations are not interchangeable and the slots are keyed differently.",
    build: aBuild({ memory: [aMemory({ type: "DDR4" })] }),
    expect: ["MEM_TYPE_MATCH"],
  },
  {
    name: "fault: RDIMM memory on a consumer CPU",
    rationale: "Electrically different from UDIMM. The system will not train memory or start.",
    build: aBuild({ memory: [aMemory({ moduleClass: "RDIMM" })] }),
    expect: ["MEMORY_MODULE_CLASS"],
  },
  {
    name: "fault: more memory sticks than slots",
    rationale: "Two kits that individually fit, together do not.",
    build: aBuild({
      memory: [aMemory({ moduleCount: 4, moduleCapacityGb: 16 }), aMemory({ moduleCount: 1 })],
    }),
    expect: ["MEM_SLOT_COUNT"],
  },
  {
    name: "fault: no graphics at all",
    rationale:
      "No discrete card and a CPU without integrated graphics — nowhere to plug a monitor.",
    build: aBuild({ gpu: undefined, cpu: aCpu({ integratedGraphics: null }) }),
    expect: ["GRAPHICS_PRESENT"],
  },
  {
    name: "fault: iGPU with no display outputs on the board",
    rationale: "The IGPU_DISPLAY_PATH gap — integrated graphics with no port to use them.",
    build: aBuild({ gpu: undefined, motherboard: aMotherboard({ displayOutputs: [] }) }),
    expect: ["GRAPHICS_PRESENT"],
  },
  {
    name: "fault: E-ATX board in an ATX case",
    rationale: "Named form factors that do not fit.",
    build: aBuild({ motherboard: aMotherboard({ formFactor: "E-ATX" }) }),
    expect: ["FORM_FACTOR_MB_CASE"],
  },
  {
    name: "fault: board 1mm wider than the case allows",
    rationale: "Boards of the same named size vary in width. Exact boundary.",
    build: aBuild({ motherboard: aMotherboard({ dimensionsMm: { width: 245, depth: 305 } }) }),
    expect: ["MB_DIMENSIONS_CASE"],
  },
  {
    name: "fault: graphics card 1mm too long",
    rationale: "Off-by-one in a clearance rule is a false blocker. 361 in a 360mm case.",
    build: aBuild({ gpu: aGpu({ lengthMm: 361 }) }),
    expect: ["CLEARANCE_GPU_LENGTH"],
  },
  {
    name: "fault: cooler 1mm too tall",
    rationale: "171mm in a 170mm case. The side panel will not close.",
    build: aBuild({ cooler: aCooler({ heightMm: 171 }) }),
    expect: ["CLEARANCE_COOLER_HEIGHT"],
  },
  {
    name: "fault: ATX power supply in an SFX-only case",
    rationale: "A10's other direction — this one really is impossible.",
    build: aBuild({ case: aCase({ psuFormFactorSupport: ["SFX"] }) }),
    expect: ["PSU_FORM_FACTOR"],
  },
  {
    name: "fault: radiator has no mount of its size",
    rationale: "A 420mm radiator in a case that tops out at 360.",
    build: aBuild({ cooler: aio(420) }),
    expect: ["RADIATOR_MOUNT_SUPPORT"],
  },
  {
    name: "fault: power supply smaller than the estimated load",
    rationale: "The one incompatibility class that can damage hardware.",
    build: aBuild({ psu: aPsu({ wattage: 400 }) }),
    expect: ["PSU_WATTAGE_MIN"],
  },
  {
    name: "fault: card needs three 8-pin cables, supply has two",
    rationale: "Wattage is fine. Cable count is not — no other tool models this.",
    build: aBuild({
      gpu: aGpu({ powerConnectors: [{ type: "pcie8", count: 3 }], connectorTypes: ["pcie8"] }),
    }),
    expect: ["PSU_PCIE_CONNECTORS"],
  },
  {
    name: "fault: spiky card on an older supply with thin margin",
    rationale:
      "Transient shutdowns present as the machine switching off mid-game, which users cannot diagnose.",
    build: aBuild({
      gpu: aGpu({ transientMultiplier: 2.0 }),
      psu: aPsu({ atxVersion: "2.52", wattage: 650 }),
    }),
    expect: ["PSU_TRANSIENT_RISK"],
  },
  {
    name: "fault: 2280 SATA drive in an NVMe-only slot",
    rationale: "A15 — it physically fits and does not work. Length alone cannot decide fit.",
    build: aBuild({
      storage: [aStorage({ interface: "SATA III", formFactor: "2280" })],
      motherboard: aMotherboard({
        m2Slots: [
          {
            slotKey: "M",
            lengths: ["2280"],
            protocols: ["nvme"],
            pcieGen: 5,
            laneSource: "cpu",
            sharedWith: [],
          },
        ],
      }),
    }),
    expect: ["M2_FORM_FACTOR"],
  },
  {
    name: "fault: two 2260 drives, one 2260-capable slot",
    rationale:
      "Each drive individually has a home; together they do not. A per-drive check passes this. Two findings on purpose: one drive cannot be placed at all, and the one that can is forced into the slot that mutes SATA ports — different faults about different parts.",
    build: aBuild({ storage: [nvme("2260"), nvme("2260")] }),
    expect: ["M2_FORM_FACTOR", "M2_DISABLES_SATA"],
  },
  {
    name: "fault: lone 2260 drive forced into the SATA-sharing slot",
    rationale:
      "Task 8's margin. Assuming slots fill in declared order reports the wrong slot and stays silent about ports that really do stop working.",
    build: aBuild({ storage: [nvme("2260")] }),
    expect: ["M2_DISABLES_SATA"],
  },
  {
    name: "fault: second M.2 drive mutes two SATA ports",
    rationale: "Lane muxing — users find out when a drive vanishes after a rebuild.",
    build: aBuild({ storage: [nvme(), nvme()] }),
    expect: ["M2_DISABLES_SATA"],
  },
  {
    name: "fault: more SATA drives than ports",
    rationale: "Five drives, four ports.",
    build: aBuild({
      storage: [sata('2.5"'), sata('2.5"'), sata('3.5"'), sata('3.5"'), sata('3.5"')],
    }),
    expect: ["SATA_PORT_COUNT", "DRIVE_BAY_COUNT"],
  },
  {
    name: "fault: unsupported CPU on this board",
    rationale: "Socket matches and the board still will not start. A no-POST failure.",
    build: aBuild({ motherboard: aMotherboard({ cpuSupport: [] }) }),
    expect: ["CPU_BOARD_FIRMWARE_SUPPORT"],
  },
  {
    name: "fault: 5V case lighting on a board with only 12V headers",
    rationale: "The connectors fit and plugging them together destroys the lighting.",
    build: aBuild({
      motherboard: aMotherboard({
        internalHeaders: { usb2: 2, usb3: 2, usbCFront: 1, fan: 6, argb: 0, rgb: 2 },
      }),
    }),
    expect: ["FRONT_IO_ELECTRICAL_MATCH"],
  },
  {
    name: "fault: every part fits and no arrangement does",
    rationale:
      "Task 10's reason for existing. Card inside the case maximum, radiator has a mount, drives fit their bays — and it cannot be built.",
    build: aBuild({
      case: aCase({ radiatorSupport: frontOnly }),
      cooler: aio(360),
      gpu: aGpu({ lengthMm: 350 }),
    }),
    expect: ["CASE_LAYOUT_FEASIBILITY", "GPU_LENGTH_WITH_FANS"],
  },
  {
    name: "fault: unverified field on the second part in a list",
    rationale:
      "A1 — reading only the first item let a BLOCKER fire on unverified data whenever the unverified part was not first.",
    build: aBuild({
      storage: [nvme(), unverify(nvme("22110"), "formFactor")],
    }),
    expect: ["M2_FORM_FACTOR"],
  },
];
