import type { CategoryDef } from "../category";
import { pcCase } from "./case";
import { cooler } from "./cooler";
import { cpu } from "./cpu";
import { gpu } from "./gpu";
import { memory } from "./memory";
import { motherboard } from "./motherboard";
import { psu } from "./psu";
import { storage } from "./storage";

export { pcCase, cooler, cpu, gpu, memory, motherboard, psu, storage };
export type { PcCase } from "./case";
export type { Cooler } from "./cooler";
export type { Cpu } from "./cpu";
export type { Gpu } from "./gpu";
export type { Memory } from "./memory";
export type { Motherboard } from "./motherboard";
export type { Psu } from "./psu";
export type { Storage } from "./storage";
export { COOLER_TYPES } from "./cooler";
export * from "./shared";

/**
 * `satisfies`, not an annotation. `CategoryId` below is `keyof typeof CATEGORIES`,
 * so annotating this `Record<string, CategoryDef>` would widen that key type to
 * `string` — and every consumer keying off it (P2's `Build` slots and `FieldRef`,
 * `SPEC_TABLES`, P3's extraction map) would silently lose exhaustiveness checking
 * while still appearing to be typed. `satisfies` keeps the literal keys and still
 * checks that every value is a valid definition.
 */
export const CATEGORIES = {
  cpu,
  gpu,
  motherboard,
  memory,
  storage,
  psu,
  case: pcCase,
  cooler,
} satisfies Record<string, CategoryDef>;

export type CategoryId = keyof typeof CATEGORIES;
