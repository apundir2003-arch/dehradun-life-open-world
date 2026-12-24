import { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Compass,
  MapPin,
  Lock,
  CheckCircle2,
  Eye,
  DoorOpen,
  Building2,
  Map as MapIcon,
  List,
  ZoomIn,
  ZoomOut,
  LocateFixed,
} from 'lucide-react';
import { LandmarkDef, UTTARAKHAND_LANDMARKS } from '../game/landmarks';
import { DehradunEngine, WorldTelemetry } from '../game/DehradunEngine';
import { OsmRegionId } from '../osm/types';
import { PoiMapCategory } from '../game/osmWorldManager';
import { drawLandmarkStarIcon, drawPoiCategoryIcon } from './Minimap';
import { EXCLUDED_INFRASTRUCTURE, VERIFIED_BRIDGES } from '../game/bridges';
import { DEM_METADATA } from '../osm/geoProjection';

interface WorldAtlasModalProps {
  open: boolean;
  engine: DehradunEngine | null;
  telemetry: WorldTelemetry | null;
  onClose: () => void;
  onNavigate: (landmarkId: string) => void;
}

const REGION_TABS: Array<{ id: 'all' | OsmRegionId; label: string }> = [
  { id: 'all', label: `All ${UTTARAKHAND_LANDMARKS.length} Landmarks` },
  { id: 'dehradun', label: 'Dehradun' },
  { id: 'bhaniyawala', label: 'Bhaniyawala' },
  { id: 'doiwala', label: 'Doiwala' },
  { id: 'jolly-grant', label: 'Jolly Grant' },
  { id: 'rishikesh', label: 'Rishikesh' },
  { id: 'mussoorie', label: 'Mussoorie' },
];

const MAP_ZOOM_RADII = [260, 620, 1600, 4500, 12000, 24000] as const;

interface LabelRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function rectsOverlap(a: LabelRect, b: LabelRect): boolean {
  return !(a.x2 < b.x1 || a.x1 > b.x2 || a.y2 < b.y1 || a.y1 > b.y2);
}

