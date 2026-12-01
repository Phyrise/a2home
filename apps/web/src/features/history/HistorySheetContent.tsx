/**
 * Historique, contextuel au module affiché :
 * - Budget : mois existants (revenus, versé, dépenses, compte commun en fin
 *   de mois — V4, euros entiers) ; toucher un mois l'ouvre ;
 * - Maison : gestes faits, par jour (qui, quoi), sans score ;
 * - Courses : derniers articles achetés, les identiques combinés par jour
 *   (« Pommes ×2 », voir purchaseLines.ts).
 * Lecture seule (aucune écriture, sauf « Effacer les mois passés » confirmé).
 */
import {
  DEFAULT_HOUSEHOLD_NAMES,
  compareMonthKeys,
  endOfMonthProjection,
  isTransferPaid,
  localDateKey,
  monthIncomeCents,
  monthKeyToLabel,
  recentGroceryPurchases,
  monthFlows,
} from '@a2/core';
import { useMemo, useState, type ReactNode } from 'react';
import { useShell } from '../../app/ShellContext';
import { useApp } from '../../state/store';
import { Button, Companion, ConfirmDialog, EmptyState, Icon, clockTime, cx, euro, euroMinus, relativeDayLabel } from '../../ui';
import { assigneeName } from '../maison/taskText';
import { purchaseLines } from './purchaseLines';
import './history.css';

function transferLabel(cents: number, labels: readonly [string, string, string]): string {
  if (cents === 0) return labels[2];
  return `${labels[cents < 0 ? 1 : 0]} ${euro(Math.abs(cents))}`;
}

/** « 1er » reste en minuscules dans les intitulés en capitales (« JEUDI 1er OCTOBRE »). */
function withOrdinal(label: string): ReactNode {
  const match = /^(.*\b1)er(\b.*)$/u.exec(label);
  if (match === null) return label;
  return (
    <>
      {match[1]}
      <span className="ordinal">er</span>
      {match[2]}
    </>
  );
}

function groupByDay<T>(items: T[], dateOf: (item: T) => string): Array<{ day: string; items: T[] }> {
  const groups: Array<{ day: string; items: T[] }> = [];
  for (const item of items) {
    const day = localDateKey(new Date(dateOf(item)));
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.items.push(item);
    else groups.push({ day, items: [item] });
  }
  return groups;
}

