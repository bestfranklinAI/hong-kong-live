import { CustomHeightmapTerrainProvider, EllipsoidTerrainProvider } from 'cesium';

const WIDTH = 4001;
const HEIGHT = 3001;
const SIDE = 65;

export function decodeTerrain(buffer: ArrayBuffer) {
  if (buffer.byteLength !== WIDTH * HEIGHT * 2) throw new Error('Invalid terrain grid');
  const data = new Int16Array(buffer);
  for (let row = 0; row < data.length; row += WIDTH)
    for (let i = row + 1; i < row + WIDTH; i++) data[i] += data[i - 1];

  // Local DTM metres approximate globe relief for display, never surveyed Z.
  return (lng: number, lat: number) => {
    const x = (lng - 113.8) * 6000;
    const y = (22.6 - lat) * 6000;
    if (x < 0 || y < 0 || x >= WIDTH - 1 || y >= HEIGHT - 1) return 0;
    const i = Math.floor(y) * WIDTH + Math.floor(x);
    const u = x % 1,
      v = y % 1;
    return (
      (1 - v) * ((1 - u) * data[i] + u * data[i + 1]) +
      v * ((1 - u) * data[i + WIDTH] + u * data[i + WIDTH + 1])
    );
  };
}

type Sample = ReturnType<typeof decodeTerrain>;

export function terrainTile(sample: Sample, x: number, y: number, level: number) {
  // Cesium's geographic tiling scheme starts with two 180-degree hemispheres.
  const span = 180 / 2 ** level;
  const west = x * span - 180,
    north = 90 - y * span;
  const tile = new Float32Array(SIDE * SIDE);
  if (west > 114.47 || west + span < 113.8 || north < 22.1 || north - span > 22.6) return tile;
  const step = span / (SIDE - 1);
  for (let row = 0; row < SIDE; row++)
    for (let col = 0; col < SIDE; col++)
      tile[row * SIDE + col] = sample(west + col * step, north - row * step);
  return tile;
}

export class HongKongTerrain {
  private flat = new EllipsoidTerrainProvider();
  private relief?: CustomHeightmapTerrainProvider;
  private pending?: AbortController;
  private sample?: Sample;
  failed = false;
  get loading() {
    return !!this.pending;
  }
  get active() {
    return !!this.sample;
  }
  height(lng: number, lat: number) {
    return this.sample?.(lng, lat) ?? 0;
  }

  constructor(
    private changed: (provider: CustomHeightmapTerrainProvider | EllipsoidTerrainProvider) => void,
  ) {}
  setEnabled(enabled: boolean) {
    if (!enabled) {
      this.dispose();
      this.failed = false;
      if (this.sample) {
        this.sample = undefined;
        this.relief = undefined;
        this.changed(this.flat);
      }
    } else if (!this.pending && !this.relief) {
      this.failed = false;
      this.pending = new AbortController();
      void this.load(this.pending.signal);
    }
  }
  private async load(signal: AbortSignal) {
    try {
      const response = await fetch('/terrain/hk-v1.bin.gz', { signal });
      if (!response.ok || !response.body) throw new Error('Terrain unavailable');
      // Vite serves .gz with Content-Encoding, while static hosts may serve raw gzip.
      const bytes =
        response.headers.get('Content-Encoding') === 'gzip'
          ? await response.arrayBuffer()
          : await new Response(
              response.body.pipeThrough(new DecompressionStream('gzip')),
            ).arrayBuffer();
      if (signal.aborted) return;
      const sample = decodeTerrain(bytes);
      this.relief = new CustomHeightmapTerrainProvider({
        width: SIDE,
        height: SIDE,
        callback: (x, y, level) => terrainTile(sample, x, y, level),
      });
      this.sample = sample;
    } catch {
      if (signal.aborted) return;
      this.failed = true;
    }
    this.pending = undefined;
    this.changed(this.relief ?? this.flat);
  }
  dispose() {
    this.pending?.abort();
    this.pending = undefined;
  }
}
