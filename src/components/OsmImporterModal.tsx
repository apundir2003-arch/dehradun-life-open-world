import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Download,
  RefreshCw,
  Upload,
  CheckCircle2,
  AlertCircle,
  Loader2,
  MapPin,
} from 'lucide-react';
import {
  importOsmRegion,
  listOsmRegions,
  loadCachedOsmRegion,
  uploadOsmFile,
} from '../osm/client';
import { OSM_ATTRIBUTION } from '../osm/parser';
import { OsmRegionDataset, OsmRegionSummary } from '../osm/types';

interface OsmImporterModalProps {
  open: boolean;
  onClose: () => void;
}

export const OsmImporterModal: React.FC<OsmImporterModalProps> = ({ open, onClose }) => {
  const [regions, setRegions] = useState<OsmRegionSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string>('dehradun');
  const [activeDataset, setActiveDataset] = useState<OsmRegionDataset | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [importingAll, setImportingAll] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const refreshList = async () => {
    setLoadingList(true);
    try {
      const list = await listOsmRegions();
      setRegions(list);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load region list.');
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    refreshList();
    loadCachedOsmRegion(selectedId).then((ds) => {
      if (ds) setActiveDataset(ds);
    });
  }, [open]);

  // Draw 2D vector preview of imported real OSM GeoJSON layers
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#0e151f';
    ctx.fillRect(0, 0, w, h);

    if (!activeDataset) {
      ctx.fillStyle = '#8b99ab';
      ctx.font = '13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Select a region and click Import OSM Data to preview real map vectors', w / 2, h / 2);
      return;
    }

    const { bbox, layers } = activeDataset;
    const lonSpan = Math.max(0.0001, bbox.maxLon - bbox.minLon);
    const latSpan = Math.max(0.0001, bbox.maxLat - bbox.minLat);
    const pad = 16;

    const project = (lon: number, lat: number): [number, number] => {
      const x = pad + ((lon - bbox.minLon) / lonSpan) * (w - pad * 2);
      const y = h - pad - ((lat - bbox.minLat) / latSpan) * (h - pad * 2);
      return [x, y];
    };

    // 1. Rivers & Waterbodies
    ctx.strokeStyle = '#38bdf8';
    ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
    ctx.lineWidth = 2.4;
    for (const f of layers.rivers.features) {
      if (f.geometry.type === 'LineString') {
        const pts = f.geometry.coordinates as number[][];
        ctx.beginPath();
        pts.forEach(([lon, lat], idx) => {
          const [px, py] = project(lon, lat);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      } else if (f.geometry.type === 'Polygon') {
        const ring = (f.geometry.coordinates as number[][][])[0] || [];
        ctx.beginPath();
        ring.forEach(([lon, lat], idx) => {
          const [px, py] = project(lon, lat);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    // 2. Buildings
    ctx.fillStyle = 'rgba(217, 178, 118, 0.35)';
    ctx.strokeStyle = 'rgba(229, 184, 105, 0.55)';
    ctx.lineWidth = 0.8;
    for (const f of layers.buildings.features) {
      if (f.geometry.type !== 'Polygon') continue;
      const ring = (f.geometry.coordinates as number[][][])[0] || [];
      ctx.beginPath();
      ring.forEach(([lon, lat], idx) => {
        const [px, py] = project(lon, lat);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // 3. Roads
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.3;
    for (const f of layers.roads.features) {
      if (f.geometry.type !== 'LineString') continue;
      const pts = f.geometry.coordinates as number[][];
      ctx.beginPath();
      pts.forEach(([lon, lat], idx) => {
        const [px, py] = project(lon, lat);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    // 4. Bridges
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 3;
    for (const f of layers.bridges.features) {
      if (f.geometry.type === 'LineString') {
        const pts = f.geometry.coordinates as number[][];
        ctx.beginPath();
        pts.forEach(([lon, lat], idx) => {
          const [px, py] = project(lon, lat);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      }
    }

    // 5. Shops
    ctx.fillStyle = '#4ade80';
    for (const f of layers.shops.features) {
      if (f.geometry.type !== 'Point') continue;
      const [lon, lat] = f.geometry.coordinates as number[];
      const [px, py] = project(lon, lat);
      ctx.beginPath();
      ctx.arc(px, py, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // 6. POIs
    ctx.fillStyle = '#f43f5e';
    for (const f of layers.pois.features) {
      if (f.geometry.type !== 'Point') continue;
      const [lon, lat] = f.geometry.coordinates as number[];
      const [px, py] = project(lon, lat);
      ctx.beginPath();
      ctx.arc(px, py, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [activeDataset]);

  if (!open) return null;

  const handleSelectRegion = async (id: string) => {
    setSelectedId(id);
    setErrorMsg(null);
    setStatusMsg(null);
    const cached = await loadCachedOsmRegion(id);
    setActiveDataset(cached);
  };

  const handleImportOne = async (id: string, forceRefresh = false) => {
    setSelectedId(id);
    setImportingId(id);
    setErrorMsg(null);
    setStatusMsg(`Importing OpenStreetMap data for ${id}...`);
    try {
      const ds = await importOsmRegion(id, forceRefresh);
      setActiveDataset(ds);
      setStatusMsg(
        `Imported ${ds.regionName} (${ds.counts.totalFeatures.toLocaleString()} features via ${ds.source}).`
      );
      await refreshList();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `Failed to import ${id}.`);
      setStatusMsg(null);
    } finally {
      setImportingId(null);
    }
  };

  const handleImportAll = async () => {
    setImportingAll(true);
    setErrorMsg(null);
    try {
      for (const r of regions) {
        setSelectedId(r.meta.id);
        setImportingId(r.meta.id);
        setStatusMsg(`Importing ${r.meta.name} from OpenStreetMap...`);
        const ds = await importOsmRegion(r.meta.id, false);
        setActiveDataset(ds);
      }
      setStatusMsg('All 6 Uttarakhand OpenStreetMap regions imported and cached locally.');
      await refreshList();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Batch import encountered an error.');
    } finally {
      setImportingId(null);
      setImportingAll(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportingId(selectedId);
    setErrorMsg(null);
    setStatusMsg(`Parsing ${file.name} into ${selectedId}...`);
    try {
      const ds = await uploadOsmFile(file, selectedId);
      setActiveDataset(ds);
      setStatusMsg(
        `Imported ${file.name} (${ds.counts.totalFeatures.toLocaleString()} features) into ${ds.regionName}.`
      );
      await refreshList();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to parse uploaded file.');
      setStatusMsg(null);
    } finally {
      setImportingId(null);
      e.target.value = '';
    }
  };

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-[rgba(8,12,18,0.78)] p-4">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-[rgba(229,184,105,0.4)] bg-[#131a24] text-[#f8f2e3] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[rgba(255,255,255,0.1)] px-5 py-3.5">
          <div>
            <div className="text-[10px] font-bold tracking-[0.22em] text-[#e5b869] uppercase">
              Task 1 · Real Geographic Pipeline
            </div>
            <h2 className="font-serif text-lg font-bold tracking-wide">
              OpenStreetMap Data Importer (Uttarakhand)
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleImportAll}
              disabled={importingAll || importingId !== null}
              className="flex cursor-pointer items-center gap-1.5 rounded bg-[#9e3b2b] px-3 py-1.5 text-xs font-bold tracking-wider text-[#fffaf0] uppercase transition-colors hover:bg-[#b54533] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {importingAll ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Import All 6
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={importingId !== null}
              className="flex cursor-pointer items-center gap-1.5 rounded border border-[rgba(255,255,255,0.2)] bg-[#1d2735] px-3 py-1.5 text-xs font-semibold text-[#e8dfd1] transition-colors hover:border-[#e5b869]"
            >
              <Upload className="h-3.5 w-3.5" />
              Import .geojson / .osm.pbf
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".geojson,.json,.pbf,.osm.pbf"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close OpenStreetMap Importer"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded border border-[rgba(255,255,255,0.15)] bg-[#1d2735] text-[#e8dfd1] hover:bg-[#2a374a]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Status / Error Banner */}
        {(statusMsg || errorMsg) && (
          <div
            className={`flex items-center gap-2 border-b px-5 py-2 text-xs font-medium ${
              errorMsg
                ? 'border-red-500/30 bg-red-950/60 text-red-200'
                : 'border-amber-500/25 bg-[#192330] text-[#f2cf8d]'
            }`}
          >
            {errorMsg ? (
              <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
            ) : importingId ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#e5b869]" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            )}
            <span>{errorMsg || statusMsg}</span>
          </div>
        )}

        {/* Body */}
        <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-5 md:grid-cols-12">
          {/* Regions List */}
          <div className="flex flex-col gap-2 md:col-span-5">
            <div className="text-[11px] font-bold tracking-wider text-[#9aa7b8] uppercase">
              Target Regions {loadingList ? '(Loading...)' : ''}
            </div>

            {regions.map((r) => {
              const isSelected = r.meta.id === selectedId;
              const isBusy = importingId === r.meta.id;
              return (
                <div
                  key={r.meta.id}
                  onClick={() => handleSelectRegion(r.meta.id)}
                  className={`cursor-pointer rounded-lg border p-3 transition-colors ${
                    isSelected
                      ? 'border-[#e5b869] bg-[#1c2636]'
                      : 'border-[rgba(255,255,255,0.1)] bg-[#17202c] hover:border-[rgba(229,184,105,0.45)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 text-sm font-bold text-[#fffaf0]">
                        <MapPin className="h-3.5 w-3.5 text-[#e5b869]" />
                        {r.meta.name}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#9aa7b8]">
                        {r.meta.subtitle}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {r.cached ? (
                        <span className="rounded bg-emerald-900/60 px-2 py-0.5 text-[10px] font-bold text-emerald-300 uppercase">
                          Cached
                        </span>
                      ) : (
                        <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300 uppercase">
                          Pending
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleImportOne(r.meta.id, r.cached);
                        }}
                        disabled={importingId !== null}
                        title={r.cached ? 'Re-fetch fresh OSM data' : 'Import from OSM'}
                        className="flex cursor-pointer items-center gap-1 rounded border border-[rgba(229,184,105,0.4)] bg-[#233042] px-2 py-1 text-[10px] font-bold text-[#f2cf8d] uppercase hover:bg-[#2c3c52] disabled:opacity-50"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : r.cached ? (
                          <RefreshCw className="h-3 w-3" />
                        ) : (
                          <Download className="h-3 w-3" />
                        )}
                        {r.cached ? 'Sync' : 'Import'}
                      </button>
                    </div>
                  </div>

                  {r.counts && (
                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px] text-[#cbd5e1] tabular-nums">
                      <span>Roads: {r.counts.roads}</span>
                      <span>Bldgs: {r.counts.buildings}</span>
                      <span>Bridges: {r.counts.bridges}</span>
                      <span>Rivers: {r.counts.rivers}</span>
                      <span>Shops: {r.counts.shops}</span>
                      <span>POIs: {r.counts.pois}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* 2D Geographic Vector Inspector */}
          <div className="flex flex-col gap-3 md:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-bold tracking-wider text-[#9aa7b8] uppercase">
                Imported GeoJSON Vector Verification
              </div>
              {activeDataset && (
                <div className="font-mono text-[11px] text-[#e5b869] tabular-nums">
                  {activeDataset.regionName} · {activeDataset.counts.totalFeatures.toLocaleString()} features · {activeDataset.source}
                </div>
              )}
            </div>

            <div className="overflow-hidden rounded-lg border border-[rgba(255,255,255,0.12)] bg-[#0e151f]">
              <canvas
                ref={canvasRef}
                width={640}
                height={380}
                className="h-auto w-full block"
              />
            </div>

            {/* Legend & Counts */}
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {[
                { label: 'Roads', color: '#cbd5e1', val: activeDataset?.counts.roads ?? 0 },
                { label: 'Buildings', color: '#e5b869', val: activeDataset?.counts.buildings ?? 0 },
                { label: 'Bridges', color: '#f97316', val: activeDataset?.counts.bridges ?? 0 },
                { label: 'Rivers', color: '#38bdf8', val: activeDataset?.counts.rivers ?? 0 },
                { label: 'Shops', color: '#4ade80', val: activeDataset?.counts.shops ?? 0 },
                { label: 'POIs', color: '#f43f5e', val: activeDataset?.counts.pois ?? 0 },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded border border-[rgba(255,255,255,0.1)] bg-[#17202c] px-2.5 py-2"
                >
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold text-[#9aa7b8] uppercase">
                    <span
                      className="inline-block h-2 w-2 rounded-full"
                      style={{ backgroundColor: item.color }}
                    />
                    {item.label}
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-[#fffaf0] tabular-nums">
                    {item.val.toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Attribution Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(255,255,255,0.1)] bg-[#0f151e] px-5 py-2.5 text-[11px] text-[#9aa7b8]">
          <span>
            Map Data: <strong className="text-[#e8dfd1]">{OSM_ATTRIBUTION}</strong>
          </span>
          <span>Local Cache: data/osm-cache/ + Browser IndexedDB</span>
        </div>
      </div>
    </div>
  );
};
