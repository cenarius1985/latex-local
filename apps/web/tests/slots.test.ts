import assert from "node:assert/strict";
import { test } from "vitest";
import {
  formatDateHeader,
  formatSlotInTz,
  generateSlots,
  slotSet,
  slotsPerDay,
  timesOfDay,
  validateConfig,
  zonedToUtc,
} from "../src/features/reuniones/slots";

const BASE = {
  dates: ["2026-08-31", "2026-09-02", "2026-09-04"], // lun, mié, vie
  timeStart: "09:00",
  timeEnd: "18:00",
  slotMinutes: 15,
  timezone: "America/Santiago",
};

test("slotsPerDay y timesOfDay", () => {
  assert.equal(slotsPerDay(BASE), 36);
  const t = timesOfDay(BASE);
  assert.equal(t.length, 36);
  assert.equal(t[0], "09:00");
  assert.equal(t[1], "09:15");
  assert.equal(t.at(-1), "17:45");
});

test("genera fechas × slots (108 según el documento ER)", () => {
  const slots = generateSlots(BASE);
  assert.equal(slots.length, 3 * 36); // 3 fechas × 36 slots = 108
  // el slot 12:00 local del viernes 4 sep existe y su hora local es 12:00
  const iso = zonedToUtc("2026-09-04", "12:00", BASE.timezone).toISOString();
  assert.ok(slots.includes(iso));
});

test("conversión exacta de hora de pared a UTC", () => {
  // 3 sep 2026, 12:00 America/Santiago → instante UTC esperado 16:00Z (UTC-4, DST aún no activo)
  const utc = zonedToUtc("2026-09-03", "12:00", "America/Santiago").toISOString();
  assert.ok(utc === "2026-09-03T16:00:00.000Z" || utc === "2026-09-03T15:00:00.000Z", utc);
  // Verificación dura con Intl: la hora de pared del instante devuelto debe ser 12:00
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Santiago",
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(new Date(utc));
  const h = parts.find((p) => p.type === "hour")!.value;
  const m = parts.find((p) => p.type === "minute")!.value;
  assert.equal(`${h}:${m}`, "12:00");
});

test("DST: slots únicos, ordenados y redondos", () => {
  // Ventana que cruza el cambio de hora de Chile (5→6 sep 2026: se adelanta 1 h)
  const cfg = { ...BASE, dates: ["2026-09-05", "2026-09-06"] };
  const slots = generateSlots(cfg);
  assert.equal(slots.length, new Set(slots).size, "sin duplicados");
  const sorted = [...slots].sort();
  assert.deepEqual(slots, sorted);
  for (const s of slots) {
    const d = new Date(s);
    assert.equal(d.getUTCSeconds(), 0);
    assert.equal(d.getUTCMinutes() % 15, 0);
  }
  assert.equal(slots.length, 2 * 36);
});

test("slotSet: membresía exacta para validar escrituras", () => {
  const set = slotSet(BASE);
  const valid = zonedToUtc("2026-09-02", "09:30", BASE.timezone).toISOString();
  assert.ok(set.has(valid));
  const invalid = zonedToUtc("2026-09-02", "09:30", "Europe/Madrid").toISOString();
  const validMadrid = zonedToUtc("2026-09-02", "10:00", "Europe/Madrid").toISOString();
  assert.ok(!set.has(invalid) || validMadrid === valid);
});

test("validateConfig rechaza configuraciones inválidas", () => {
  assert.equal(validateConfig({ ...BASE, dates: [] }).ok, false);
  assert.equal(validateConfig({ ...BASE, dates: ["2026-13-40"] }).ok, false);
  assert.equal(validateConfig({ ...BASE, timeStart: "18:00", timeEnd: "09:00" }).ok, false);
  assert.equal(validateConfig({ ...BASE, timeEnd: "18:10" }).ok, false); // no múltiplo de 15
  assert.equal(validateConfig({ ...BASE, slotMinutes: 20 }).ok, false);
  assert.equal(validateConfig({ ...BASE, timezone: "Mars/Olympus" }).ok, false);
  assert.equal(validateConfig({ ...BASE, dates: Array(61).fill("2026-09-01") }).ok, false);
  assert.equal(validateConfig(BASE).ok, true);
});

test("formatos legibles", () => {
  const iso = zonedToUtc("2026-09-03", "12:15", BASE.timezone).toISOString();
  const label = formatSlotInTz(iso, BASE.timezone);
  assert.match(label, /12:15/);
  assert.equal(formatDateHeader("2026-09-03"), "jue 3 sep");
});
