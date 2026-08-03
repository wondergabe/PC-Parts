// packages/engine/src/build.ts
var M2_FORM_FACTORS = /* @__PURE__ */ new Set(["2230", "2242", "2260", "2280", "22110"]);
function m2DriveCount(build) {
  return build.storage.filter((d) => M2_FORM_FACTORS.has(d.specs.formFactor)).length;
}
function sataDeviceCount(build) {
  return build.storage.filter((d) => d.specs.interface.startsWith("SATA")).length;
}
function bayCounts(build) {
  let small = 0;
  let large = 0;
  for (const drive of build.storage) {
    if (drive.specs.formFactor === '2.5"') small += 1;
    if (drive.specs.formFactor === '3.5"') large += 1;
  }
  return { small, large };
}

// packages/engine/src/power.ts
var LOAD_ESTIMATE_READS = [
  { category: "cpu", field: "pptW" },
  { category: "gpu", field: "tbpW" },
  { category: "gpu", field: "recommendedPsuW" },
  { category: "memory", field: "moduleCount" },
  { category: "storage", field: "formFactor" },
  { category: "storage", field: "interface" },
  { category: "case", field: "includedFans" },
  { category: "cooler", field: "fanCount" },
  { category: "cooler", field: "type" },
  { category: "motherboard", field: "chipset" }
];
var STANDARD_WATTAGES = [
  450,
  500,
  550,
  600,
  650,
  700,
  750,
  850,
  1e3,
  1200,
  1300,
  1600
];
var HIGH_END_CHIPSETS = ["X870", "X670", "X570", "Z890", "Z790", "Z690", "TRX"];
var ENTRY_CHIPSETS = ["A620", "A520", "H610", "H510", "B550"];
function motherboardBaseW(build) {
  const chipset = build.motherboard?.specs.chipset;
  if (chipset === void 0) return 0;
  if (HIGH_END_CHIPSETS.some((c) => chipset.startsWith(c))) return 50;
  if (ENTRY_CHIPSETS.some((c) => chipset.startsWith(c))) return 30;
  return 40;
}
function fanCount(build) {
  return (build.case?.specs.includedFans ?? 0) + (build.cooler?.specs.fanCount ?? 0);
}
function nextStandardWattage(required) {
  return STANDARD_WATTAGES.find((w) => w >= required) ?? Math.ceil(required / 100) * 100;
}
function estimateLoad(build) {
  const moduleCount = build.memory.reduce((n, kit) => n + kit.specs.moduleCount, 0);
  const breakdown = {
    cpu: build.cpu?.specs.pptW ?? 0,
    gpu: build.gpu?.specs.tbpW ?? 0,
    memory: moduleCount * 3,
    storage: m2DriveCount(build) * 8 + sataDeviceCount(build) * 5,
    fans: fanCount(build) * 2,
    pump: build.cooler?.specs.type === "aio" ? 10 : 0,
    motherboard: motherboardBaseW(build),
    overhead: 15
  };
  const loadW = Object.values(breakdown).reduce((a, b) => a + b, 0);
  const recommendedPsuW = nextStandardWattage(
    Math.max(build.gpu?.specs.recommendedPsuW ?? 0, Math.ceil(loadW * 1.4))
  );
  return { loadW, recommendedPsuW, breakdown };
}

// packages/engine/src/rules/advisory.ts
var EOL_SOCKETS = ["AM4", "LGA1700", "LGA1200"];
var NO_OC_CHIPSETS = ["A620", "A520", "B550", "H610", "H510", "B760", "H770"];
function totalModules(build) {
  return build.memory.reduce((n, k) => n + k.specs.moduleCount, 0);
}
function pcieGenOf(interfaceName) {
  return Number(interfaceName.match(/PCIe (\d)/)?.[1] ?? 0);
}
function advisory(id, requires, reads, evaluate, severity = "INFO") {
  return { id, severity, requires, reads, evaluate };
}
var ADVISORY_RULES = [
  advisory(
    "MEM_ASYMMETRIC_POPULATION",
    ["memory", "cpu"],
    [
      { category: "memory", field: "moduleCount" },
      { category: "cpu", field: "memoryChannels" }
    ],
    (build) => {
      const cpu = build.cpu;
      if (!cpu) return null;
      const modules = totalModules(build);
      const channels = cpu.specs.memoryChannels;
      if (modules <= 1 || modules % channels === 0) return null;
      return {
        title: "Some of your memory will run slower than the rest",
        detail: `You have ${modules} sticks on a processor that works in groups of ${channels}. This works \u2014 it is not a fault \u2014 but the memory runs in a mixed mode and is a little slower than an even number of sticks would be.`,
        parts: build.memory.map((k) => k.partId),
        fixes: [
          {
            kind: "swap",
            category: "memory",
            description: `Use ${channels} or ${channels * 2} sticks`
          }
        ]
      };
    }
  ),
  advisory(
    "MEM_SINGLE_CHANNEL",
    ["memory", "cpu"],
    [
      { category: "memory", field: "moduleCount" },
      { category: "cpu", field: "memoryChannels" }
    ],
    (build) => {
      const cpu = build.cpu;
      if (!cpu) return null;
      if (totalModules(build) !== 1 || cpu.specs.memoryChannels < 2) return null;
      return {
        title: "A second stick of memory would noticeably improve performance",
        detail: "With one stick, memory runs at half its potential speed. Two smaller sticks beat one large one \u2014 in games this is often worth 10\u201320% on its own.",
        parts: build.memory.map((k) => k.partId),
        fixes: [{ kind: "swap", category: "memory", description: "Choose a 2-stick kit" }]
      };
    }
  ),
  advisory(
    "M2_GEN_DOWNGRADE",
    ["storage", "motherboard"],
    [
      { category: "storage", field: "interface" },
      { category: "motherboard", field: "m2Slots" }
    ],
    (build) => {
      const mb = build.motherboard;
      if (!mb) return null;
      const drive = build.storage.find((d) => d.specs.interface.startsWith("PCIe"));
      if (drive === void 0) return null;
      const slots = mb.specs.m2Slots;
      if (slots.length === 0) return null;
      const bestGen = Math.max(...slots.map((s) => s.pcieGen));
      if (pcieGenOf(drive.specs.interface) <= bestGen) return null;
      return {
        title: "This drive will run slower than its advertised speed",
        detail: `The ${drive.name} is a newer generation than this motherboard's slots support, so it runs at about half its rated speed. In everyday use the difference is almost impossible to notice \u2014 this only matters for large file transfers.`,
        parts: [drive.partId, mb.partId],
        fixes: []
      };
    }
  ),
  advisory(
    "GPU_GEN_DOWNGRADE",
    ["gpu", "motherboard"],
    [
      { category: "gpu", field: "pcieInterface" },
      { category: "motherboard", field: "pcieSlots" }
    ],
    (build) => {
      const { gpu, motherboard: mb } = build;
      if (!gpu || !mb) return null;
      const slot = mb.specs.pcieSlots.find((s) => s.physical === "x16");
      if (slot === void 0) return null;
      if (pcieGenOf(gpu.specs.pcieInterface) <= slot.gen) return null;
      return {
        title: "This graphics card connects at a slower speed than it supports",
        detail: `The ${gpu.name} supports a newer connection than this motherboard offers. Real-world impact is typically 1\u20133% \u2014 not worth changing parts over.`,
        parts: [gpu.partId, mb.partId],
        fixes: []
      };
    }
  ),
  advisory(
    "CHIPSET_NO_CPU_OC",
    ["cpu", "motherboard"],
    [
      { category: "cpu", field: "unlocked" },
      { category: "motherboard", field: "chipset" }
    ],
    (build) => {
      const { cpu, motherboard: mb } = build;
      if (!cpu || !mb) return null;
      if (!cpu.specs.unlocked) return null;
      if (!NO_OC_CHIPSETS.some((c) => mb.specs.chipset.startsWith(c))) return null;
      return {
        title: "You're paying for overclocking you can't use",
        detail: `The ${cpu.name} can be overclocked, but the ${mb.name} doesn't support it. The build works perfectly \u2014 you just can't push the processor beyond its standard speeds. A locked processor would cost less for the same result.`,
        parts: [cpu.partId, mb.partId],
        fixes: [
          {
            kind: "swap",
            category: "motherboard",
            description: "Choose a board that supports overclocking"
          }
        ]
      };
    }
  ),
  advisory(
    "NO_WIFI",
    ["motherboard"],
    [{ category: "motherboard", field: "wifiStandard" }],
    (build) => {
      const mb = build.motherboard;
      if (!mb || mb.specs.wifiStandard !== null) return null;
      return {
        title: "This motherboard has no Wi-Fi",
        detail: `The ${mb.name} needs a wired network connection. A USB adapter or add-in card can add Wi-Fi later.`,
        parts: [mb.partId],
        fixes: [
          {
            kind: "swap",
            category: "motherboard",
            description: "Choose a board with built-in Wi-Fi"
          }
        ]
      };
    }
  ),
  advisory(
    "INCLUDED_COOLER",
    ["cpu", "cooler"],
    [{ category: "cpu", field: "includedCooler" }],
    (build) => {
      const { cpu, cooler } = build;
      if (!cpu || !cooler) return null;
      if (!cpu.specs.includedCooler) return null;
      return {
        title: "Your processor already comes with a cooler",
        detail: `The ${cpu.name} includes one in the box. The separate cooler you've chosen will be quieter and cooler, but it isn't required \u2014 this is money you could save.`,
        parts: [cpu.partId, cooler.partId],
        fixes: [
          { kind: "remove", category: "cooler", description: "Use the included cooler instead" }
        ]
      };
    }
  ),
  advisory("NO_INCLUDED_FANS", ["case"], [{ category: "case", field: "includedFans" }], (build) => {
    const pcCase = build.case;
    if (!pcCase || pcCase.specs.includedFans > 0) return null;
    return {
      title: "This case doesn't come with any fans",
      detail: `The ${pcCase.name} ships empty. You'll need to buy at least two fans separately for airflow.`,
      parts: [pcCase.partId],
      fixes: []
    };
  }),
  advisory(
    "CASE_AIRFLOW_RESTRICTED",
    ["case", "gpu"],
    // estimateLoad reaches ten fields across six categories; declaring only the
    // panel material and the card's draw would leave eight undeclared reads.
    [{ category: "case", field: "frontPanelMaterial" }, ...LOAD_ESTIMATE_READS],
    (build) => {
      const pcCase = build.case;
      if (!pcCase || pcCase.specs.frontPanelMaterial === "Mesh") return null;
      const { loadW } = estimateLoad(build);
      if (loadW < 400) return null;
      return {
        title: "This case may struggle to keep a powerful build cool",
        detail: `The ${pcCase.name} has a solid front panel, which restricts airflow, and this build produces around ${loadW}W of heat. Expect higher temperatures and louder fans than a mesh-front case would give.`,
        parts: [pcCase.partId],
        fixes: [
          {
            kind: "swap",
            category: "case",
            description: "Choose a case with a mesh front panel"
          }
        ]
      };
    }
  ),
  advisory(
    "CUSTOM_LOOP_UNVERIFIABLE",
    ["cooler"],
    [{ category: "cooler", field: "type" }],
    (build) => {
      const cooler = build.cooler;
      if (!cooler || cooler.specs.type !== "custom") return null;
      return {
        title: "We can't check custom water cooling for you",
        detail: "Custom loops are assembled from individual parts we don't track, so none of our cooling or clearance checks apply to this build. Everything else is still checked.",
        parts: [cooler.partId],
        fixes: []
      };
    }
  ),
  advisory(
    "STORAGE_UNDERSIZED",
    ["storage"],
    [{ category: "storage", field: "capacityGb" }],
    (build) => {
      const total = build.storage.reduce((n, d) => n + d.specs.capacityGb, 0);
      if (total >= 1e3) return null;
      return {
        title: "This much storage fills up fast",
        detail: `${total}GB total. Windows and a few modern games take most of that \u2014 many single games are over 100GB now. 1TB is the practical minimum for a gaming PC.`,
        parts: build.storage.map((d) => d.partId),
        fixes: [
          {
            kind: "swap",
            category: "storage",
            description: "Choose at least 1TB",
            constraints: { capacityGb: { gte: 1e3 } }
          }
        ]
      };
    },
    "OPTIMIZATION"
  ),
  advisory(
    "UPGRADE_PATH_LIMITED",
    ["cpu", "motherboard"],
    [{ category: "cpu", field: "socket" }],
    (build) => {
      const { cpu, motherboard: mb } = build;
      if (!cpu || !mb) return null;
      if (!EOL_SOCKETS.includes(cpu.specs.socket)) return null;
      return {
        title: "This platform won't get newer processors",
        detail: `${cpu.specs.socket} has been replaced, so upgrading the processor later means replacing the motherboard and memory too. That's fine if you don't plan to \u2014 these parts are often much better value now.`,
        parts: [cpu.partId, mb.partId],
        fixes: []
      };
    },
    "OPTIMIZATION"
  )
];

