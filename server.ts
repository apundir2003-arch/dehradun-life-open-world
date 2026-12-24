import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { UTTARAKHAND_REGIONS, getRegionById } from './src/osm/regions.ts';
import { fetchRegionFromOpenStreetMap } from './src/osm/fetcher.ts';
import { osmElementsToDataset, parseGeoJsonToDataset } from './src/osm/parser.ts';
import { parseOsmPbfBuffer } from './src/osm/pbfParser.ts';
import type { OsmRegionDataset, OsmRegionSummary } from './src/osm/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const CACHE_DIR = path.resolve(process.cwd(), 'data', 'osm-cache');

function ensureCacheDir() {
  if (!fs.existsSync(CACHE_DIR)) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
  }
}

function getCacheFilePath(regionId: string): string {
  const safeId = regionId.replace(/[^a-z0-9-_]/gi, '_');
  return path.join(CACHE_DIR, `${safeId}.json`);
}

function readCachedDataset(regionId: string): OsmRegionDataset | null {
  try {
    const file = getCacheFilePath(regionId);
    if (!fs.existsSync(file)) return null;
    const raw = fs.readFileSync(file, 'utf8');
    return JSON.parse(raw) as OsmRegionDataset;
  } catch {
    return null;
  }
}

function writeCachedDataset(dataset: OsmRegionDataset) {
  ensureCacheDir();
  const file = getCacheFilePath(dataset.regionId);
  fs.writeFileSync(file, JSON.stringify(dataset), 'utf8');
}

async function startServer() {
  ensureCacheDir();
  const app = express();

  app.use(express.json({ limit: '32mb' }));

  // 1. List all 6 Uttarakhand regions + local cache status
  app.get('/api/osm/regions', (_req, res) => {
    const summaries: OsmRegionSummary[] = UTTARAKHAND_REGIONS.map((meta) => {
      const cached = readCachedDataset(meta.id);
      if (!cached) {
        return { meta, cached: false };
      }
      return {
        meta,
        cached: true,
        importedAt: cached.importedAt,
        source: cached.source,
        counts: cached.counts,
      };
    });
    res.json({ regions: summaries });
  });

  // 1b. Return all cached region datasets in one payload for 3D open-world streaming
  app.get('/api/osm/all-cached', (_req, res) => {
    const datasets: OsmRegionDataset[] = [];
    for (const meta of UTTARAKHAND_REGIONS) {
      const cached = readCachedDataset(meta.id);
      if (cached) {
        datasets.push(cached);
      }
    }
    res.json({ datasets });
  });

  // 2. Load cached region dataset from disk
  app.get('/api/osm/region/:id', (req, res) => {
    const region = getRegionById(req.params.id);
    if (!region) {
      res.status(404).json({ error: `Unknown region: ${req.params.id}` });
      return;
    }
    const cached = readCachedDataset(region.id);
    if (!cached) {
      res.status(404).json({ error: `${region.name} is not cached locally yet.` });
      return;
    }
    res.json(cached);
  });

  // 3. Import fresh real OSM data for a region (with local cache fallback if API fails)
  app.post('/api/osm/import/:id', async (req, res) => {
    const region = getRegionById(req.params.id);
    if (!region) {
      res.status(404).json({ error: `Unknown region: ${req.params.id}` });
      return;
    }

    const forceRefresh = Boolean(req.query.refresh === '1' || req.body?.refresh);
    const existing = !forceRefresh ? readCachedDataset(region.id) : null;
    if (existing) {
      res.json({ ...existing, source: 'cache' });
      return;
    }

    try {
      const dataset = await fetchRegionFromOpenStreetMap(region);
      writeCachedDataset(dataset);
      res.json(dataset);
    } catch (err) {
      const fallback = readCachedDataset(region.id);
      const message = err instanceof Error ? err.message : 'OpenStreetMap import failed';
      if (fallback) {
        res.json({
          ...fallback,
          source: 'cache',
          warning: `Live API unavailable (${message}); loaded cached data.`,
        });
        return;
      }
      res.status(502).json({
        error: `Failed to import ${region.name} from OpenStreetMap: ${message}`,
      });
    }
  });

  // 4. Import uploaded GeoJSON or OSM PBF regional file
  app.post(
    '/api/osm/upload',
    express.raw({ type: ['application/octet-stream', 'application/x-protobuf'], limit: '48mb' }),
    (req, res) => {
      try {
        const regionIdParam = String(req.query.regionId || 'dehradun');
        const filename = String(req.query.filename || 'upload.geojson').toLowerCase();
        const region = getRegionById(regionIdParam);
        const targetId = region ? region.id : regionIdParam;
        const targetName = region ? region.name : `Custom (${regionIdParam})`;

        if (filename.endsWith('.pbf') || Buffer.isBuffer(req.body)) {
          const buf = Buffer.isBuffer(req.body)
            ? new Uint8Array(req.body)
            : new Uint8Array(Buffer.from(JSON.stringify(req.body)));
          const rawElements = parseOsmPbfBuffer(buf, region?.bbox);
          if (rawElements.length === 0) {
            res.status(400).json({
              error: 'No OSM nodes or ways matched the selected region inside this PBF file.',
            });
            return;
          }
          const dataset = osmElementsToDataset(rawElements, {
            regionId: targetId,
            regionName: targetName,
            source: 'osm-pbf-upload',
            bbox: region?.bbox,
            center: region?.center,
          });
          writeCachedDataset(dataset);
          res.json(dataset);
          return;
        }

        const dataset = parseGeoJsonToDataset(req.body, {
          regionId: targetId,
          regionName: targetName,
          bbox: region?.bbox,
          center: region?.center,
        });
        writeCachedDataset(dataset);
        res.json(dataset);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to parse uploaded file';
        res.status(400).json({ error: message });
      }
    }
  );

  // Vite dev middleware or static production serving
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Dehradun Life server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
