"""Run from repo root with Python, numpy and pyproj. See README for source."""
import gzip
import hashlib
import io
import sys
import zipfile
from pathlib import Path

import numpy as np
from pyproj import Transformer

archive = Path(sys.argv[1]).read_bytes()
if hashlib.sha256(archive).hexdigest() != '785718f462ae6de3c9e1fed2bf9fe5affe1c1d739c0a969fd62cf3680b4b33ab':
    raise ValueError('Check the new ASC header, projection and extent before rebuilding')
with zipfile.ZipFile(io.BytesIO(archive)) as z:
    with z.open('Whole_HK_DTM_5m.asc') as f:
        for _ in range(6):
            f.readline()
        grid = np.fromstring(f.read().decode('ascii'), dtype=np.float32, sep=' ').reshape(9601, 12751)

# Cell centres run from E800000 to E863750 and N848000 to N800000.
project = Transformer.from_crs(4326, 2326, always_xy=True)
heights = np.zeros((3001, 4001), dtype='<i2')
for start in range(0, len(heights), 100):
    rows = heights[start:start+100]
    lon, lat = np.meshgrid(113.8 + np.arange(4001)/6000, 22.6 - (start+np.arange(len(rows)))/6000)
    east, north = project.transform(lon, lat)
    x = np.rint((east-800000)/5).astype(int)
    y = np.rint((848000-north)/5).astype(int)
    inside = (x > 0) & (x < 12750) & (y > 0) & (y < 9600)
    x, y = x[inside], y[inside]
    # Average the neighbourhood to reduce aliasing. Zero is the flat water fallback.
    total = sum(np.maximum(grid[y+j, x+i], 0) for i in (-1,0,1) for j in (-1,0,1))
    rows[inside] = np.rint(total / 9)

# Store horizontal differences as signed little-endian metres.
heights[:, 1:] -= heights[:, :-1]
Path('apps/web/public/terrain/hk-v1.bin.gz').write_bytes(gzip.compress(heights.tobytes(), mtime=0))
