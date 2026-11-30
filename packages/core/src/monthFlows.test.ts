import { describe, expect, it } from 'vitest';
import {
  anchorBalance,
  balanceStatus,
  currentBalanceEstimate,
  endOfMonthProjection,
  openingBalance,
  recordBalanceCorrection,
  restoreBalanceCorrection,
  BALANCE_ANCHOR_NOTE,
  type BalanceSource,
} from './accountBalance.js';
import { formatEuros } from './euros.js';
import { monthFlows, paidFlows, preserveTransferAmounts, settleTransfer } from './monthFlows.js';
import { setExpensePaid, setTransferPaid } from './payments.js';
import { createMonthRecord, defaultSettings, ensureMonth, emptyState } from './state.js';
import type { MonthRecord } from './types.js';

const AT = '2026-10-05T19:00:00.000Z';

/** Deux salaires de 1 501 € à 40 % : 600,40 € chacun → affichés 601 € + 600 €. */
function oddMonth(): MonthRecord {
  const m = createMonthRecord('2026-10', defaultSettings());
  return {
    ...m,
    salaryACents: 150_100,
    salaryBCents: 150_100,
    expenses: [
      { id: 'e1', label: 'Loyer', amountCents: 80_050 },
      { id: 'e2', label: 'Box', amountCents: 2_050 },
      { id: 'e3', label: 'Eau', amountCents: 1_234 },
    ],
  };
}

describe('mouvements affichés du mois (monthFlows)', () => {
  it('virements et dépenses en euros entiers, totaux cohérents', () => {
    const f = monthFlows(oddMonth());
    expect(f.transferACents).toBe(60_100);
    expect(f.transferBCents).toBe(60_000);
    expect(f.transfersTotalCents).toBe(120_100);
    const rows = Object.values(f.expenseCents);
    rows.forEach((v) => expect(v % 100).toBe(0));
    expect(rows.reduce((a, b) => a + b, 0)).toBe(f.expensesTotalCents);
    expect(f.expensesTotalCents).toBe(83_300); // 833,34 € → 833 €
    expect(f.netCents).toBe(120_100 - 83_300);
  });

  it('cocher A seul : le solde bouge exactement de la ligne affichée', () => {
    const src = { months: [setTransferPaid(oddMonth(), 'A', true)] };
    const delta = currentBalanceEstimate(src, '2026-10') - openingBalance(src, '2026-10');
    expect(formatEuros(delta)).toBe(formatEuros(monthFlows(oddMonth()).transferACents));
    expect(delta).toBe(60_100);
  });

  it('cocher une dépense héritée avec centimes : même montant que sa ligne', () => {
    const m = setExpensePaid(oddMonth(), 'e3', true);
    const src = { months: [m] };
    expect(openingBalance(src, '2026-10') - currentBalanceEstimate(src, '2026-10')).toBe(monthFlows(m).expenseCents.e3);
  });

  it('tout coché = projection de fin de mois', () => {
    let m = setTransferPaid(setTransferPaid(oddMonth(), 'A', true), 'B', true);
    for (const id of ['e1', 'e2', 'e3']) m = setExpensePaid(m, id, true);
    const src = { months: [m] };
    expect(currentBalanceEstimate(src, '2026-10')).toBe(endOfMonthProjection(src, '2026-10'));
  });

  it('déduit les dépenses personnelles une seule fois et traite un remboursement comme un débit', () => {
    let m = createMonthRecord('2026-10', defaultSettings());
    m = { ...m, expenses: m.expenses.map((e) => e.id === 'rent' ? { ...e, payer: 'B' } : e) };
    const flows = monthFlows(m);
    expect(flows.transfers.B).toEqual({ targetCents: -10_000, recordedCents: 0, remainingCents: -10_000, personalExpenseCents: 130_000 });
    expect(flows.commonExpensesCents).toBe(54_500);
    expect(flows.netCents).toBe(23_500);

    m = setExpensePaid(m, 'rent', true);
    expect(paidFlows(m)).toEqual({ transfersCents: 0, expensesCents: 0 });
    m = settleTransfer(m, 'B', -10_000);
    expect(currentBalanceEstimate({ months: [m] }, m.monthKey)).toBe(-10_000);
    m = settleTransfer(m, 'A', 88_000);
    for (const expense of m.expenses) m = setExpensePaid(m, expense.id, true);
    expect(currentBalanceEstimate({ months: [m] }, m.monthKey)).toBe(flows.netCents);
  });

  it('garde le mouvement coché puis propose un ajustement signé après une modification', () => {
    const m = createMonthRecord('2026-10', defaultSettings());
    for (const paid of [setTransferPaid(m, 'B', true), settleTransfer(m, 'B', 120_000)]) {
      const updated: MonthRecord = { ...paid, expenses: [{ id: 'rent', label: 'Loyer', payer: 'B', amountCents: 130_000 }] };
      expect(paidFlows(updated).transfersCents).toBe(120_000);
      expect(monthFlows(updated).transfers.B.remainingCents).toBe(-130_000);
      expect(settleTransfer(updated, 'B', -10_000)).toBe(updated);
      const reconciled = settleTransfer(updated, 'B', -130_000);
      expect(paidFlows(reconciled).transfersCents).toBe(-10_000);
      expect(monthFlows(reconciled).transfers.B.remainingCents).toBe(0);
      expect(settleTransfer(reconciled, 'B', -130_000)).toBe(reconciled);
      expect(paidFlows(setTransferPaid(reconciled, 'B', false)).transfersCents).toBe(0);
    }
  });

  it('estime l’ancien virement d’après le salaire avant sa correction', () => {
    const m = setTransferPaid(oddMonth(), 'A', true);
    const updated = preserveTransferAmounts(m, { ...m, salaryACents: 160_000 });
    expect(monthFlows(updated).transfers.A).toMatchObject({ recordedCents: 60_100, remainingCents: 3_900 });
  });

  it('une correction héritée avec centimes est lue à l’euro', () => {
    const src = recordBalanceCorrection({ months: [oddMonth()] }, '2026-10', 12_345, { id: 'c', recordedAt: AT });
    expect(openingBalance(src, '2026-10')).toBe(12_300);
  });
});

