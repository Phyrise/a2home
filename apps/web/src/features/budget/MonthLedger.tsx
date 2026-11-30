/**
 * « Ce mois-ci » (V4.1) : UN seul bloc qui remplace « Dépenses communes » et
 * « À payer ce mois ». D'abord les deux virements (case « fait »), puis
 * chaque dépense sur une ligne : case « payé », libellé renommable, montant
 * (toucher → AmountPad), retirer (annulable). « Ajouter une dépense » en bas.
 * En-tête : total des dépenses et progression discrète « 3 sur 7 payés ».
 *
 * Cocher / décocher = le Sans-Visage suit le compte (useFeeding). Montants
 * des virements et des cases : `monthFlows` (@a2/core), les mêmes que ceux
 * qu'additionne le solde. Une dépense à 0 € n'a rien à payer : pas de case.
 */
import type { MonthFlows, MonthRecord } from '@a2/core';
import { formatEuros, isExpensePaid, isTransferPaid, monthKeyToLabel } from '@a2/core';
import { Fragment, useState } from 'react';
import { useApp } from '../../state/store';
import { AmountField, Button, Checkbox, IconButton, InlineTextField, NBSP, cx, fr, useToast } from '../../ui';
import { expenseShortcuts, type ShortcutSource } from './amountShortcuts';
import { Konpeito, SusuwatariEmpty } from './chihiro/Susuwatari';
import type { Feeding } from './chihiro/feeding';
import { ExpensePayerField } from './ExpensePayerField';
import { LedgerAddForm } from './LedgerAddForm';
import { paymentProgress } from './paymentItems';
import './payments.css';
import './paybook.css';

function of(name: string): string {
  return /^[aeiouyhâàéèêîïôûAEIOUYHÂÀÉÈÊÎÏÔÛ]/u.test(name) ? `d’${name}` : `de${NBSP}${name}`;
}

function TransferRow({ label, checkLabel, tone, cents, paid, onToggle, adjustment = false, describedBy }: {
  label: string;
  checkLabel: string;
  tone: 'a' | 'b';
  cents: number;
  paid: boolean;
  onToggle: (origin: { x: number; y: number }) => void;
  adjustment?: boolean;
  describedBy?: string;
}) {
  return (
    <li
      className={cx('paybook-row', 'paybook-row--transfer', `paybook-row--${tone}`, paid && 'is-paid')}
      data-testid={adjustment ? `pay-adjustment-${tone}` : `pay-transfer-${tone}`}
    >
      <Checkbox checked={paid} label={checkLabel} tone={tone} size="sm" onToggle={onToggle} describedBy={describedBy} />
      <span className="paybook-row__name">
        <span className="paybook-row__dot" aria-hidden="true" />
        <span className="paybook-row__label">{label}</span>
      </span>
      <span className="paybook-row__amount paybook-row__amount--static amount" id={describedBy}>{formatEuros(Math.abs(cents))}</span>
    </li>
  );
}