// packages/engine/src/rules/clearance.ts
function mountsFor(pcCase, sizeMm) {
  return pcCase.specs.radiatorSupport.filter((mount) => mount.sizes.includes(sizeMm));
}
function supportedSizes(pcCase) {
  const sizes = pcCase.specs.radiatorSupport.flatMap((mount) => mount.sizes);
  return [...new Set(sizes)].sort((a, b) => a - b);
}
var FORM_FACTOR_MB_CASE = {
  id: "FORM_FACTOR_MB_CASE",
  severity: "BLOCKER",
  requires: ["motherboard", "case"],
  reads: [
    { category: "motherboard", field: "formFactor" },
    { category: "case", field: "motherboardSupport" }
  ],
  evaluate: (build) => {
    const { motherboard: mb, case: pcCase } = build;
    if (!mb || !pcCase) return null;
    const supported = pcCase.specs.motherboardSupport;
    if (supported.includes(mb.specs.formFactor)) return null;
    return {
      title: "This motherboard is the wrong size for this case",
      detail: `The ${mb.name} is ${mb.specs.formFactor}, but the ${pcCase.name} only fits ${supported.join(", ")} boards.`,
      parts: [mb.partId, pcCase.partId],
      fixes: [
        {
          kind: "swap",
          category: "motherboard",
          description: `Choose a ${supported.join(" or ")} motherboard`,
          constraints: { formFactor: { oneOf: [...supported] } }
        },
        {
          kind: "swap",
          category: "case",
          description: `Choose a case that fits ${mb.specs.formFactor} boards`,
          constraints: { motherboardSupport: { oneOf: [mb.specs.formFactor] } }
        }
      ]
    };
  }
};
var MB_DIMENSIONS_CASE = {
  id: "MB_DIMENSIONS_CASE",
  severity: "BLOCKER",
  requires: ["motherboard", "case"],
  reads: [
    { category: "motherboard", field: "dimensionsMm" },
    { category: "case", field: "maxMotherboardWidthMm" }
  ],
  evaluate: (build) => {
    const { motherboard: mb, case: pcCase } = build;
    if (!mb || !pcCase) return null;
    const width = mb.specs.dimensionsMm.width;
    const limit = pcCase.specs.maxMotherboardWidthMm;
    if (width <= limit) return null;
    return {
      title: "This motherboard is too wide for this case",
      detail: `The ${mb.name} is ${width}mm wide, but the ${pcCase.name} allows ${limit}mm \u2014 ${width - limit}mm too wide. Boards of the same named size vary in width.`,
      parts: [mb.partId, pcCase.partId],
      fixes: [
        {
          kind: "swap",
          category: "motherboard",
          description: `Choose a motherboard no wider than ${limit}mm`,
          // Dotted path: the comparison was against the `width` scalar inside
          // the `dimensionsMm` json field, so that is what P7 must query on.
          constraints: { "dimensionsMm.width": { lte: limit } }
        }
      ]
    };
  }
};
var CLEARANCE_GPU_LENGTH = {
  id: "CLEARANCE_GPU_LENGTH",
  severity: "BLOCKER",
  requires: ["gpu", "case"],
  reads: [
    { category: "gpu", field: "lengthMm" },
    { category: "case", field: "maxGpuLengthMm" }
  ],
  evaluate: (build) => {
    const { gpu, case: pcCase } = build;
    if (!gpu || !pcCase) return null;
    const limit = pcCase.specs.maxGpuLengthMm;
    if (gpu.specs.lengthMm <= limit) return null;
    return {
      title: "This graphics card is too long for this case",
      detail: `The ${gpu.name} is ${gpu.specs.lengthMm}mm long, but the ${pcCase.name} fits ${limit}mm \u2014 ${gpu.specs.lengthMm - limit}mm too long.`,
      parts: [gpu.partId, pcCase.partId],
      fixes: [
        {
          kind: "swap",
          category: "gpu",
          description: `Choose a card shorter than ${limit}mm`,
          constraints: { lengthMm: { lte: limit } }
        },
        {
          kind: "swap",
          category: "case",
          description: `Choose a case fitting ${gpu.specs.lengthMm}mm cards`,
          constraints: { maxGpuLengthMm: { gte: gpu.specs.lengthMm } }
        }
      ]
    };
  }
};
var GPU_LENGTH_WITH_FANS = {
  id: "GPU_LENGTH_WITH_FANS",
  severity: "WARNING",
  requires: ["gpu", "case"],
  supersededBy: ["CLEARANCE_GPU_LENGTH"],
  reads: [
    { category: "gpu", field: "lengthMm" },
    { category: "case", field: "maxGpuLengthMm" },
    { category: "case", field: "maxGpuLengthWithFrontFanMm" }
  ],
  evaluate: (build) => {
    const { gpu, case: pcCase } = build;
    if (!gpu || !pcCase) return null;
    const { maxGpuLengthMm: hard, maxGpuLengthWithFrontFanMm: soft } = pcCase.specs;
    if (gpu.specs.lengthMm > hard) return null;
    if (gpu.specs.lengthMm <= soft) return null;
    return {
      title: "This graphics card fits, but not with front fans installed",
      detail: `The ${gpu.name} is ${gpu.specs.lengthMm}mm. The ${pcCase.name} fits ${hard}mm with the front empty, but only ${soft}mm once front fans or a radiator are fitted.`,
      parts: [gpu.partId, pcCase.partId],
      fixes: [
        {
          kind: "swap",
          category: "gpu",
          description: `Choose a card shorter than ${soft}mm to keep front cooling`,
          constraints: { lengthMm: { lte: soft } }
        }
      ]
    };
  }
};
var CLEARANCE_GPU_SLOTS = {
  id: "CLEARANCE_GPU_SLOTS",
  severity: "BLOCKER",
  requires: ["gpu", "case"],
  reads: [
    { category: "gpu", field: "slotWidth" },
    { category: "case", field: "maxGpuThicknessSlots" }
  ],
  evaluate: (build) => {
    const { gpu, case: pcCase } = build;
    if (!gpu || !pcCase) return null;
    const limit = pcCase.specs.maxGpuThicknessSlots;
    if (gpu.specs.slotWidth <= limit) return null;
    return {
      title: "This graphics card is too thick for this case",
      detail: `The ${gpu.name} takes up ${gpu.specs.slotWidth} slots, but the ${pcCase.name} allows ${limit}.`,
      parts: [gpu.partId, pcCase.partId],
      fixes: [
        {
          kind: "swap",
          category: "gpu",
          description: `Choose a card of ${limit} slots or fewer`,
          constraints: { slotWidth: { lte: limit } }
        }
      ]
    };
  }
};
var CLEARANCE_COOLER_HEIGHT = {
  id: "CLEARANCE_COOLER_HEIGHT",
  severity: "BLOCKER",
  requires: ["cooler", "case"],
  reads: [
    { category: "cooler", field: "type" },
    { category: "cooler", field: "heightMm" },
    { category: "case", field: "maxCoolerHeightMm" }
  ],
  evaluate: (build) => {
    const { cooler, case: pcCase } = build;
    if (!cooler || !pcCase) return null;
    if (cooler.specs.type !== "air") return null;
    const limit = pcCase.specs.maxCoolerHeightMm;
    if (cooler.specs.heightMm <= limit) return null;
    return {
      title: "This cooler is too tall for this case",
      detail: `The ${cooler.name} is ${cooler.specs.heightMm}mm tall, but the ${pcCase.name} fits ${limit}mm \u2014 ${cooler.specs.heightMm - limit}mm too tall. The side panel won't close.`,
      parts: [cooler.partId, pcCase.partId],
      fixes: [
        {
          kind: "swap",
          category: "cooler",
          description: `Choose a cooler under ${limit}mm tall`,
          constraints: { heightMm: { lte: limit } }
        },
        {
          kind: "swap",
          category: "case",
          description: `Choose a case fitting ${cooler.specs.heightMm}mm coolers`,
          constraints: { maxCoolerHeightMm: { gte: cooler.specs.heightMm } }
        }
      ]
    };
  }
};
var RADIATOR_MOUNT_SUPPORT = {
  id: "RADIATOR_MOUNT_SUPPORT",
  severity: "BLOCKER",
  requires: ["cooler", "case"],
  reads: [
    { category: "cooler", field: "type" },
    { category: "cooler", field: "radiatorSizeMm" },
    { category: "case", field: "radiatorSupport" }
  ],
  evaluate: (build) => {
    const { cooler, case: pcCase } = build;
    if (!cooler || !pcCase) return null;
    if (cooler.specs.type !== "aio") return null;
    const size = cooler.specs.radiatorSizeMm;
    if (mountsFor(pcCase, size).length > 0) return null;
    const available = supportedSizes(pcCase);
    return {
      title: "This cooler's radiator won't mount in this case",
      detail: `The ${cooler.name} has a ${size}mm radiator, but the ${pcCase.name} only takes ${available.join("mm, ")}mm radiators.`,
      parts: [cooler.partId, pcCase.partId],
      fixes: [
        {
          kind: "swap",
          category: "cooler",
          description: `Choose a cooler with a ${available.join("mm or ")}mm radiator`,
          constraints: { radiatorSizeMm: { oneOf: available.map(String) } }
        }
      ]
    };
  }
};
var RADIATOR_THICKNESS = {
  id: "RADIATOR_THICKNESS",
  severity: "BLOCKER",
  requires: ["cooler", "case"],
  supersededBy: ["RADIATOR_MOUNT_SUPPORT"],
  reads: [
    { category: "cooler", field: "type" },
    { category: "cooler", field: "radiatorSizeMm" },
    { category: "cooler", field: "radiatorThicknessMm" },
    { category: "cooler", field: "fanThicknessMm" },
    { category: "case", field: "radiatorSupport" }
  ],
  evaluate: (build) => {
    const { cooler, case: pcCase } = build;
    if (!cooler || !pcCase) return null;
    if (cooler.specs.type !== "aio") return null;
    const mounts = mountsFor(pcCase, cooler.specs.radiatorSizeMm);
    if (mounts.length === 0) return null;
    const stack = cooler.specs.radiatorThicknessMm + cooler.specs.fanThicknessMm;
    const best = Math.max(...mounts.map((mount) => mount.maxThicknessMm));
    if (stack <= best) return null;
    return {
      title: "This radiator is too thick to fit with its fans",
      detail: `The ${cooler.name}'s radiator is ${cooler.specs.radiatorThicknessMm}mm plus ${cooler.specs.fanThicknessMm}mm of fans, ${stack}mm total. The deepest mount in the ${pcCase.name} allows ${best}mm \u2014 ${stack - best}mm too thick.`,
      parts: [cooler.partId, pcCase.partId],
      fixes: [
        {
          kind: "swap",
          category: "cooler",
          description: `Choose a cooler whose radiator and fans total under ${best}mm`,
          constraints: { radiatorThicknessMm: { lte: best - cooler.specs.fanThicknessMm } }
        }
      ]
    };
  }
};
var CLEARANCE_PSU_LENGTH = {
  id: "CLEARANCE_PSU_LENGTH",
  severity: "BLOCKER",
  requires: ["psu", "case"],
  reads: [
    { category: "psu", field: "lengthMm" },
    { category: "case", field: "maxPsuLengthMm" }
  ],
  evaluate: (build) => {
    const { psu, case: pcCase } = build;
    if (!psu || !pcCase) return null;
    const limit = pcCase.specs.maxPsuLengthMm;
    if (psu.specs.lengthMm <= limit) return null;
    return {
      title: "This power supply is too long for this case",
      detail: `The ${psu.name} is ${psu.specs.lengthMm}mm long, but the ${pcCase.name} allows ${limit}mm \u2014 ${psu.specs.lengthMm - limit}mm too long.`,
      parts: [psu.partId, pcCase.partId],
      fixes: [
        {
          kind: "swap",
          category: "psu",
          description: `Choose a supply under ${limit}mm long`,
          constraints: { lengthMm: { lte: limit } }
        }
      ]
    };
  }
};
var PSU_FORM_FACTOR = {
  id: "PSU_FORM_FACTOR",
  severity: "BLOCKER",
  requires: ["psu", "case"],
  reads: [
    { category: "psu", field: "formFactor" },
    { category: "case", field: "psuFormFactorSupport" }
  ],
  evaluate: (build) => {
    const { psu, case: pcCase } = build;
    if (!psu || !pcCase) return null;
    const supported = pcCase.specs.psuFormFactorSupport;
    if (supported.includes(psu.specs.formFactor)) return null;
    const isSmallForm = psu.specs.formFactor === "SFX" || psu.specs.formFactor === "SFX-L";
    if (supported.includes("ATX") && isSmallForm) return null;
    return {
      title: "This power supply is the wrong shape for this case",
      detail: `The ${psu.name} is ${psu.specs.formFactor}, but the ${pcCase.name} takes ${supported.join(" or ")} supplies.`,
      parts: [psu.partId, pcCase.partId],
      fixes: [
        {
          kind: "swap",
          category: "psu",
          description: `Choose a ${supported.join(" or ")} supply`,
          constraints: { formFactor: { oneOf: [...supported] } }
        }
      ]
    };
  }
};
var MEM_MODULE_HEIGHT = {
  id: "MEM_MODULE_HEIGHT",
  severity: "WARNING",
  requires: ["memory", "cooler"],
  reads: [
    { category: "memory", field: "heightMm" },
    { category: "cooler", field: "ramClearanceHeightLimitMm" }
  ],
  evaluate: (build) => {
    const cooler = build.cooler;
    if (!cooler) return null;
    const limit = cooler.specs.ramClearanceHeightLimitMm;
    if (limit === null) return null;
    const [first, ...rest] = build.memory;
    if (!first) return null;
    const tallest = rest.reduce(
      (max, kit) => kit.specs.heightMm > max.specs.heightMm ? kit : max,
      first
    );
    if (tallest.specs.heightMm <= limit) return null;
    return {
      title: "Your memory is too tall to fit under the cooler",
      detail: `The ${tallest.name} is ${tallest.specs.heightMm}mm tall, but the ${cooler.name} only clears ${limit}mm over the memory slots \u2014 ${tallest.specs.heightMm - limit}mm too tall.`,
      parts: [tallest.partId, cooler.partId],
      fixes: [
        {
          kind: "swap",
          category: "memory",
          description: `Choose memory under ${limit}mm tall`,
          constraints: { heightMm: { lte: limit } }
        },
        {
          kind: "swap",
          category: "cooler",
          description: "Choose a cooler that clears the memory slots"
        }
      ]
    };
  }
};
var CLEARANCE_RULES = [
  FORM_FACTOR_MB_CASE,
  MB_DIMENSIONS_CASE,
  CLEARANCE_GPU_LENGTH,
  GPU_LENGTH_WITH_FANS,
  CLEARANCE_GPU_SLOTS,
  CLEARANCE_COOLER_HEIGHT,
  RADIATOR_MOUNT_SUPPORT,
  RADIATOR_THICKNESS,
  CLEARANCE_PSU_LENGTH,
  PSU_FORM_FACTOR,
  MEM_MODULE_HEIGHT
];

