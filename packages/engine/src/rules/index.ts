import type { Rule } from "../types";
import { ADVISORY_RULES } from "./advisory";
import { CLEARANCE_RULES } from "./clearance";
import { ELECTRICAL_RULES } from "./electrical";
import { LAYOUT_RULES } from "./layout";
import { PLATFORM_RULES } from "./platform";
import { POWER_RULES } from "./power";
import { STORAGE_RULES } from "./storage";

/**
 * Every compatibility rule. Extended by Tasks 6–11.
 *
 * Deliberately mutable: the runner reads it to resolve `supersededBy` against
 * rules outside a caller's subset, and the runner tests register temporary
 * rules here and restore it afterwards.
 */
export const ALL_RULES: Rule[] = [
  ...PLATFORM_RULES,
  ...CLEARANCE_RULES,
  ...POWER_RULES,
  ...STORAGE_RULES,
  ...ELECTRICAL_RULES,
  ...LAYOUT_RULES,
  ...ADVISORY_RULES,
];
