/**
 * Listes de dépenses éditables en place des Réglages (dépenses récurrentes) :
 * renommer, modifier le montant au pavé, retirer, ajouter.
 * Une saisie invalide ne touche jamais l'état.
 * Le Budget utilise désormais « Ce mois-ci » (MonthLedger, montants au pavé).
 */
import { parseEurosInput, type ExpensePayer, type MonthRecord } from '@a2/core';
import { useRef, useState } from 'react';
import { AmountField, Button, IconButton, InlineTextField, TextField } from '../../ui';
import { EURO_ERROR_MESSAGES } from '../../ui/AmountInput';
import { ExpensePayerField, type PayerNames } from './ExpensePayerField';

export function ExpenseEditorList({
  idPrefix,
  expenses,
  names,
  onRename,
  onAmount,
  onPayer,
  onRemove,
}: {
  idPrefix: string;
  expenses: MonthRecord['expenses'];
  names: PayerNames;
  onRename: (id: string, label: string) => void;
  onAmount: (id: string, cents: number) => void;
  onPayer: (id: string, payer: ExpensePayer) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <ul className="expense-list">
      {expenses.map((e) => (
        <li key={e.id} className="expense-row">
          <InlineTextField
            id={`${idPrefix}-${e.id}-label`}
            label={`Libellé de la dépense ${e.label}`}
            value={e.label}
            onCommit={(label) => onRename(e.id, label)}
            className="expense-row__label"
          />
          <AmountField
            id={`${idPrefix}-${e.id}-amount`}
            accessibleLabel={`Montant de ${e.label}`}
            padDescription="Dépense récurrente"
            valueCents={e.amountCents}
            onCommit={(cents) => onAmount(e.id, cents)}
            size="sm"
            layout="bare"
            className="expense-row__amount"
          />
          <IconButton icon="trash" label={`Retirer ${e.label}`} variant="ghost" className="expense-row__remove" onClick={() => onRemove(e.id)} />
          <ExpensePayerField id={`${idPrefix}-${e.id}-payer`} expenseLabel={e.label} names={names} value={e.payer ?? 'common'} onChange={(payer) => onPayer(e.id, payer)} />
        </li>
      ))}
    </ul>
  );
}

/** Formulaire d'ajout : libellé + montant (vide refusé, « 0 » accepté). */
export function ExpenseAddForm({
  idPrefix,
  names,
  onAdd,
  onClose,
}: {
  idPrefix: string;
  names: PayerNames;
  onAdd: (label: string, cents: number, payer: ExpensePayer) => void;
  onClose: () => void;
}) {
  const [label, setLabel] = useState('');
  const [amount, setAmount] = useState('0');
  const [payer, setPayer] = useState<ExpensePayer>('common');
  const labelRef = useRef<HTMLInputElement>(null);
  const parsedAmount = parseEurosInput(amount);
  const cleanLabel = label.trim();

  const submit = () => {
    if (cleanLabel === '' || !parsedAmount.ok) return;
    onAdd(cleanLabel, parsedAmount.cents, payer);
    setLabel('');
    setAmount('0');
    setPayer('common');
    labelRef.current?.focus();
  };

  return (
    <form
      className="expense-add"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <TextField
        ref={labelRef}
        id={`${idPrefix}-add-label`}
        label="Libellé"
        value={label}
        onChange={setLabel}
        placeholder="Ex. Mutuelle"
        maxLength={80}
        autoFocus
        enterKeyHint="next"
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            document.getElementById(`${idPrefix}-add-amount`)?.focus();
          } else if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            onClose();
          }
        }}
        className="expense-add__label"
      />
      <TextField
        id={`${idPrefix}-add-amount`}
        label="Montant"
        value={amount}
        onChange={setAmount}
        inputMode="numeric"
        enterKeyHint="done"
        error={amount !== '' && !parsedAmount.ok ? EURO_ERROR_MESSAGES[parsedAmount.reason] : undefined}
        className="expense-add__amount"
      />
      <ExpensePayerField id={`${idPrefix}-add-payer`} names={names} value={payer} onChange={setPayer} />
      <div className="expense-add__actions">
        <Button variant="ghost" onClick={onClose}>
          Fermer
        </Button>
        <Button type="submit" variant="primary" icon="plus" disabled={cleanLabel === '' || !parsedAmount.ok} className="expense-add__submit">
          Ajouter
        </Button>
      </div>
    </form>
  );
}
