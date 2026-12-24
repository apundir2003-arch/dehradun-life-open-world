import React, { useRef } from 'react';

interface TimeDialProps {
  hour: number;
  clockText: string;
  phaseLabel: string;
  onChange: (hour: number) => void;
  onScrubStart: () => void;
  onScrubEnd: () => void;
}

export const TimeDial: React.FC<TimeDialProps> = ({
  hour,
  clockText,
  phaseLabel,
  onChange,
  onScrubStart,
  onScrubEnd,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingRef = useRef(false);

  const computeHourFromPointer = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    let angle = Math.atan2(dy, dx) + Math.PI / 2;
    if (angle < 0) angle += Math.PI * 2;
    const nextHour = Math.min(23.99, (angle / (Math.PI * 2)) * 24);
    onChange(nextHour);
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    e.preventDefault();
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    onScrubStart();
    computeHourFromPointer(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingRef.current) return;
    computeHourFromPointer(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    onScrubEnd();
  };

  const size = 196;
  const center = size / 2;
  const radius = 74;
  const knobAngle = (hour / 24) * Math.PI * 2 - Math.PI / 2;
  const knobX = center + Math.cos(knobAngle) * radius;
  const knobY = center + Math.sin(knobAngle) * radius;
  const isNight = phaseLabel === 'Night';

  return (
    <div className="flex flex-col items-center">
      <svg
        ref={svgRef}
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="cursor-grab touch-none select-none active:cursor-grabbing"
        role="slider"
        aria-label="24-hour time dial"
        aria-valuemin={0}
        aria-valuemax={24}
        aria-valuenow={Number(hour.toFixed(2))}
      >
        <defs>
          <linearGradient id="dialRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#1e335c" />
            <stop offset="35%" stopColor="#e88a45" />
            <stop offset="65%" stopColor="#f5c96b" />
            <stop offset="100%" stopColor="#d45e66" />
          </linearGradient>
        </defs>

        {/* Outer Dial Track */}
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="#121923"
          stroke="url(#dialRingGrad)"
          strokeWidth={10}
        />

        {/* 24-hour tick marks */}
        {Array.from({ length: 24 }).map((_, i) => {
          const a = (i / 24) * Math.PI * 2 - Math.PI / 2;
          const isMajor = i % 6 === 0;
          const r1 = radius - (isMajor ? 11 : 7);
          const r2 = radius - 3;
          return (
            <line
              key={i}
              x1={center + Math.cos(a) * r1}
              y1={center + Math.sin(a) * r1}
              x2={center + Math.cos(a) * r2}
              y2={center + Math.sin(a) * r2}
              stroke={isMajor ? '#e5b869' : '#586778'}
              strokeWidth={isMajor ? 2 : 1}
            />
          );
        })}

        {/* Cardinal Labels */}
        <text
          x={center}
          y={13}
          textAnchor="middle"
          fill="#9cc2ff"
          fontSize="10"
          fontWeight="700"
        >
          00:00
        </text>
        <text
          x={size - 4}
          y={center + 3}
          textAnchor="end"
          fill="#f2aa6b"
          fontSize="10"
          fontWeight="700"
        >
          06
        </text>
        <text
          x={center}
          y={size - 5}
          textAnchor="middle"
          fill="#f7d674"
          fontSize="10"
          fontWeight="700"
        >
          12:00
        </text>
        <text
          x={4}
          y={center + 3}
          textAnchor="start"
          fill="#f07e78"
          fontSize="10"
          fontWeight="700"
        >
          18
        </text>

        {/* Center Readout */}
        <text
          x={center}
          y={center - 10}
          textAnchor="middle"
          fill="#e5b869"
          fontSize="10"
          fontWeight="700"
          letterSpacing="2"
        >
          {phaseLabel.toUpperCase()}
        </text>
        <text
          x={center}
          y={center + 14}
          textAnchor="middle"
          fill="#fffaf0"
          fontSize="18"
          fontFamily="monospace"
          fontWeight="700"
        >
          {clockText}
        </text>

        {/* Draggable Sun/Moon Handle */}
        <circle
          cx={knobX}
          cy={knobY}
          r={11}
          fill={isNight ? '#8db4f2' : '#ffcf66'}
          stroke="#101720"
          strokeWidth={2.5}
        />
      </svg>
    </div>
  );
};
