import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, it, vi, afterEach } from 'vitest';
import { HongKongTerrain, decodeTerrain, terrainTile } from './HongKongTerrain';

const file = readFileSync(new URL('../../public/terrain/hk-v1.bin.gz', import.meta.url));
afterEach(() => vi.unstubAllGlobals());

it('samples the published terrain grid from the Peak to the harbour', () => {
  const sample = decodeTerrain(Uint8Array.from(gunzipSync(file)).buffer);
  expect(sample(114.1498, 22.271)).toBeGreaterThan(380);
  expect(sample(114.158, 22.285)).toBeCloseTo(5);
  expect(sample(114.17, 22.29)).toBe(0);
  expect(sample(0, 0)).toBe(0);
  expect(() => decodeTerrain(new ArrayBuffer(2))).toThrow();
  const x = Math.floor(((114.1498 + 180) * 4096) / 180),
    y = Math.floor(((90 - 22.271) * 4096) / 180);
  const tile = terrainTile(sample, x, y, 12),
    east = terrainTile(sample, x + 1, y, 12);
  expect(Math.max(...tile)).toBeGreaterThan(400);
  for (let r = 0; r < 65; r++) expect(tile[r * 65 + 64]).toBe(east[r * 65]);
});
it.each([true, false])(
  'loads terrain with HTTP gzip decoding %s and restores flat mode',
  async (decoded) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(Uint8Array.from(decoded ? gunzipSync(file) : file), {
            headers: decoded ? { 'Content-Encoding': 'gzip' } : {},
          }),
      ),
    );
    const changed = vi.fn();
    const terrain = new HongKongTerrain(changed);
    terrain.setEnabled(true);
    await vi.waitFor(() => expect(changed).toHaveBeenCalledOnce());
    expect(terrain.height(114.1498, 22.271)).toBeGreaterThan(380);
    terrain.setEnabled(false);
    expect(terrain.height(114.1498, 22.271)).toBe(0);
    expect(changed).toHaveBeenCalledTimes(2);
  },
);

it('cancels stale terrain when leaving Clean buildings and permits retry on failure', async () => {
  const request = vi.fn(async (_url: string, { signal }: { signal: AbortSignal }) => {
    if (signal.aborted) throw new Error('aborted');
    return new Response(null, { status: 503 });
  });
  vi.stubGlobal('fetch', request);
  const changed = vi.fn();
  const terrain = new HongKongTerrain(changed);
  terrain.setEnabled(true);
  terrain.setEnabled(false);
  expect(request.mock.calls[0][1].signal.aborted).toBe(true);
  terrain.setEnabled(true);
  await vi.waitFor(() => expect(changed).toHaveBeenCalledOnce());
  expect(terrain.failed).toBe(true);
  expect(terrain.active).toBe(false);
  terrain.setEnabled(true);
  await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(2));
});
