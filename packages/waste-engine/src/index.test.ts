import { describe, expect, it } from 'vitest';
import { summarizeWaste, wastePct, type WasteEntry } from './index';

const entries: WasteEntry[] = [
  {
    date: '2026-03-01',
    ingredient: 'salmon',
    quantity: 200,
    reason: 'spoilage',
    costPerGram: 0.05,
  },
  {
    date: '2026-03-02',
    ingredient: 'salmon',
    quantity: 100,
    reason: 'trim',
    costPerGram: 0.05,
  },
  {
    date: '2026-03-02',
    ingredient: 'herbs',
    quantity: 50,
    reason: 'spoilage',
    costPerGram: 0.1,
  },
];

describe('summarizeWaste', () => {
  it('totals grams and cost', () => {
    const s = summarizeWaste(entries);
    expect(s.totalGrams).toBe(350);
    expect(s.totalCost).toBe(20); // 10 + 5 + 5
  });

  it('ranks top wasted ingredients by cost', () => {
    const s = summarizeWaste(entries);
    expect(s.topWastedIngredients[0]?.ingredient).toBe('salmon');
    expect(s.topWastedIngredients[0]?.cost).toBe(15);
  });

  it('groups by reason', () => {
    const s = summarizeWaste(entries);
    expect(s.byReason.spoilage.grams).toBe(250);
    expect(s.byReason.trim.grams).toBe(100);
  });
});

describe('wastePct', () => {
  it('returns 0 when food cost is 0', () => {
    expect(wastePct(10, 0)).toBe(0);
  });

  it('computes percentage', () => {
    expect(wastePct(50, 1000)).toBe(5);
  });
});
