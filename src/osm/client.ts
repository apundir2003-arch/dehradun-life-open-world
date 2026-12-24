import { UTTARAKHAND_REGIONS } from './regions';
import { OsmRegionDataset, OsmRegionSummary } from './types';

const IDB_NAME = 'dehradun-osm-cache';
const IDB_STORE = 'regions';

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE, { keyPath: 'regionId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

async function saveDatasetToBrowserCache(dataset: OsmRegionDataset): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(dataset);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

async function readDatasetFromBrowserCache(
  regionId: string
): Promise<OsmRegionDataset | null> {
  const db = await openCacheDb();
  if (!db) return null;
  return new Promise((resolve) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).get(regionId);
    req.onsuccess = () => resolve((req.result as OsmRegionDataset) ?? null);
    req.onerror = () => resolve(null);
  });
}

export async function listOsmRegions(): Promise<OsmRegionSummary[]> {
  try {
    const res = await fetch('/api/osm/regions');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { regions: OsmRegionSummary[] };
    return data.regions;
  } catch {
    // Fallback summary using local browser cache if backend is unreachable
    const summaries: OsmRegionSummary[] = [];
    for (const meta of UTTARAKHAND_REGIONS) {
      const cached = await readDatasetFromBrowserCache(meta.id);
      summaries.push(
        cached
          ? {
              meta,
              cached: true,
              importedAt: cached.importedAt,
              source: cached.source,
              counts: cached.counts,
            }
          : { meta, cached: false }
      );
    }
    return summaries;
  }
}

export async function loadCachedOsmRegion(
  regionId: string
): Promise<OsmRegionDataset | null> {
  const browserCached = await readDatasetFromBrowserCache(regionId);
  try {
    const res = await fetch(`/api/osm/region/${encodeURIComponent(regionId)}`);
    if (res.ok) {
      const dataset = (await res.json()) as OsmRegionDataset;
      await saveDatasetToBrowserCache(dataset);
      return dataset;
    }
  } catch {
    // Fall back to IndexedDB browser cache
  }
  return browserCached;
}

export async function loadAllCachedOsmDatasets(): Promise<OsmRegionDataset[]> {
  try {
    const res = await fetch('/api/osm/all-cached');
    if (res.ok) {
      const json = (await res.json()) as { datasets?: OsmRegionDataset[] };
      if (Array.isArray(json.datasets) && json.datasets.length > 0) {
        for (const ds of json.datasets) {
          saveDatasetToBrowserCache(ds).catch(() => {});
        }
        return json.datasets;
      }
    }
  } catch {
    // Fall back to IndexedDB browser cache
  }

  const fallback: OsmRegionDataset[] = [];
  for (const meta of UTTARAKHAND_REGIONS) {
    const local = await readDatasetFromBrowserCache(meta.id);
    if (local) fallback.push(local);
  }
  return fallback;
}

export async function importOsmRegion(
  regionId: string,
  forceRefresh = false
): Promise<OsmRegionDataset> {
  try {
    const res = await fetch(
      `/api/osm/import/${encodeURIComponent(regionId)}${forceRefresh ? '?refresh=1' : ''}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh: forceRefresh }),
      }
    );
    const body = await res.json();
    if (!res.ok) {
      throw new Error(body?.error || `Import failed (HTTP ${res.status})`);
    }
    const dataset = body as OsmRegionDataset;
    await saveDatasetToBrowserCache(dataset);
    return dataset;
  } catch (err) {
    if (!forceRefresh) {
      const local = await readDatasetFromBrowserCache(regionId);
      if (local) return local;
    }
    throw err instanceof Error ? err : new Error('Failed to import OpenStreetMap data');
  }
}

export async function uploadOsmFile(
  file: File,
  regionId: string
): Promise<OsmRegionDataset> {
  const lower = file.name.toLowerCase();
  const isPbf = lower.endsWith('.pbf');

  const res = await fetch(
    `/api/osm/upload?regionId=${encodeURIComponent(regionId)}&filename=${encodeURIComponent(
      file.name
    )}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': isPbf ? 'application/octet-stream' : 'application/json',
      },
      body: isPbf ? await file.arrayBuffer() : await file.text(),
    }
  );

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Upload failed (HTTP ${res.status})`);
  }
  const dataset = data as OsmRegionDataset;
  await saveDatasetToBrowserCache(dataset);
  return dataset;
}