describe('consulter un mois ne change pas le solde', () => {
  it('ensureMonth sur un mois passé jamais ouvert change le report (raison du mois virtuel du store)', () => {
    const base = ensureMonth(emptyState(), '2026-10');
    const before = currentBalanceEstimate(base, '2026-10');
    const viewed = ensureMonth(base, '2026-09');
    // Créer le mois l'ajoute au report : le store ne doit donc pas le créer à la consultation.
    expect(currentBalanceEstimate(viewed, '2026-10')).not.toBe(before);
    // Sans création (mois virtuel), le solde du mois courant est inchangé.
    expect(currentBalanceEstimate({ months: base.months }, '2026-10')).toBe(before);
  });
});

describe('ancrage des données d’avant le solde', () => {
  const list = ['2026-02', '2026-03', '2026-10'].map((k) => createMonthRecord(k, defaultSettings()));
  const bare = (months: MonthRecord[]): BalanceSource => ({ months });

  it('pose 0 € au début du mois courant quand il y a un historique', () => {
    const anchored = anchorBalance(bare(list), '2026-10', { id: 'a', recordedAt: AT });
    expect(anchored.balance?.corrections).toEqual([
      { id: 'a', monthKey: '2026-10', balanceCents: 0, recordedAt: AT, note: BALANCE_ANCHOR_NOTE },
    ]);
    expect(openingBalance(anchored, '2026-10')).toBe(0);
    expect(balanceStatus(anchored)).toEqual({ confirmed: false, sinceMonthKey: '2026-10' });
  });

  it('ne touche à rien si le solde existe déjà ou sans mois antérieur', () => {
    const withBalance = { months: list, balance: { corrections: [] } };
    expect(anchorBalance(withBalance, '2026-10', { id: 'a', recordedAt: AT })).toBe(withBalance);
    const fresh = { months: [list[2]!] };
    expect(anchorBalance(fresh, '2026-10', { id: 'a', recordedAt: AT })).toBe(fresh);
    expect(balanceStatus(fresh)).toEqual({ confirmed: false, sinceMonthKey: '2026-10' });
  });

  it('un vrai recalage confirme le solde', () => {
    const anchored = anchorBalance(bare(list), '2026-10', { id: 'a', recordedAt: AT });
    const real = recordBalanceCorrection(anchored, '2026-10', 150_000, { id: 'b', recordedAt: AT });
    expect(balanceStatus(real).confirmed).toBe(true);
  });
});

describe('restoreBalanceCorrection (annuler un recalage)', () => {
  it('réinsère la correction à l’identique, centimes et horodatage compris', () => {
    const old = { id: 'c1', monthKey: '2026-10', balanceCents: 12_345, recordedAt: '2026-09-01T08:00:00.000Z', note: 'x' };
    const src = recordBalanceCorrection({ months: [], balance: { corrections: [old] } }, '2026-10', 50_000, {
      id: 'c2',
      recordedAt: AT,
    });
    const back = restoreBalanceCorrection(src, old);
    expect(back.balance?.corrections).toEqual([old]);
  });

  it('refuse une correction invalide', () => {
    expect(() =>
      restoreBalanceCorrection({ months: [] }, { id: '', monthKey: '2026-10', balanceCents: 0, recordedAt: AT }),
    ).toThrow(RangeError);
  });
});