// packages/engine/src/rules/electrical.ts
function versionAtLeast(actual, required) {
  const a = actual.split(".").map(Number);
  const r = required.split(".").map(Number);
  for (let i = 0; i < Math.max(a.length, r.length); i += 1) {
    const x = a[i] ?? 0;
    const y = r[i] ?? 0;
    if (x !== y) return x > y;
  }
  return true;
}
var CABLE_BEND_CLEARANCE_MM = 35;
var CPU_BOARD_FIRMWARE_SUPPORT = {
  id: "CPU_BOARD_FIRMWARE_SUPPORT",
  severity: "BLOCKER",
  requires: ["cpu", "motherboard"],
  reads: [
    { category: "motherboard", field: "cpuSupport" },
    { category: "motherboard", field: "shippedBiosVersion" },
    { category: "motherboard", field: "biosFlashback" }
  ],
  evaluate: (build) => {
    const { cpu, motherboard: mb } = build;
    if (!cpu || !mb) return null;
    const entry = mb.specs.cpuSupport.find((e) => e.cpuMpn === cpu.mpn);
    if (entry === void 0) {
      return {
        title: "This motherboard doesn't support this processor",
        detail: `The ${cpu.name} is not on the ${mb.name}'s supported processor list. Even with a matching socket, the board will not start with it.`,
        parts: [cpu.partId, mb.partId],
        fixes: [
          {
            kind: "swap",
            category: "motherboard",
            description: "Choose a board that supports this processor"
          },
          {
            kind: "swap",
            category: "cpu",
            description: "Choose a processor this board supports"
          }
        ]
      };
    }
    const shipped = mb.specs.shippedBiosVersion;
    if (shipped !== null && versionAtLeast(shipped, entry.minBiosVersion)) return null;
    const unknown = shipped === null;
    if (mb.specs.biosFlashback) {
      const which2 = unknown ? "We don't know which version this board ships with." : `This board ships with ${shipped}.`;
      return {
        title: unknown ? "This board may need a BIOS update before it starts" : "This board needs a BIOS update before it starts",
        detail: `The ${cpu.name} needs BIOS ${entry.minBiosVersion} or newer. ${which2} It has BIOS Flashback, so you can update it from a USB stick without installing a processor first. Do this before assembling.`,
        parts: [cpu.partId, mb.partId],
        fixes: []
      };
    }
    const which = unknown ? "and we cannot confirm what this board ships with." : `but this board ships with ${shipped}.`;
    return {
      title: "This combination will not start out of the box",
      detail: `The ${cpu.name} needs BIOS ${entry.minBiosVersion} or newer, ${which} The ${mb.name} has no BIOS Flashback, so updating requires an older processor you probably don't have.`,
      parts: [cpu.partId, mb.partId],
      fixes: [
        {
          kind: "swap",
          category: "motherboard",
          description: "Choose a board with BIOS Flashback",
          constraints: { biosFlashback: { oneOf: ["true"] } }
        }
      ]
    };
  }
};
var MEMORY_MODULE_CLASS = {
  id: "MEMORY_MODULE_CLASS",
  severity: "BLOCKER",
  requires: ["memory", "cpu"],
  reads: [
    { category: "memory", field: "moduleClass" },
    { category: "cpu", field: "supportedModuleClasses" }
  ],
  evaluate: (build) => {
    const cpu = build.cpu;
    if (!cpu) return null;
    const supported = cpu.specs.supportedModuleClasses;
    const kit = build.memory.find((k) => !supported.includes(k.specs.moduleClass));
    if (kit === void 0) return null;
    return {
      title: "This type of memory won't work with this processor",
      detail: `The ${kit.name} is ${kit.specs.moduleClass} memory. The ${cpu.name} takes ${supported.join(" or ")}. These are electrically different and the system will not start \u2014 this is not the same as DDR4 versus DDR5.`,
      parts: [kit.partId, cpu.partId],
      fixes: [
        {
          kind: "swap",
          category: "memory",
          description: `Choose ${supported.join(" or ")} memory`,
          constraints: { moduleClass: { oneOf: [...supported] } }
        }
      ]
    };
  }
};
var FRONT_IO_ELECTRICAL_MATCH = {
  id: "FRONT_IO_ELECTRICAL_MATCH",
  severity: "BLOCKER",
  requires: ["case", "motherboard"],
  reads: [
    { category: "case", field: "lightingConnector" },
    { category: "motherboard", field: "internalHeaders" }
  ],
  evaluate: (build) => {
    const { case: pcCase, motherboard: mb } = build;
    if (!pcCase || !mb) return null;
    const connector = pcCase.specs.lightingConnector;
    if (connector === null) return null;
    const headers = mb.specs.internalHeaders;
    if (connector !== "argb_5v" || headers.argb !== 0 || headers.rgb === 0) return null;
    return {
      title: "Connecting this case's lighting could destroy it",
      detail: `The ${pcCase.name} uses 5V addressable lighting, but the ${mb.name} only has 12V RGB headers. The connectors physically fit, and plugging one into the other applies 12V to 5V devices and permanently damages them. The lighting simply cannot be connected to this board.`,
      parts: [pcCase.partId, mb.partId],
      fixes: [
        {
          kind: "swap",
          category: "motherboard",
          description: "Choose a board with a 5V addressable (ARGB) header"
        }
      ]
    };
  }
};
var GPU_POWER_CABLE_CLEARANCE = {
  id: "GPU_POWER_CABLE_CLEARANCE",
  severity: "WARNING",
  requires: ["gpu", "case"],
  reads: [
    { category: "gpu", field: "powerConnectors" },
    { category: "case", field: "sidePanelClearanceMm" }
  ],
  evaluate: (build) => {
    const { gpu, case: pcCase } = build;
    if (!gpu || !pcCase) return null;
    if (!gpu.specs.powerConnectors.some((c) => c.type === "12v_2x6")) return null;
    const clearance = pcCase.specs.sidePanelClearanceMm;
    if (clearance === null || clearance >= CABLE_BEND_CLEARANCE_MM) return null;
    return {
      title: "The graphics card's power cable may not fit beside the side panel",
      detail: `The ${gpu.name} uses a 12V-2x6 connector on its top edge. The cable needs about ${CABLE_BEND_CLEARANCE_MM}mm to bend safely, but the ${pcCase.name} leaves ${clearance}mm. Forcing the bend stresses a connector with a known history of overheating, and the side panel may not close.`,
      parts: [gpu.partId, pcCase.partId],
      fixes: [
        {
          kind: "swap",
          category: "case",
          description: `Choose a case with at least ${CABLE_BEND_CLEARANCE_MM}mm of side clearance`,
          constraints: { sidePanelClearanceMm: { gte: CABLE_BEND_CLEARANCE_MM } }
        },
        {
          kind: "add",
          category: "gpu",
          description: "Use a 90-degree adapter cable rated for this connector"
        }
      ]
    };
  }
};
var COOLER_TDP_INSUFFICIENT = {
  id: "COOLER_TDP_INSUFFICIENT",
  severity: "WARNING",
  requires: ["cooler", "cpu"],
  reads: [
    { category: "cooler", field: "tdpRatingW" },
    { category: "cpu", field: "pptW" }
  ],
  evaluate: (build) => {
    const { cooler, cpu } = build;
    if (!cooler || !cpu) return null;
    if (cooler.specs.tdpRatingW >= cpu.specs.pptW) return null;
    return {
      title: "This cooler may not keep up with this processor",
      detail: `The ${cpu.name} can draw ${cpu.specs.pptW}W under sustained load, but the ${cooler.name} is rated for ${cooler.specs.tdpRatingW}W. The system will run, but the processor will slow itself down to stay cool, and the fans will be loud.`,
      parts: [cooler.partId, cpu.partId],
      fixes: [
        {
          kind: "swap",
          category: "cooler",
          description: `Choose a cooler rated for at least ${cpu.specs.pptW}W`,
          constraints: { tdpRatingW: { gte: cpu.specs.pptW } }
        }
      ]
    };
  }
};
var MEM_SPEED_UNSUPPORTED = {
  id: "MEM_SPEED_UNSUPPORTED",
  severity: "WARNING",
  requires: ["memory", "cpu"],
  reads: [
    { category: "memory", field: "speedMts" },
    { category: "memory", field: "profileType" },
    { category: "cpu", field: "maxMemorySpeedMts" }
  ],
  evaluate: (build) => {
    const cpu = build.cpu;
    if (!cpu) return null;
    const kit = build.memory.find((k) => k.specs.speedMts > cpu.specs.maxMemorySpeedMts);
    if (kit === void 0) return null;
    return {
      title: "This memory runs slower than advertised until you switch a setting on",
      detail: `The ${kit.name} is rated ${kit.specs.speedMts} MT/s, but the ${cpu.name} officially supports ${cpu.specs.maxMemorySpeedMts} MT/s. It will start at the slower speed until you enable ${kit.specs.profileType} in the BIOS \u2014 a single setting, but one nobody tells first-time builders about.`,
      parts: [kit.partId, cpu.partId],
      fixes: []
    };
  }
};
var MEM_4DIMM_HIGH_SPEED = {
  id: "MEM_4DIMM_HIGH_SPEED",
  severity: "WARNING",
  requires: ["memory"],
  reads: [
    { category: "memory", field: "moduleCount" },
    { category: "memory", field: "speedMts" },
    { category: "memory", field: "type" }
  ],
  evaluate: (build) => {
    const [first, ...rest] = build.memory;
    if (!first) return null;
    const modules = build.memory.reduce((n, k) => n + k.specs.moduleCount, 0);
    if (modules < 4) return null;
    const fastest = rest.reduce(
      (max, k) => k.specs.speedMts > max.specs.speedMts ? k : max,
      first
    );
    if (fastest.specs.type !== "DDR5" || fastest.specs.speedMts <= 5600) return null;
    return {
      title: "Four sticks of fast memory often won't run at their rated speed",
      detail: `You have ${modules} sticks rated ${fastest.specs.speedMts} MT/s. With all four slots filled, DDR5 commonly refuses to run above about 5600 MT/s regardless of the rating \u2014 an electrical limit, not a fault. Two larger sticks usually perform better than four smaller ones.`,
      parts: build.memory.map((k) => k.partId),
      fixes: [
        {
          kind: "swap",
          category: "memory",
          description: "Use a 2-stick kit of the same total capacity",
          constraints: { moduleCount: { lte: 2 } }
        }
      ]
    };
  }
};
var ELECTRICAL_RULES = [
  CPU_BOARD_FIRMWARE_SUPPORT,
  MEMORY_MODULE_CLASS,
  FRONT_IO_ELECTRICAL_MATCH,
  GPU_POWER_CABLE_CLEARANCE,
  COOLER_TDP_INSUFFICIENT,
  MEM_SPEED_UNSUPPORTED,
  MEM_4DIMM_HIGH_SPEED
];

