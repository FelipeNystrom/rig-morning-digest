import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { Digest } from '../src/digest/types.js';

const night = '2026-10-28';
const at = (minute: string) => `${night}T03:${minute}:00+01:00`;
const config = { adapter: 'shim', installed: '2026-10-29T14:06:00+01:00', beatEverySeconds: 60 };

let runsDir: string;

beforeEach(() => {
  runsDir = mkdtempSync(join(tmpdir(), 'rig-digest-'));
});

afterEach(() => {
  rmSync(runsDir, { recursive: true });
});

function writeNight(body: string, date = night) {
  writeFileSync(join(runsDir, `${date}.jsonl`), body);
}

function requestDigest(date = night) {
  const app = createApp({ ...config, runsDir });
  return Promise.all([app.request(`/digest/${date}`), app.request(`/api/digest/${date}`)]);
}

function encodeLines(...lines: object[]) {
  return lines.map((line) => JSON.stringify(line)).join('\n');
}

function tableRows(html: string) {
  const table = html.match(/<table\b[^>]*>([\s\S]*?)<\/table>/)?.[1] ?? '';
  return Array.from(table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)).flatMap(([, cells]) => {
    const job = cells.match(/<th scope="row">\s*([^<]+?)\s*<\/th>/)?.[1];
    return job === undefined ? [] : [{ job, cells }];
  });
}

describe('digest routes', () => {
  it('serves the same jobs in sorted order and marks high retries and earlier failures', async () => {
    writeNight(encodeLines(
      { at: at('00'), job: 'zebra', owner: 'Jo', status: 'fail', error: 'timed out' },
      { at: at('01'), job: 'birch', owner: 'Lee', status: 'retry' },
      { at: at('02'), job: 'alder', owner: null, status: 'retry' },
      { at: at('03'), job: 'birch', owner: 'Lee', status: 'retry' },
      { at: at('04'), job: 'alder', owner: null, status: 'retry' },
      { at: at('05'), job: 'alder', owner: null, status: 'retry', error: 'still busy' },
      { at: at('06'), job: 'zebra', owner: 'Jo', status: 'ok' },
    ));

    const [page, api] = await requestDigest();
    expect(page.status).toBe(200);
    expect(api.status).toBe(200);
    const digest: Digest = await api.json();
    expect(digest).toEqual({
      rows: [
        { job: 'alder', owner: null, runs: 3, retries: 3, lastStatus: 'retry', lastError: 'still busy', firstAt: at('02'), lastAt: at('05'), failed: false },
        { job: 'birch', owner: 'Lee', runs: 2, retries: 2, lastStatus: 'retry', lastError: null, firstAt: at('01'), lastAt: at('03'), failed: false },
        { job: 'zebra', owner: 'Jo', runs: 2, retries: 0, lastStatus: 'ok', lastError: 'timed out', firstAt: at('00'), lastAt: at('06'), failed: true },
      ],
      badLines: 0,
      counts: { ok: 1, retry: 5, fail: 1 },
    } satisfies Digest);

    const html = await page.text();
    const rows = tableRows(html);
    expect(rows.map(({ job }) => job)).toEqual(digest.rows.map(({ job }) => job));
    const [alder, birch, zebra] = rows.map(({ cells }) => cells);
    expect(alder).toContain('—');
    expect(alder).toContain(at('02'));
    expect(alder).toContain(at('05'));
    expect(alder).toMatch(/<strong\b[^>]*>\s*3\s*\(high\)\s*<\/strong>/);
    expect(alder).not.toMatch(/<strong\b[^>]*>\s*yes\s*<\/strong>/i);
    expect(birch).not.toMatch(/\(high\)|<strong\b[^>]*>\s*yes\s*<\/strong>/i);
    expect(zebra).toMatch(/<strong\b[^>]*>\s*yes\s*<\/strong>/i);
    expect(zebra).toContain('timed out');
  });

  it('returns 404 for a valid night with no log', async () => {
    const [page, api] = await requestDigest();
    expect([page.status, api.status]).toEqual([404, 404]);
  });

  it.each(['2026-02-30', '2026-1-02', 'not-a-date'])('returns 404 for %s even with a corresponding log', async (date) => {
    writeNight('', date);
    const [page, api] = await requestDigest(date);
    expect([page.status, api.status]).toEqual([404, 404]);
  });

  it('serves an empty log as a successful empty digest', async () => {
    writeNight('');
    const [page, api] = await requestDigest();
    expect(page.status).toBe(200);
    expect(await page.text()).toMatch(/nothing ran/i);
    expect(api.status).toBe(200);
    expect(await api.json()).toEqual({ rows: [], badLines: 0, counts: { ok: 0, retry: 0, fail: 0 } } satisfies Digest);
  });

  it('reports bad lines without dropping valid jobs on either side', async () => {
    writeNight([
      encodeLines({ at: at('01'), job: 'zebra', owner: 'Jo', status: 'ok' }),
      '{',
      encodeLines({ at: at('02'), job: 'alder', owner: null, status: 'fail', error: 'timed out' }),
    ].join('\n'));

    const [page, api] = await requestDigest();
    expect(page.status).toBe(200);
    expect(api.status).toBe(200);
    const digest: Digest = await api.json();
    expect(digest.badLines).toBe(1);
    expect(digest.counts).toEqual({ ok: 1, retry: 0, fail: 1 });
    expect(digest.rows.map(({ job }) => job)).toEqual(['alder', 'zebra']);
    const html = await page.text();
    expect(html).toMatch(/\b1 bad line\b/i);
    expect(tableRows(html).map(({ job }) => job)).toEqual(['alder', 'zebra']);
  });
});
