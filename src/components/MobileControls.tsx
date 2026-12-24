import { useRef, useState } from 'react';
import { Zap, Car, Hand, Volume2 } from 'lucide-react';

interface MobileControlsProps {
  onMove: (right: number, forward: number) => void;
  onSprintChange: (active: boolean) => void;
  onJump: () => void;
  onInteract: () => void;
  onToggleVehicle: () => void;
  onVehicleInput: (throttle: number, steer: number, handbrake: boolean) => void;
  onHorn: () => void;
  isDriving: boolean;
  canEnterVehicle: boolean;
  isSprinting: boolean;
  isExhausted: boolean;
  forceShow?: boolean;
}

export function MobileControls({
  onMove,
  onSprintChange,
  onJump,
  onInteract,
  onToggleVehicle,
  onVehicleInput,
  onHorn,
  isDriving,
  canEnterVehicle,
  isSprinting,
  isExhausted,
  forceShow = false,
}: MobileControlsProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [holdingRun, setHoldingRun] = useState(false);
  const touchIdRef = useRef<number | null>(null);
  const vehRef = useRef({ throttle: 0, steer: 0, handbrake: false });
  const maxRadius = 40;

  const updateStick = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    setKnob({ x: dx, y: dy });
    onMove(dx / maxRadius, -dy / maxRadius);
  };

  const resetStick = () => {
    touchIdRef.current = null;
    setKnob({ x: 0, y: 0 });
    onMove(0, 0);
  };

  const setVeh = (partial: Partial<{ throttle: number; steer: number; handbrake: boolean }>) => {
    vehRef.current = { ...vehRef.current, ...partial };
    onVehicleInput(vehRef.current.throttle, vehRef.current.steer, vehRef.current.handbrake);
  };

  const startSprint = () => {
    setHoldingRun(true);
    onSprintChange(true);
  };

  const stopSprint = () => {
    setHoldingRun(false);
    onSprintChange(false);
  };

  if (isDriving) {
    return (
      <div
        className={`pointer-events-none items-end justify-between gap-4 ${
          forceShow ? 'flex' : 'flex lg:hidden'
        }`}
      >
        {/* Left Driving Cluster: Steer Left / Right */}
        <div className="pointer-events-auto flex items-center gap-2.5">
          <button
            type="button"
            onTouchStart={(e) => {
              e.stopPropagation();
              e.preventDefault();
              setVeh({ steer: -1 });
            }}
            onTouchEnd={(e) => {
              e.stopPropagation();
              setVeh({ steer: 0 });
            }}
            onMouseDown={() => setVeh({ steer: -1 })}
            onMouseUp={() => setVeh({ steer: 0 })}
            onMouseLeave={() => setVeh({ steer: 0 })}
            className="flex h-16 w-16 touch-none items-center justify-center rounded-full border-2 border-[#f2cf8d] bg-[rgba(18,24,31,0.88)] text-lg font-extrabold text-[#fffaf0] shadow-lg active:scale-95"
            aria-label="Steer Left"
          >
            ◀
          </button>
          <button
            type="button"
            onTouchStart={(e) => {
              e.stopPropagation();
              e.preventDefault();
              setVeh({ steer: 1 });
            }}
            onTouchEnd={(e) => {
              e.stopPropagation();
              setVeh({ steer: 0 });
            }}
            onMouseDown={() => setVeh({ steer: 1 })}
            onMouseUp={() => setVeh({ steer: 0 })}
            onMouseLeave={() => setVeh({ steer: 0 })}
            className="flex h-16 w-16 touch-none items-center justify-center rounded-full border-2 border-[#f2cf8d] bg-[rgba(18,24,31,0.88)] text-lg font-extrabold text-[#fffaf0] shadow-lg active:scale-95"
            aria-label="Steer Right"
          >
            ▶
          </button>
        </div>

        {/* Right Driving Cluster: Horn, Exit, Brake/Rev, Handbrake, Gas */}
        <div className="pointer-events-auto flex items-end gap-2">
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={onHorn}
              className="flex h-11 w-14 items-center justify-center rounded-md border border-[#f2cf8d] bg-[rgba(24,34,46,0.9)] text-[10px] font-bold text-[#fde68a] uppercase"
            >
              <Volume2 className="mr-1 h-3.5 w-3.5" />
              Horn
            </button>
            <button
              type="button"
              onClick={onToggleVehicle}
              className="flex h-11 w-14 items-center justify-center rounded-md border border-[#f87171] bg-[rgba(127,29,29,0.88)] text-[10px] font-bold text-white uppercase"
            >
              Exit
            </button>
          </div>

          <button
            type="button"
            onTouchStart={(e) => {
              e.stopPropagation();
              e.preventDefault();
              setVeh({ throttle: -1 });
            }}
            onTouchEnd={(e) => {
              e.stopPropagation();
              setVeh({ throttle: 0 });
            }}
            onMouseDown={() => setVeh({ throttle: -1 })}
            onMouseUp={() => setVeh({ throttle: 0 })}
            onMouseLeave={() => setVeh({ throttle: 0 })}
            className="flex h-16 w-14 touch-none items-center justify-center rounded-lg border-2 border-[#f87171] bg-[rgba(127,29,29,0.9)] text-[11px] font-extrabold text-white uppercase shadow-lg active:scale-95"
          >
            BRK
          </button>

          <button
            type="button"
            onTouchStart={(e) => {
              e.stopPropagation();
              e.preventDefault();
              setVeh({ handbrake: true });
            }}
            onTouchEnd={(e) => {
              e.stopPropagation();
              setVeh({ handbrake: false });
            }}
            onMouseDown={() => setVeh({ handbrake: true })}
            onMouseUp={() => setVeh({ handbrake: false })}
            className="flex h-14 w-12 touch-none items-center justify-center rounded-lg border border-[#e5b869] bg-[rgba(24,34,46,0.9)] text-[10px] font-bold text-[#f2cf8d] uppercase"
          >
            HB
          </button>

          <button
            type="button"
            onTouchStart={(e) => {
              e.stopPropagation();
              e.preventDefault();
              setVeh({ throttle: 1 });
            }}
            onTouchEnd={(e) => {
              e.stopPropagation();
              setVeh({ throttle: 0 });
            }}
            onMouseDown={() => setVeh({ throttle: 1 })}
            onMouseUp={() => setVeh({ throttle: 0 })}
            onMouseLeave={() => setVeh({ throttle: 0 })}
            className="flex h-20 w-16 touch-none items-center justify-center rounded-lg border-2 border-[#4ade80] bg-[rgba(22,101,52,0.92)] text-xs font-extrabold text-white uppercase shadow-lg active:scale-95"
          >
            GAS
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`pointer-events-none items-end justify-between gap-4 ${
        forceShow ? 'flex' : 'flex lg:hidden'
      }`}
    >
      {/* Left Cluster: Virtual Movement Joystick + Hold-to-Sprint RUN Button */}
      <div className="pointer-events-none flex items-end gap-3">
        <div
          ref={baseRef}
          onTouchStart={(e) => {
            e.stopPropagation();
            const t = e.changedTouches[0];
            if (!t) return;
            touchIdRef.current = t.identifier;
            updateStick(t.clientX, t.clientY);
          }}
          onTouchMove={(e) => {
            e.stopPropagation();
            const t = Array.from(e.touches).find((item) => item.identifier === touchIdRef.current);
            if (t) updateStick(t.clientX, t.clientY);
          }}
          onTouchEnd={(e) => {
            e.stopPropagation();
            resetStick();
          }}
          onTouchCancel={(e) => {
            e.stopPropagation();
            resetStick();
          }}
          aria-label="Movement joystick"
          className="pointer-events-auto relative h-28 w-28 touch-none rounded-full border-2 border-[rgba(229,184,105,0.52)] bg-[rgba(18,24,31,0.78)] shadow-xl"
        >
          <div className="pointer-events-none absolute inset-3 rounded-full border border-[rgba(255,255,255,0.1)]" />
          <div
            style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
            className="absolute top-1/2 left-1/2 -mt-5.5 -ml-5.5 h-11 w-11 rounded-full border-2 border-[#f2cf8d] bg-[rgba(158,59,43,0.94)] shadow-md"
          />
        </div>

        {/* Dedicated Hold-to-Sprint RUN Button */}
        <button
          type="button"
          onTouchStart={(e) => {
            e.stopPropagation();
            e.preventDefault();
            startSprint();
          }}
          onTouchEnd={(e) => {
            e.stopPropagation();
            stopSprint();
          }}
          onTouchCancel={(e) => {
            e.stopPropagation();
            stopSprint();
          }}
          onMouseDown={(e) => {
            e.stopPropagation();
            startSprint();
          }}
          onMouseUp={(e) => {
            e.stopPropagation();
            stopSprint();
          }}
          onMouseLeave={() => {
            if (holdingRun) stopSprint();
          }}
          aria-label="Hold to Sprint"
          className={`pointer-events-auto flex h-16 w-16 touch-none flex-col items-center justify-center rounded-full border-2 text-[11px] font-extrabold tracking-wider uppercase shadow-lg transition-transform select-none ${
            isExhausted
              ? 'border-[#ef4444] bg-[rgba(127,29,29,0.88)] text-[#fecaca]'
              : holdingRun || isSprinting
                ? 'scale-95 border-[#fef08a] bg-[#d97706] text-[#fffbeb]'
                : 'border-[#f2cf8d] bg-[rgba(24,34,46,0.9)] text-[#f8f2e3]'
          }`}
        >
          <Zap className="mb-0.5 h-4 w-4" />
          <span>RUN</span>
        </button>
      </div>

      {/* Right Action Cluster: ACT [E], CAR [F] (when near), JUMP */}
      <div className="pointer-events-auto flex items-end gap-2">
        {canEnterVehicle && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleVehicle();
            }}
            aria-label="Drive Vehicle"
            className="flex h-14 w-14 flex-col items-center justify-center rounded-full border-2 border-[#7dd3fc] bg-[rgba(14,58,86,0.92)] text-[10px] font-extrabold text-white uppercase shadow-lg active:scale-95"
          >
            <Car className="h-4 w-4" />
            <span>DRIVE</span>
          </button>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onInteract();
          }}
          aria-label="Interact"
          className="flex h-14 w-14 flex-col items-center justify-center rounded-full border-2 border-[#e5b869] bg-[rgba(24,34,46,0.92)] text-[10px] font-extrabold text-[#f2cf8d] uppercase shadow-lg active:scale-95"
        >
          <Hand className="h-4 w-4" />
          <span>ACT</span>
        </button>
        <button
          type="button"
          onTouchStart={(e) => {
            e.stopPropagation();
            e.preventDefault();
            onJump();
          }}
          onClick={(e) => {
            e.stopPropagation();
            onJump();
          }}
          aria-label="Jump"
          className="flex h-16 w-16 touch-none items-center justify-center rounded-full border-2 border-[#f2cf8d] bg-[rgba(158,59,43,0.92)] text-xs font-extrabold tracking-wider text-[#fffaf0] uppercase shadow-lg active:scale-95"
        >
          JUMP
        </button>
      </div>
    </div>
  );
}
