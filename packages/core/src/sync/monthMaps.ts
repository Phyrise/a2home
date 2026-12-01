/**
 * Mois et réglages du budget en « maps » (V5) : docs/SYNC_DESIGN.md §2.3.
 *
 * Un tableau est remplacé en bloc par une écriture : si AL change le loyer
 * pendant qu'AC ajoute une dépense, l'un effacerait l'autre. Les dépenses
 * (du mois et récurrentes) deviennent donc des maps `{ [id]: { label,
 * amountCents, order, payer? } }`. Les cases de paiement et les montants
 * enregistrés sont des champs distincts de `paid`.
 *
 * Relecture tolérante : une entrée incomplète (dépense supprimée par l'un,
 * modifiée en même temps par l'autre : seul le champ modifié subsiste) est
 * ignorée — la suppression l'emporte. Une map vide vaut « absente ».
 * Montants en centimes, inchangés. Fonctions pures ; la validation finale
 * reste celle de l'état (validateAppState).
 */

import { isPlainObject } from '../home/validationHelpers.js';
import { isExpensePayer, isTransferCents } from '../payments.js';
import { defaultSettings } from '../state.js';
import type { Expense, MonthPaid, MonthRecord, Settings } from '../types.js';
import { allocateOrders, sortByOrder } from './order.js';

/** Une dépense dans une map (l'id est la clé). */
export interface ExpenseEntry extends Omit<Expense, 'id'> {
  order: number;
}

/** Dépenses par id. */
export type ExpenseMap = Record<string, ExpenseEntry>;

/** Document d'un mois (`months/{YYYY-MM}`). */
export interface MonthDoc extends Omit<MonthRecord, 'expenses' | 'paid'> {
  expenses: ExpenseMap;
  paid?: MonthPaid;
}

/** Document des réglages du budget (`settings/budget`). */
export interface SettingsDoc extends Omit<Settings, 'recurringExpenses'> {
  recurringExpenses: ExpenseMap;
}

function knownRank(map: unknown, id: string): number | undefined {
  if (!isPlainObject(map)) return undefined;
  const entry = map[id];
  return isPlainObject(entry) && typeof entry.order === 'number' ? entry.order : undefined;
}

/**
 * Liste → map. Les rangs déjà écrits dans `known` (la map actuelle) sont
 * gardés quand l'ordre ne change pas ; les nouvelles dépenses se placent
 * entre leurs voisines. Pur.
 */
export function expensesToMap(list: readonly Expense[], known?: unknown): ExpenseMap {
  const orders = allocateOrders(list.map((e) => e.id), (id) => knownRank(known, id));
  const map: ExpenseMap = Object.create(null);
  list.forEach(({ id, label, amountCents, payer }, i) => {
    map[id] = { label, amountCents, order: orders[i]!, ...(payer === undefined ? {} : { payer }) };
  });
  return map;
}

/** Map → liste triée par `(order, id)` ; les entrées incomplètes sont ignorées. Pur. */
export function expensesFromMap(map: unknown): Expense[] {
  if (!isPlainObject(map)) return [];
  const entries: (Expense & { order: number })[] = [];
  for (const [id, entry] of Object.entries(map)) {
    if (!isPlainObject(entry)) continue;
    if (typeof entry.label !== 'string' || typeof entry.amountCents !== 'number' ||
      typeof entry.order !== 'number') continue;
    const expense: Expense = { id, label: entry.label, amountCents: entry.amountCents };
    if (isExpensePayer(entry.payer)) expense.payer = entry.payer;
    entries.push({ ...expense, order: entry.order });
  }
  return sortByOrder(entries).map(({ order: _order, ...expense }) => expense);
}

/** Copie d'une map sans les sous-objets vides (une map vide vaut « absente »). */
function compactPaid(value: unknown): MonthPaid | undefined {
  if (!isPlainObject(value)) return undefined;
  const out: MonthPaid = {};
  for (const key of ['transferA', 'transferB'] as const) {
    if (typeof value[key] !== 'boolean') continue;
    out[key] = value[key];
    const amountKey = `${key}Cents` as const;
    const cents = value[amountKey];
    if (out[key] && isTransferCents(cents)) out[amountKey] = cents;
  }
  if (isPlainObject(value.expenses)) {
    const expenses: Record<string, boolean> = Object.create(null);
    for (const [id, flag] of Object.entries(value.expenses)) {
      if (typeof flag === 'boolean') expenses[id] = flag;
    }
    if (Object.keys(expenses).length > 0) out.expenses = expenses;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Mois → document. `known` : le document actuel (rangs des dépenses). Pur. */
export function monthToDoc(month: MonthRecord, known?: unknown): MonthDoc {
  const { expenses, paid, ...rest } = month;
  const doc: MonthDoc = {
    ...rest,
    personA: { ...month.personA },
    personB: { ...month.personB },
    expenses: expensesToMap(expenses, isPlainObject(known) ? known.expenses : undefined),
  };
  if (paid !== undefined) {
    doc.paid = { ...paid };
    if (paid.expenses !== undefined) doc.paid.expenses = { ...paid.expenses };
  }
  return doc;
}

/**
 * Document → mois (forme d'entrée, à valider). Les cases « payée » d'une
 * dépense absente du mois sont laissées au validateur (qui les retire). Pur.
 */
export function monthFromDoc(doc: Record<string, unknown>): Record<string, unknown> {
  const { expenses, paid, ...rest } = doc;
  const month: Record<string, unknown> = { ...rest, expenses: expensesFromMap(expenses) };
  const compact = compactPaid(paid);
  if (compact !== undefined) month.paid = compact;
  return month;
}

/** Réglages → document. `known` : le document actuel (rangs). Pur. */
export function settingsToDoc(settings: Settings, known?: unknown): SettingsDoc {
  return {
    ...settings,
    personA: { ...settings.personA },
    personB: { ...settings.personB },
    recurringExpenses: expensesToMap(
      settings.recurringExpenses,
      isPlainObject(known) ? known.recurringExpenses : undefined,
    ),
  };
}

/** Document → réglages (forme d'entrée, à valider). Pur. */
export function settingsFromDoc(doc: Record<string, unknown>): Record<string, unknown> {
  const defaults = defaultSettings();
  return {
    ...defaults,
    ...doc,
    personA: isPlainObject(doc.personA) ? { ...defaults.personA, ...doc.personA } : doc.personA ?? defaults.personA,
    personB: isPlainObject(doc.personB) ? { ...defaults.personB, ...doc.personB } : doc.personB ?? defaults.personB,
    recurringExpenses: doc.recurringExpenses === undefined
      ? defaults.recurringExpenses
      : expensesFromMap(doc.recurringExpenses),
  };
}
