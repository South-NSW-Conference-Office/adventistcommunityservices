/**
 * Joins the parts of a place ("Albury", "NSW") with ", ", skipping empty ones,
 * so a church with no town shows "NSW", not ", NSW".
 */
export function joinPlace(...parts: (string | null | undefined)[]): string {
  return parts
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(', ');
}
