/* Stream boundaries for the admin "Copy since stream start" setlist. A stream
 * is a run of song starts with no gap longer than STREAM_GAP_MS between them.
 */

/** A pause longer than this between two starts ends one stream and begins the next. */
export const STREAM_GAP_MS = 30 * 60_000;

/** The backend's history bound (player.MaxHistory): one request covers all of it. */
export const MAX_HISTORY = 1000;

/**
 * Returns the started_at of the first song in the newest stream, or null when
 * items is empty. items are newest first, as GET /v1/history returns them.
 * A gap of exactly STREAM_GAP_MS keeps the run together.
 */
export function streamStart(items: readonly { started_at: string }[]): string | null {
  if (!items.length) return null;
  let oldest = 0;
  while (oldest + 1 < items.length
    && Date.parse(items[oldest].started_at) - Date.parse(items[oldest + 1].started_at) <= STREAM_GAP_MS) {
    oldest++;
  }
  return items[oldest].started_at;
}
