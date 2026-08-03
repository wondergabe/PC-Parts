/**
 * Converts a camelCase TypeScript field name to its snake_case database
 * column name. This is the ONLY place this conversion may happen — a
 * hand-written column mapping anywhere else is a defect.
 *
 * Digits are handled by two distinct rules, because they mean two different
 * things in our field names:
 *
 *   - **Trailing digits are a qualifier** and get separated:
 *     `bays25` -> `bays_25` (2.5-inch drive bays).
 *   - **Embedded digits are part of the token** and stay attached:
 *     `m2Slots` -> `m2_slots` (M.2 is the name of the connector, not
 *     "m" followed by "2").
 *
 * Collapsing these into one rule produces `m_2slots`, which is wrong.
 */
export function toSnakeCase(name: string): string {
  return (
    name
      // Trailing digit qualifier: bays25 -> bays_25
      .replace(/([a-zA-Z])(\d+)$/, "$1_$2")
      // camelCase boundary. Digits count as word characters on the left so
      // that m2Slots splits at 2|S rather than at m|2.
      .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
      .toLowerCase()
  );
}