export function MonthLedger({
  month,
  flows,
  feed,
  source,
}: {
  month: MonthRecord;
  /** Montants affichés du mois (euros entiers, totaux cohérents). */
  flows: MonthFlows;
  feed: Feeding['feed'];
  source: ShortcutSource;
}) {
  const { setTransferPaid, setExpensePaid, renameExpense, setExpenseAmount, setExpensePayer, removeExpense, addExpense, restoreExpense } = useApp();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const key = month.monthKey;
  const monthLabel = monthKeyToLabel(key);
  const { done, total } = paymentProgress(month, flows);
  const allDone = total > 0 && done === total;

  const toggle = (kind: 'transfer' | 'expense', write: (paid: boolean) => boolean, paid: boolean, origin: { x: number; y: number }) => {
    const next = !paid;
    if (write(next)) feed(origin, { kind, paid: next });
  };

  const remove = (id: string) => {
    const index = month.expenses.findIndex((e) => e.id === id);
    const expense = month.expenses[index];
    if (!expense) return;
    // Annuler la remet à l'identique : même id, même place, cochée si elle l'était.
    const paid = isExpensePaid(month, id);
    removeExpense(key, id);
    toast.show({
      message: fr(`Dépense retirée : ${expense.label}`),
      icon: 'trash',
      action: { label: 'Annuler', onClick: () => restoreExpense(key, expense, index, paid) },
    });
  };

  const transfers = [
    { who: 'A' as const, tone: 'a' as const, name: month.personA.name, flow: flows.transfers.A },
    { who: 'B' as const, tone: 'b' as const, name: month.personB.name, flow: flows.transfers.B },
  ];

  return (
    <div className="sheet-section paybook" data-testid="month-ledger">
      <div className="section-head paybook__head">
        <h2 className="section-title">Ce mois-ci</h2>
        <span className="paybook__total">
          Dépenses{' '}
          <strong className="amount" data-testid="ledger-expenses-total">
            {formatEuros(flows.expensesTotalCents)}
          </strong>
        </span>
      </div>
      <div className="paybook__progress">
        <div className="payments__bar" aria-hidden="true">
          <span style={{ transform: `scaleX(${total === 0 ? 0 : done / total})` }} />
        </div>
        <span className={cx('payments__progress', allDone && 'is-done')} data-testid="payments-progress" aria-live="polite">
          {allDone ? 'Tout est payé' : `${done}${NBSP}sur${NBSP}${total} payés`}
        </span>
      </div>

      {transfers.some((t) => t.flow.targetCents !== 0 || isTransferPaid(month, t.who)) && (
        <ul className="paybook-list" aria-label="Virements avec le compte commun">
          {transfers.map((t) => {
            const paid = isTransferPaid(month, t.who);
            const cents = paid ? t.flow.recordedCents : t.flow.targetCents;
            if (!paid && cents === 0) return null;
            const label = cents < 0 ? `Remboursement à ${t.name}` : `Virement ${of(t.name)}`;
            const remaining = t.flow.remainingCents;
            const adjustmentLabel = remaining < 0 ? `À rembourser à ${t.name}` : `Complément à verser par ${t.name}`;
            return (
              <Fragment key={t.who}>
                <TransferRow
                  label={cents === 0 ? `Virements ${of(t.name)} enregistrés` : label}
                  checkLabel={cents < 0 ? `${label} reçu` : `${label} fait`}
                  tone={t.tone}
                  cents={cents}
                  paid={paid}
                  describedBy={`transfer-${key}-${t.tone}-amount`}
                  onToggle={(origin) => toggle('transfer', (p) => setTransferPaid(key, t.who, p, cents), paid, origin)}
                />
                {paid && remaining !== 0 && (
                  <TransferRow
                    label={adjustmentLabel}
                    checkLabel={`Ajustement ${of(t.name)} ${remaining < 0 ? 'reçu' : 'versé'}`}
                    tone={t.tone}
                    cents={remaining}
                    paid={false}
                    adjustment
                    describedBy={`transfer-${key}-${t.tone}-adjustment`}
                    onToggle={(origin) => toggle('transfer', (p) => setTransferPaid(key, t.who, p, remaining), false, origin)}
                  />
                )}
              </Fragment>
            );
          })}
        </ul>
      )}

      {month.expenses.length === 0 ? (
        <SusuwatariEmpty title="Aucune dépense ce mois-ci">
          {fr('Les Noiraudes attendent leurs kompeitō : ajoutez le loyer, les courses, les abonnements…')}
        </SusuwatariEmpty>
      ) : (
        <ul className="paybook-list paybook-list--expenses" aria-label="Dépenses du mois">
          {month.expenses.map((e) => {
            const paid = isExpensePaid(month, e.id);
            // Une dépense à 0 € n'a rien à payer (sauf si elle a déjà été cochée).
            const payable = e.amountCents > 0 || paid;
            return (
              <li key={e.id} className={cx('paybook-row', 'paybook-row--expense', paid && 'is-paid')} data-testid={`pay-expense-${e.id}`}>
                {payable ? (
                  <Checkbox
                    checked={paid}
                    label={`${e.label} payé`}
                    size="sm"
                    onToggle={(origin) => toggle('expense', (p) => setExpensePaid(key, e.id, p), paid, origin)}
                  />
                ) : (
                  <span className="paybook-row__nocheck" aria-hidden="true" title="Rien à payer" />
                )}
                <span className="paybook-row__name">
                  <Konpeito label={e.label} />
                  <InlineTextField
                    id={`m-${key}-${e.id}-label`}
                    label={`Libellé de la dépense ${e.label}`}
                    value={e.label}
                    onCommit={(label) => renameExpense(key, e.id, label)}
                    className="paybook-row__field"
                  />
                </span>
                <AmountField
                  id={`m-${key}-${e.id}-amount`}
                  accessibleLabel={`Montant de ${e.label}`}
                  padDescription={monthLabel}
                  valueCents={flows.expenseCents[e.id] ?? e.amountCents}
                  onCommit={(cents) => setExpenseAmount(key, e.id, cents)}
                  shortcuts={expenseShortcuts(source, month, e.id)}
                  size="sm"
                  layout="bare"
                  className="paybook-row__amount"
                />
                <IconButton icon="close" label={`Retirer ${e.label}`} variant="ghost" className="paybook-row__remove" onClick={() => remove(e.id)} />
                <ExpensePayerField id={`m-${key}-${e.id}-payer`} expenseLabel={e.label} names={month} value={e.payer ?? 'common'} onChange={(payer) => setExpensePayer(key, e.id, payer)} />
              </li>
            );
          })}
        </ul>
      )}

      {adding ? (
        <LedgerAddForm
          idPrefix={`m-${key}`}
          monthLabel={monthLabel}
          names={month}
          onAdd={(label, cents, payer) => addExpense(key, label, cents, payer)}
          onClose={() => setAdding(false)}
        />
      ) : (
        <Button variant="ghost" icon="plus" className="paybook__add" onClick={() => setAdding(true)}>
          Ajouter une dépense
        </Button>
      )}
    </div>
  );
}
