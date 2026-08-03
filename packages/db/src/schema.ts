import {
  cooler,
  cpu,
  gpu,
  memory,
  motherboard,
  pcCase,
  psu,
  storage,
  toChildTables,
  toDrizzleTable,
} from "@anvil/schema";
import type { pgTable } from "drizzle-orm/pg-core";

type Table = ReturnType<typeof pgTable>;

/*
 * Every table is a top-level named export.
 *
 * drizzle-kit discovers tables by inspecting a module's exported values, and
 * it does not traverse into objects — exporting only the `SPEC_TABLES` record
 * below yields "0 tables, nothing to migrate". The record is built from these
 * consts rather than the other way round.
 */

// Category tables — one per part category's scalar spec fields.
export const cpus = toDrizzleTable(cpu);
export const gpus = toDrizzleTable(gpu);
export const motherboards = toDrizzleTable(motherboard);
export const memoryKits = toDrizzleTable(memory);
export const storageDrives = toDrizzleTable(storage);
export const powerSupplies = toDrizzleTable(psu);
export const cases = toDrizzleTable(pcCase);
export const coolers = toDrizzleTable(cooler);

const motherboardChildren = toChildTables(motherboard);
const gpuChildren = toChildTables(gpu);
const psuChildren = toChildTables(psu);
const caseChildren = toChildTables(pcCase);

function child(tables: Record<string, Table>, field: string): Table {
  const table = tables[field];
  if (table === undefined) throw new Error(`no child table generated for ${field}`);
  return table;
}

/*
 * Child tables. These hold the repeating structures the compatibility rules
 * query, each row carrying its own confidence — which a jsonb array cannot
 * represent, since one unverified M.2 slot among four must not taint the
 * other three.
 */
export const motherboardM2Slots = child(motherboardChildren, "m2Slots");
export const motherboardPcieSlots = child(motherboardChildren, "pcieSlots");
export const motherboardCpuSupport = child(motherboardChildren, "cpuSupport");
export const gpuPowerConnectors = child(gpuChildren, "powerConnectors");
export const psuConnectors = child(psuChildren, "connectors");
export const caseRadiatorMounts = child(caseChildren, "radiatorSupport");

/** Category tables keyed by category id. Consumed by P3 for seeding. */
export const SPEC_TABLES: Record<string, Table> = {
  cpu: cpus,
  gpu: gpus,
  motherboard: motherboards,
  memory: memoryKits,
  storage: storageDrives,
  psu: powerSupplies,
  case: cases,
  cooler: coolers,
};

/** Child tables keyed by their Postgres table name. */
export const CHILD_TABLES: Record<string, Table> = {
  motherboard_m2_slots: motherboardM2Slots,
  motherboard_pcie_slots: motherboardPcieSlots,
  motherboard_cpu_support: motherboardCpuSupport,
  gpu_power_connectors: gpuPowerConnectors,
  psu_connectors: psuConnectors,
  case_radiator_mounts: caseRadiatorMounts,
};
