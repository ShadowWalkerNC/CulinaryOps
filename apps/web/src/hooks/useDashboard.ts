import { useQuery } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { laborCostPct, summarizeLabor } from '@culinaryops/labor-engine';
import { costRecipe } from '@culinaryops/food-cost-engine';
import { summarizeWaste } from '@culinaryops/waste-engine';
import { toCostIngredients, toLaborShift, toWasteEntries } from '../lib/adapters';

export function useDashboard() {
  return useQuery({
    queryKey: ['dashboard'],
    queryFn: async () => {
      const weekAgo = new Date();
      weekAgo.setDate(weekAgo.getDate() - 7);
      const since = weekAgo.toISOString().split('T')[0];

      const [shiftsRes, menuRes, wastesRes, openPOsRes] = await Promise.all([
        supabase
          .from('shifts')
          .select('*, employees(hourly_rate, role, name)')
          .gte('shift_date', since),
        supabase
          .from('menu_items')
          .select('*, menu_item_ingredients(*)')
          .eq('active', true),
        supabase
          .from('waste_logs')
          .select('*')
          .gte('log_date', since),
        supabase
          .from('purchase_orders')
          .select('id', { count: 'exact', head: true })
          .in('status', ['draft', 'sent']),
      ]);

      if (shiftsRes.error) throw shiftsRes.error;
      if (menuRes.error) throw menuRes.error;
      if (wastesRes.error) throw wastesRes.error;
      if (openPOsRes.error) throw openPOsRes.error;

      const laborSummary = summarizeLabor((shiftsRes.data ?? []).map(toLaborShift));
      const totalRevEst = shiftsRes.data && shiftsRes.data.length > 0
        ? laborSummary.totalCost * 3.5
        : 0; // rough 28% labor target
      const laborPct = totalRevEst > 0 ? laborCostPct(laborSummary.totalCost, totalRevEst) : null;

      const items = menuRes.data ?? [];
      const allCosts = items.map((item) =>
        costRecipe(toCostIngredients(item.menu_item_ingredients ?? []), Number(item.menu_price), 1)
      );
      const avgFoodCostPct =
        allCosts.length > 0
          ? allCosts.reduce((a, c) => a + c.foodCostPct, 0) / allCosts.length
          : null;

      const wasteSummary = summarizeWaste(toWasteEntries(wastesRes.data ?? []));

      return {
        laborPct,
        avgFoodCostPct,
        wasteCost: wasteSummary.totalCost,
        wasteGrams: wasteSummary.totalGrams,
        openPOs: openPOsRes.count ?? 0,
      };
    },
    refetchInterval: 60_000,
  });
}
