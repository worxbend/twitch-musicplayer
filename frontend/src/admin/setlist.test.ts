/* Tests for the admin stream-start detection.
 *
 * Run with:  npm test          (node --test, no extra dependencies)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STREAM_GAP_MS, streamStart } from './setlist.ts';

const at = (iso: string) => ({ started_at: iso });
const msAfter = (iso: string, ms: number) => new Date(Date.parse(iso) + ms).toISOString();

test('an empty history has no stream start', () => {
  assert.equal(streamStart([]), null);
});

test('a single entry starts the stream', () => {
  assert.equal(streamStart([at('2026-01-01T20:00:00Z')]), '2026-01-01T20:00:00Z');
});

test('a gap longer than STREAM_GAP_MS splits two runs and the newest run wins', () => {
  const items = [
    at('2026-01-01T21:06:00Z'),
    at('2026-01-01T21:03:00Z'),
    at('2026-01-01T21:00:00Z'),
    at('2026-01-01T20:29:59Z'), // 30m01s before 21:00, so the previous stream
    at('2026-01-01T20:26:00Z'),
  ];
  assert.equal(streamStart(items), '2026-01-01T21:00:00Z');
});

test('a gap of exactly STREAM_GAP_MS stays in the same run', () => {
  const first = '2026-01-01T20:00:00Z';
  const items = [at(msAfter(first, STREAM_GAP_MS + 3 * 60_000)), at(msAfter(first, STREAM_GAP_MS)), at(first)];
  assert.equal(streamStart(items), first);
});