// packages/engine/src/layout.ts
var LAYOUT_READS = [
  { category: "case", field: "radiatorSupport" },
  { category: "case", field: "maxGpuLengthMm" },
  { category: "case", field: "maxGpuLengthWithFrontFanMm" },
  { category: "case", field: "bays35" },
  { category: "case", field: "cagesBlockFrontRadiator" },
  { category: "gpu", field: "lengthMm" },
  { category: "cooler", field: "type" },
  { category: "cooler", field: "radiatorSizeMm" },
  { category: "cooler", field: "radiatorThicknessMm" },
  { category: "cooler", field: "fanThicknessMm" },
  { category: "storage", field: "formFactor" }
];
var MOUNT_PREFERENCE = ["top", "rear", "side", "bottom", "front"];
function solveLayout(build) {
  const pcCase = build.case;
  if (pcCase === void 0) {
    return {
      ok: true,
      assignment: {
        radiatorMount: null,
        frontFansUsable: true,
        gpuLengthLimitMm: Number.POSITIVE_INFINITY,
        drivesInCages: 0
      }
    };
  }
  const specs = pcCase.specs;
  const { large } = bayCounts(build);
  const gpuLength = build.gpu?.specs.lengthMm ?? 0;
  const cooler = build.cooler;
  if (cooler === void 0 || cooler.specs.type !== "aio") {
    return {
      ok: true,
      assignment: {
        radiatorMount: null,
        frontFansUsable: true,
        gpuLengthLimitMm: specs.maxGpuLengthMm,
        drivesInCages: large
      }
    };
  }
  const size = cooler.specs.radiatorSizeMm;
  const stack = cooler.specs.radiatorThicknessMm + cooler.specs.fanThicknessMm;
  const conflicts = [];
  const candidates = MOUNT_PREFERENCE.filter(
    (position) => specs.radiatorSupport.some(
      (mount) => mount.position === position && mount.sizes.includes(size) && stack <= mount.maxThicknessMm
    )
  );
  if (candidates.length === 0) {
    return {
      ok: false,
      conflicts: [
        {
          kind: "no_mount",
          detail: `No mount in the ${pcCase.name} takes a ${size}mm radiator ${stack}mm thick.`
        }
      ]
    };
  }
  for (const position of candidates) {
    const front = position === "front";
    const gpuLimit = front ? specs.maxGpuLengthWithFrontFanMm : specs.maxGpuLengthMm;
    if (gpuLength > gpuLimit) {
      conflicts.push({
        kind: "gpu_vs_radiator",
        detail: `With the radiator at the ${position}, the ${pcCase.name} fits a card up to ${gpuLimit}mm, but this one is ${gpuLength}mm.`
      });
      continue;
    }
    const cagesRemoved = front && specs.cagesBlockFrontRadiator;
    const cageCapacity = cagesRemoved ? 0 : specs.bays35;
    if (large > cageCapacity) {
      conflicts.push({
        kind: "drives_vs_radiator",
        detail: `Mounting the radiator at the ${position} means removing the drive cages, leaving room for ${cageCapacity} 3.5" drives \u2014 this build has ${large}.`
      });
      continue;
    }
    return {
      ok: true,
      assignment: {
        radiatorMount: position,
        frontFansUsable: !front,
        gpuLengthLimitMm: gpuLimit,
        drivesInCages: cagesRemoved ? 0 : large
      }
    };
  }
  return { ok: false, conflicts };
}

