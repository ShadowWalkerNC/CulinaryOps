/**
 * Adapters from Supabase row shapes → pure engine domain types.
 */
import type { CostIngredient } from '@culinaryops/food-cost-engine';
import type { Shift as LaborShift } from '@culinaryops/labor-engine';
import type { WasteEntry } from '@culinaryops/waste-engine';

export function toCostIngredients(
  rows: Array<{ name: string; quantity: number; unit: string; cost_per_unit: number }>
): CostIngredient[] {
  return rows.map((r) => ({
    name: r.name,
    quantity: Number(r.quantity),
    unit: r.unit,
    costPerUnit: Number(r.cost_per_unit),
  }));
}

/** Build a Date from a shift calendar date + time-of-day string. */
export function combineDateAndTime(date: string, time: string): Date {
  const t = time.length === 5 ? `${time}:00` : time;
  return new Date(`${date}T${t}`);
}

export function toLaborShift(row: {
  employee_id: string;
  shift_date: string;
  start_time: string;
  end_time: string;
  employees?: { role?: string; hourly_rate?: number; name?: string } | null;
}): LaborShift {
  return {
    employeeId: row.employee_id,
    role: row.employees?.role ?? 'unknown',
    startTime: combineDateAndTime(row.shift_date, row.start_time),
    endTime: combineDateAndTime(row.shift_date, row.end_time),
    hourlyRate: Number(row.employees?.hourly_rate ?? 0),
  };
}

export function toWasteEntries(
  rows: Array<{
    log_date: string;
    ingredient: string;
    quantity_grams: number;
    reason: WasteEntry['reason'];
    cost_per_gram: number;
  }>
): WasteEntry[] {
  return rows.map((r) => ({
    date: r.log_date,
    ingredient: r.ingredient,
    quantity: Number(r.quantity_grams),
    reason: r.reason,
    costPerGram: Number(r.cost_per_gram),
  }));
}

/** Hours between HH:MM[/SS] strings; supports overnight. */
export function hoursBetweenTimes(start: string, end: string): number {
  const parse = (t: string) => {
    const [h, m, s] = t.split(':').map(Number);
    return h * 60 + m + (s || 0) / 60;
  };
  let mins = parse(end) - parse(start);
  if (mins < 0) mins += 24 * 60;
  return Math.round((mins / 60) * 100) / 100;
}
