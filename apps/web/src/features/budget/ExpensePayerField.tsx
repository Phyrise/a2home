import { isExpensePayer, type ExpensePayer, type Settings } from '@a2/core';
import { cx } from '../../ui';

export type PayerNames = Pick<Settings, 'personA' | 'personB'>;

export function ExpensePayerField({ id, names, value, onChange, expenseLabel, className }: {
  id: string;
  names: PayerNames;
  value: ExpensePayer;
  onChange: (payer: ExpensePayer) => void;
  expenseLabel?: string;
  className?: string;
}) {
  return (
    <label className={cx('expense-payer', className)} htmlFor={id}>
      <span>Payé depuis</span>
      <select
        id={id}
        className="field__input"
        aria-label={expenseLabel === undefined ? undefined : `Payé depuis — ${expenseLabel}`}
        value={value}
        onChange={(event) => {
          const payer = event.currentTarget.value;
          if (isExpensePayer(payer)) onChange(payer);
        }}
      >
        <option value="common">Compte commun</option>
        <option value="A">{names.personA.name}</option>
        <option value="B">{names.personB.name}</option>
      </select>
    </label>
  );
}