// packages/engine/src/rules/layout.ts
function distinct(refs) {
  const seen = /* @__PURE__ */ new Set();
  return refs.filter((ref) => {
    const key = `${ref.category}.${ref.field}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
var CASE_LAYOUT_FEASIBILITY = {
  id: "CASE_LAYOUT_FEASIBILITY",
  severity: "BLOCKER",
  requires: ["case"],
  phase: "on_complete",
  supersededBy: ["RADIATOR_MOUNT_SUPPORT", "CLEARANCE_GPU_LENGTH", "RADIATOR_THICKNESS"],
  reads: [...LAYOUT_READS],
  evaluate: (build) => {
    const pcCase = build.case;
    if (!pcCase) return null;
    const result = solveLayout(build);
    if (result.ok) return null;
    return {
      title: "These parts each fit, but not all at the same time",
      detail: `Individually every part is within the ${pcCase.name}'s limits, but there is no arrangement that accommodates them together. ${result.conflicts.map((c) => c.detail).join(" ")}`,
      parts: [
        pcCase.partId,
        ...build.gpu ? [build.gpu.partId] : [],
        ...build.cooler ? [build.cooler.partId] : []
      ],
      fixes: [
        { kind: "swap", category: "case", description: "Choose a larger case" },
        {
          kind: "swap",
          category: "cooler",
          description: "Choose a smaller radiator, or an air cooler"
        },
        { kind: "swap", category: "gpu", description: "Choose a shorter graphics card" }
      ]
    };
  }
};
var RADIATOR_VRM_CONFLICT = {
  id: "RADIATOR_VRM_CONFLICT",
  severity: "WARNING",
  requires: ["cooler", "case", "memory"],
  reads: distinct([...LAYOUT_READS, { category: "memory", field: "heightMm" }]),
  evaluate: (build) => {
    const cooler = build.cooler;
    if (!cooler) return null;
    const result = solveLayout(build);
    if (!result.ok || result.assignment.radiatorMount !== "top") return null;
    const [first, ...rest] = build.memory;
    if (!first) return null;
    const tallest = rest.reduce(
      (max, kit) => kit.specs.heightMm > max.specs.heightMm ? kit : max,
      first
    );
    if (tallest.specs.heightMm <= 44) return null;
    return {
      title: "A top-mounted radiator may not clear your memory",
      detail: `The ${tallest.name} is ${tallest.specs.heightMm}mm tall. Top-mounted radiators overhang the memory slots on many boards, and tall heat spreaders can foul them. Low-profile memory avoids the problem entirely.`,
      parts: [tallest.partId, cooler.partId],
      fixes: [
        {
          kind: "swap",
          category: "memory",
          description: "Choose memory under 44mm tall",
          constraints: { heightMm: { lte: 44 } }
        }
      ]
    };
  }
};
var LAYOUT_RULES = [CASE_LAYOUT_FEASIBILITY, RADIATOR_VRM_CONFLICT];

