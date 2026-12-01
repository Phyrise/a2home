/**
 * Maison — la clairière. Hero vivant, phrase d'humeur, tâches du jour.
 * Cocher = coche instantanée + lumière qui monte de la case vers la forêt
 * (useWorld().pulse, plus forte pour une corvée) + réaction et réplique du
 * compagnon. Menu ⋯ : qui s'en charge, allumer une lanterne (minuteur doux :
 * la lanterne de pierre s'allume dans la forêt, un bandeau garde le temps),
 * « pas aujourd'hui », modifier. V5.4 : la ligne Courses quitte « à faire »
 * une fois faite (groceryRunDue). V5.10 : cocher attribue tout de suite à la
 * personne prévue (toast « Fait par toi » pour corriger) ; appui long sur la
 * case ou « Qui l'a fait ? » du menu ⋯ : la feuille complète (WhoDidSheet).
 * Les tâches restantes ne sont jamais représentées dans la forêt ; aucun
 * score, aucune compétition : le partage se lit dans une carte qualitative.
 * La pause se met depuis l'en-tête ou les Réglages ; ici, seulement la carte
 * « La maison est en pause » et son « Réveiller la forêt ».
 */
import {
  ONCE,
  actionableTasksToday,
  claimedBy,
  findOccurrenceCompletion,
  groceryRunDue,
  isAnytimeTask,
  isAvailableTask,
  isDueOn,
  isSkipped,
  lastGroceryRun,
  localDateKey,
  nextAssignee,
  upcomingOccurrences,
  type ChoreCompletion,
  type HouseholdTask,
  type TaskAssignee,
} from '@a2/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ShellNotices } from '../../app/ShellNotices';
import { useShell } from '../../app/ShellContext';
import { useApp } from '../../state/store';
import { Button, Companion, Disclosure, EmptyState, Icon, IconButton, cx, longDate, useToast } from '../../ui';
import { CompanionBubble } from '../../ui/CompanionBubble';
import type { CompanionMood } from '../../world/types';
import { useWorld } from '../../world/WorldContext';
import { RitualsBar } from '../rituals/RitualsBar';
import { lanternWhoFor, startLantern } from '../rituals/lantern/lanternActions';
import { useLantern } from '../rituals/lantern/lanternStore';
import { BalanceCard } from './BalanceCard';
import { TaskActions } from './TaskActions';
import { DoneRow, SkippedList, TaskRow } from './TaskRow';
import { TaskSheet, type TaskSheetState } from './TaskSheet';
import { UpcomingList } from './UpcomingList';
import { RoutinesSheet } from './RoutinesSheet';
import { WeeklyGoalCard } from './WeeklyGoalCard';
import { moodPhrase } from './taskText';
import { useInView } from './useCompanionVoice';
import { useMaisonActions } from './useMaisonActions';
import { WhoDidSheet, likelyDoer } from './WhoDidSheet';
import './maison.css';
import './maison-v3.css';

const SHEET_SWAP_MS = 240;

function checkCenter(taskId: string): { x: number; y: number } {
  const el = document.querySelector(`[data-task-id="${CSS.escape(taskId)}"] .check`);
  const rect = el?.getBoundingClientRect();
  return rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
}

