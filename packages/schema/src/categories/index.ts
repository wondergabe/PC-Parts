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

export const CATEGORIES: Record<string, CategoryDef> = {
  cpu,
  gpu,
  motherboard,
  memory,
  storage,
  psu,
  case: pcCase,
  cooler,
};

export type CategoryId = keyof typeof CATEGORIES;