// packages/engine/src/rules/platform.ts
function totalModules2(build) {
  return build.memory.reduce((n, kit) => n + kit.specs.moduleCount, 0);
}
function totalMemoryGb(build) {
  return build.memory.reduce((n, kit) => n + kit.specs.moduleCount * kit.specs.moduleCapacityGb, 0);
}
var SOCKET_CPU_MB = {
  id: "SOCKET_CPU_MB",
  severity: "BLOCKER",
  requires: ["cpu", "motherboard"],
  reads: [
    { category: "cpu", field: "socket" },
    { category: "motherboard", field: "socket" }
  ],
  evaluate: (build) => {
    const { cpu, motherboard: mb } = build;
    if (!cpu || !mb) return null;
    if (cpu.specs.socket === mb.specs.socket) return null;
    return {
      title: "This processor doesn't fit this motherboard",
      detail: `The ${cpu.name} uses an ${cpu.specs.socket} socket, but the ${mb.name} has an ${mb.specs.socket} socket. Processors only fit their own socket.`,
      parts: [cpu.partId, mb.partId],
      fixes: [
        {
          kind: "swap",
          category: "motherboard",
          description: `Choose a motherboard with an ${cpu.specs.socket} socket`,
          constraints: { socket: { oneOf: [cpu.specs.socket] } }
        },
        {
          kind: "swap",
          category: "cpu",
          description: `Choose a processor with an ${mb.specs.socket} socket`,
          constraints: { socket: { oneOf: [mb.specs.socket] } }
        }
      ]
    };
  }
};
var COOLER_SOCKET_SUPPORT = {
  id: "COOLER_SOCKET_SUPPORT",
  severity: "BLOCKER",
  requires: ["cpu", "cooler"],
  reads: [
    { category: "cpu", field: "socket" },
    { category: "cooler", field: "socketSupport" }
  ],
  evaluate: (build) => {
    const { cpu, cooler } = build;
    if (!cpu || !cooler) return null;
    if (cooler.specs.socketSupport.includes(cpu.specs.socket)) return null;
    return {
      title: "This cooler doesn't fit your processor",
      detail: `The ${cooler.name} mounts on ${cooler.specs.socketSupport.join(", ")}, but your processor uses ${cpu.specs.socket}.`,
      parts: [cpu.partId, cooler.partId],
      fixes: [
        {
          kind: "swap",
          category: "cooler",
          description: `Choose a cooler that supports ${cpu.specs.socket}`,
          constraints: { socketSupport: { oneOf: [cpu.specs.socket] } }
        }
      ]
    };
  }
};
var MEM_TYPE_MATCH = {
  id: "MEM_TYPE_MATCH",
  severity: "BLOCKER",
  requires: ["memory", "motherboard", "cpu"],
  reads: [
    { category: "memory", field: "type" },
    { category: "motherboard", field: "memoryType" },
    { category: "cpu", field: "memoryTypes" }
  ],
  // A6: checks EVERY kit. Reading memory[0] ignored a second mismatched kit.
  evaluate: (build) => {
    const { cpu, motherboard: mb } = build;
    if (!cpu || !mb) return null;
    const kit = build.memory.find(
      (k) => k.specs.type !== mb.specs.memoryType || !cpu.specs.memoryTypes.includes(k.specs.type)
    );
    if (kit === void 0) return null;
    const boardOk = kit.specs.type === mb.specs.memoryType;
    const supported = boardOk ? cpu.specs.memoryTypes.join(" or ") : mb.specs.memoryType;
    return {
      title: "This memory won't work with the rest of your build",
      detail: `You've chosen ${kit.specs.type} memory, but ${boardOk ? "your processor" : "your motherboard"} needs ${supported}. Memory generations are not interchangeable.`,
      parts: [kit.partId, boardOk ? cpu.partId : mb.partId],
      fixes: [
        {
          kind: "swap",
          category: "memory",
          description: `Choose ${supported} memory`,
          constraints: {
            type: { oneOf: boardOk ? [...cpu.specs.memoryTypes] : [mb.specs.memoryType] }
          }
        }
      ]
    };
  }
};
var MEM_SLOT_COUNT = {
  id: "MEM_SLOT_COUNT",
  severity: "BLOCKER",
  requires: ["memory", "motherboard"],
  reads: [
    { category: "memory", field: "moduleCount" },
    { category: "motherboard", field: "memorySlots" }
  ],
  evaluate: (build) => {
    const mb = build.motherboard;
    if (!mb) return null;
    const modules = totalModules2(build);
    if (modules <= mb.specs.memorySlots) return null;
    return {
      title: "You have more memory sticks than slots",
      detail: `Your build has ${modules} memory sticks, but the ${mb.name} has ${mb.specs.memorySlots} slots \u2014 ${modules - mb.specs.memorySlots} won't fit.`,
      parts: [mb.partId, ...build.memory.map((m) => m.partId)],
      fixes: [
        {
          kind: "swap",
          category: "memory",
          description: `Choose a kit with ${mb.specs.memorySlots} sticks or fewer`,
          constraints: { moduleCount: { lte: mb.specs.memorySlots } }
        }
      ]
    };
  }
};
var MEM_CAPACITY_MAX = {
  id: "MEM_CAPACITY_MAX",
  severity: "BLOCKER",
  requires: ["memory", "motherboard", "cpu"],
  reads: [
    { category: "memory", field: "moduleCount" },
    { category: "memory", field: "moduleCapacityGb" },
    { category: "motherboard", field: "maxMemoryGb" },
    { category: "cpu", field: "maxMemoryGb" }
  ],
  evaluate: (build) => {
    const { cpu, motherboard: mb } = build;
    if (!cpu || !mb) return null;
    const total = totalMemoryGb(build);
    const limit = Math.min(mb.specs.maxMemoryGb, cpu.specs.maxMemoryGb);
    if (total <= limit) return null;
    const limiter = mb.specs.maxMemoryGb <= cpu.specs.maxMemoryGb ? mb : cpu;
    return {
      title: "That's more memory than your system can use",
      detail: `Your build has ${total}GB of memory, but the ${limiter.name} supports at most ${limit}GB. The extra ${total - limit}GB would not be usable.`,
      parts: [limiter.partId, ...build.memory.map((m) => m.partId)],
      fixes: [
        {
          kind: "swap",
          category: "memory",
          description: `Choose a kit totalling ${limit}GB or less`
        }
      ]
    };
  }
};
var GRAPHICS_PRESENT = {
  id: "GRAPHICS_PRESENT",
  severity: "BLOCKER",
  requires: ["cpu", "motherboard"],
  phase: "on_complete",
  reads: [
    { category: "cpu", field: "integratedGraphics" },
    { category: "motherboard", field: "displayOutputs" }
  ],
  evaluate: (build) => {
    if (build.gpu !== void 0) return null;
    const { cpu, motherboard: mb } = build;
    if (!cpu || !mb) return null;
    if (cpu.specs.integratedGraphics === null) {
      return {
        title: "This build has no way to display an image",
        detail: `The ${cpu.name} has no built-in graphics, so you need a separate graphics card to connect a monitor.`,
        parts: [cpu.partId],
        fixes: [
          { kind: "add", category: "gpu", description: "Add a graphics card" },
          {
            kind: "swap",
            category: "cpu",
            description: "Choose a processor with built-in graphics"
          }
        ]
      };
    }
    if (mb.specs.displayOutputs.length === 0) {
      return {
        title: "There is nowhere to plug a monitor in",
        detail: `The ${cpu.name} has built-in graphics, but the ${mb.name} has no video outputs on its back panel, so that built-in graphics cannot be used.`,
        parts: [cpu.partId, mb.partId],
        fixes: [
          { kind: "add", category: "gpu", description: "Add a graphics card" },
          {
            kind: "swap",
            category: "motherboard",
            description: "Choose a board with video outputs"
          }
        ]
      };
    }
    return null;
  }
};
var PLATFORM_RULES = [
  SOCKET_CPU_MB,
  COOLER_SOCKET_SUPPORT,
  MEM_TYPE_MATCH,
  MEM_SLOT_COUNT,
  MEM_CAPACITY_MAX,
  GRAPHICS_PRESENT
];

// packages/engine/src/rules/power.ts
function distinct2(refs) {
  const seen = /* @__PURE__ */ new Set();
  return refs.filter((ref) => {
    const key = `${ref.category}.${ref.field}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
function gpuNeeds(build, type) {
  const connectors = build.gpu?.specs.powerConnectors ?? [];
  return connectors.filter((c) => c.type === type).reduce((n, c) => n + c.count, 0);
}
function psuHas(build, type) {
  const connectors = build.psu?.specs.connectors ?? [];
  return connectors.filter((c) => c.type === type).reduce((n, c) => n + c.count, 0);
}
var PSU_WATTAGE_MIN = {
  id: "PSU_WATTAGE_MIN",
  severity: "BLOCKER",
  requires: ["psu"],
  reads: [{ category: "psu", field: "wattage" }, ...LOAD_ESTIMATE_READS],
  evaluate: (build) => {
    const psu = build.psu;
    if (!psu) return null;
    const { loadW, recommendedPsuW } = estimateLoad(build);
    if (psu.specs.wattage >= loadW) return null;
    return {
      title: "This power supply isn't powerful enough",
      detail: `Your build draws about ${loadW}W under load, but the ${psu.name} provides ${psu.specs.wattage}W. We recommend at least ${recommendedPsuW}W to leave headroom.`,
      parts: [psu.partId],
      fixes: [
        {
          kind: "swap",
          category: "psu",
          description: `Choose a supply of ${recommendedPsuW}W or more`,
          constraints: { wattage: { gte: recommendedPsuW } }
        }
      ]
    };
  }
};
var PSU_HEADROOM_LOW = {
  id: "PSU_HEADROOM_LOW",
  severity: "WARNING",
  requires: ["psu"],
  supersededBy: ["PSU_WATTAGE_MIN"],
  reads: [{ category: "psu", field: "wattage" }, ...LOAD_ESTIMATE_READS],
  evaluate: (build) => {
    const psu = build.psu;
    if (!psu) return null;
    const { loadW, recommendedPsuW } = estimateLoad(build);
    if (psu.specs.wattage >= loadW * 1.25) return null;
    const spare = psu.specs.wattage - loadW;
    return {
      title: "This power supply has very little spare capacity",
      detail: `Your build draws about ${loadW}W and the ${psu.name} provides ${psu.specs.wattage}W \u2014 only ${spare}W spare. Running a supply near its limit makes it louder, less efficient, and leaves no room to upgrade. We suggest ${recommendedPsuW}W.`,
      parts: [psu.partId],
      fixes: [
        {
          kind: "swap",
          category: "psu",
          description: `Choose a supply of ${recommendedPsuW}W or more`,
          constraints: { wattage: { gte: recommendedPsuW } }
        }
      ]
    };
  }
};
var PSU_OVERSIZED = {
  id: "PSU_OVERSIZED",
  // A13: excess rated capacity is money spent, not a hazard.
  severity: "OPTIMIZATION",
  requires: ["psu"],
  reads: [{ category: "psu", field: "wattage" }, ...LOAD_ESTIMATE_READS],
  evaluate: (build) => {
    const psu = build.psu;
    if (!psu) return null;
    const { loadW, recommendedPsuW } = estimateLoad(build);
    if (psu.specs.wattage <= loadW * 2.5) return null;
    return {
      title: "This power supply is much larger than you need",
      detail: `Your build draws about ${loadW}W, but the ${psu.name} provides ${psu.specs.wattage}W \u2014 more than double. A ${recommendedPsuW}W supply would do the same job for less money.`,
      parts: [psu.partId],
      fixes: [
        {
          kind: "swap",
          category: "psu",
          description: `Consider a ${recommendedPsuW}W supply instead`,
          constraints: { wattage: { gte: recommendedPsuW, lte: Math.round(loadW * 2) } }
        }
      ]
    };
  }
};
var PSU_EPS_CONNECTORS = {
  id: "PSU_EPS_CONNECTORS",
  severity: "BLOCKER",
  requires: ["psu", "motherboard"],
  reads: [
    { category: "psu", field: "connectors" },
    { category: "motherboard", field: "epsConnectorsRequired" }
  ],
  evaluate: (build) => {
    const { psu, motherboard: mb } = build;
    if (!psu || !mb) return null;
    const required = mb.specs.epsConnectorsRequired;
    const available = psuHas(build, "eps8");
    if (available >= required) return null;
    return {
      title: "This power supply can't power the motherboard",
      detail: `The ${mb.name} needs ${required} CPU power cable${required === 1 ? "" : "s"}, but the ${psu.name} has ${available}. Without enough, the system won't start.`,
      parts: [psu.partId, mb.partId],
      fixes: [
        {
          kind: "swap",
          category: "psu",
          description: `Choose a supply with at least ${required} CPU power cables`
        }
      ]
    };
  }
};
var PSU_PCIE_CONNECTORS = {
  id: "PSU_PCIE_CONNECTORS",
  severity: "BLOCKER",
  requires: ["psu", "gpu"],
  reads: [
    { category: "psu", field: "connectors" },
    { category: "gpu", field: "powerConnectors" }
  ],
  evaluate: (build) => {
    const { psu, gpu } = build;
    if (!psu || !gpu) return null;
    const required = gpuNeeds(build, "pcie8");
    const available = psuHas(build, "pcie8");
    if (required === 0 || available >= required) return null;
    return {
      title: "This power supply doesn't have enough graphics card cables",
      detail: `The ${gpu.name} needs ${required} 8-pin PCIe cables, but the ${psu.name} has ${available}. Wattage isn't the issue \u2014 it's the number of cables.`,
      parts: [psu.partId, gpu.partId],
      fixes: [
        {
          kind: "swap",
          category: "psu",
          description: `Choose a supply with at least ${required} 8-pin PCIe cables`
        }
      ]
    };
  }
};
var PSU_12VHPWR_NATIVE = {
  id: "PSU_12VHPWR_NATIVE",
  severity: "BLOCKER",
  requires: ["psu", "gpu"],
  reads: [
    { category: "psu", field: "connectors" },
    { category: "gpu", field: "powerConnectors" }
  ],
  evaluate: (build) => {
    const { psu, gpu } = build;
    if (!psu || !gpu) return null;
    const required = gpuNeeds(build, "12v_2x6");
    const available = psuHas(build, "12v_2x6");
    if (required === 0 || available >= required) return null;
    return {
      title: "This power supply doesn't have the right graphics card connector",
      detail: `The ${gpu.name} uses a 12V-2x6 connector, which the ${psu.name} doesn't provide. Adapters exist but add a failure point at a connector known for heat problems \u2014 a supply with a native cable is safer.`,
      parts: [psu.partId, gpu.partId],
      fixes: [
        {
          kind: "swap",
          category: "psu",
          description: "Choose an ATX 3.x supply with a native 12V-2x6 cable",
          constraints: { atxVersion: { oneOf: ["3.0", "3.1"] } }
        }
      ]
    };
  }
};
var PSU_SATA_CONNECTORS = {
  id: "PSU_SATA_CONNECTORS",
  severity: "BLOCKER",
  requires: ["psu", "storage"],
  reads: [
    { category: "psu", field: "connectors" },
    { category: "storage", field: "interface" }
  ],
  evaluate: (build) => {
    const psu = build.psu;
    if (!psu) return null;
    const required = sataDeviceCount(build);
    const available = psuHas(build, "sata");
    if (required <= available) return null;
    return {
      title: "This power supply doesn't have enough drive power cables",
      detail: `Your build has ${required} SATA drives, but the ${psu.name} has ${available} SATA power connectors.`,
      parts: [psu.partId, ...build.storage.map((d) => d.partId)],
      fixes: [
        {
          kind: "swap",
          category: "psu",
          description: `Choose a supply with at least ${required} SATA power connectors`
        }
      ]
    };
  }
};
var PSU_TRANSIENT_RISK = {
  id: "PSU_TRANSIENT_RISK",
  severity: "WARNING",
  requires: ["psu", "gpu"],
  reads: distinct2([
    { category: "psu", field: "wattage" },
    { category: "psu", field: "atxVersion" },
    { category: "gpu", field: "transientMultiplier" },
    { category: "gpu", field: "tbpW" },
    ...LOAD_ESTIMATE_READS
  ]),
  evaluate: (build) => {
    const { psu, gpu } = build;
    if (!psu || !gpu) return null;
    const spiky = gpu.specs.transientMultiplier >= 1.8;
    const modern = psu.specs.atxVersion.startsWith("3");
    if (!spiky || modern) return null;
    const { loadW } = estimateLoad(build);
    if (psu.specs.wattage >= loadW * 1.6) return null;
    const spike = Math.round(gpu.specs.tbpW * gpu.specs.transientMultiplier);
    return {
      title: "This graphics card may cause sudden shutdowns with this power supply",
      detail: `The ${gpu.name} briefly spikes to around ${spike}W. The ${psu.name} is an ATX ${psu.specs.atxVersion} design, which isn't built to absorb spikes like that, and at ${psu.specs.wattage}W there isn't enough margin to ride them out. This shows up as the PC shutting off mid-game.`,
      parts: [psu.partId, gpu.partId],
      fixes: [
        {
          kind: "swap",
          category: "psu",
          description: "Choose an ATX 3.x supply, which is designed for these spikes",
          constraints: { atxVersion: { oneOf: ["3.0", "3.1"] } }
        }
      ]
    };
  }
};
var POWER_RULES = [
  PSU_WATTAGE_MIN,
  PSU_HEADROOM_LOW,
  PSU_OVERSIZED,
  PSU_EPS_CONNECTORS,
  PSU_PCIE_CONNECTORS,
  PSU_12VHPWR_NATIVE,
  PSU_SATA_CONNECTORS,
  PSU_TRANSIENT_RISK
];