function BudgetHistory() {
  const { state, appState, selectMonth, clearHistory, currentMonth } = useApp();
  const { closeSheet } = useShell();
  const [confirm, setConfirm] = useState(false);
  const months = useMemo(
    () => [...(state?.months ?? [])].sort((a, b) => compareMonthKeys(b.monthKey, a.monthKey)),
    [state?.months],
  );

  if (months.length === 0) {
    return <EmptyState title="Aucun mois pour l’instant">Les mois du budget apparaîtront ici.</EmptyState>;
  }

  return (
    <>
      <ul className="history-list">
        {months.map((m) => {
          const flows = monthFlows(m);
          const balance = appState ? endOfMonthProjection(appState.budget, m.monthKey) : flows.netCents;
          const nameA = state?.settings.personA.name ?? m.personA.name;
          const nameB = state?.settings.personB.name ?? m.personB.name;
          const selected = m.monthKey === state?.selectedMonth;
          return (
            <li key={m.monthKey}>
              <button
                type="button"
                className={cx('history-item', 'history-month', selected && 'is-selected')}
                onClick={() => {
                  selectMonth(m.monthKey);
                  closeSheet();
                }}
                aria-current={selected ? 'true' : undefined}
              >
                <span className="history-month__head">
                  <span className="history-month__label">{monthKeyToLabel(m.monthKey)}</span>
                  {selected && <span className="history-month__badge">affiché</span>}
                  <Icon name="chevron-right" size={18} className="history-month__chevron" />
                </span>
                <span className="history-month__grid">
                  <span className="history-stat">
                    <span className="history-stat__label">Revenus</span>
                    <span className="history-stat__value num">
                      {nameA} {euro(monthIncomeCents(m, 'A'))}
                      <br />
                      {nameB} {euro(monthIncomeCents(m, 'B'))}
                    </span>
                  </span>
                  <span className="history-stat">
                    <span className="history-stat__label">Dépenses</span>
                    <span className="history-stat__value amount">{euro(flows.expensesTotalCents)}</span>
                  </span>
                  <span className={cx('history-stat', balance < 0 && 'is-deficit')}>
                    <span className="history-stat__label">Compte en fin de mois estimé</span>
                    <span className="history-stat__value amount">{balance < 0 ? euroMinus(-balance) : euro(balance)}</span>
                  </span>
                </span>
                <span className="history-month__transfers">
                  {(['A', 'B'] as const).map((who) => {
                    const transfer = flows.transfers[who];
                    const recorded = isTransferPaid(m, who);
                    const estimated = recorded && m.paid?.[`transfer${who}Cents`] === undefined;
                    return (
                      <span key={who} className="history-stat" data-testid={`history-transfer-${who.toLowerCase()}`}>
                        <strong className="history-stat__person">{who === 'A' ? nameA : nameB}</strong>
                        <span className="history-stat__value">{transferLabel(transfer.targetCents, ['Versement prévu', 'Remboursement prévu', 'Aucun virement prévu'])}</span>
                        <span className="history-stat__value">
                          {transferLabel(transfer.recordedCents, ['Versé', 'Reçu', recorded ? 'Net enregistré 0 €' : 'Aucun mouvement enregistré'])}
                          {estimated && ' (estimé)'}
                        </span>
                        <strong className="history-stat__value">{transferLabel(transfer.remainingCents, ['Reste à verser', 'Reste à recevoir', recorded ? 'Réglé' : 'Rien à régler'])}</strong>
                      </span>
                    );
                  })}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {months.length > 1 && (
        <div className="history-footer">
          <Button variant="danger-ghost" icon="trash" size="sm" onClick={() => setConfirm(true)}>
            Effacer les autres mois
          </Button>
        </div>
      )}
      <ConfirmDialog
        open={confirm}
        title={'Effacer les autres mois ?'}
        confirmLabel="Effacer"
        tone="danger"
        onCancel={() => setConfirm(false)}
        onConfirm={() => {
          setConfirm(false);
          clearHistory();
        }}
      >
        <p>
          Seul {currentMonth ? monthKeyToLabel(currentMonth.monthKey) : 'le mois affiché'} sera conservé. Pensez à exporter une sauvegarde
          avant, depuis les Réglages.
        </p>
      </ConfirmDialog>
    </>
  );
}

function MaisonHistory() {
  const { appState, today } = useApp();
  const names = { a: appState?.budget.settings.personA.name ?? DEFAULT_HOUSEHOLD_NAMES.a, b: appState?.budget.settings.personB.name ?? DEFAULT_HOUSEHOLD_NAMES.b };
  const groups = useMemo(() => {
    const sorted = [...(appState?.chores.completions ?? [])].sort((x, y) => y.completedAt.localeCompare(x.completedAt));
    return groupByDay(sorted.slice(0, 300), (c) => c.completedAt);
  }, [appState?.chores.completions]);

  if (groups.length === 0) {
    return (
      <EmptyState title="Les petits gestes apparaîtront ici">
        Chaque tâche cochée s’inscrit dans l’historique de la maison, jour après jour.
      </EmptyState>
    );
  }
  return (
    <ol className="history-days">
      {groups.map((g) => (
        <li key={g.day} className="history-day">
          <h3 className="history-day__label">{withOrdinal(relativeDayLabel(g.day, today))}</h3>
          <ul className="history-day__list">
            {g.items.map((c) => (
              <li key={c.id} className="history-entry">
                {/* V5.4 — qui l'a vraiment fait (doneBy), sinon la personne prévue. */}
                <Companion who={c.doneBy ?? c.assignee} size={30} />
                <span className="history-entry__text">
                  <span className="history-entry__title">{c.taskTitle}</span>
                  <span className="history-entry__meta">
                    {assigneeName(c.doneBy ?? c.assignee, names)} · {clockTime(new Date(c.completedAt))}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

function CoursesHistory() {
  const { appState, today } = useApp();
  const groups = useMemo(() => {
    if (!appState) return [];
    return groupByDay(recentGroceryPurchases(appState.groceries, 60), (p) => p.boughtAt).map((g) => ({
      day: g.day,
      items: purchaseLines(g.items),
    }));
  }, [appState]);

  if (groups.length === 0) {
    return (
      <EmptyState title="Aucun achat pour l’instant" art="leaf">
        Les articles passés au panier puis rangés apparaîtront ici.
      </EmptyState>
    );
  }
  return (
    <ol className="history-days">
      {groups.map((g) => (
        <li key={g.day} className="history-day">
          <h3 className="history-day__label">{withOrdinal(relativeDayLabel(g.day, today))}</h3>
          <ul className="history-day__list">
            {g.items.map((p) => (
              <li key={p.id} className="history-entry history-entry--plain">
                <Icon name="check" size={18} className="history-entry__icon" />
                <span className="history-entry__text">
                  <span className="history-entry__title">
                    {p.label}
                    {p.quantity && (
                      <span className="history-entry__qty">
                        {p.quantity.startsWith('×') ? ' ' : ' · '}
                        {p.quantity}
                      </span>
                    )}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

export function HistorySheetContent() {
  const { module } = useShell();
  if (module === 'budget') return <BudgetHistory />;
  if (module === 'courses') return <CoursesHistory />;
  return <MaisonHistory />;
}
