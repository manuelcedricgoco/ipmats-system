/**
 * A free-text search value made safe for a PostgREST `.or('col.ilike.%term%,…')` filter: the characters that
 * end or nest a filter (`,` `(` `)`), quote or escape it (`"` `\`) or act as wildcards (`%` `*`) become spaces,
 * runs of spaces collapse, and the term is capped at `max` characters. '' means "no search".
 */
export function searchTerm(value, max = 80) {
  if (value == null) return '';
  return String(value).replace(/[%,()*"\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim();
}
