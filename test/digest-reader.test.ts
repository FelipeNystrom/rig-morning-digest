import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { readNight } from '../src/digest/read-night.js';

it('summarizes the sample night even after a truncated line', () => {
  const night = readNight('runs', '2026-10-28');
  expect(night?.badLines).toBe(1);
  expect(night?.rows.map(({ job }) => job)).toEqual([
    'digest/render', 'fixtures/refresh', 'lane/sync', 'notes/backup', 'rig/rotate-logs',
  ]);
  expect(night?.rows[0]).toMatchObject({ owner: null, runs: 1, failed: false });
  expect(night?.rows[1]).toMatchObject({
    owner: 'rook', runs: 4, retries: 3, lastStatus: 'ok', lastError: 'upstream 503',
    firstAt: '2026-10-29T01:30:00+01:00', lastAt: '2026-10-29T01:37:00+01:00',
    failed: false,
  });
  expect(night?.rows[3]).toMatchObject({ lastStatus: 'fail', failed: true });
  expect(night?.counts).toEqual({ ok: 10, retry: 4, fail: 1 });
});

it('uses chronological endpoints and preserves failures after recovery', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rig-reader-'));
  try {
    writeFileSync(join(dir, '2026-10-28.jsonl'), [
      { at: '2026-10-28T15:00:00+02:00', job: 'a', owner: null, status: 'ok' },
      { at: '2026-10-28T12:05:00Z', job: 'a', owner: 'old', status: 'fail', error: 'latest error' },
      { at: '2026-10-28T13:00:00+01:00', job: 'a', owner: 'old', status: 'retry', error: 'earlier error' },
      { at: 'not a time', job: 'a', owner: null, status: 'ok' },
    ].map((line) => JSON.stringify(line)).join('\n'));
    expect(readNight(dir, '2026-10-28')).toEqual({
      rows: [{ job: 'a', owner: null, runs: 3, retries: 1, lastStatus: 'ok',
        lastError: 'latest error', firstAt: '2026-10-28T13:00:00+01:00',
        lastAt: '2026-10-28T15:00:00+02:00', failed: true }],
      badLines: 1,
      counts: { ok: 1, retry: 1, fail: 1 },
    });
  } finally {
    rmSync(dir, { recursive: true });
  }
});
