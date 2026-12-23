"use client";
import { useIdioma } from '@/i18n/Idioma';

import { useMemo, useState } from "react";
import { isValidDateString } from "./slots";

const MAX_YEARS_AHEAD = 2;

function monthMatrix(year: number, month: number): (string | null)[][] {
  // semanas que arrancan en lunes
  const first = new Date(Date.UTC(year, month, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const cells: (string | null)[] = Array(offset).fill(null);
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push(`${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export function CalendarMulti({
  value,
  onChange,
  maxDates = 60,
}: {
  value: string[];
  onChange: (dates: string[]) => void;
  maxDates?: number;
}) {
  const { tr, locale } = useIdioma();
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    new Date(2024, 0, 1 + i).toLocaleDateString(locale, { weekday: 'short' }).slice(0, 2));
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());
  const [limitMsg, setLimitMsg] = useState<string | null>(null);

  const selected = useMemo(() => new Set(value), [value]);
  const weeks = useMemo(() => monthMatrix(year, month), [year, month]);

  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  function toggle(date: string) {
    setLimitMsg(null);
    if (!isValidDateString(date)) return;
    if (selected.has(date)) {
      onChange(value.filter((d) => d !== date));
    } else {
      if (value.length >= maxDates) {
        setLimitMsg(tr("Máximo {0} fechas", maxDates));
        return;
      }
      onChange([...value, date].sort());
    }
  }

  function nav(delta: number) {
    let m = month + delta;
    let y = year;
    if (m < 0) { m = 11; y--; }
    if (m > 11) { m = 0; y++; }
    const maxYear = now.getFullYear() + MAX_YEARS_AHEAD;
    if (y > maxYear || y < now.getFullYear() - 1) return;
    setYear(y);
    setMonth(m);
  }

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <button type="button" className="btn-ghost px-2 py-1" onClick={() => nav(-1)} aria-label={tr("Mes anterior")}>
          ←
        </button>
        <span className="text-sm font-semibold capitalize">
          {new Date(year, month, 1).toLocaleString(locale, { month: 'long' })} {year}
        </span>
        <button type="button" className="btn-ghost px-2 py-1" onClick={() => nav(1)} aria-label={tr("Mes siguiente")}>
          →
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {weekdays.map((w) => (
          <span key={w} className="text-[10px] font-medium text-gray-400">
            {w}
          </span>
        ))}
        {weeks.flat().map((date, i) => {
          if (!date) return <span key={`x${i}`} />;
          const isPast = date < todayIso;
          const isSel = selected.has(date);
          return (
            <button
              key={date}
              type="button"
              disabled={isPast}
              onClick={() => toggle(date)}
              aria-pressed={isSel}
              className={`h-9 rounded-lg text-sm transition ${
                isSel
                  ? "bg-indigo-600 font-semibold text-white"
                  : isPast
                    ? "text-gray-300"
                    : "text-gray-700 hover:bg-indigo-100"
              }`}
            >
              {Number(date.slice(8, 10))}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex items-center justify-between text-xs">
        <span className="text-gray-500">
          {value.length === 1 ? tr("1 fecha seleccionada") : tr("{0} fechas seleccionadas", value.length)}
        </span>
        <div className="flex items-center gap-2">
          {limitMsg && <span className="text-red-500">{limitMsg}</span>}
          {value.length > 0 && (
            <button type="button" className="text-gray-500 underline hover:text-gray-700" onClick={() => { onChange([]); setLimitMsg(null); }}>
              {tr("limpiar")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
