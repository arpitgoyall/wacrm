/**
 * Send-time values for template buttons, keyed by the button's index in
 * the template's `buttons` array — e.g. `{ 2: "k7Q2xD" }` fills the
 * `{{1}}` suffix of a dynamic URL button at position 2, or overrides a
 * COPY_CODE button's code.
 *
 * Accepts the JSON shapes an API caller (or an AI via MCP) is likely to
 * send — `{ "2": "abc" }` or `[null, null, "abc"]` — and drops anything
 * that isn't a non-empty string at a sane index. Returns undefined when
 * nothing usable is left so callers can omit the field entirely.
 */

/** Meta allows at most 10 buttons per template. */
const MAX_BUTTON_INDEX = 9;
/** Generous cap; Meta's own URL-suffix limit is far lower. */
const MAX_VALUE_LENGTH = 2000;

export function parseButtonParams(
  input: unknown
): Record<number, string> | undefined {
  if (!input || typeof input !== 'object') return undefined;

  const entries: [string, unknown][] = Array.isArray(input)
    ? input.map((v, i) => [String(i), v])
    : Object.entries(input as Record<string, unknown>);

  const out: Record<number, string> = {};
  for (const [key, raw] of entries) {
    if (!/^\d+$/.test(key)) continue;
    const index = Number(key);
    if (index > MAX_BUTTON_INDEX) continue;
    if (typeof raw !== 'string') continue;
    const value = raw.trim();
    if (!value || value.length > MAX_VALUE_LENGTH) continue;
    out[index] = value;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}
