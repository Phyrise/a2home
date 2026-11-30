/**
 * « À payer ce mois » : quelles lignes, et combien sont cochées (simple
 * comptage des cases de @a2/core, aucun calcul financier).
 */
import { isExpensePaid, isTransferPaid, monthFlows, type MonthFlows, type MonthRecord } from '@a2/core';

/** Ce qui est à payer ce mois : les deux virements, puis chaque dépense non nulle (ou déjà cochée). */
export function payableExpenses(month: MonthRecord): MonthRecord['expenses'] {
  return month.expenses.filter((e) => e.amountCents > 0 || isExpensePaid(month, e.id));
}

/** Progression « n sur total payés » (présentation : simple comptage des cases). */
export function paymentProgress(month: MonthRecord, flows: MonthFlows = monthFlows(month)): { done: number; total: number } {
  const expenses = payableExpenses(month);
  let total = expenses.length;
  let done = expenses.filter((e) => isExpensePaid(month, e.id)).length;
  for (const who of ['A', 'B'] as const) {
    const paid = isTransferPaid(month, who);
    const flow = flows.transfers[who];
    if (paid || flow.targetCents !== 0) total += 1;
    if (paid && flow.remainingCents === 0) done += 1;
  }
  return { done, total };
}
