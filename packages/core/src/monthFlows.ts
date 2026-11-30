/**
 * Mouvements du mois en euros entiers. Chaque dépense est déduite une fois :
 * du virement prévu de son payeur personnel ou du solde du compte commun.
 * Un virement négatif est un remboursement depuis le compte commun.
 * Les montants cochés sont enregistrés pour distinguer le réalisé du prévu.
 */

import { computeMonthSummary } from './calculations.js';
import { roundEurosConsistent, splitRounded } from './euros.js';
import { isExpensePaid, isTransferPaid, recordedTransferCents, setTransferPaid } from './payments.js';
import type { MonthRecord, MonthRecordInput } from './types.js';

export interface TransferFlow {
  /** Montant prévu sur le mois, en centimes arrondis à l'euro. */
  targetCents: number;
  /** Total déjà coché, ou zéro si aucun mouvement n'est enregistré. */
  recordedCents: number;
  /** Ajustement nécessaire pour atteindre le montant prévu. */
  remainingCents: number;
  /** Dépenses du mois attribuées au compte personnel, payées ou prévues. */
  personalExpenseCents: number;
}

export interface MonthFlows {
  /** Virement d'A affiché (euros entiers, en centimes). */
  transferACents: number;
  /** Virement de B affiché. */
  transferBCents: number;
  /** A + B, remboursements déduits. */
  transfersTotalCents: number;
  transfers: Record<'A' | 'B', TransferFlow>;
  /** Montant affiché de chaque dépense, par id. */
  expenseCents: Record<string, number>;
  /** Σ des dépenses affichées (= total « Dépenses communes »). */
  expensesTotalCents: number;
  /** Dépenses à débiter du compte commun. */
  commonExpensesCents: number;
  /** Net du mois : virements signés − dépenses débitées du compte commun. */
  netCents: number;
}

function grossTransfers(month: MonthRecordInput) {
  const s = computeMonthSummary(month);
  return roundEurosConsistent(s.contributionACents, s.contributionBCents);
}

function transferFlow(month: MonthRecordInput, person: 'A' | 'B', grossCents: number, personalExpenseCents: number): TransferFlow {
  const targetCents = grossCents - personalExpenseCents;
  const recordedCents = recordedTransferCents(month, person, grossCents);
  return { targetCents, recordedCents, remainingCents: targetCents - recordedCents, personalExpenseCents };
}

/** Mouvements arrondis du mois (voir l'en-tête). */
export function monthFlows(month: MonthRecordInput): MonthFlows {
  const gross = grossTransfers(month);
  const rounded = splitRounded(month.expenses.map((e) => e.amountCents));
  const expenseCents: Record<string, number> = Object.create(null);
  const byPayer = { A: 0, B: 0, common: 0 };
  month.expenses.forEach((e, i) => {
    const v = rounded[i]!;
    expenseCents[e.id] = (expenseCents[e.id] ?? 0) + v;
    byPayer[e.payer ?? 'common'] += v;
  });
  const A = transferFlow(month, 'A', gross.aCents, byPayer.A);
  const B = transferFlow(month, 'B', gross.bCents, byPayer.B);
  const transfersTotalCents = A.targetCents + B.targetCents;
  return {
    transferACents: A.targetCents,
    transferBCents: B.targetCents,
    transfersTotalCents,
    transfers: { A, B },
    expenseCents,
    expensesTotalCents: byPayer.A + byPayer.B + byPayer.common,
    commonExpensesCents: byPayer.common,
    netCents: transfersTotalCents - byPayer.common,
  };
}

/** Enregistre le montant proposé. Si la vue est périmée, laisse le montant à confirmer. */
export function settleTransfer(month: MonthRecord, person: 'A' | 'B', displayedCents: number): MonthRecord {
  const flow = monthFlows(month).transfers[person];
  if (displayedCents === 0 || displayedCents !== flow.remainingCents) return month;
  return setTransferPaid(month, person, true, flow.targetCents);
}

/** Fige les anciennes cases avant une modification qui change leur contribution brute. */
export function preserveTransferAmounts(before: MonthRecord, after: MonthRecord): MonthRecord {
  const legacyA = isTransferPaid(before, 'A') && before.paid?.transferACents === undefined;
  const legacyB = isTransferPaid(before, 'B') && before.paid?.transferBCents === undefined;
  if (before === after || (!legacyA && !legacyB)) return after;
  const previous = grossTransfers(before);
  const next = grossTransfers(after);
  if (legacyA && previous.aCents !== next.aCents) after = setTransferPaid(after, 'A', true, previous.aCents);
  if (legacyB && previous.bCents !== next.bCents) after = setTransferPaid(after, 'B', true, previous.bCents);
  return after;
}

/**
 * Ce qui est déjà passé sur le compte ce mois-ci, d'après les cases cochées,
 * avec les montants affichés : `{ transfersCents, expensesCents }`.
 */
export function paidFlows(month: MonthRecordInput): { transfersCents: number; expensesCents: number } {
  const f = monthFlows(month);
  const transfersCents = f.transfers.A.recordedCents + f.transfers.B.recordedCents;
  let expensesCents = 0;
  const seen = new Set<string>();
  for (const e of month.expenses) {
    if (seen.has(e.id)) continue;
    seen.add(e.id);
    if ((e.payer ?? 'common') === 'common' && isExpensePaid(month, e.id)) expensesCents += f.expenseCents[e.id] ?? 0;
  }
  return { transfersCents, expensesCents };
}
