import type { HouseholdTask } from '@a2/core';
import { useState } from 'react';
import { Button, EmptyState, Sheet, TextField } from '../../ui';
import { recurrenceLabel } from './taskText';

function searchable(text: string): string {
  return text.toLocaleLowerCase('fr').normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

export function RoutinesSheet({ open, tasks, onClose, onEdit, onPause }: {
  open: boolean;
  tasks: HouseholdTask[];
  onClose: () => void;
  onEdit: (task: HouseholdTask) => void;
  onPause: (task: HouseholdTask) => void;
}) {
  const [query, setQuery] = useState('');
  const routines = tasks.filter((task) => task.recurrence !== 'none' && task.groceries !== true);
  const shown = routines.filter((task) => searchable(task.title).includes(searchable(query.trim())));

  return (
    <Sheet open={open} onClose={onClose} title="Toutes les routines" onClosed={() => setQuery('')}>
      {routines.length > 0 && (
        <TextField id="routine-search" type="search" label="Rechercher une routine" value={query} onChange={setQuery} />
      )}
      {shown.length === 0 ? (
        <EmptyState compact title={routines.length === 0 ? 'Aucune routine' : 'Aucun résultat'}>
          {routines.length === 0 ? 'Les tâches récurrentes apparaîtront ici.' : 'Essayez un autre mot.'}
        </EmptyState>
      ) : (
        <ul className="routine-list">
          {shown.map((task) => (
            <li className="routine-list__row" key={task.id}>
              <span className="routine-list__info">
                <strong>{task.title}</strong>
                <span>{recurrenceLabel(task)}{task.paused === true && ' · En pause'}</span>
              </span>
              <span className="routine-list__actions">
                <Button size="sm" onClick={() => onEdit(task)} aria-label={`Modifier ${task.title}`}>Modifier</Button>
                <Button size="sm" variant="ghost" onClick={() => onPause(task)}
                  aria-label={`${task.paused === true ? 'Reprendre' : 'Suspendre'} ${task.title}`}>
                  {task.paused === true ? 'Reprendre' : 'Suspendre'}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
