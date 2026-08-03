import type { Build, Rule } from "../types";

/**
 * Every predicate below opens by destructuring the slots it needs and
 * returning null if any is absent.
 *
 * The runner's `requires` gate already guarantees they are present, so the
 * guard is unreachable — but the plan's `build.cpu!` spelling is rejected by
 * `lint/style/noNonNullAssertion`, and a guard is the honest alternative: it
 * costs two lines, states the rule's precondition at the point of use, and
 * degrades to "no finding" rather than a thrown TypeError if a future caller
 * ever bypasses the gate.
 */

function totalModules(build: Build): number {
  return build.memory.reduce((n, kit) => n + kit.specs.moduleCount, 0);
}

function totalMemoryGb(build: Build): number {
  return build.memory.reduce((n, kit) => n + kit.specs.moduleCount * kit.specs.moduleCapacityGb, 0);
}

const SOCKET_CPU_MB: Rule = {
  id: "SOCKET_CPU_MB",
  severity: "BLOCKER",
  requires: ["cpu", "motherboard"],
  reads: [
    { category: "cpu", field: "socket" },
    { category: "motherboard", field: "socket" },
  ],
  evaluate: (build) => {
    const { cpu, motherboard: mb } = build;
    if (!cpu || !mb) return null;
    if (cpu.specs.socket === mb.specs.socket) return null;
    return {
      title: "This processor doesn't fit this motherboard",
      detail:
        `The ${cpu.name} uses an ${cpu.specs.socket} socket, but the ${mb.name} ` +
        `has an ${mb.specs.socket} socket. Processors only fit their own socket.`,
      parts: [cpu.partId, mb.partId],
      fixes: [
        {
          kind: "swap",
          category: "motherboard",
          description: `Choose a motherboard with an ${cpu.specs.socket} socket`,
          constraints: { socket: { oneOf: [cpu.specs.socket] } },
        },
        {
          kind: "swap",
          category: "cpu",
          description: `Choose a processor with an ${mb.specs.socket} socket`,
          constraints: { socket: { oneOf: [mb.specs.socket] } },
        },
      ],
    };
  },
};

const COOLER_SOCKET_SUPPORT: Rule = {
  id: "COOLER_SOCKET_SUPPORT",
  severity: "BLOCKER",
  requires: ["cpu", "cooler"],
  reads: [
    { category: "cpu", field: "socket" },
    { category: "cooler", field: "socketSupport" },
  ],
  evaluate: (build) => {
    const { cpu, cooler } = build;
    if (!cpu || !cooler) return null;
    if (cooler.specs.socketSupport.includes(cpu.specs.socket)) return null;
    return {
      title: "This cooler doesn't fit your processor",
      detail:
        `The ${cooler.name} mounts on ${cooler.specs.socketSupport.join(", ")}, ` +
        `but your processor uses ${cpu.specs.socket}.`,
      parts: [cpu.partId, cooler.partId],
      fixes: [
        {
          kind: "swap",
          category: "cooler",
          description: `Choose a cooler that supports ${cpu.specs.socket}`,
          constraints: { socketSupport: { oneOf: [cpu.specs.socket] } },
        },
      ],
    };
  },
};

const MEM_TYPE_MATCH: Rule = {
  id: "MEM_TYPE_MATCH",
  severity: "BLOCKER",
  requires: ["memory", "motherboard", "cpu"],
  reads: [
    { category: "memory", field: "type" },
    { category: "motherboard", field: "memoryType" },
    { category: "cpu", field: "memoryTypes" },
  ],
  // A6: checks EVERY kit. Reading memory[0] ignored a second mismatched kit.
  evaluate: (build) => {
    const { cpu, motherboard: mb } = build;
    if (!cpu || !mb) return null;
    const kit = build.memory.find(
      (k) => k.specs.type !== mb.specs.memoryType || !cpu.specs.memoryTypes.includes(k.specs.type),
    );
    if (kit === undefined) return null;
    const boardOk = kit.specs.type === mb.specs.memoryType;
    const supported = boardOk ? cpu.specs.memoryTypes.join(" or ") : mb.specs.memoryType;
    return {
      title: "This memory won't work with the rest of your build",
      detail:
        `You've chosen ${kit.specs.type} memory, but ${boardOk ? "your processor" : "your motherboard"} ` +
        `needs ${supported}. Memory generations are not interchangeable.`,
      parts: [kit.partId, boardOk ? cpu.partId : mb.partId],
      fixes: [
        {
          kind: "swap",
          category: "memory",
          description: `Choose ${supported} memory`,
          constraints: {
            type: { oneOf: boardOk ? [...cpu.specs.memoryTypes] : [mb.specs.memoryType] },
          },
        },
      ],
    };
  },
};