export function WorldAtlasModal({
  open,
  engine,
  telemetry,
  onClose,
  onNavigate,
}: WorldAtlasModalProps) {
  const [viewMode, setViewMode] = useState<'map' | 'directory' | 'bridges'>('map');
  const [regionFilter, setRegionFilter] = useState<'all' | OsmRegionId>('all');

  const filtered = useMemo(() => {
    const px = telemetry?.worldX ?? 0;
    const pz = telemetry?.worldZ ?? 0;
    return UTTARAKHAND_LANDMARKS.filter(
      (l) => regionFilter === 'all' || l.regionId === regionFilter
    ).map((l) => ({
      landmark: l,
      distKm: Math.hypot(l.worldX - px, l.worldZ - pz) / 1000,
    }));
  }, [regionFilter, telemetry]);

  if (!open) return null;

  const stats = telemetry?.osmStats ?? null;

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-[rgba(8,12,18,0.84)] p-3 sm:p-5">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-[rgba(229,184,105,0.45)] bg-[#131b24] text-[#f8f2e3] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(255,255,255,0.1)] bg-[#18222e] px-5 py-3">
          <div className="flex items-center gap-2.5">
            <Compass className="h-5 w-5 text-[#e5b869]" />
            <div>
              <div className="text-[10px] font-bold tracking-[0.22em] text-[#e5b869] uppercase">
                Uttarakhand Open-World Atlas
              </div>
              <h2 className="font-serif text-base font-bold tracking-wide sm:text-lg">
                Interactive Map, Verified OSM Businesses &amp; {UTTARAKHAND_LANDMARKS.length} Landmarks
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex rounded border border-[rgba(255,255,255,0.14)] bg-[#101720] p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setViewMode('map')}
                className={`flex cursor-pointer items-center gap-1.5 rounded px-2.5 py-1 transition-colors ${
                  viewMode === 'map'
                    ? 'bg-[#9e3b2b] text-white'
                    : 'text-[#cbd5e1] hover:text-white'
                }`}
              >
                <MapIcon className="h-3.5 w-3.5" />
                Interactive Map
              </button>
              <button
                type="button"
                onClick={() => setViewMode('directory')}
                className={`flex cursor-pointer items-center gap-1.5 rounded px-2.5 py-1 transition-colors ${
                  viewMode === 'directory'
                    ? 'bg-[#9e3b2b] text-white'
                    : 'text-[#cbd5e1] hover:text-white'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                Landmarks ({UTTARAKHAND_LANDMARKS.length})
              </button>
              <button
                type="button"
                onClick={() => setViewMode('bridges')}
                className={`flex cursor-pointer items-center gap-1.5 rounded px-2.5 py-1 transition-colors ${
                  viewMode === 'bridges'
                    ? 'bg-[#9e3b2b] text-white'
                    : 'text-[#cbd5e1] hover:text-white'
                }`}
              >
                <Building2 className="h-3.5 w-3.5" />
                Bridges ({VERIFIED_BRIDGES.length})
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close World Atlas"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded border border-[rgba(255,255,255,0.15)] bg-[#131b24] text-[#cbd5e1] hover:border-[#e5b869] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Live OSM Streaming & Building Classification Summary */}
        {stats && (
          <div className="border-b border-[rgba(255,255,255,0.08)] bg-[#101720] px-5 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-semibold text-[#f2cf8d]">
                  {stats.loadedRegions}/6 Regions Streamed
                </span>
                <span className="text-[#cbd5e1]">
                  Roads: <strong className="text-white">{stats.totalRoads.toLocaleString()}</strong> OSM +{' '}
                  <strong className="text-[#e5b869]">{stats.corridorRoads}</strong> Corridors
                </span>
                <span className="text-[#cbd5e1]">
                  Buildings:{' '}
                  <strong className="text-white">
                    {stats.totalBuildingsRendered.toLocaleString()}
                  </strong>{' '}
                  <span className="text-[11px] text-[#94a3b8]">
                    ({stats.osmVerifiedHeightCount} OSM-height /{' '}
                    {stats.estimatedHeightCount.toLocaleString()} approx.)
                  </span>
                </span>
                <span className="text-[#cbd5e1]">
                  Verified Signboards:{' '}
                  <strong className="text-[#fde68a]">{stats.namedSignboardBuildings}</strong> ·
                  Verified POIs: <strong className="text-white">{stats.verifiedNamedPois}</strong>
                </span>
              </div>
              <div className="font-mono text-[11px] text-[#7dd3fc]">
                Active Chunks: {stats.activeHighDetailChunks} Near / {stats.activeLowLodChunks} LOD
              </div>
            </div>

            <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] text-[#cbd5e1]">
              {(Object.entries(stats.categoryBreakdown) as Array<[string, number]>).map(
                ([cat, count]) => (
                  <span
                    key={cat}
                    className="flex items-center gap-1 rounded border border-[rgba(255,255,255,0.08)] bg-[#18222e] px-2 py-0.5 capitalize"
                  >
                    <Building2 className="h-2.5 w-2.5 text-[#e5b869]" />
                    {cat}: <strong className="text-white">{count}</strong>
                  </span>
                )
              )}
            </div>
          </div>
        )}

        {viewMode === 'map' ? (
          <InteractiveWorldMap
            engine={engine}
            telemetry={telemetry}
            onNavigateLandmark={(id) => {
              onNavigate(id);
              onClose();
            }}
          />
        ) : viewMode === 'bridges' ? (
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            <div className="rounded border border-[rgba(229,184,105,0.3)] bg-[#101720] p-3 text-xs text-[#cbd5e1]">
              <strong className="text-[#f2cf8d]">Terrain &amp; Elevation Source:</strong>{' '}
              {DEM_METADATA.source} (Native {DEM_METADATA.nativeResolutionMeters}m) · Origin Ghanta Ghar:{' '}
              {DEM_METADATA.originElevationMetersASL}m ASL · Grid:{' '}
              {DEM_METADATA.regionalSpacingMeters}m regional /{' '}
              {DEM_METADATA.foothillsSpacingMeters}m Mussoorie slope.
            </div>

            <div>
              <h3 className="mb-2 text-xs font-bold tracking-wider text-[#e5b869] uppercase">
                Verified Completed Bridges, Flyovers &amp; ROBs ({VERIFIED_BRIDGES.length})
              </h3>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {VERIFIED_BRIDGES.map((br) => (
                  <div
                    key={br.id}
                    className="flex flex-col justify-between rounded-md border border-[rgba(255,255,255,0.1)] bg-[#19232f] p-3.5"
                  >
                    <div>
                      <div className="text-[10px] font-bold tracking-wider text-[#e5b869] uppercase">
                        {br.regionName} · {br.kind} · Clearance {br.clearanceHeight}m · {br.completedYear}
                      </div>
                      <div className="mt-0.5 text-sm font-bold text-white">{br.name}</div>
                      <p className="mt-1 text-xs text-[#cbd5e1]">{br.description}</p>
                      <div className="mt-1.5 text-[10px] text-[#94a3b8]">
                        Span: {br.mainSpan}m + 2×{br.rampLength}m ramps ·{' '}
                        {br.drivableVehicles ? 'Drivable & Walkable Deck' : 'Pedestrian / Two-Wheeler Deck'}
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between border-t border-[rgba(255,255,255,0.08)] pt-2">
                      <span className="font-mono text-[10px] text-[#94a3b8]">
                        {br.lat.toFixed(4)}°N, {br.lon.toFixed(4)}°E
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          engine?.navigateToBridge(br.id);
                          onClose();
                        }}
                        className="flex cursor-pointer items-center gap-1 rounded bg-[#9e3b2b] px-3 py-1 text-[11px] font-bold text-white uppercase hover:bg-[#b54533]"
                      >
                        <MapPin className="h-3 w-3" />
                        Visit Approach
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h3 className="mb-2 text-xs font-bold tracking-wider text-[#fca5a5] uppercase">
                Excluded Proposed / Unverified / Closed Infrastructure ({EXCLUDED_INFRASTRUCTURE.length})
              </h3>
              <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                {EXCLUDED_INFRASTRUCTURE.map((ex) => (
                  <div
                    key={ex.id}
                    className="rounded border border-[rgba(239,68,68,0.3)] bg-[#231518] p-3 text-xs"
                  >
                    <div className="font-bold text-[#fecaca]">
                      {ex.name}{' '}
                      <span className="text-[10px] font-normal uppercase opacity-80">
                        ({ex.status})
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#e2e8f0]">{ex.reason}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Region Filter Tabs */}
            <div className="flex flex-wrap gap-1.5 border-b border-[rgba(255,255,255,0.08)] bg-[#151e29] px-5 py-2.5">
              {REGION_TABS.map((tab) => {
                const active = regionFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setRegionFilter(tab.id)}
                    className={`cursor-pointer rounded border px-3 py-1 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[#e5b869] bg-[#9e3b2b] text-white'
                        : 'border-[rgba(255,255,255,0.12)] bg-[#1b2735] text-[#cbd5e1] hover:border-[rgba(229,184,105,0.45)] hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Landmark Cards */}
            <div className="grid grid-cols-1 gap-3 overflow-y-auto p-5 md:grid-cols-2">
              {filtered.map(({ landmark, distKm }) => (
                <LandmarkCard
                  key={landmark.id}
                  landmark={landmark}
                  distKm={distKm}
                  onVisit={() => {
                    onNavigate(landmark.id);
                    onClose();
                  }}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function InteractiveWorldMap({
  engine,
  telemetry,
  onNavigateLandmark,
}: {
  engine: DehradunEngine | null;
  telemetry: WorldTelemetry | null;
  onNavigateLandmark: (id: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [center, setCenter] = useState<{ x: number; z: number }>(() => ({
    x: telemetry?.worldX ?? 0,
    z: telemetry?.worldZ ?? 0,
  }));
  const [zoomIdx, setZoomIdx] = useState<number>(1);
  const [selectedLandmark, setSelectedLandmark] = useState<LandmarkDef | null>(null);
  const draggingRef = useRef<{ active: boolean; lastX: number; lastY: number; moved: boolean }>({
    active: false,
    lastX: 0,
    lastY: 0,
    moved: false,
  });

  const radiusMeters = MAP_ZOOM_RADII[zoomIdx];
  const mapWidth = 860;
  const mapHeight = 470;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !engine) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const halfW = mapWidth / 2;
    const halfH = mapHeight / 2;
    const scale = halfH / radiusMeters;
    const worldRadiusX = halfW / scale;
    const queryRadius = Math.max(radiusMeters, worldRadiusX);

    ctx.fillStyle = '#0f1721';
    ctx.fillRect(0, 0, mapWidth, mapHeight);

    // Subtle coordinate grid
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (let gx = 0; gx < mapWidth; gx += 86) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, mapHeight);
      ctx.stroke();
    }
    for (let gy = 0; gy < mapHeight; gy += 78) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(mapWidth, gy);
      ctx.stroke();
    }

    const snap = engine.getMapSnapshotAt(center.x, center.z, queryRadius);

    // 1. Rivers
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const riv of snap.rivers) {
      if (riv.points.length < 2) continue;
      ctx.strokeStyle = '#2d8da6';
      ctx.lineWidth = Math.max(2, riv.width * scale);
      ctx.beginPath();
      for (let i = 0; i < riv.points.length; i++) {
        const sx = halfW + (riv.points[i].x - center.x) * scale;
        const sy = halfH + (riv.points[i].z - center.z) * scale;
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    }

    // 2. Buildings (street & district zoom)
    if (radiusMeters <= 750) {
      for (const b of snap.buildings) {
        const sx = halfW + (b.x - center.x) * scale;
        const sy = halfH + (b.z - center.z) * scale;
        if (sx < -10 || sx > mapWidth + 10 || sy < -10 || sy > mapHeight + 10) continue;
        const bw = Math.max(2, b.w * scale);
        const bd = Math.max(2, b.d * scale);
        ctx.fillStyle =
          b.category === 'hospital'
            ? 'rgba(248,113,113,0.58)'
            : b.category === 'religious'
              ? 'rgba(251,146,60,0.58)'
              : b.category === 'shop' || b.category === 'commercial'
                ? 'rgba(229,184,105,0.45)'
                : 'rgba(148,163,184,0.28)';
        ctx.fillRect(sx - bw / 2, sy - bd / 2, bw, bd);
      }
    }

    // 3. Roads
    for (const road of snap.roads) {
      if (road.points.length < 2) continue;
      ctx.strokeStyle = road.isCorridor ? 'rgba(229,184,105,0.72)' : '#64788c';
      ctx.lineWidth = Math.max(1.2, Math.min(4.5, road.width * scale));
      ctx.beginPath();
      for (let i = 0; i < road.points.length; i++) {
        const sx = halfW + (road.points[i].x - center.x) * scale;
        const sy = halfH + (road.points[i].z - center.z) * scale;
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    }

    // Label collision avoidance registry
    const placedRects: LabelRect[] = [];
    const tryDrawLabel = (
      text: string,
      anchorX: number,
      anchorY: number,
      color: string,
      font: string,
      bg = 'rgba(12,18,26,0.85)',
      maxChars = 26
    ) => {
      const short = text.length > maxChars ? text.slice(0, maxChars - 1) + '…' : text;
      ctx.font = font;
      const tw = ctx.measureText(short).width;
      const th = 12;
      const lx = Math.max(6, Math.min(mapWidth - tw - 8, anchorX - tw / 2));
      const ly = Math.max(18, Math.min(mapHeight - 8, anchorY - 9));
      const rect: LabelRect = { x1: lx - 4, y1: ly - th, x2: lx + tw + 4, y2: ly + 4 };
      for (let i = 0; i < placedRects.length; i++) {
        if (rectsOverlap(rect, placedRects[i])) return false;
      }
      placedRects.push(rect);
      ctx.fillStyle = bg;
      ctx.fillRect(rect.x1, rect.y1, rect.x2 - rect.x1, rect.y2 - rect.y1);
      ctx.fillStyle = color;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(short, lx, ly);
      return true;
    };

    // 4. Verified OSM POIs (shops, restaurants, hospitals, petrol pumps, hotels, temples)
    if (radiusMeters <= 4800) {
      const priorityOrder: Record<PoiMapCategory, number> = {
        hospital: 0,
        fuel: 1,
        restaurant: 2,
        hotel: 3,
        shop: 4,
        temple: 5,
        school: 6,
        transport: 7,
        office: 8,
        other: 9,
      };
      const sortedPois = [...snap.pois].sort(
        (a, b) => priorityOrder[a.mapCategory] - priorityOrder[b.mapCategory]
      );
      for (const poi of sortedPois) {
        const sx = halfW + (poi.x - center.x) * scale;
        const sy = halfH + (poi.z - center.z) * scale;
        if (sx < 8 || sx > mapWidth - 8 || sy < 8 || sy > mapHeight - 8) continue;
        drawPoiCategoryIcon(ctx, poi.mapCategory, sx, sy, 4.4);
      }

      // Draw non-overlapping verified POI labels at district/street zoom
      if (radiusMeters <= 1700) {
        for (const poi of sortedPois.slice(0, 80)) {
          const sx = halfW + (poi.x - center.x) * scale;
          const sy = halfH + (poi.z - center.z) * scale;
          if (sx < 24 || sx > mapWidth - 24 || sy < 24 || sy > mapHeight - 14) continue;
          tryDrawLabel(poi.name, sx, sy - 2, '#dbeafe', '600 10px system-ui, sans-serif');
        }
      }
    }

    // 5. All 27 Uttarakhand Landmarks (always drawn & highest label priority)
    const landmarks = engine.getAllLandmarks();
    for (const lm of landmarks) {
      const sx = halfW + (lm.worldX - center.x) * scale;
      const sy = halfH + (lm.worldZ - center.z) * scale;
      if (sx < -10 || sx > mapWidth + 10 || sy < -10 || sy > mapHeight + 10) continue;
      const isSelected = selectedLandmark?.id === lm.id;
      const isClosed = lm.accessStatus === 'closed';
      drawLandmarkStarIcon(ctx, sx, sy, isClosed, isSelected ? 8.5 : 6.4);
      tryDrawLabel(
        lm.name,
        sx,
        sy - 4,
        isClosed ? '#fca5a5' : '#fde68a',
        'bold 11px system-ui, sans-serif',
        isSelected ? 'rgba(158,59,43,0.92)' : 'rgba(12,18,26,0.88)',
        28
      );
    }

    // 6. Major Road Name Labels
    if (radiusMeters <= 4800) {
      for (const rl of snap.roadLabels.slice(0, 24)) {
        const sx = halfW + (rl.x - center.x) * scale;
        const sy = halfH + (rl.z - center.z) * scale;
        if (sx < 30 || sx > mapWidth - 30 || sy < 24 || sy > mapHeight - 14) continue;
        tryDrawLabel(rl.name, sx, sy, '#a7f3d0', 'italic 10px system-ui, sans-serif');
      }
    }

    // 7. Player Marker
    if (telemetry) {
      const px = halfW + (telemetry.worldX - center.x) * scale;
      const py = halfH + (telemetry.worldZ - center.z) * scale;
      if (px >= 0 && px <= mapWidth && py >= 0 && py <= mapHeight) {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(-telemetry.headingRad);
        ctx.fillStyle = '#5eead4';
        ctx.beginPath();
        ctx.moveTo(0, -9);
        ctx.lineTo(6.5, 7);
        ctx.lineTo(0, 3.5);
        ctx.lineTo(-6.5, 7);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#0c131c';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }
    }
  }, [engine, center, radiusMeters, telemetry, selectedLandmark]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    draggingRef.current = { active: true, lastX: e.clientX, lastY: e.clientY, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draggingRef.current.active) return;
    const dx = e.clientX - draggingRef.current.lastX;
    const dy = e.clientY - draggingRef.current.lastY;
    if (Math.hypot(dx, dy) > 3) draggingRef.current.moved = true;
    draggingRef.current.lastX = e.clientX;
    draggingRef.current.lastY = e.clientY;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scale = (mapHeight / 2) / radiusMeters;
    const cssToCanvasX = mapWidth / rect.width;
    const cssToCanvasY = mapHeight / rect.height;

    setCenter((prev) => ({
      x: prev.x - (dx * cssToCanvasX) / scale,
      z: prev.z - (dy * cssToCanvasY) / scale,
    }));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasDrag = draggingRef.current.moved;
    draggingRef.current.active = false;
    e.currentTarget.releasePointerCapture?.(e.pointerId);

    if (wasDrag || !engine || !canvasRef.current) return;

    // Click to select nearest landmark pin
    const rect = canvasRef.current.getBoundingClientRect();
    const cx = ((e.clientX - rect.left) / rect.width) * mapWidth;
    const cy = ((e.clientY - rect.top) / rect.height) * mapHeight;
    const scale = (mapHeight / 2) / radiusMeters;
    const halfW = mapWidth / 2;
    const halfH = mapHeight / 2;

    let best: LandmarkDef | null = null;
    let bestPxDist = 26;
    for (const lm of engine.getAllLandmarks()) {
      const sx = halfW + (lm.worldX - center.x) * scale;
      const sy = halfH + (lm.worldZ - center.z) * scale;
      const d = Math.hypot(cx - sx, cy - sy);
      if (d < bestPxDist) {
        bestPxDist = d;
        best = lm;
      }
    }
    setSelectedLandmark(best);
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const dir = e.deltaY > 0 ? 1 : -1;
    setZoomIdx((prev) => Math.max(0, Math.min(MAP_ZOOM_RADII.length - 1, prev + dir)));
  };

  const jumpMapRegion = (x: number, z: number, nextZoom: number) => {
    setCenter({ x, z });
    setZoomIdx(nextZoom);
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-[#0e151f]">
      {/* Map Controls & Quick Region Focus */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(255,255,255,0.08)] bg-[#141d28] px-4 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { label: 'Dehradun', lmId: 'ghanta-ghar', zoom: 1 },
            { label: 'FRI', lmId: 'fri-dehradun', zoom: 2 },
            { label: 'Bhaniyawala', lmId: 'bhaniyawala-chowk', zoom: 2 },
            { label: 'Doiwala', lmId: 'doiwala-town', zoom: 2 },
            { label: 'Jolly Grant', lmId: 'jolly-grant-airport', zoom: 2 },
            { label: 'Rishikesh', lmId: 'ram-jhula', zoom: 2 },
            { label: 'Mussoorie', lmId: 'mussoorie-mall-road', zoom: 2 },
            { label: 'All Uttarakhand', lmId: 'doiwala-town', zoom: 5 },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                const lm = UTTARAKHAND_LANDMARKS.find((l) => l.id === preset.lmId);
                if (lm) jumpMapRegion(lm.worldX, lm.worldZ, preset.zoom);
              }}
              className="cursor-pointer rounded border border-[rgba(255,255,255,0.12)] bg-[#1b2735] px-2.5 py-1 text-[11px] font-semibold text-[#e2e8f0] hover:border-[#e5b869] hover:text-white"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              if (telemetry) setCenter({ x: telemetry.worldX, z: telemetry.worldZ });
            }}
            className="flex cursor-pointer items-center gap-1 rounded border border-[rgba(94,234,212,0.35)] bg-[#13242b] px-2 py-1 text-[11px] font-semibold text-[#5eead4] hover:bg-[#19333d]"
          >
            <LocateFixed className="h-3.5 w-3.5" />
            Me
          </button>
          <button
            type="button"
            onClick={() => setZoomIdx((z) => Math.max(0, z - 1))}
            disabled={zoomIdx === 0}
            className="cursor-pointer rounded border border-[rgba(255,255,255,0.15)] bg-[#1b2735] p-1 text-[#e2e8f0] hover:border-[#e5b869] disabled:opacity-35"
            aria-label="Zoom in map"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <span className="min-w-[54px] text-center font-mono text-[11px] text-[#e5b869]">
            {radiusMeters >= 1000 ? `${(radiusMeters / 1000).toFixed(1)}km` : `${radiusMeters}m`}
          </span>
          <button
            type="button"
            onClick={() => setZoomIdx((z) => Math.min(MAP_ZOOM_RADII.length - 1, z + 1))}
            disabled={zoomIdx === MAP_ZOOM_RADII.length - 1}
            className="cursor-pointer rounded border border-[rgba(255,255,255,0.15)] bg-[#1b2735] p-1 text-[#e2e8f0] hover:border-[#e5b869] disabled:opacity-35"
            aria-label="Zoom out map"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Interactive Canvas */}
      <div className="relative flex-1 overflow-hidden">
        <canvas
          ref={canvasRef}
          width={mapWidth}
          height={mapHeight}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onWheel={handleWheel}
          className="h-full w-full cursor-grab active:cursor-grabbing"
        />

        {/* Category Icon Legend */}
        <div className="pointer-events-none absolute bottom-2.5 left-2.5 flex flex-wrap items-center gap-2.5 rounded border border-[rgba(255,255,255,0.12)] bg-[rgba(14,21,31,0.9)] px-3 py-1.5 text-[10px] text-[#cbd5e1]">
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#f2cf8d]" /> Landmark
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 bg-[#dc2626]" /> Hospital
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#fb7185]" /> Restaurant/Cafe
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 bg-[#38bdf8]" /> Shop
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rotate-45 bg-[#f59e0b]" /> Petrol Pump
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#a78bfa]" /> Hotel
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#fb923c]" /> Temple
          </span>
          <span className="text-[#94a3b8]">Drag to pan · Scroll to zoom · Click star to visit</span>
        </div>

        {/* Selected Landmark Popover */}
        {selectedLandmark && (
          <div className="absolute right-3 bottom-3 w-72 rounded-md border border-[#e5b869] bg-[#151f2b] p-3 text-xs shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[10px] font-bold tracking-wider text-[#e5b869] uppercase">
                  {selectedLandmark.regionName} · {selectedLandmark.category}
                </div>
                <div className="mt-0.5 text-sm font-bold text-[#fffaf0]">
                  {selectedLandmark.name}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLandmark(null)}
                className="cursor-pointer rounded p-0.5 text-[#94a3b8] hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-[#cbd5e1]">
              {selectedLandmark.accessNote}
            </p>
            <div className="mt-2.5 flex items-center justify-between">
              <span className="font-mono text-[10px] text-[#94a3b8]">
                {selectedLandmark.lat.toFixed(4)}°N, {selectedLandmark.lon.toFixed(4)}°E
              </span>
              <button
                type="button"
                onClick={() => onNavigateLandmark(selectedLandmark.id)}
                className="flex cursor-pointer items-center gap-1 rounded bg-[#9e3b2b] px-2.5 py-1 text-[11px] font-bold text-white uppercase hover:bg-[#b54533]"
              >
                <MapPin className="h-3 w-3" />
                Visit
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function LandmarkCard({
  landmark,
  distKm,
  onVisit,
}: {
  landmark: LandmarkDef;
  distKm: number;
  onVisit: () => void;
}) {
  const isClosed = landmark.accessStatus === 'closed';
  return (
    <div className="flex flex-col justify-between rounded-md border border-[rgba(255,255,255,0.1)] bg-[#19232f] p-3.5">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-[#e5b869] uppercase">
              <span>{landmark.regionName}</span>
              <span>·</span>
              <span className="text-[#94a3b8]">{landmark.category}</span>
            </div>
            <h3 className="mt-0.5 text-sm font-bold text-[#fffaf0]">{landmark.name}</h3>
          </div>
          <span className="shrink-0 rounded bg-[#101720] px-2 py-0.5 font-mono text-[11px] text-[#cbd5e1]">
            {distKm < 1 ? `${Math.round(distKm * 1000)}m` : `${distKm.toFixed(1)} km`}
          </span>
        </div>

        <p className="mt-1.5 text-xs leading-relaxed text-[#cbd5e1]">{landmark.description}</p>

        {/* Status & Source badges */}
        <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10px] font-semibold">
          {isClosed ? (
            <span className="flex items-center gap-1 rounded border border-[rgba(239,68,68,0.45)] bg-[rgba(127,29,29,0.55)] px-2 py-0.5 text-[#fecaca]">
              <Lock className="h-3 w-3" />
              Lakshman Jhula Closed · Bajrang Setu Open
            </span>
          ) : landmark.accessStatus === 'viewpoint' ? (
            <span className="flex items-center gap-1 rounded border border-[rgba(56,189,248,0.4)] bg-[rgba(12,74,110,0.5)] px-2 py-0.5 text-[#bae6fd]">
              <Eye className="h-3 w-3" />
              Viewpoint Open
            </span>
          ) : (
            <span className="flex items-center gap-1 rounded border border-[rgba(74,222,128,0.35)] bg-[rgba(20,83,45,0.45)] px-2 py-0.5 text-[#bbf7d0]">
              <CheckCircle2 className="h-3 w-3" />
              Open Access
            </span>
          )}

          {landmark.enterable && (
            <span className="flex items-center gap-1 rounded border border-[rgba(229,184,105,0.35)] bg-[rgba(120,76,20,0.4)] px-2 py-0.5 text-[#fde68a]">
              <DoorOpen className="h-3 w-3" />
              Enterable Portal Ready
            </span>
          )}

          <span className="rounded border border-[rgba(255,255,255,0.12)] bg-[#131b24] px-2 py-0.5 text-[#94a3b8]">
            {landmark.dataSource === 'osm-verified'
              ? 'OSM Coords'
              : 'Verified Coords · Approx. 3D'}
          </span>
        </div>

        <div className="mt-2 text-[11px] text-[#94a3b8]">{landmark.accessNote}</div>
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-[rgba(255,255,255,0.08)] pt-2.5">
        <span className="font-mono text-[10px] text-[#94a3b8]">
          {landmark.lat.toFixed(4)}°N, {landmark.lon.toFixed(4)}°E
        </span>
        <button
          type="button"
          onClick={onVisit}
          className="flex cursor-pointer items-center gap-1.5 rounded bg-[#9e3b2b] px-3 py-1.5 text-[11px] font-bold tracking-wider text-white uppercase transition-colors hover:bg-[#b54533]"
        >
          <MapPin className="h-3 w-3" />
          Visit Location
        </button>
      </div>
    </div>
  );
}
