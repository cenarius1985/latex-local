"use client";
import { useIdioma } from '@/i18n/Idioma';

import { useMemo, useRef } from "react";
import { formatDateHeader, timesOfDay, zonedToUtc } from "./slots";
import type { EventConfig as EventConfigDTO } from "./slots";

export type AvailabilityGridProps = {
  mode: "paint" | "heatmap";
  config: EventConfigDTO;
  /** paint: slots seleccionados (ISO UTC) */
  selected?: Set<string>;
  onPaintSlot?: (slot: string, value: boolean) => void;
  onStrokeEnd?: () => void;
  /** heatmap: conteo por slot (ISO UTC) */
  counts?: Map<string, number>;
  bestSlots?: Set<string>;
  showNumbers?: boolean;
  disabled?: boolean;
};

type Stroke = { value: boolean; seen: Set<string> };

/**
 * Grilla de disponibilidad: filas = horas, columnas = fechas.
 * Pointer events unificados (mouse + touch) con touch-action: none dentro de
 * la grilla; accesible por teclado (flechas + espacio/enter).
 */
export function AvailabilityGrid({
  mode,
  config,
  selected,
  onPaintSlot,
  onStrokeEnd,
  counts,
  bestSlots,
  showNumbers = true,
  disabled = false,
}: AvailabilityGridProps) {
  const { tr, locale } = useIdioma();
  const times = useMemo(() => timesOfDay(config), [config]);
  const stroke = useRef<Stroke | null>(null);
  const cellRefs = useRef(new Map<string, HTMLButtonElement>());

  // isos[timeIndex][dateIndex] — conversión tz-safe hecha una vez
  const isos = useMemo(
    () =>
      times.map((t) =>
        config.dates.map((d) => zonedToUtc(d, t, config.timezone).toISOString()),
      ),
    [times, config],
  );

  const maxCount = useMemo(() => Math.max(0, ...(counts ? [...counts.values()] : [0])), [counts]);

  function applyPaint(iso: string) {
    if (!stroke.current) return;
    onPaintSlot?.(iso, stroke.current.value);
  }

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (disabled || mode !== "paint") return;
    const cell = (e.target as Element).closest("[data-slot]");
    if (!cell) return;
    e.preventDefault();
    const iso = cell.getAttribute("data-slot")!;
    const value = !(selected?.has(iso) ?? false);
    stroke.current = { value, seen: new Set([iso]) };
    applyPaint(iso);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!stroke.current) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (!e.currentTarget.contains(el)) return;
    const iso = el?.closest("[data-slot]")?.getAttribute("data-slot");
    if (iso && !stroke.current.seen.has(iso)) {
      stroke.current.seen.add(iso);
      applyPaint(iso);
    }
  }

  function endStroke(e: React.PointerEvent<HTMLDivElement>) {
    if (!stroke.current) return;
    stroke.current = null;
    onStrokeEnd?.();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // el pointer ya fue liberado
    }
  }

  function onCellKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, ti: number, di: number) {
    const move = (nt: number, nd: number) => {
      if (nt < 0 || nt >= times.length || nd < 0 || nd >= config.dates.length) return;
      cellRefs.current.get(`${nt}:${nd}`)?.focus();
    };
    if (e.key === "ArrowDown") { e.preventDefault(); move(ti + 1, di); }
    else if (e.key === "ArrowUp") { e.preventDefault(); move(ti - 1, di); }
    else if (e.key === "ArrowRight") { e.preventDefault(); move(ti, di + 1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); move(ti, di - 1); }
  }

  function onCellClick(e: React.MouseEvent<HTMLButtonElement>, iso: string) {
    // mouse/touch ya aplicaron el cambio vía pointer events; este click
    // solo sirve para teclado (detail === 0)
    if (e.detail > 0 || disabled) return;
    onPaintSlot?.(iso, !(selected?.has(iso) ?? false));
    onStrokeEnd?.();
  }

  const cornerClasses = "sticky left-0 z-30 bg-white";

  return (
    <div
      className={`select-none overflow-auto rounded-xl ring-1 ring-gray-200 ${
        mode === "paint" && !disabled ? "touch-none" : ""
      } max-h-[70vh]`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endStroke}
      onPointerCancel={endStroke}
      role="group"
      aria-label={tr("Grilla de disponibilidad")}
    >
      <table className="border-separate border-spacing-0">
        <thead>
          <tr>
            <th className={`${cornerClasses} min-w-[3.5rem] border-b border-r border-gray-200 bg-white p-1 text-[10px] font-normal text-gray-400`}>
              {tr("hora")}
            </th>
            {config.dates.map((d) => (
              <th
                key={d}
                className="sticky top-0 z-20 min-w-[4.2rem] border-b border-r border-gray-200 bg-white p-1.5 text-xs font-semibold text-gray-700"
              >
                {formatDateHeader(d, locale)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {times.map((t, ti) => (
            <tr key={t}>
              <th
                className={`${cornerClasses} border-b border-r border-gray-200 p-1 text-right text-[11px] leading-none ${
                  t.endsWith(":00")
                    ? "font-semibold text-gray-700"
                    : t.endsWith(":30")
                      ? "font-normal text-gray-400"
                      : "font-normal text-gray-300"
                }`}
              >
                {t.endsWith(":00") || t.endsWith(":30") ? t : "·"}
              </th>
              {config.dates.map((d, di) => {
                const iso = isos[ti][di];
                const label = `${formatDateHeader(d, locale)}, ${t} (${tr("hora del evento")})`;
                if (mode === "heatmap") {
                  const count = counts?.get(iso) ?? 0;
                  const intensity = maxCount > 0 ? count / maxCount : 0;
                  const isBest = (bestSlots?.has(iso) ?? false) && count > 0;
                  return (
                    <td
                      key={d}
                      data-slot={iso}
                      title={count > 0 ? `${count} disponible(s)` : tr("sin disponibilidad")}
                      className={`h-7 w-11 border-b border-r border-gray-100 p-0 text-center text-[10px] font-semibold md:h-8 ${
                        isBest ? tr("outline outline-2 -outline-offset-2 outline-green-500") : ""
                      }`}
                      style={{
                        backgroundColor:
                          count > 0 ? `rgba(79, 70, 229, ${0.12 + intensity * 0.75})` : undefined,
                        color: intensity > 0.55 ? "#fff" : "#334155",
                      }}
                    >
                      {showNumbers && count > 0 ? count : ""}
                    </td>
                  );
                }
                const isSelected = selected?.has(iso) ?? false;
                return (
                  <td key={d} className="h-7 w-11 border-b border-r border-gray-100 p-0 md:h-8">
                    <button
                      ref={(el) => {
                        if (el) cellRefs.current.set(`${ti}:${di}`, el);
                        else cellRefs.current.delete(`${ti}:${di}`);
                      }}
                      type="button"
                      data-slot={iso}
                      disabled={disabled}
                      aria-pressed={isSelected}
                      aria-label={label}
                      tabIndex={ti === 0 && di === 0 ? 0 : -1}
                      onKeyDown={(e) => onCellKeyDown(e, ti, di)}
                      onClick={(e) => onCellClick(e, iso)}
                      className={`h-full w-full ${isSelected ? "bg-indigo-600" : "bg-white hover:bg-indigo-100"} ${
                        disabled ? "cursor-not-allowed" : "cursor-pointer"
                      }`}
                    />
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
