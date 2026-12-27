import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

const config = { adapter: 'shim', installed: '2026-10-29T14:06:00+01:00', beatEverySeconds: 60, runsDir: 'runs' };

describe('status board', () => {
  it('shows the lane banner and links both fixture nights with their event counts', async () => {
    const marker = process.env.LANE_MARKER;
    process.env.LANE_MARKER = 'TEST-MARKER';
    try {
      const app = createApp(config);
      const res = await app.request('/');
      const html = await res.text();
      expect(res.status).toBe(200);
      expect(html).toContain('TEST-MARKER');

      const nights = Array.from(
        html.matchAll(/<li><a href="([^"]+)">([^<]+)<\/a> · ([^<]+)<\/li>/g),
        ([, href, night, counts]) => ({ href, night, counts }),
      );
      expect(nights).toEqual([
        { href: '/digest/2026-10-28', night: '2026-10-28', counts: '10 ok / 4 retry / 1 fail' },
        { href: '/digest/2026-10-27', night: '2026-10-27', counts: '7 ok / 0 retry / 0 fail' },
      ]);
      for (const { href } of nights) {
        expect((await app.request(href)).status).toBe(200);
      }
    } finally {
      if (marker === undefined) delete process.env.LANE_MARKER;
      else process.env.LANE_MARKER = marker;
    }
  });

  it('health answers with the lane id', async () => {
    const res = await createApp(config).request('/health');
    expect(await res.json()).toEqual({ ok: true, lane: 'lane-07' });
  });
});
