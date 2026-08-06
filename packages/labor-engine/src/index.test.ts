import { describe, expect, it } from 'vitest';
import { laborCostPct, shiftCost, shiftHours, summarizeLabor, type Shift } from './index';

function shift(partial: Partial<Shift> & Pick<Shift, 'startTime' | 'endTime'>): Shift {
  return {
    employeeId: 'e1',
    role: 'line',
    hourlyRate: 20,
    ...partial,
  };
}

describe('shiftHours', () => {
  it('computes same-day hours', () => {
    const s = shift({
      startTime: new Date('2026-03-26T08:00:00'),
      endTime: new Date('2026-03-26T16:00:00'),
    });
    expect(shiftHours(s)).toBe(8);
  });

  it('handles overnight shifts', () => {
    const s = shift({
      startTime: new Date('2026-03-26T22:00:00'),
      endTime: new Date('2026-03-26T06:00:00'),
    });
    expect(shiftHours(s)).toBe(8);
  });
});

describe('shiftCost / summarizeLabor', () => {
  it('costs a single shift', () => {
    const s = shift({
      startTime: new Date('2026-03-26T08:00:00'),
      endTime: new Date('2026-03-26T12:00:00'),
      hourlyRate: 25,
    });
    expect(shiftCost(s)).toBe(100);
  });

  it('aggregates by role', () => {
    const shifts = [
      shift({
        role: 'line',
        startTime: new Date('2026-03-26T08:00:00'),
        endTime: new Date('2026-03-26T12:00:00'),
        hourlyRate: 20,
      }),
      shift({
        role: 'prep',
        startTime: new Date('2026-03-26T08:00:00'),
        endTime: new Date('2026-03-26T10:00:00'),
        hourlyRate: 18,
      }),
    ];
    const summary = summarizeLabor(shifts);
    expect(summary.totalHours).toBe(6);
    expect(summary.totalCost).toBe(116);
    expect(summary.coverageByRole.line).toBe(4);
    expect(summary.coverageByRole.prep).toBe(2);
  });
});

describe('laborCostPct', () => {
  it('returns 0 when revenue is 0', () => {
    expect(laborCostPct(100, 0)).toBe(0);
  });

  it('computes percentage', () => {
    expect(laborCostPct(280, 1000)).toBe(28);
  });
});