// packages/engine/src/rules/storage.ts
function protocolOf(drive) {
  return drive.specs.interface.startsWith("SATA") ? "sata" : "nvme";
}
function slotAccepts(slot, drive) {
  return slot.lengths.some((length) => length === drive.specs.formFactor) && slot.protocols.includes(protocolOf(drive));
}
var M2_FORM_FACTORS2 = /* @__PURE__ */ new Set(["2230", "2242", "2260", "2280", "22110"]);
function m2Drives(build) {
  return build.storage.filter((d) => M2_FORM_FACTORS2.has(d.specs.formFactor));
}
function slotsOf(build) {
  return build.motherboard?.specs.m2Slots ?? [];
}
function assignM2Drives(build) {
  const slots = slotsOf(build);
  const candidates = (drive) => slots.filter((slot) => slotAccepts(slot, drive)).length;
  const drives = [...m2Drives(build)].sort((a, b) => candidates(a) - candidates(b));
  const taken = /* @__PURE__ */ new Set();
  const placed = [];
  const unplaceable = [];
  for (const drive of drives) {
    const index = slots.findIndex((slot2, i) => !taken.has(i) && slotAccepts(slot2, drive));
    const slot = index === -1 ? void 0 : slots[index];
    if (slot === void 0) {
      unplaceable.push(drive);
    } else {
      taken.add(index);
      placed.push({ drive, slot });
    }
  }
  return { placed, unplaceable };
}
function occupiedSlots(build) {
  return assignM2Drives(build).placed.map((p) => p.slot);
}
function supportedLengths(build) {
  return [...new Set(slotsOf(build).flatMap((s) => s.lengths))];
}
var M2_FORM_FACTOR = {
  id: "M2_FORM_FACTOR",
  severity: "BLOCKER",
  requires: ["storage", "motherboard"],
  reads: [
    { category: "storage", field: "formFactor" },
    { category: "storage", field: "interface" },
    { category: "motherboard", field: "m2Slots" }
  ],
  evaluate: (build) => {
    const mb = build.motherboard;
    if (!mb) return null;
    const { unplaceable } = assignM2Drives(build);
    const [drive] = unplaceable;
    if (!drive) return null;
    const lengths = supportedLengths(build);
    const sizes = lengths.join(", ");
    const extra = unplaceable.length > 1 ? `, and ${unplaceable.length} drives can't be placed` : "";
    return {
      title: "This drive won't fit any slot on the motherboard",
      detail: `The ${drive.name} is ${drive.specs.formFactor} size and speaks ${protocolOf(drive) === "sata" ? "SATA" : "NVMe"}. The ${mb.name} has slots for ${sizes}${extra}.`,
      parts: [mb.partId, ...unplaceable.map((d) => d.partId)],
      fixes: [
        {
          kind: "swap",
          category: "storage",
          description: `Choose a drive in ${sizes} size`,
          constraints: { formFactor: { oneOf: lengths } }
        }
      ]
    };
  }
};
var M2_SLOT_COUNT = {
  id: "M2_SLOT_COUNT",
  severity: "BLOCKER",
  requires: ["storage", "motherboard"],
  reads: [
    { category: "storage", field: "formFactor" },
    { category: "motherboard", field: "m2Slots" }
  ],
  evaluate: (build) => {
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
          description: `Remove ${drives - slots} M.2 drive(s)`
        },
        {
          kind: "swap",
          category: "motherboard",
          description: `Choose a board with at least ${drives} M.2 slots`
        }
      ]
    };
  }
};
var SATA_PORT_COUNT = {
  id: "SATA_PORT_COUNT",
  severity: "BLOCKER",
  requires: ["storage", "motherboard"],
  reads: [
    { category: "storage", field: "interface" },
    { category: "motherboard", field: "sataPorts" }
  ],
  evaluate: (build) => {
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
          constraints: { sataPorts: { gte: drives } }
        }
      ]
    };
  }
};
var DRIVE_BAY_COUNT = {
  id: "DRIVE_BAY_COUNT",
  severity: "BLOCKER",
  requires: ["storage", "case"],
  reads: [
    { category: "storage", field: "formFactor" },
    { category: "case", field: "bays25" },
    { category: "case", field: "bays35" }
  ],
  evaluate: (build) => {
    const pcCase = build.case;
    if (!pcCase) return null;
    const { small, large } = bayCounts(build);
    const { bays25, bays35 } = pcCase.specs;
    const largeShort = Math.max(0, large - bays35);
    const spareLarge = Math.max(0, bays35 - large);
    const smallShort = Math.max(0, small - bays25 - spareLarge);
    if (largeShort === 0 && smallShort === 0) return null;
    const needed = [];
    if (largeShort > 0) needed.push(`${largeShort} more 3.5" bay${largeShort === 1 ? "" : "s"}`);
    if (smallShort > 0) needed.push(`${smallShort} more 2.5" bay${smallShort === 1 ? "" : "s"}`);
    return {
      title: "This case doesn't have enough drive bays",
      detail: `Your build needs ${needed.join(" and ")}. The ${pcCase.name} has ${bays35} 3.5" and ${bays25} 2.5" bays.`,
      parts: [pcCase.partId, ...build.storage.map((d) => d.partId)],
      fixes: [
        { kind: "swap", category: "case", description: "Choose a case with more drive bays" },
        {
          kind: "remove",
          category: "storage",
          description: "Remove a drive, or switch one to M.2"
        }
      ]
    };
  }
};
var M2_DISABLES_SATA = {
  id: "M2_DISABLES_SATA",
  severity: "WARNING",
  requires: ["storage", "motherboard"],
  reads: [
    { category: "storage", field: "formFactor" },
    { category: "storage", field: "interface" },
    { category: "motherboard", field: "m2Slots" }
  ],
  evaluate: (build) => {
    const mb = build.motherboard;
    if (!mb) return null;
    const disabled = [...new Set(occupiedSlots(build).flatMap((slot) => slot.sharedWith))];
    if (disabled.length === 0) return null;
    const readable = disabled.map((p) => p.replace(/^sata_/, "SATA ")).join(" and ");
    return {
      title: "Installing this M.2 drive switches off some SATA ports",
      detail: `On the ${mb.name}, the M.2 slot this drive uses shares its connection with ${readable}. Those ports stop working while the drive is installed. This is normal, but plan around it if you're using SATA drives.`,
      parts: [mb.partId, ...m2Drives(build).map((d) => d.partId)],
      fixes: []
    };
  }
};
var M2_REDUCES_GPU_LANES = {
  id: "M2_REDUCES_GPU_LANES",
  severity: "WARNING",
  requires: ["storage", "motherboard"],
  reads: [
    { category: "storage", field: "formFactor" },
    { category: "storage", field: "interface" },
    { category: "motherboard", field: "m2Slots" }
  ],
  evaluate: (build) => {
    const mb = build.motherboard;
    if (!mb) return null;
    const sharing = occupiedSlots(build).filter((s) => s.laneSource.includes("shared_x16"));
    if (sharing.length === 0) return null;
    return {
      title: "This M.2 drive halves the graphics card's connection speed",
      detail: `On the ${mb.name}, the M.2 slot this drive uses borrows lanes from the graphics card slot, dropping it from x16 to x8. Real-world impact is usually small \u2014 a few percent \u2014 but it's worth knowing.`,
      parts: [mb.partId],
      fixes: []
    };
  }
};
var M2_HEATSINK_CLEARANCE = {
  id: "M2_HEATSINK_CLEARANCE",
  severity: "WARNING",
  requires: ["storage", "motherboard"],
  reads: [
    { category: "storage", field: "formFactor" },
    { category: "storage", field: "heatsinkIncluded" },
    { category: "storage", field: "heatsinkHeightMm" }
  ],
  evaluate: (build) => {
    const [drive] = m2Drives(build).filter(
      (d) => d.specs.heatsinkIncluded && d.specs.heatsinkHeightMm > 15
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
          constraints: { heatsinkHeightMm: { lte: 15 } }
        }
      ]
    };
  }
};
var USB_C_HEADER_MISSING = {
  id: "USB_C_HEADER_MISSING",
  severity: "WARNING",
  requires: ["motherboard", "case"],
  reads: [
    { category: "motherboard", field: "internalHeaders" },
    { category: "case", field: "frontIo" }
  ],
  evaluate: (build) => {
    const { motherboard: mb, case: pcCase } = build;
    if (!mb || !pcCase) return null;
    if (pcCase.specs.frontIo.usbC === 0) return null;
    if (mb.specs.internalHeaders.usbCFront > 0) return null;
    return {
      title: "The case's front USB-C port won't work",
      detail: `The ${pcCase.name} has a front USB-C port, but the ${mb.name} has no USB-C header to connect it to. Everything else works \u2014 that one port stays dead.`,
      parts: [mb.partId, pcCase.partId],
      fixes: [
        {
          kind: "swap",
          category: "motherboard",
          description: "Choose a board with a front USB-C header",
          // Dotted path: the comparison was against a scalar inside the
          // internalHeaders json field, so that is what P7 must query on.
          constraints: { "internalHeaders.usbCFront": { gte: 1 } }
        }
      ]
    };
  }
};
var FAN_HEADER_SHORTAGE = {
  id: "FAN_HEADER_SHORTAGE",
  severity: "WARNING",
  requires: ["motherboard"],
  reads: [
    { category: "motherboard", field: "internalHeaders" },
    { category: "case", field: "includedFans" },
    { category: "cooler", field: "fanCount" }
  ],
  evaluate: (build) => {
    const mb = build.motherboard;
    if (!mb) return null;
    const fans = fanCount(build);
    const headers = mb.specs.internalHeaders.fan;
    if (fans <= headers) return null;
    return {
      title: "You have more fans than the motherboard can control",
      detail: `Your build has ${fans} fans but the ${mb.name} has ${headers} fan headers. A fan hub or splitter cable solves this for a few dollars.`,
      parts: [mb.partId],
      fixes: [{ kind: "add", category: "motherboard", description: "Add a fan hub or splitter" }]
    };
  }
};
var ARGB_HEADER_SHORTAGE = {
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
    { category: "cooler", field: "type" }
  ],
  evaluate: (build) => {
    const mb = build.motherboard;
    if (!mb) return null;
    const cooler = build.cooler;
    const devices = cooler && cooler.specs.type === "aio" && cooler.specs.fanCount > 0 ? 1 : 0;
    const headers = mb.specs.internalHeaders.argb;
    if (devices <= headers) return null;
    return {
      title: "You have more lighting devices than headers",
      detail: `Your build has ${devices} addressable lighting devices but the ${mb.name} has ${headers} ARGB headers. A splitter solves this.`,
      parts: [mb.partId],
      fixes: [{ kind: "add", category: "motherboard", description: "Add an ARGB splitter" }]
    };
  }
};
var STORAGE_RULES = [
  M2_FORM_FACTOR,
  M2_SLOT_COUNT,
  SATA_PORT_COUNT,
  DRIVE_BAY_COUNT,
  M2_DISABLES_SATA,
  M2_REDUCES_GPU_LANES,
  M2_HEATSINK_CLEARANCE,
  USB_C_HEADER_MISSING,
  FAN_HEADER_SHORTAGE,
  ARGB_HEADER_SHORTAGE
];

