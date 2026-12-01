/**
 * Actions composées Maison + Forêt (pures), utilisées par le store.
 *
 * Elles réunissent les briques testées (tasks.ts, forest.ts) dans l'ordre
 * exact attendu, pour que le store n'ait plus de logique de domaine et que la
 * sémantique crédits / tombstones soit testée ici.
 */

import { localDateKey } from './dates.js';
import {
  advanceDay,
  evaluateRareEvents,
  evaluateUnlocks,
  grantCredit,
  tombstoneCredit,
  updateStreak,
} from './forest.js';
import {
  addCompletion,
  anytimeDueDate,
  creditKeyFor,
  isAnytimeTask,
  findOccurrenceCompletion,
  isDueOn,
  isFlexibleWeekly,
  isSkipped,
  occurrenceDateFor,
  removeCompletion,
  whoDid,
} from './tasks.js';
import type {
  ChoreCompletion,
  ChoreDoer,
  ChoreSkip,
  ForestState,
  HouseholdTask,
  TaskAssignee,
} from './types.js';

/** Sous-état nécessaire à une bascule de tâche. */
export interface ChoresAndForest {
  chores: { tasks: HouseholdTask[]; completions: ChoreCompletion[]; skips?: ChoreSkip[] };
  forest: ForestState;
}

/** Résultat d'une bascule de tâche. */
export interface ToggleTaskResult<S extends ChoresAndForest> {
  /** Nouvel état (même référence si rien n'a changé). */
  state: S;
  /** Vrai si l'occurrence du jour est désormais terminée. */
  completed: boolean;
  /**
   * Id du fait Maison créé (completed = true) ou retiré (completed = false) ;
   * null si rien n'a changé (tâche inconnue ou non due aujourd'hui).
   */
  completionId: string | null;
  /**
   * V3 — qui a fait l'occurrence cochée ou décochée (`doneBy ?? assignee` du
   * fait) ; absent si rien n'a changé (forme V2 du résultat conservée).
   */
  doneBy?: TaskAssignee;
}

/**
 * Coche / décoche l'occurrence du jour d'une tâche (ou l'unique occurrence
 * d'une ponctuelle ; pour une hebdomadaire souple, l'occurrence de la semaine).
 *
 * - Cocher : ajoute le fait Maison (`completionId` fourni, `opts.doneBy`
 *   facultatif — défaut : nextAssignee), accorde le crédit si possible (pause,
 *   cap, idempotence : voir grantCredit), puis met à jour streak, événements
 *   rares et déblocages si un crédit a été accordé. Le crédit ne dépend
 *   jamais de doneBy ni de l'effort.
 * - Décocher : retire le fait et met le crédit en tombstone (la croissance ne
 *   diminue jamais ; recocher ne redonne pas de crédit).
 * - La forêt est d'abord avancée au jour courant (advanceDay, idempotent).
 * - Tâche inconnue, récurrente non due aujourd'hui, ou occurrence passée
 *   (« pas aujourd'hui ») non faite → aucun changement.
 * - V5.3, tâche « à tout moment » (Courses) : cocher ajoute toujours un fait
 *   neuf (jamais de décoche ici : voir undoCompletion).
 */