const MEM_SLOT_COUNT: Rule = {
  id: "MEM_SLOT_COUNT",
  severity: "BLOCKER",
  requires: ["memory", "motherboard"],
  reads: [
    { category: "memory", field: "moduleCount" },
    { category: "motherboard", field: "memorySlots" },
  ],
  evaluate: (build) => {
    const mb = build.motherboard;
    if (!mb) return null;
    const modules = totalModules(build);
    if (modules <= mb.specs.memorySlots) return null;
    return {
      title: "You have more memory sticks than slots",
      detail:
        `Your build has ${modules} memory sticks, but the ${mb.name} has ` +
        `${mb.specs.memorySlots} slots — ${modules - mb.specs.memorySlots} won't fit.`,
      parts: [mb.partId, ...build.memory.map((m) => m.partId)],
      fixes: [
        {
          kind: "swap",
          category: "memory",
          description: `Choose a kit with ${mb.specs.memorySlots} sticks or fewer`,
          constraints: { moduleCount: { lte: mb.specs.memorySlots } },
        },
      ],
    };
  },
};

const MEM_CAPACITY_MAX: Rule = {
  id: "MEM_CAPACITY_MAX",
  severity: "BLOCKER",
  requires: ["memory", "motherboard", "cpu"],
  reads: [
    { category: "memory", field: "moduleCount" },
    { category: "memory", field: "moduleCapacityGb" },
    { category: "motherboard", field: "maxMemoryGb" },
    { category: "cpu", field: "maxMemoryGb" },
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
      detail:
        `Your build has ${total}GB of memory, but the ${limiter.name} supports ` +
        `at most ${limit}GB. The extra ${total - limit}GB would not be usable.`,
      parts: [limiter.partId, ...build.memory.map((m) => m.partId)],
      fixes: [
        {
          kind: "swap",
          category: "memory",
          description: `Choose a kit totalling ${limit}GB or less`,
        },
      ],
    };
  },
};

// A7: this is a completeness check, not a compatibility check. It ran on a
// CPU-only build and shouted at a user who had selected one part. It also
// now verifies the board actually exposes a display output, which absorbs
// the IGPU_DISPLAY_PATH gap: an iGPU is useless if there is nowhere to plug
// a monitor in.
const GRAPHICS_PRESENT: Rule = {
  id: "GRAPHICS_PRESENT",
  severity: "BLOCKER",
  requires: ["cpu", "motherboard"],
  phase: "on_complete",
  reads: [
    { category: "cpu", field: "integratedGraphics" },
    { category: "motherboard", field: "displayOutputs" },
  ],
  evaluate: (build) => {
    if (build.gpu !== undefined) return null;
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
            description: "Choose a processor with built-in graphics",
          },
        ],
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
            description: "Choose a board with video outputs",
          },
        ],
      };
    }

    return null;
  },
};

export const PLATFORM_RULES: Rule[] = [
  SOCKET_CPU_MB,
  COOLER_SOCKET_SUPPORT,
  MEM_TYPE_MATCH,
  MEM_SLOT_COUNT,
  MEM_CAPACITY_MAX,
  GRAPHICS_PRESENT,
];

// MEM_CHANNEL_CONFIG deliberately absent (A5). Three DIMMs on a dual-channel
// CPU work — they run in asymmetric/flex mode. Blocking that build was a
// false blocker, which PRD section 6 principle 2 calls the worst failure this
// engine has. The performance note lives in Task 9 as MEM_ASYMMETRIC_POPULATION.