// packages/engine/src/rules/index.ts
var ALL_RULES = [
  ...PLATFORM_RULES,
  ...CLEARANCE_RULES,
  ...POWER_RULES,
  ...STORAGE_RULES,
  ...ELECTRICAL_RULES,
  ...LAYOUT_RULES,
  ...ADVISORY_RULES
];

// spike/blocker-fields.ts
var RANK = {
  BLOCKER: 3,
  WARNING: 2,
  INFO: 1,
  OPTIMIZATION: 0
};
var byKey = /* @__PURE__ */ new Map();
for (const rule of ALL_RULES) {
  for (const ref of rule.reads) {
    const key = `${ref.category}.${ref.field}`;
    let stat = byKey.get(key);
    if (!stat) {
      stat = {
        category: ref.category,
        field: ref.field,
        highest: "OPTIMIZATION",
        blockerRules: [],
        allRules: []
      };
      byKey.set(key, stat);
    }
    if (RANK[rule.severity] > RANK[stat.highest]) stat.highest = rule.severity;
    if (rule.severity === "BLOCKER" && !stat.blockerRules.includes(rule.id)) {
      stat.blockerRules.push(rule.id);
    }
    if (!stat.allRules.includes(rule.id)) stat.allRules.push(rule.id);
  }
}
var stats = [...byKey.values()].sort((a, b) => {
  if (a.category !== b.category) return a.category.localeCompare(b.category);
  return b.blockerRules.length - a.blockerRules.length || a.field.localeCompare(b.field);
});
var blocker = stats.filter((s) => s.highest === "BLOCKER");
var rows = [
  "category,field,highest_severity,blocker_rule_count,total_rule_count,blocker_rules",
  ...stats.map(
    (s) => [
      s.category,
      s.field,
      s.highest,
      String(s.blockerRules.length),
      String(s.allRules.length),
      `"${s.blockerRules.join(" ")}"`
    ].join(",")
  )
];
var bySeverity = /* @__PURE__ */ new Map();
for (const s of stats) bySeverity.set(s.highest, (bySeverity.get(s.highest) ?? 0) + 1);
var byCategory = /* @__PURE__ */ new Map();
for (const s of stats) {
  const c = byCategory.get(s.category) ?? { total: 0, blocker: 0 };
  c.total += 1;
  if (s.highest === "BLOCKER") c.blocker += 1;
  byCategory.set(s.category, c);
}
console.log(`rules: ${ALL_RULES.length}`);
console.log(`distinct fields read: ${stats.length}`);
console.log(`BLOCKER-relevant fields: ${blocker.length}`);
console.log("");
console.log("highest severity a field can produce:");
for (const sev of ["BLOCKER", "WARNING", "INFO", "OPTIMIZATION"]) {
  console.log(`  ${sev.padEnd(13)} ${bySeverity.get(sev) ?? 0}`);
}
console.log("");
console.log("per category (blocker-relevant / total fields read):");
for (const [cat, c] of [...byCategory].sort((a, b) => b[1].blocker - a[1].blocker)) {
  console.log(`  ${cat.padEnd(13)} ${String(c.blocker).padStart(2)} / ${c.total}`);
}
console.log("");
console.log("BLOCKER-relevant fields, per category \u2014 this is the Task 5 checklist:");
var current = "";
for (const s of blocker) {
  if (s.category !== current) {
    current = s.category;
    console.log(`
  ${current}`);
  }
  console.log(`    ${s.field.padEnd(28)} ${s.blockerRules.length} blocker rule(s)`);
}
await (await import("node:fs/promises")).writeFile("spike/blocker-fields.csv", `${rows.join("\n")}
`);
console.log("\nwrote spike/blocker-fields.csv");