export function MaisonScreen() {
  const { appState, today, me, claimHomeTask, updateHomeTask } = useApp();
  const toast = useToast();
  const world = useWorld();
  const { prefs, updatePrefs, setForegroundSheet, isDesktop } = useShell();
  const lanternPhase = useLantern().phase;
  const lanternBusy = lanternPhase === 'running' || lanternPhase === 'paused';
  const [sheet, setSheet] = useState<TaskSheetState>(null);
  const [routinesOpen, setRoutinesOpen] = useState(false);
  const [menu, setMenu] = useState<{ task: HouseholdTask; open: boolean; turn: TaskAssignee } | null>(null);
  // Feuille « Qui ? » (appui long, menu ⋯) : rien n'est coché tant qu'on n'a pas choisi.
  const [asking, setAsking] = useState<{ task: HouseholdTask; turn: TaskAssignee } | null>(null);
  const perchRef = useRef<HTMLDivElement>(null);
  const perchVisible = useInView(perchRef);

  useEffect(() => {
    setForegroundSheet(sheet !== null || menu?.open === true || asking !== null || routinesOpen);
    return () => setForegroundSheet(false);
  }, [sheet, menu, asking, routinesOpen, setForegroundSheet]);

  // Gardien : joué une seule fois quand forest.lastRareEvent devient « guardian ».
  const lastRare = appState?.forest.lastRareEvent ?? null;
  const guardianPlayed = useRef(false);
  useEffect(() => {
    if (lastRare !== 'guardian' || prefs.guardianSeen || guardianPlayed.current) return;
    guardianPlayed.current = true;
    updatePrefs({ guardianSeen: true });
    window.setTimeout(() => world.playGuardian(), 700);
  }, [lastRare, prefs.guardianSeen, updatePrefs, world]);

  const nameA = appState?.budget.settings.personA.name ?? 'AL';
  const nameB = appState?.budget.settings.personB.name ?? 'AC';
  const names = useMemo(() => ({ a: nameA, b: nameB }), [nameA, nameB]);

  const todayKey = localDateKey(today);
  const tasks = appState?.chores.tasks ?? [];
  const completions = appState?.chores.completions ?? [];
  const skips = appState?.chores.skips;
  const groceryItems = appState?.groceries.items;
  const paused = appState?.forest.paused ?? false;

  // V5.4 — Courses : à faire tant qu'elle n'est pas faite, ou si la liste s'est remplie depuis.
  const actionable = useMemo(
    () =>
      actionableTasksToday(tasks, today, completions, skips).filter(
        (t) => !isAnytimeTask(t) || groceryRunDue(t, completions, groceryItems ?? [], today),
      ),
    [tasks, today, completions, skips, groceryItems],
  );
  const someday = useMemo(() => tasks.filter((t) => t.someday === true && isAvailableTask(t, today, completions, skips)), [tasks, today, completions, skips]);
  const actionableIds = useMemo(() => new Set([...actionable, ...someday].map((t) => t.id)), [actionable, someday]);
  const somedayIds = useMemo(() => new Set(someday.map((t) => t.id)), [someday]);
  const pending = actionable;
  const skippedToday = useMemo(
    () =>
      tasks.filter(
        (t) => t.someday !== true && t.paused !== true && (t.recurrence === 'none' || isDueOn(t, today)) && isSkipped(t, skips, today) && findOccurrenceCompletion(t, completions, today) === undefined,
      ),
    [tasks, today, completions, skips],
  );
  const completedToday = useMemo(
    () => completions.filter((c) => localDateKey(new Date(c.completedAt)) === todayKey),
    [completions, todayKey],
  );

  const actions = useMaisonActions(names, { actionable: pending, completions, doneTodayCount: completedToday.length, paused });
  const { lingering, reaction, bubble } = actions;

  const todayList = tasks
    .filter((t) => t.someday !== true && (actionableIds.has(t.id) || lingering[t.id] !== undefined))
    .sort((x, y) => Number(isAnytimeTask(x)) - Number(isAnytimeTask(y)));
  const somedayList = tasks.filter((t) => t.someday === true && (somedayIds.has(t.id) || lingering[t.id] !== undefined));
  const doneToday = useMemo(
    () => completedToday.filter((c) => lingering[c.taskId] !== c.id).sort((x, y) => y.completedAt.localeCompare(x.completedAt)),
    [completedToday, lingering],
  );
  const upcoming = useMemo(
    () => upcomingOccurrences(tasks, completions, today, 7, { includeDaily: false, skips }),
    [tasks, completions, today, skips],
  );

  const findUndoable = (c: ChoreCompletion): HouseholdTask | null => {
    const task = tasks.find((t) => t.id === c.taskId);
    if (!task) return null;
    if (isAnytimeTask(task)) return task;
    if (task.recurrence === 'none') return c.dueDate === ONCE ? task : null;
    return findOccurrenceCompletion(task, completions, today)?.id === c.id ? task : null;
  };

  // Menu ⋯ : la feuille se ferme avant l'action suivante (focus et animation propres).
  const closeMenu = () => setMenu((m) => (m ? { ...m, open: false } : m));
  const focusTitleIfLost = () =>
    window.setTimeout(() => {
      if (document.activeElement === document.body) document.getElementById('maison-title')?.focus({ preventScroll: true });
    }, SHEET_SWAP_MS + 40);
  const onMenuSkip = (task: HouseholdTask) => {
    closeMenu();
    actions.skip(task);
    focusTitleIfLost();
  };
  const onMenuLantern = (task: HouseholdTask, minutes: number) => {
    const turn = menu?.turn ?? nextAssignee(task, completions);
    closeMenu();
    startLantern({ minutes, who: lanternWhoFor(turn), taskId: task.id, label: task.title }, isDesktop);
    focusTitleIfLost();
  };
  const turnFor = (task: HouseholdTask) => claimedBy(task, today) ?? nextAssignee(task, completions);
  const onMenuWho = (task: HouseholdTask) => {
    const turn = turnFor(task);
    closeMenu();
    window.setTimeout(() => setAsking({ task, turn }), SHEET_SWAP_MS);
  };
  const onMenuEdit = (task: HouseholdTask) => {
    closeMenu();
    window.setTimeout(() => setSheet({ mode: 'edit', task }), SHEET_SWAP_MS);
  };

  const offeredClaim = menu && tasks.find((task) => task.id === menu.task.id && actionableIds.has(task.id) && !isAnytimeTask(task));
  const claimOwner = offeredClaim ? claimedBy(offeredClaim, today) : undefined;
  const claimActions = offeredClaim ? (me === null ? ['a', 'b'] as const : [me]).map((who) => {
    const release = claimOwner === who;
    let label = claimOwner ? 'Je prends le relais' : 'Je m’en occupe';
    if (me === null) label = `${names[who]} s’en occupe`;
    if (release) label = me === null ? `Libérer la tâche (${names[who]})` : 'Libérer la tâche';
    return {
      label,
      release,
      run: () => {
        if (!claimHomeTask(offeredClaim.id, who, !release)) return;
        closeMenu();
        toast.show({ message: release ? 'Tâche libérée' : `${names[who]} s’en occupe`, icon: 'check' });
      },
    };
  }) : undefined;

  const taskRow = (task: HouseholdTask) => {
    const celebrating = lingering[task.id] !== undefined;
    const claimed = claimedBy(task, today);
    return (
      <TaskRow
        key={task.id}
        task={task}
        claimed={claimed}
        turn={claimed ?? nextAssignee(task, celebrating ? completions.filter((c) => c.id !== lingering[task.id]) : completions)}
        checked={celebrating}
        celebrating={celebrating}
        names={names}
        mood={celebrating ? (task.effort === 3 ? 'proud' : 'happy') : 'idle'}
        onToggle={(t, origin) => {
          if (celebrating && isAnytimeTask(t)) actions.undoRun(lingering[t.id]!);
          else actions.toggle(t, origin);
        }}
        onAskWho={(t) => setAsking({ task: t, turn: turnFor(t) })}
        last={isAnytimeTask(task) ? lastGroceryRun(task, completions) : undefined}
        onMenu={(t) => setMenu({ task: t, open: true, turn: turnFor(t) })}
      />
    );
  };

  // Humeur des compagnons perchés sur la feuille.
  const allDone = tasks.length > 0 && pending.length === 0 && doneToday.length > 0;
  const baseMood: CompanionMood = paused ? 'sleepy' : sheet !== null || menu?.open ? 'curious' : allDone ? 'proud' : 'idle';
  const reacts = (who: 'a' | 'b') => reaction !== null && (reaction.who === who || reaction.who === 'both');
  const perchedMood = (who: 'a' | 'b'): CompanionMood => (reacts(who) ? reaction!.mood : baseMood);
  const perchedKey = (who: 'a' | 'b') => (reacts(who) ? `r${reaction!.key}` : baseMood);

  const mood = world.state?.mood ?? 'peaceful';

  return (
    <>
      <div className={cx('world-window', 'maison-hero', bubble && perchVisible && 'is-listening')}>
        <p className="maison-hero__date">{longDate(today)}</p>
        <p className="maison-hero__mood display">{moodPhrase(mood, paused, today)}</p>
      </div>

      <section className={cx('screen-sheet', 'maison', paused && 'maison--paused')} aria-labelledby="maison-title">
        <ShellNotices />

        {paused && (
          <div className="pause-card">
            <span className="pause-card__icon">
              <Icon name="moon" size={22} />
            </span>
            <div className="pause-card__text">
              <p className="pause-card__title">La maison est en pause</p>
              <p className="pause-card__body">La forêt dort. Rien ne se perd pendant la pause&nbsp;: elle reprendra où vous l’avez laissée.</p>
            </div>
            <Button variant="primary" icon="sun" onClick={actions.togglePause} className="pause-card__action">
              Réveiller la forêt
            </Button>
          </div>
        )}

        <div className="sheet-section">
          <div className="section-head maison__head">
            <h1 id="maison-title" tabIndex={-1} className="section-title maison__title">
              <span className="visually-hidden">Maison, </span>Aujourd’hui
            </h1>
            {pending.length > 0 && <span className="section-head__meta">{pending.length} à faire</span>}
            <IconButton icon="plus" label="Ajouter une tâche" variant="accent" onClick={() => setSheet({ mode: 'create' })} />
          </div>

          {todayList.length > 0 ? (
            <ul className="task-list" aria-label="Tâches d’aujourd’hui">
              {todayList.map(taskRow)}
            </ul>
          ) : tasks.length === 0 ? (
            <EmptyState
              title="La clairière vous attend"
              action={
                <Button variant="primary" icon="plus" onClick={() => setSheet({ mode: 'create' })}>
                  Ajouter une première tâche
                </Button>
              }
            >
              Arroser les plantes, sortir les poubelles, changer les draps… Chaque geste posera une lumière dans la forêt.
            </EmptyState>
          ) : (
            <EmptyState compact title={doneToday.length > 0 ? 'Tout est fait pour aujourd’hui' : 'Rien de prévu aujourd’hui'}>
              {doneToday.length > 0
                ? 'La forêt garde vos lumières jusqu’au soir.'
                : skippedToday.length > 0
                  ? 'Le reste attendra. Profitez du calme de la clairière.'
                  : 'Profitez du calme de la clairière.'}
            </EmptyState>
          )}

          <SkippedList tasks={skippedToday} onRestore={actions.restore} />

          {doneToday.length > 0 && (
            <Disclosure summary="Fait aujourd’hui" meta={doneToday.length} variant="card" className="done-today">
              <ul className="task-list task-list--done">
                {doneToday.map((c) => (
                  <DoneRow key={c.id} completion={c} task={findUndoable(c)} names={names} onUndo={(t, origin, id) => (isAnytimeTask(t) ? actions.undoRun(id) : actions.toggle(t, origin))} />
                ))}
              </ul>
            </Disclosure>
          )}
        </div>

        <UpcomingList
          upcoming={upcoming}
          completions={completions}
          pendingToday={actionableIds}
          onEdit={(task) => setSheet({ mode: 'edit', task })}
        />

        <div className="sheet-section maison-planning">
          <div className="section-head">
            <h2 className="section-title">Quand on aura le temps</h2>
            <IconButton icon="plus" label="Ajouter une tâche sans urgence" variant="ghost" onClick={() => setSheet({ mode: 'create', someday: true })} />
          </div>
          {somedayList.length === 0 ? <p className="muted">Aucune tâche sans urgence.</p> : (
            <ul className="task-list" aria-label="Tâches sans urgence">{somedayList.map(taskRow)}</ul>
          )}
          <Button variant="ghost" icon="repeat" onClick={() => setRoutinesOpen(true)}>Toutes les routines</Button>
        </div>

        {/* La semaine en douceur (objectif, partage), puis les rituels qui en prennent soin.
            La pause se règle dans l'en-tête (lune) et les Réglages. */}
        <div className="sheet-section">
          <WeeklyGoalCard />
          <BalanceCard names={names} />
        </div>

        <RitualsBar />

        <div className="perch" ref={perchRef}>
          <span className="perch__figures">
            <Companion who="a" size={60} mood={perchedMood('a')} reactKey={perchedKey('a')} perched touchable />
            <Companion who="b" size={56} mood={perchedMood('b')} reactKey={perchedKey('b')} perched touchable />
          </span>
          {perchVisible && <CompanionBubble bubble={bubble} variant="perch" className={bubble ? `is-${bubble.who}` : undefined} />}
        </div>
      </section>
      {!perchVisible && <CompanionBubble bubble={bubble} variant="floating" />}

      <TaskActions
        task={menu?.task ?? null}
        open={menu?.open === true}
        turn={menu?.turn ?? "both"}
        names={names}
        onClose={closeMenu}
        onSkip={onMenuSkip}
        onEdit={onMenuEdit}
        onLantern={onMenuLantern}
        lanternBusy={lanternBusy}
        claimActions={claimActions}
        onWho={menu !== null && actionableIds.has(menu.task.id) && lingering[menu.task.id] === undefined ? onMenuWho : undefined}
      />
      <RoutinesSheet open={routinesOpen} tasks={tasks} onClose={() => setRoutinesOpen(false)}
        onEdit={(task) => setSheet({ mode: 'edit', task })}
        onPause={(task) => updateHomeTask(task.id, { paused: task.paused !== true })} />
      <TaskSheet state={sheet} onClose={() => setSheet(null)} />
      <WhoDidSheet
        open={asking !== null}
        title={asking?.task.title}
        suggested={asking ? likelyDoer(asking.turn, me) : undefined}
        onClose={() => setAsking(null)}
        onPick={(who) => {
          const task = asking?.task;
          setAsking(null);
          // La coche est immédiate ; la luciole s'envole de la case une fois la
          // feuille fermée (sinon elle partirait de sous la feuille, forêt figée).
          if (task && actionableIds.has(task.id)) actions.toggle(task, checkCenter(task.id), { doneBy: who, afterSheet: { from: () => checkCenter(task.id) } });
        }}
      />
    </>
  );
}
