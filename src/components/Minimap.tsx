import { useEffect, useRef, useState } from 'react';
import { ZoomIn, ZoomOut } from 'lucide-react';
import { DehradunEngine, WorldTelemetry } from '../game/DehradunEngine';
import { PoiMapCategory } from '../game/osmWorldManager';

interface MinimapProps {
  engine: DehradunEngine | null;
  telemetry: WorldTelemetry | null;
  onOpenAtlas: () => void;
}

const ZOOM_LEVELS = [140, 280, 620, 1800, 5400] as const;

interface LabelRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function rectsOverlap(a: LabelRect, b: LabelRect): boolean {
  return !(a.x2 < b.x1 || a.x1 > b.x2 || a.y2 < b.y1 || a.y1 > b.y2);
}

export function drawPoiCategoryIcon(
  ctx: CanvasRenderingContext2D,
  cat: PoiMapCategory,
  x: number,
  y: number,
  size = 4.2
) {
  ctx.save();
  ctx.translate(x, y);
  switch (cat) {
    case 'hospital': {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, size + 1.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(-size * 0.72, -size * 0.24, size * 1.44, size * 0.48);
      ctx.fillRect(-size * 0.24, -size * 0.72, size * 0.48, size * 1.44);
      break;
    }
    case 'fuel': {
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(0, -size - 0.6);
      ctx.lineTo(size + 0.6, 0);
      ctx.lineTo(0, size + 0.6);
      ctx.lineTo(-size - 0.6, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#0f1720';
      ctx.lineWidth = 1;
      ctx.stroke();
      break;
    }
    case 'restaurant': {
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.arc(0, 0, size, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#101824';
      ctx.lineWidth = 1;
      ctx.stroke();
      break;
    }
    case 'shop': {
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(-size * 0.8, -size * 0.8, size * 1.6, size * 1.6);
      ctx.strokeStyle = '#101824';
      ctx.lineWidth = 1;
      ctx.strokeRect(-size * 0.8, -size * 0.8, size * 1.6, size * 1.6);
      break;
    }
    case 'hotel': {
      ctx.fillStyle = '#a78bfa';
      ctx.beginPath();
      ctx.arc(0, 0, size, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#101824';
      ctx.lineWidth = 1;
      ctx.stroke();
      break;
    }
    case 'temple': {
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.moveTo(0, -size - 0.8);
      ctx.lineTo(size + 0.6, size * 0.85);
      ctx.lineTo(-size - 0.6, size * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#101824';
      ctx.lineWidth = 1;
      ctx.stroke();
      break;
    }
    case 'school': {
      ctx.fillStyle = '#60a5fa';
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.92, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'transport': {
      ctx.fillStyle = '#34d399';
      ctx.fillRect(-size * 0.9, -size * 0.65, size * 1.8, size * 1.3);
      break;
    }
    case 'office': {
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-size * 0.72, -size * 0.72, size * 1.44, size * 1.44);
      break;
    }
    default: {
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.72, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function drawLandmarkStarIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  isClosed: boolean,
  r = 5.2
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const rad = i % 2 === 0 ? r : r * 0.48;
    const ang = (i * Math.PI) / 4 - Math.PI / 2;
    const px = Math.cos(ang) * rad;
    const py = Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = isClosed ? '#ef4444' : '#f2cf8d';
  ctx.fill();
  ctx.strokeStyle = '#0c131c';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
}

export function Minimap({ engine, telemetry, onOpenAtlas }: MinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [zoomIdx, setZoomIdx] = useState<number>(1);

  const radiusMeters = ZOOM_LEVELS[zoomIdx];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !engine || !telemetry) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 186;
    const half = size / 2;
    const scale = half / radiusMeters;
    const px = telemetry.worldX;
    const pz = telemetry.worldZ;

    // Background map tile
    ctx.fillStyle = '#111922';
    ctx.fillRect(0, 0, size, size);

    // Subtle compass crosshair
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(half, 0);
    ctx.lineTo(half, size);
    ctx.moveTo(0, half);
    ctx.lineTo(size, half);
    ctx.stroke();

    const snap = engine.getMinimapSnapshot(radiusMeters);

    // 1. Rivers
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const riv of snap.rivers) {
      if (riv.points.length < 2) continue;
      ctx.strokeStyle = '#2d8da6';
      ctx.lineWidth = Math.max(2, riv.width * scale);
      ctx.beginPath();
      for (let i = 0; i < riv.points.length; i++) {
        const sx = half + (riv.points[i].x - px) * scale;
        const sy = half + (riv.points[i].z - pz) * scale;
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    }

    // 2. Buildings (drawn cleanly when zoomed to street/district scale)
    if (radiusMeters <= 650) {
      for (const b of snap.buildings) {
        const sx = half + (b.x - px) * scale;
        const sy = half + (b.z - pz) * scale;
        const bw = Math.max(2, b.w * scale);
        const bd = Math.max(2, b.d * scale);
        if (b.category === 'commercial' || b.category === 'office' || b.category === 'shop') {
          ctx.fillStyle = 'rgba(229,184,105,0.46)';
        } else if (b.category === 'hospital') {
          ctx.fillStyle = 'rgba(248,113,113,0.62)';
        } else if (b.category === 'religious') {
          ctx.fillStyle = 'rgba(240,130,65,0.62)';
        } else {
          ctx.fillStyle = 'rgba(180,192,206,0.3)';
        }
        ctx.fillRect(sx - bw / 2, sy - bd / 2, bw, bd);
      }
    }

    // 3. Roads
    for (const road of snap.roads) {
      if (road.points.length < 2) continue;
      ctx.strokeStyle = road.isCorridor ? 'rgba(229,184,105,0.68)' : '#697c8f';
      ctx.lineWidth = Math.max(1.2, Math.min(4.2, road.width * scale));
      ctx.beginPath();
      for (let i = 0; i < road.points.length; i++) {
        const sx = half + (road.points[i].x - px) * scale;
        const sy = half + (road.points[i].z - pz) * scale;
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    }

    // Collision-free label occupancy list (reserve North badge + player center)
    const placedRects: LabelRect[] = [
      { x1: half - 14, y1: 0, x2: half + 14, y2: 18 },
      { x1: half - 10, y1: half - 10, x2: half + 10, y2: half + 10 },
    ];

    const tryDrawLabel = (
      text: string,
      anchorX: number,
      anchorY: number,
      color: string,
      font: string,
      maxChars = 16
    ) => {
      const short = text.length > maxChars ? text.slice(0, maxChars - 1) + '…' : text;
      ctx.font = font;
      const tw = ctx.measureText(short).width;
      const th = 10;
      const lx = Math.max(3, Math.min(size - tw - 5, anchorX - tw / 2));
      const ly = Math.max(16, Math.min(size - 6, anchorY - 7));
      const rect: LabelRect = { x1: lx - 3, y1: ly - th, x2: lx + tw + 4, y2: ly + 3 };

      for (let i = 0; i < placedRects.length; i++) {
        if (rectsOverlap(rect, placedRects[i])) return;
      }
      placedRects.push(rect);

      ctx.fillStyle = 'rgba(12,18,26,0.82)';
      ctx.fillRect(rect.x1 + 1, rect.y1 + 1, rect.x2 - rect.x1 - 2, rect.y2 - rect.y1 - 1);
      ctx.fillStyle = color;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(short, lx, ly);
    };

    // 4. Verified OSM POIs (hospitals, petrol pumps, restaurants, shops, hotels, temples)
    if (radiusMeters <= 900) {
      for (const poi of snap.pois) {
        const sx = half + (poi.x - px) * scale;
        const sy = half + (poi.z - pz) * scale;
        if (sx < 6 || sx > size - 6 || sy < 14 || sy > size - 6) continue;
        drawPoiCategoryIcon(ctx, poi.mapCategory, sx, sy, 3.2);
      }
    }

    // 5. Uttarakhand Landmarks (always prioritized for labels)
    const landmarks = engine.getAllLandmarks();
    const visibleLandmarks: Array<{ name: string; sx: number; sy: number; isClosed: boolean }> = [];
    for (const lm of landmarks) {
      const sx = half + (lm.worldX - px) * scale;
      const sy = half + (lm.worldZ - pz) * scale;
      if (sx < 4 || sx > size - 4 || sy < 4 || sy > size - 4) continue;
      const isClosed = lm.accessStatus === 'closed';
      drawLandmarkStarIcon(ctx, sx, sy, isClosed, 4.6);
      visibleLandmarks.push({ name: lm.name.split(' (')[0], sx, sy, isClosed });
    }

    // Priority 1 labels: Landmarks
    for (const lm of visibleLandmarks) {
      tryDrawLabel(
        lm.name,
        lm.sx,
        lm.sy - 2,
        lm.isClosed ? '#fca5a5' : '#fde68a',
        'bold 9px system-ui, sans-serif',
        18
      );
    }

    // Priority 2 labels: Verified OSM POIs when zoomed in
    if (radiusMeters <= 400) {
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
      for (const poi of sortedPois.slice(0, 24)) {
        const sx = half + (poi.x - px) * scale;
        const sy = half + (poi.z - pz) * scale;
        if (sx < 14 || sx > size - 14 || sy < 20 || sy > size - 10) continue;
        tryDrawLabel(poi.name, sx, sy - 1, '#dbeafe', '600 8px system-ui, sans-serif', 15);
      }
    }

    // Priority 3 labels: Major road names
    if (radiusMeters <= 1000) {
      for (const rl of snap.roadLabels.slice(0, 8)) {
        const sx = half + (rl.x - px) * scale;
        const sy = half + (rl.z - pz) * scale;
        if (sx < 18 || sx > size - 18 || sy < 22 || sy > size - 10) continue;
        tryDrawLabel(rl.name, sx, sy, '#94a3b8', 'italic 8px system-ui, sans-serif', 15);
      }
    }

    // 5b. Active Mission Target Waypoint (pulsing yellow ring or edge pointer)
    if (telemetry.mission?.targetX !== null && telemetry.mission?.targetZ !== null) {
      const tx = half + (telemetry.mission.targetX - px) * scale;
      const ty = half + (telemetry.mission.targetZ - pz) * scale;
      const clampedX = Math.max(10, Math.min(size - 10, tx));
      const clampedY = Math.max(18, Math.min(size - 10, ty));
      ctx.save();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(clampedX, clampedY, 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(clampedX, clampedY, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 6. Player heading triangle at center (gold while driving, teal on foot)
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(-telemetry.headingRad);
    ctx.fillStyle = telemetry.vehicle?.activeVehicleId ? '#fbbf24' : '#5eead4';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#0c131c';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    // North badge
    ctx.fillStyle = 'rgba(18,26,35,0.88)';
    ctx.fillRect(half - 8, 3, 16, 13);
    ctx.fillStyle = '#e5b869';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', half, 10);
  }, [engine, telemetry, radiusMeters]);

  const cycleZoom = (dir: number) => {
    setZoomIdx((prev) => Math.max(0, Math.min(ZOOM_LEVELS.length - 1, prev + dir)));
  };

  return (
    <div className="pointer-events-auto flex flex-col items-end gap-1.5">
      <div className="overflow-hidden rounded-md border border-[rgba(229,184,105,0.42)] bg-[#111922] shadow-xl">
        <div className="flex items-center justify-between border-b border-[rgba(255,255,255,0.1)] bg-[#17212c] px-2 py-1 text-[10px] font-bold tracking-wider text-[#e5b869] uppercase">
          <button
            type="button"
            onClick={onOpenAtlas}
            className="cursor-pointer hover:text-[#fffaf0]"
            title="Open Interactive Uttarakhand Map & Atlas (M)"
          >
            {telemetry?.regionName ?? 'Dehradun'} ·{' '}
            {radiusMeters >= 1000 ? `${(radiusMeters / 1000).toFixed(1)}km` : `${radiusMeters}m`}
          </button>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => cycleZoom(-1)}
              disabled={zoomIdx === 0}
              aria-label="Zoom in minimap"
              className="cursor-pointer rounded p-0.5 text-[#cbd5e1] hover:bg-[#243242] disabled:opacity-35"
            >
              <ZoomIn className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => cycleZoom(1)}
              disabled={zoomIdx === ZOOM_LEVELS.length - 1}
              aria-label="Zoom out minimap"
              className="cursor-pointer rounded p-0.5 text-[#cbd5e1] hover:bg-[#243242] disabled:opacity-35"
            >
              <ZoomOut className="h-3 w-3" />
            </button>
          </div>
        </div>

        <canvas
          ref={canvasRef}
          width={186}
          height={186}
          onClick={onOpenAtlas}
          className="block h-[156px] w-[156px] cursor-pointer sm:h-[186px] sm:w-[186px]"
        />

        {telemetry && (
          <div className="flex items-center justify-between border-t border-[rgba(255,255,255,0.08)] bg-[#141d27] px-2 py-1 font-mono text-[9px] text-[#cbd5e1]">
            <span>
              {telemetry.lat.toFixed(4)}°N, {telemetry.lon.toFixed(4)}°E
            </span>
            <span className="text-[#e5b869]">{telemetry.elevationMeters}m</span>
          </div>
        )}
      </div>
    </div>
  );
}
