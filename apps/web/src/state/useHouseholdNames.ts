import { DEFAULT_HOUSEHOLD_NAMES } from '@a2/core';
import { useApp } from './store';

export function useHouseholdNames() {
  const { state } = useApp();
  return state === null ? DEFAULT_HOUSEHOLD_NAMES : {
    a: state.settings.personA.name,
    b: state.settings.personB.name,
  };
}
