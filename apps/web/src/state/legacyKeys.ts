/**
 * Renommage a2-budget → a2home (novembre 2026) : les clés locales passent de
 * `a2-budget:*` à `a2home:*`.
 *
 * Importé en tout premier par main.tsx, avant tout module qui lit le stockage.
 * Une seule fois par appareil (marqueur MIGRATED_KEY) : chaque ancienne clé est
 * copiée sous son nouveau nom si celui-ci n'existe pas encore. Les anciennes
 * clés ne sont jamais effacées (filet de sécurité, comme les autres copies de
 * sauvegarde) ; le marqueur empêche qu'elles soient recopiées plus tard, par
 * exemple après une remise à zéro.
 */
export const LEGACY_PREFIX = 'a2-budget:';
export const PREFIX = 'a2home:';
export const MIGRATED_KEY = 'a2home:renamed-from-a2-budget';

type KeyStorage = Pick<Storage, 'getItem' | 'setItem' | 'key' | 'length'>;

/** Copie les anciennes clés ; renvoie le nombre de clés copiées. Ne lève jamais. */
export function migrateLegacyKeys(storage: KeyStorage): number {
  try {
    if (storage.getItem(MIGRATED_KEY) !== null) return 0;
    const legacy: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key !== null && key.startsWith(LEGACY_PREFIX)) legacy.push(key);
    }
    let copied = 0;
    for (const key of legacy) {
      const target = PREFIX + key.slice(LEGACY_PREFIX.length);
      const value = storage.getItem(key);
      if (value === null || storage.getItem(target) !== null) continue;
      storage.setItem(target, value);
      copied += 1;
    }
    // Marqueur écrit en dernier : si une copie échoue (stockage plein), on réessaiera au prochain lancement.
    storage.setItem(MIGRATED_KEY, new Date().toISOString());
    return copied;
  } catch {
    return 0;
  }
}

if (typeof window !== 'undefined') {
  try {
    migrateLegacyKeys(window.localStorage);
  } catch {
    // Stockage inaccessible (navigation privée stricte) : rien à migrer.
  }
}
