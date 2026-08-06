import { describe, expect, it } from 'vitest';
import { calcVariance, costRecipe, type CostIngredient } from './index';

const ings: CostIngredient[] = [
  { name: 'flour', quantity: 100, unit: 'g', costPerUnit: 0.01 },
  { name: 'butter', quantity: 50, unit: 'g', costPerUnit: 0.02 },
];

describe('costRecipe', () => {
  it('costs ingredients and food cost % for one serving', () => {
    const result = costRecipe(ings, 10, 1);
    expect(result.totalCost).toBe(2);
    expect(result.costPerServing).toBe(2);
    expect(result.foodCostPct).toBe(20);
  });

  it('defaults servings to 1', () => {
    const result = costRecipe(ings, 10);
    expect(result.foodCostPct).toBe(20);
  });

  it('splits cost across servings', () => {
    const result = costRecipe(ings, 5, 2);
    expect(result.costPerServing).toBe(1);
    expect(result.foodCostPct).toBe(20);
  });

  it('returns 0 food cost % when menu price is 0', () => {
    expect(costRecipe(ings, 0).foodCostPct).toBe(0);
  });
});

describe('calcVariance', () => {
  it('marks ok under 2%', () => {
    expect(calcVariance(100, 101).status).toBe('ok');
  });

  it('marks warn at 2%+', () => {
    expect(calcVariance(100, 103).status).toBe('warn');
  });

  it('marks alert at 5%+', () => {
    expect(calcVariance(100, 106).status).toBe('alert');
  });
});