export function toggleTaskToday<S extends ChoresAndForest>(
  state: S,
  taskId: string,
  now: Date,
  completionId: string,
  opts: { doneBy?: ChoreDoer } = {},
): ToggleTaskResult<S> {
  const unchanged: ToggleTaskResult<S> = { state, completed: false, completionId: null };
  const task = state.chores.tasks.find((t) => t.id === taskId);
  if (task === undefined || (task.recurrence !== 'none' && !isDueOn(task, now))) {
    return unchanged;
  }
  const day = localDateKey(now);
  const existing = findOccurrenceCompletion(task, state.chores.completions, now);

  if (existing !== undefined) {
    const forest = advanceDay(state.forest, day);
    const key = isFlexibleWeekly(task)
      ? `${task.id}|${existing.dueDate}`
      : creditKeyFor(task, existing.dueDate);
    const removed = removeCompletion(state.chores.completions, task.id, existing.dueDate);
    return {
      state: {
        ...state,
        chores: { ...state.chores, completions: removed.completions },
        forest: tombstoneCredit(forest, key).forest,
      },
      completed: false,
      completionId: existing.id,
      doneBy: whoDid(existing),
    };
  }

  if (task.paused === true || isSkipped(task, state.chores.skips, now)) return unchanged;
  const forest = advanceDay(state.forest, day);
  // « À tout moment » (Courses) : chaque fois est une occurrence nouvelle.
  const dueDate = isAnytimeTask(task) ? anytimeDueDate(day, completionId) : occurrenceDateFor(task, now);
  const key = creditKeyFor(task, dueDate);
  const added = addCompletion(
    state.chores.completions,
    task,
    dueDate,
    now,
    completionId,
    opts.doneBy,
  );
  if (!added.added) return { state, completed: true, completionId: null };
  const credit = grantCredit(forest, key, day);
  let nextForest = credit.forest;
  if (credit.granted) {
    nextForest = updateStreak(nextForest, day);
    nextForest = evaluateRareEvents(nextForest, forest.currentStreak, nextForest.currentStreak).forest;
    nextForest = evaluateUnlocks(nextForest);
  }
  const created = added.completions[added.completions.length - 1]!;
  return {
    state: {
      ...state,
      chores: { ...state.chores, completions: added.completions },
      forest: nextForest,
    },
    completed: true,
    completionId,
    doneBy: whoDid(created),
  };
}

/**
 * V5.3 — annule UN fait précis (par id) : retiré, crédit en tombstone. Pour
 * la tâche « à tout moment », dont on peut avoir deux faits le même jour :
 * annuler le second laisse le premier intact. Fait inconnu → aucun changement.
 */
export function undoCompletion<S extends ChoresAndForest>(
  state: S,
  completionId: string,
  now: Date,
): ToggleTaskResult<S> {
  const existing = state.chores.completions.find((c) => c.id === completionId);
  if (existing === undefined) return { state, completed: false, completionId: null };
  const task = state.chores.tasks.find((t) => t.id === existing.taskId);
  const key = task !== undefined ? creditKeyFor(task, existing.dueDate) : `${existing.taskId}|${existing.dueDate}`;
  const completions = state.chores.completions.filter((c) => c.id !== completionId);
  const forest = advanceDay(state.forest, localDateKey(now));
  return {
    state: {
      ...state,
      chores: { ...state.chores, completions },
      forest: tombstoneCredit(forest, key).forest,
    },
    completed: false,
    completionId,
    doneBy: whoDid(existing),
  };
}

/**
 * V5.10 — « Qui l'a fait ? » sans feuille : la personne prévue d'un geste
 * coché d'un toucher. L'assigné(e) ('a', 'b' ou « ensemble ») ; sinon soi
 * (rôle du compte connecté), A en invité. Pur.
 */
export function expectedDoer(planned: TaskAssignee | undefined, me: 'a' | 'b' | null): ChoreDoer {
  if (planned === 'a' || planned === 'b' || planned === 'both') return planned;
  return me ?? 'a';
}

/**
 * V5.10 — corrige l'auteur d'UN fait (toast « C'était AC ») sans l'annuler :
 * même id, même heure, la forêt ne bouge pas (crédit gardé, rien de
 * redonné). `doneBy` n'est gardé que s'il diffère de l'assignee du fait
 * (comme addCompletion). Fait inconnu ou auteur inchangé → même état. Pur.
 */
export function reassignCompletion<S extends ChoresAndForest>(
  state: S,
  completionId: string,
  doneBy: ChoreDoer,
): { state: S; changed: boolean } {
  const existing = state.chores.completions.find((c) => c.id === completionId);
  if (existing === undefined || whoDid(existing) === doneBy) return { state, changed: false };
  const { doneBy: _old, ...rest } = existing;
  const next: ChoreCompletion = doneBy === existing.assignee ? rest : { ...rest, doneBy };
  const completions = state.chores.completions.map((c) => (c.id === completionId ? next : c));
  return { state: { ...state, chores: { ...state.chores, completions } }, changed: true };
}
