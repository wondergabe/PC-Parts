import type { Cooler, Cpu, Gpu, Memory, Motherboard, PcCase, Psu, Storage } from "@anvil/schema";
import type { Build, Confidence, PartOf } from "../types";

let seq = 0;
/** Deterministic id generator — no randomness, so the corpus stays stable. */
function nextId(prefix: string): string {
  seq += 1;
  return `${prefix}-${seq}`;
}

/** Every field VERIFIED by default, so blocker rules fire unless a test says otherwise. */
function verified<S extends object>(prefix: string, specs: S): PartOf<S> {
  const confidence: Record<string, Confidence> = {};
  for (const key of Object.keys(specs)) confidence[key] = "VERIFIED";
  return {
    partId: nextId(prefix),
    mpn: `${prefix.toUpperCase()}-MPN`,
    name: `${prefix} fixture`,
    specs,
    confidence: confidence as PartOf<S>["confidence"],
  };
}

/** Downgrades named fields so a test can exercise confidence gating. */
export function unverify<S extends object>(
  part: PartOf<S>,
  ...fields: (keyof S & string)[]
): PartOf<S> {
  const confidence = { ...part.confidence };
  for (const field of fields) confidence[field] = "EXTRACTED";
  return { ...part, confidence };
}

/**
 * The factories below deliberately spell out every field rather than casting a
 * partial object with `as Cpu`. A cast would silently accept a fixture that has
 * drifted from the schema, and drift is exactly what happened: the plan's
 * version of these fixtures was missing two blocker fields, invented three
 * that do not exist, and modelled two relations as keyed objects when the
 * schema defines them as arrays. Spelling them out makes `pnpm typecheck` the
 * thing that catches the next drift.
 */

export function aCpu(overrides: Partial<Cpu> = {}): PartOf<Cpu> {
  return verified<Cpu>("cpu", {
    socket: "AM5",
    microarchitecture: "Zen 5",
    codename: "Granite Ridge",
    pCores: 8,
    eCores: 0,
    threads: 16,
    baseClockMhz: 4200,
    boostClockMhz: 5400,
    tdpW: 65,
    pptW: 88,
    l2CacheKb: 8192,
    l3CacheKb: 32768,
    memoryTypes: ["DDR5"],
    supportedModuleClasses: ["UDIMM", "CUDIMM"],
    maxMemorySpeedMts: 5600,
    memoryChannels: 2,
    maxMemoryGb: 192,
    eccSupport: false,
    integratedGraphics: "Radeon Graphics",
    pcieVersion: "5.0",
    pcieLanes: 24,
    includedCooler: false,
    unlocked: true,
    lithographyNm: 4,
    releaseNotes: null,
    ...overrides,
  });
}

export function aGpu(overrides: Partial<Gpu> = {}): PartOf<Gpu> {
  return verified<Gpu>("gpu", {
    chipset: "Fixture GPU",
    vramGb: 16,
    vramType: "GDDR7",
    vramBusBits: 256,
    boostClockMhz: 2600,
    tbpW: 320,
    transientMultiplier: 1.6,
    recommendedPsuW: 750,
    lengthMm: 300,
    heightMm: 130,
    thicknessMm: 60,
    slotWidth: 3,
    powerConnectors: [{ type: "12v_2x6", count: 1 }],
    outputs: ["DisplayPort 2.1", "DisplayPort 2.1", "HDMI 2.1"],
    pcieInterface: "PCIe 5.0 x16",
    fanCount: 3,
    connectorTypes: ["12v_2x6"],
    ...overrides,
  });
}

export function aMotherboard(overrides: Partial<Motherboard> = {}): PartOf<Motherboard> {
  return verified<Motherboard>("mb", {
    socket: "AM5",
    chipset: "B850",
    formFactor: "ATX",
    dimensionsMm: { width: 244, depth: 305 },
    memoryType: "DDR5",
    memorySlots: 4,
    maxMemoryGb: 192,
    supportedSpeedsMts: ["4800", "5600", "6000"],
    sataPorts: 4,
    m2Slots: [
      {
        slotKey: "M",
        lengths: ["2280"],
        protocols: ["nvme"],
        pcieGen: 5,
        laneSource: "cpu",
        sharedWith: [],
      },
      {
        slotKey: "M",
        lengths: ["2280", "2260"],
        protocols: ["nvme", "sata"],
        pcieGen: 4,
        laneSource: "chipset",
        sharedWith: ["sata_5", "sata_6"],
      },
    ],
    pcieSlots: [{ physical: "x16", electrical: 16, gen: 5, bifurcation: true }],
    cpuSupport: [{ cpuMpn: "CPU-MPN", minBiosVersion: "1.20" }],
    shippedBiosVersion: "2.10",
    biosFlashback: true,
    internalHeaders: { usb2: 2, usb3: 2, usbCFront: 1, fan: 6, argb: 3, rgb: 1 },
    displayOutputs: ["HDMI 2.1", "DisplayPort 1.4"],
    epsConnectorsRequired: 1,
    vrmPhases: 12,
    wifiStandard: "Wi-Fi 7",
    ethernetGbps: 2.5,
    ...overrides,
  });
}

