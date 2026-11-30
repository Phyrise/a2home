/**
 * Paiements du mois (V4) : cases à cocher « virement d'AL fait »,
 * « virement d'AC fait », « loyer payé »… Remises à zéro chaque mois (un
 * nouveau mois naît sans rien de coché : `createMonthRecord` ne copie jamais
 * `paid`). Fonctions pures.
 *
 * Représentation minimale : seule une case cochée est écrite (`true`) ;
 * décocher retire la clé, et `paid` disparaît quand plus rien n'est coché.
 * Un JSON existant (même avec des `false`) est rechargé à l'identique.
 */

import type { ExpensePayer, MonthPaid, MonthRecord } from './types.js';

export function isExpensePayer(value: unknown): value is ExpensePayer {
  return value === 'common' || value === 'A' || value === 'B';
}

/** Les montants de virement affichés sont des euros entiers signés. */
export function isTransferCents(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value % 100 === 0;
}

function compact(paid: MonthPaid): MonthPaid | undefined {
  const out: MonthPaid = {};
  for (const key of ['transferA', 'transferB'] as const) {
    if (paid[key] !== true) continue;
    out[key] = true;
    const amountKey = `${key}Cents` as const;
    const cents = paid[amountKey];
    if (cents !== undefined) out[amountKey] = cents;
  }
  const expenses: Record<string, boolean> = Object.create(null);
  let any = false;
  for (const [id, value] of Object.entries(paid.expenses ?? {})) {
    if (value === true) {
      expenses[id] = true;
      any = true;
    }
  }
  if (any) out.expenses = expenses;
  return out.transferA || out.transferB || out.expenses ? out : undefined;
}

function withPaid<T extends MonthRecord>(month: T, paid: MonthPaid): T {
  const next = compact(paid);
  const { paid: _previous, ...rest } = month;
  return (next === undefined ? rest : { ...rest, paid: next }) as T;
}

/** Vrai si le virement de la personne est coché pour ce mois. */
export function isTransferPaid(month: Pick<MonthRecord, 'paid'>, person: 'A' | 'B'): boolean {
  return month.paid?.[`transfer${person}`] === true;
}

/** Les anciennes cases cochées correspondaient au montant de la contribution brute. */
export function recordedTransferCents(month: Pick<MonthRecord, 'paid'>, person: 'A' | 'B', legacyCents: number): number {
  return isTransferPaid(month, person) ? month.paid?.[`transfer${person}Cents`] ?? legacyCents : 0;
}

/** Vrai si la dépense est cochée « payée » pour ce mois. */
export function isExpensePaid(month: Pick<MonthRecord, 'paid'>, expenseId: string): boolean {
  const expenses = month.paid?.expenses;
  return expenses !== undefined && Object.hasOwn(expenses, expenseId) && expenses[expenseId] === true;
}

/**
 * Coche / décoche le virement de A ou B. Sans changement → même référence.
 */
export function setTransferPaid<T extends MonthRecord>(month: T, person: 'A' | 'B', paid: boolean, cents?: number): T {
  const key = `transfer${person}` as const;
  const amountKey = `${key}Cents` as const;
  if (isTransferPaid(month, person) === paid && (!paid || cents === undefined || month.paid?.[amountKey] === cents)) return month;
  const next = { ...month.paid, [key]: paid };
  if (paid && cents !== undefined) next[amountKey] = cents;
  return withPaid(month, next);
}

/**
 * Coche / décoche une dépense du mois. Dépense inconnue du mois ou sans
 * changement → même référence.
 */
export function setExpensePaid<T extends MonthRecord>(month: T, expenseId: string, paid: boolean): T {
  if (!month.expenses.some((e) => e.id === expenseId)) return month;
  if (isExpensePaid(month, expenseId) === paid) return month;
  return withPaid(month, {
    ...month.paid,
    expenses: { ...month.paid?.expenses, [expenseId]: paid },
  });
}

/**
 * Nettoyage : retire des cases cochées les dépenses qui n'existent plus dans
 * le mois (dépense retirée, « Appliquer au mois affiché »). Rien à retirer →
 * même référence.
 */
export function prunePaidExpenses<T extends MonthRecord>(month: T): T {
  const expenses = month.paid?.expenses;
  if (expenses === undefined) return month;
  const ids = new Set(month.expenses.map((e) => e.id));
  const stale = Object.keys(expenses).filter((id) => !ids.has(id));
  if (stale.length === 0) return month;
  const kept: Record<string, boolean> = Object.create(null);
  for (const [id, value] of Object.entries(expenses)) if (ids.has(id)) kept[id] = value;
  return withPaid(month, { ...month.paid, expenses: kept });
}

/**
 * Montants cochés du mois, en centimes : virements faits (contributions des
 * personnes cochées) et dépenses payées.
 */
export function paidTotals(
  month: Pick<MonthRecord, 'paid' | 'expenses'>,
  contributions: { aCents: number; bCents: number },
): { transfersCents: number; expensesCents: number } {
  const transfersCents = recordedTransferCents(month, 'A', contributions.aCents)
    + recordedTransferCents(month, 'B', contributions.bCents);
  let expensesCents = 0;
  for (const e of month.expenses) {
    if ((e.payer ?? 'common') === 'common' && isExpensePaid(month, e.id)) expensesCents += e.amountCents;
  }
  return { transfersCents, expensesCents };
}
