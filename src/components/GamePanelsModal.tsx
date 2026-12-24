import { useEffect, useState } from 'react';
import {
  X,
  ShoppingBag,
  Wallet,
  Target,
  Home,
  ShieldAlert,
  CheckCircle2,
  MapPin,
  Clock,
  Sparkles,
  DoorOpen,
  BedDouble,
} from 'lucide-react';
import { DehradunEngine, WorldTelemetry } from '../game/DehradunEngine';
import { InteractiveBusiness } from '../game/economyManager';
import { FictionalPropertyDef, FURNITURE_OPTIONS } from '../game/housingManager';

export type GamePanelTab = 'shop' | 'wallet' | 'missions' | 'housing' | 'status';

interface GamePanelsModalProps {
  open: boolean;
  initialTab: GamePanelTab;
  activeBusiness: InteractiveBusiness | null;
  activeProperty: FictionalPropertyDef | null;
  engine: DehradunEngine | null;
  telemetry: WorldTelemetry | null;
  onClose: () => void;
}

export function GamePanelsModal({
  open,
  initialTab,
  activeBusiness,
  activeProperty,
  engine,
  telemetry,
  onClose,
}: GamePanelsModalProps) {
  const [tab, setTab] = useState<GamePanelTab>(initialTab);
  const [confirmProp, setConfirmProp] = useState<{ id: string; mode: 'buy' | 'rent' } | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setFeedback(null);
      setConfirmProp(null);
    }
  }, [open, initialTab]);

  const effectiveTab = tab;

  if (!open || !engine || !telemetry) return null;

  const econ = telemetry.economy;
  const missions = engine.getAllMissions();
  const properties = engine.getAllProperties();
  const allBusinesses = engine.getAllBusinesses();
  const displayBiz = activeBusiness ?? telemetry.nearbyBusiness?.business ?? allBusinesses[0] ?? null;

  const showMsg = (msg: string) => {
    setFeedback(msg);
  };

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-[rgba(8,12,18,0.82)] p-3 sm:p-5">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[rgba(229,184,105,0.45)] bg-[#131b24] text-[#f8f2e3] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(255,255,255,0.1)] bg-[#18222e] px-5 py-3">
          <div>
            <div className="text-[10px] font-bold tracking-[0.22em] text-[#e5b869] uppercase">
              Dehradun Life · Open-World Systems
            </div>
            <h2 className="font-serif text-base font-bold sm:text-lg">
              Wallet ₹{econ.balanceInr.toLocaleString()} · Energy {Math.round(econ.energy)}%
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Open-World Menu"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded border border-[rgba(255,255,255,0.15)] bg-[#131b24] text-[#cbd5e1] hover:border-[#e5b869] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="flex flex-wrap gap-1.5 border-b border-[rgba(255,255,255,0.08)] bg-[#101720] px-4 py-2 text-xs font-semibold">
          {(
            [
              { id: 'shop', label: 'Shops & Services', Icon: ShoppingBag },
              { id: 'wallet', label: `Wallet & Bag (${econ.inventory.length})`, Icon: Wallet },
              { id: 'missions', label: 'Missions & Jobs', Icon: Target },
              { id: 'housing', label: 'Housing (Fictional)', Icon: Home },
              { id: 'status', label: 'City & Law Status', Icon: ShieldAlert },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                setFeedback(null);
              }}
              className={`flex cursor-pointer items-center gap-1.5 rounded border px-3 py-1.5 transition-colors ${
                effectiveTab === id
                  ? 'border-[#e5b869] bg-[#9e3b2b] text-white'
                  : 'border-[rgba(255,255,255,0.12)] bg-[#18222e] text-[#cbd5e1] hover:border-[rgba(229,184,105,0.45)] hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        {/* Transaction / Action Feedback Bar */}
        {feedback && (
          <div className="border-b border-[rgba(229,184,105,0.3)] bg-[#1b2b22] px-5 py-2 text-xs font-medium text-[#d1fae5]">
            {feedback}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {/* ================= TAB 1: SHOPS & SERVICES ================= */}
          {effectiveTab === 'shop' && (
            <div className="space-y-4">
              {displayBiz ? (
                <div className="rounded-md border border-[rgba(229,184,105,0.38)] bg-[#18222e] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 text-[10px] font-bold tracking-wider text-[#e5b869] uppercase">
                        <span>{displayBiz.category}</span>
                        <span>·</span>
                        <span>{displayBiz.sourceLabel}</span>
                      </div>
                      <h3 className="mt-0.5 text-base font-bold text-[#fffaf0]">
                        {displayBiz.name}
                      </h3>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <span
                        className={`rounded border px-2 py-0.5 font-semibold ${
                          engine.isBusinessOpenNow(displayBiz)
                            ? 'border-[#34d399] bg-[rgba(16,185,129,0.2)] text-[#a7f3d0]'
                            : 'border-[#f87171] bg-[rgba(185,28,28,0.25)] text-[#fecaca]'
                        }`}
                      >
                        {engine.isBusinessOpenNow(displayBiz) ? 'OPEN NOW' : 'CLOSED'} ·{' '}
                        {engine.formatBusinessHours(displayBiz)}
                      </span>
                    </div>
                  </div>
                  <p className="mt-1 text-[11px] text-[#94a3b8]">
                    All item prices and operating hours are balanced fictional gameplay values.
                  </p>

                  <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {displayBiz.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 rounded border border-[rgba(255,255,255,0.1)] bg-[#121a23] p-3"
                      >
                        <div>
                          <div className="text-xs font-bold text-[#fffaf0]">{item.name}</div>
                          <div className="mt-0.5 text-[11px] text-[#94a3b8]">
                            {item.description}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const res = engine.purchaseShopItem(displayBiz.id, item.id);
                            showMsg(res.message);
                          }}
                          className="shrink-0 cursor-pointer rounded bg-[#9e3b2b] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#b54533]"
                        >
                          Buy ₹{item.priceInr}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="text-xs text-[#cbd5e1]">
                  Walk near any verified OSM shop, fuel pump, roadside tea stall, or Mall of Dehradun counter and press [E].
                </div>
              )}

              <div>
                <div className="mb-2 text-[11px] font-bold tracking-wider text-[#e5b869] uppercase">
                  Nearby Interactive Businesses &amp; Fuel Stations ({allBusinesses.length} Mapped)
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {allBusinesses.slice(0, 12).map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between gap-2 rounded border border-[rgba(255,255,255,0.08)] bg-[#18222e] px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-[#f8f2e3]">{b.name}</div>
                        <div className="text-[10px] text-[#94a3b8]">
                          {b.category} · {b.isVerifiedOsm ? 'OSM Verified Name' : 'Fictional Gameplay Tenant'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          engine.navigateToWorldCoords(b.x, b.z + 7);
                          onClose();
                        }}
                        className="flex shrink-0 cursor-pointer items-center gap-1 rounded border border-[rgba(229,184,105,0.38)] bg-[#121a23] px-2 py-1 text-[10px] font-bold text-[#f2cf8d] uppercase hover:bg-[#1f2b38]"
                      >
                        <MapPin className="h-3 w-3" />
                        Go
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ================= TAB 2: WALLET & INVENTORY ================= */}
          {effectiveTab === 'wallet' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-md border border-[rgba(255,255,255,0.1)] bg-[#18222e] p-4">
                <h3 className="text-xs font-bold tracking-wider text-[#e5b869] uppercase">
                  Player Inventory ({econ.inventory.length})
                </h3>
                {econ.inventory.length === 0 ? (
                  <p className="mt-2 text-xs text-[#94a3b8]">
                    Your bag is empty. Visit shops, Mall of Dehradun food court, or roadside tea stalls to purchase snacks, water, or gear.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {econ.inventory.map((it) => (
                      <div
                        key={it.itemId}
                        className="flex items-center justify-between gap-2 rounded border border-[rgba(255,255,255,0.08)] bg-[#121a23] px-3 py-2"
                      >
                        <div>
                          <div className="text-xs font-bold text-white">
                            {it.name} <span className="text-[#e5b869]">×{it.quantity}</span>
                          </div>
                          <div className="text-[10px] text-[#94a3b8]">
                            {it.consumable
                              ? `Consumable${it.energyRestore ? ` · +${it.energyRestore} Energy` : ''}${it.staminaRestore ? ` · +${it.staminaRestore} Stamina` : ''}`
                              : 'Owned Gear / Keepsake'}
                          </div>
                        </div>
                        {it.consumable && (
                          <button
                            type="button"
                            onClick={() => {
                              const res = engine.useInventoryItem(it.itemId);
                              showMsg(res.message);
                            }}
                            className="cursor-pointer rounded bg-[#166534] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#15803d]"
                          >
                            Use
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-md border border-[rgba(255,255,255,0.1)] bg-[#18222e] p-4">
                <h3 className="text-xs font-bold tracking-wider text-[#e5b869] uppercase">
                  Recent Wallet Transactions (₹{econ.balanceInr.toLocaleString()})
                </h3>
                {econ.transactions.length === 0 ? (
                  <p className="mt-2 text-xs text-[#94a3b8]">
                    No transactions recorded yet. Complete missions, clean litter, or shop around Uttarakhand.
                  </p>
                ) : (
                  <div className="mt-3 max-h-64 space-y-1.5 overflow-y-auto pr-1">
                    {econ.transactions.map((tx) => (
                      <div
                        key={tx.id}
                        className="flex items-center justify-between gap-2 rounded bg-[#121a23] px-2.5 py-1.5 text-[11px]"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium text-[#e2e8f0]">{tx.label}</div>
                          <div className="font-mono text-[10px] text-[#94a3b8]">{tx.timestamp}</div>
                        </div>
                        <div
                          className={`shrink-0 font-mono font-bold ${
                            tx.amount >= 0 ? 'text-[#4ade80]' : 'text-[#fca5a5]'
                          }`}
                        >
                          {tx.amount >= 0 ? `+₹${tx.amount}` : `-₹${Math.abs(tx.amount)}`}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= TAB 3: MISSIONS & JOBS ================= */}
          {effectiveTab === 'missions' && (
            <div className="space-y-3">
              {telemetry.mission.activeMissionId && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#e5b869] bg-[#261d14] p-3.5">
                  <div>
                    <div className="text-[10px] font-bold tracking-wider text-[#fbbf24] uppercase">
                      Active Objective ({telemetry.mission.checkpointIndex}/
                      {telemetry.mission.totalCheckpoints})
                    </div>
                    <div className="text-sm font-bold text-white">
                      {telemetry.mission.activeMissionTitle}
                    </div>
                    <div className="text-xs text-[#fde68a]">
                      {telemetry.mission.objectiveText}
                      {telemetry.mission.distanceToTargetMeters !== null
                        ? ` · ${telemetry.mission.distanceToTargetMeters}m away`
                        : ''}
                      {telemetry.mission.timeRemainingSec !== null
                        ? ` · ${telemetry.mission.timeRemainingSec}s left`
                        : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {telemetry.mission.targetX !== null && telemetry.mission.targetZ !== null && (
                      <button
                        type="button"
                        onClick={() => {
                          engine.navigateToWorldCoords(
                            telemetry.mission.targetX!,
                            telemetry.mission.targetZ! + 14
                          );
                          onClose();
                        }}
                        className="cursor-pointer rounded border border-[#e5b869] bg-[#1a2430] px-2.5 py-1.5 text-[11px] font-bold text-[#fde68a] uppercase"
                      >
                        Go Near Target
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const res = engine.abandonMission();
                        showMsg(res.message);
                      }}
                      className="cursor-pointer rounded border border-[#f87171] bg-[#451a1a] px-2.5 py-1.5 text-[11px] font-bold text-[#fecaca] uppercase"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {missions.map((m) => {
                  const isDone = telemetry.mission.completedIds.includes(m.id);
                  const isActive = telemetry.mission.activeMissionId === m.id;
                  return (
                    <div
                      key={m.id}
                      className="flex flex-col justify-between rounded-md border border-[rgba(255,255,255,0.1)] bg-[#18222e] p-3.5"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 text-[10px] font-bold tracking-wider uppercase">
                          <span className="text-[#e5b869]">
                            {m.regionName} · {m.category}
                          </span>
                          <span className="font-mono text-[#4ade80]">Reward ₹{m.rewardInr}</span>
                        </div>
                        <h4 className="mt-1 text-sm font-bold text-white">{m.title}</h4>
                        <p className="mt-1 text-xs text-[#cbd5e1]">{m.description}</p>
                        <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] text-[#94a3b8]">
                          {m.repeatable && (
                            <span className="rounded bg-[#121a23] px-2 py-0.5 text-[#7dd3fc]">
                              Repeatable Job
                            </span>
                          )}
                          {m.timeLimitSec && (
                            <span className="flex items-center gap-1 rounded bg-[#121a23] px-2 py-0.5">
                              <Clock className="h-3 w-3" /> {Math.round(m.timeLimitSec / 60)} min limit
                            </span>
                          )}
                          {isDone && (
                            <span className="flex items-center gap-1 rounded bg-[#143322] px-2 py-0.5 text-[#86efac]">
                              <CheckCircle2 className="h-3 w-3" /> Completed
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="mt-3 flex justify-end border-t border-[rgba(255,255,255,0.08)] pt-2.5">
                        <button
                          type="button"
                          disabled={isActive || (isDone && !m.repeatable)}
                          onClick={() => {
                            const res = engine.startMission(m.id);
                            showMsg(res.message);
                          }}
                          className="cursor-pointer rounded bg-[#9e3b2b] px-3 py-1.5 text-[11px] font-bold text-white uppercase hover:bg-[#b54533] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          {isActive ? 'In Progress' : isDone && !m.repeatable ? 'Completed' : 'Start Mission'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ================= TAB 4: PLAYER HOUSING (FICTIONAL) ================= */}
          {effectiveTab === 'housing' && (
            <div className="space-y-4">
              <div className="rounded border border-[rgba(229,184,105,0.3)] bg-[#18222e] px-3.5 py-2 text-[11px] text-[#cbd5e1]">
                All properties below are strictly <strong>fictional in-game residences</strong> aligned to mapped residential neighborhoods. They are not real-world real estate listings.
              </div>

              {telemetry.interiorPropertyName && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#34d399] bg-[#132a20] p-3">
                  <div className="text-xs font-semibold text-[#d1fae5]">
                    Currently inside: <strong>{telemetry.interiorPropertyName}</strong>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        engine.restInProperty();
                        showMsg('Rested! Energy & Stamina restored to 100% and saved.');
                      }}
                      className="flex cursor-pointer items-center gap-1 rounded bg-[#15803d] px-3 py-1.5 text-xs font-bold text-white"
                    >
                      <BedDouble className="h-3.5 w-3.5" />
                      Rest &amp; Save
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        engine.exitPropertyInterior();
                        onClose();
                      }}
                      className="cursor-pointer rounded border border-[#e5b869] bg-[#18222e] px-3 py-1.5 text-xs font-bold text-[#f2cf8d]"
                    >
                      Exit to Street
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {properties.map((p) => {
                  const rec = econ.properties.find((r) => r.propertyId === p.id);
                  const isHighlighted = activeProperty?.id === p.id;
                  return (
                    <div
                      key={p.id}
                      className={`flex flex-col justify-between rounded-md border p-3.5 ${
                        isHighlighted
                          ? 'border-[#e5b869] bg-[#1f2b38]'
                          : 'border-[rgba(255,255,255,0.1)] bg-[#18222e]'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between text-[10px] font-bold tracking-wider uppercase">
                          <span className="text-[#e5b869]">
                            {p.regionName} · {p.rooms} Rooms · {p.parkingSlots} Parking
                          </span>
                          {rec && (
                            <span className="rounded bg-[#143322] px-2 py-0.5 text-[#86efac]">
                              {rec.mode.toUpperCase()}
                            </span>
                          )}
                        </div>
                        <h4 className="mt-1 text-sm font-bold text-white">{p.name}</h4>
                        <p className="mt-1 text-xs text-[#cbd5e1]">{p.description}</p>
                        <div className="mt-2 font-mono text-[11px] text-[#f2cf8d]">
                          Rent: ₹{p.rentPriceInr} · Buy: ₹{p.buyPriceInr}
                        </div>

                        {/* Furniture customization when owned or rented */}
                        {rec && (
                          <div className="mt-2.5 border-t border-[rgba(255,255,255,0.08)] pt-2">
                            <div className="mb-1.5 text-[10px] font-bold tracking-wider text-[#94a3b8] uppercase">
                              Customize Interior Furniture (Saved)
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {FURNITURE_OPTIONS.map((f) => {
                                const placed = rec.furniture.includes(f.id);
                                return (
                                  <button
                                    key={f.id}
                                    type="button"
                                    onClick={() => {
                                      const res = engine.togglePropertyFurniture(p.id, f.id);
                                      showMsg(res.message);
                                    }}
                                    className={`cursor-pointer rounded border px-2 py-0.5 text-[10px] font-semibold ${
                                      placed
                                        ? 'border-[#34d399] bg-[#143322] text-[#a7f3d0]'
                                        : 'border-[rgba(255,255,255,0.14)] bg-[#121a23] text-[#cbd5e1] hover:border-[#e5b869]'
                                    }`}
                                  >
                                    {placed ? '✓ ' : '+ '}
                                    {f.label} {!placed && `(₹${f.costInr})`}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(255,255,255,0.08)] pt-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            engine.navigateToWorldCoords(p.worldX, p.worldZ + 6);
                            onClose();
                          }}
                          className="flex cursor-pointer items-center gap-1 rounded border border-[rgba(255,255,255,0.16)] bg-[#121a23] px-2.5 py-1 text-[11px] font-semibold text-[#e2e8f0] hover:border-[#e5b869]"
                        >
                          <MapPin className="h-3 w-3 text-[#e5b869]" />
                          Visit
                        </button>

                        <div className="flex gap-1.5">
                          {rec ? (
                            <button
                              type="button"
                              onClick={() => {
                                const res = engine.enterPropertyInterior(p.id);
                                if (res.ok) onClose();
                                else showMsg(res.message);
                              }}
                              className="flex cursor-pointer items-center gap-1 rounded bg-[#166534] px-3 py-1.5 text-[11px] font-bold text-white uppercase hover:bg-[#15803d]"
                            >
                              <DoorOpen className="h-3.5 w-3.5" />
                              Enter Home
                            </button>
                          ) : confirmProp?.id === p.id ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  const res = engine.acquireProperty(p.id, confirmProp.mode);
                                  setConfirmProp(null);
                                  showMsg(res.message);
                                }}
                                className="cursor-pointer rounded bg-[#15803d] px-2.5 py-1 text-[11px] font-bold text-white uppercase"
                              >
                                Confirm {confirmProp.mode}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmProp(null)}
                                className="cursor-pointer rounded bg-[#334155] px-2 py-1 text-[11px] text-white"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => setConfirmProp({ id: p.id, mode: 'rent' })}
                                className="cursor-pointer rounded border border-[#e5b869] bg-[#1a2430] px-2.5 py-1 text-[11px] font-bold text-[#fde68a] uppercase"
                              >
                                Rent ₹{p.rentPriceInr}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmProp({ id: p.id, mode: 'buy' })}
                                className="cursor-pointer rounded bg-[#9e3b2b] px-2.5 py-1 text-[11px] font-bold text-white uppercase"
                              >
                                Buy ₹{p.buyPriceInr}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ================= TAB 5: CITY SYSTEMS, SANITATION & POLICE ================= */}
          {effectiveTab === 'status' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-md border border-[rgba(255,255,255,0.1)] bg-[#18222e] p-4">
                <h3 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-[#e5b869] uppercase">
                  <ShieldAlert className="h-4 w-4" />
                  Law Enforcement &amp; Wanted Status
                </h3>
                <div className="mt-2.5 space-y-2 text-xs text-[#cbd5e1]">
                  <div>
                    Wanted Level:{' '}
                    <strong className="text-[#fde047]">
                      {telemetry.police.wantedStars > 0
                        ? '★'.repeat(telemetry.police.wantedStars)
                        : 'Clear (0★)'}
                    </strong>{' '}
                    · State: <span className="uppercase">{telemetry.police.aiState}</span>
                  </div>
                  {telemetry.police.lastReason && (
                    <div className="rounded bg-[#2b1616] px-2.5 py-1.5 text-[#fecaca]">
                      Last Citation Cause: {telemetry.police.lastReason}
                    </div>
                  )}
                  <div className="text-[11px] text-[#94a3b8]">
                    Active Patrol Units Nearby: {telemetry.police.activeUnits} · Peaceful Mode:{' '}
                    {telemetry.police.peacefulMode ? 'ON' : 'OFF'}
                  </div>
                  {telemetry.police.wantedStars > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const res = engine.payPoliceFine();
                        showMsg(res.message);
                      }}
                      className="mt-2 cursor-pointer rounded bg-[#9e3b2b] px-3 py-1.5 text-xs font-bold text-white uppercase hover:bg-[#b54533]"
                    >
                      Pay Citation Fine (₹{telemetry.police.fineAmountInr}) &amp; Clear Wanted
                    </button>
                  )}
                </div>
              </div>

              <div className="rounded-md border border-[rgba(255,255,255,0.1)] bg-[#18222e] p-4">
                <h3 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-[#e5b869] uppercase">
                  <Sparkles className="h-4 w-4" />
                  Live World Simulation Telemetry
                </h3>
                <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11px] text-[#cbd5e1]">
                  <div className="rounded bg-[#121a23] p-2">
                    <div className="text-[#94a3b8]">DEM Terrain Chunks</div>
                    <div className="font-mono font-bold text-white">
                      {telemetry.terrainStats.activeTerrainChunks} chunks ·{' '}
                      {telemetry.terrainStats.activeTreesRendered} trees
                    </div>
                  </div>
                  <div className="rounded bg-[#121a23] p-2">
                    <div className="text-[#94a3b8]">Crowds &amp; Traffic</div>
                    <div className="font-mono font-bold text-white">
                      {telemetry.crowdStats.activeNpcs} NPCs ·{' '}
                      {telemetry.trafficStats.activeVehicles} vehicles
                    </div>
                  </div>
                  <div className="rounded bg-[#121a23] p-2">
                    <div className="text-[#94a3b8]">Animals &amp; Birds</div>
                    <div className="font-mono font-bold text-white">
                      {telemetry.wildlifeStats.activeAnimals} ground ·{' '}
                      {telemetry.wildlifeStats.activeBirds} birds
                    </div>
                  </div>
                  <div className="rounded bg-[#121a23] p-2">
                    <div className="text-[#94a3b8]">Sanitation &amp; Litter</div>
                    <div className="font-mono font-bold text-white">
                      {telemetry.sanitation.totalDisposed} binned · Carrying{' '}
                      {telemetry.sanitation.carryingLitterCount}
                    </div>
                  </div>
                  <div className="rounded bg-[#121a23] p-2">
                    <div className="text-[#94a3b8]">Bhaniyawala/Doiwala</div>
                    <div className="font-mono font-bold text-white">
                      {telemetry.villageStats.activeSettlementClusters} clusters ·{' '}
                      {telemetry.villageStats.simulatedFarms} farms
                    </div>
                  </div>
                  <div className="rounded bg-[#121a23] p-2">
                    <div className="text-[#94a3b8]">Performance &amp; Save</div>
                    <div className="font-mono font-bold text-white">
                      ~{telemetry.fpsEstimate} FPS · {telemetry.graphicsPreset.toUpperCase()}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
