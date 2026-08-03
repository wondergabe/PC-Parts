import type { Rule } from "../types";

/**
 * Every compatibility rule. Populated by Tasks 5–11.
 *
 * Deliberately mutable: the runner reads it to resolve `supersededBy` against
 * rules outside a caller's subset, and the runner tests register temporary
 * rules here and restore it afterwards.
 */
export const ALL_RULES: Rule[] = [];