export function aMemory(overrides: Partial<Memory> = {}): PartOf<Memory> {
  return verified<Memory>("mem", {
    type: "DDR5",
    moduleClass: "UDIMM",
    // The CPU fixture's official rating. A faster kit is realistic in the
    // market but would put a permanent MEM_SPEED_UNSUPPORTED warning in every
    // build, and the baseline's job is to be a clean control so each rule test
    // breaks exactly one thing. Tests that want a faster kit opt in.
    speedMts: 5600,
    moduleCount: 2,
    moduleCapacityGb: 16,
    casLatency: 30,
    timings: "30-36-36-96",
    voltageV: 1.35,
    ecc: false,
    heightMm: 34,
    heatSpreader: true,
    rgb: false,
    profileType: "EXPO",
    ...overrides,
  });
}

export function aStorage(overrides: Partial<Storage> = {}): PartOf<Storage> {
  return verified<Storage>("ssd", {
    interface: "PCIe 4.0 x4",
    formFactor: "2280",
    capacityGb: 2000,
    nandType: "TLC",
    dramCache: true,
    seqReadMbs: 7000,
    seqWriteMbs: 6500,
    tbw: 1200,
    doubleSided: false,
    heatsinkIncluded: false,
    heatsinkHeightMm: 0,
    ...overrides,
  });
}

export function aPsu(overrides: Partial<Psu> = {}): PartOf<Psu> {
  return verified<Psu>("psu", {
    wattage: 850,
    efficiencyRating: "80+ Gold",
    atxVersion: "3.1",
    formFactor: "ATX",
    lengthMm: 160,
    modularity: "Full",
    connectors: [
      { type: "atx24", count: 1 },
      { type: "eps8", count: 2 },
      { type: "pcie8", count: 2 },
      { type: "12v_2x6", count: 1 },
      { type: "sata", count: 6 },
      { type: "molex", count: 2 },
    ],
    connectorTypes: ["atx24", "eps8", "pcie8", "12v_2x6", "sata", "molex"],
    fanlessMode: true,
    warrantyYears: 10,
    oemPlatform: "Fixture",
    protections: ["OCP", "OVP", "OTP"],
    ...overrides,
  });
}

export function aCase(overrides: Partial<PcCase> = {}): PartOf<PcCase> {
  return verified<PcCase>("case", {
    motherboardSupport: ["ATX", "Micro-ATX", "Mini-ITX"],
    maxMotherboardWidthMm: 244,
    maxGpuLengthMm: 360,
    maxGpuLengthWithFrontFanMm: 330,
    maxGpuThicknessSlots: 4,
    maxCoolerHeightMm: 170,
    maxPsuLengthMm: 200,
    sidePanelClearanceMm: 45,
    psuFormFactorSupport: ["ATX"],
    radiatorSupport: [
      { position: "top", sizes: ["240", "280", "360"], maxThicknessMm: 55 },
      { position: "front", sizes: ["240", "360"], maxThicknessMm: 60 },
    ],
    cagesBlockFrontRadiator: false,
    bays25: 2,
    bays35: 2,
    frontIo: { usbA: 2, usbC: 1, audioJack: true },
    lightingConnector: "argb_5v",
    expansionSlots: 7,
    includedFans: 3,
    volumeLitres: 50,
    frontPanelMaterial: "Mesh",
    sidePanelMaterial: "Tempered glass",
    verticalGpuSupport: false,
    colour: "Black",
    ...overrides,
  });
}

export function aCooler(overrides: Partial<Cooler> = {}): PartOf<Cooler> {
  return verified<Cooler>("cooler", {
    type: "air",
    socketSupport: ["AM5", "LGA1851"],
    heightMm: 158,
    tdpRatingW: 250,
    radiatorSizeMm: 0,
    radiatorThicknessMm: 0,
    fanThicknessMm: 25,
    ramClearanceMm: 45,
    ramClearanceHeightLimitMm: 44,
    offsetDesign: true,
    noiseDba: 24.5,
    fanCount: 2,
    fanSizeMm: 140,
    backplateRequired: true,
    ...overrides,
  });
}

/** A complete, fully valid build. Override only what a test cares about. */
export function aBuild(overrides: Partial<Build> = {}): Build {
  return {
    cpu: aCpu(),
    cooler: aCooler(),
    motherboard: aMotherboard(),
    memory: [aMemory()],
    storage: [aStorage()],
    gpu: aGpu(),
    psu: aPsu(),
    case: aCase(),
    ...overrides,
  };
}
