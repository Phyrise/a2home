import { describe, expect, it } from 'vitest';
import { MIGRATED_KEY, migrateLegacyKeys } from './legacyKeys';

function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  };
}

describe('migrateLegacyKeys', () => {
  it('copie les clés a2-budget:* sous a2home:* et garde les anciennes', () => {
    const s = memoryStorage({ 'a2-budget:state:v1': '{"a":1}', 'a2-budget:ui:v1': 'x', 'autre:cle': 'y' });
    expect(migrateLegacyKeys(s)).toBe(2);
    expect(s.getItem('a2home:state:v1')).toBe('{"a":1}');
    expect(s.getItem('a2home:ui:v1')).toBe('x');
    expect(s.getItem('a2-budget:state:v1')).toBe('{"a":1}');
    expect(s.getItem('autre:cle')).toBe('y');
    expect(s.getItem(MIGRATED_KEY)).not.toBeNull();
  });

  it("n'écrase jamais une clé a2home:* existante", () => {
    const s = memoryStorage({ 'a2-budget:state:v1': 'ancien', 'a2home:state:v1': 'récent' });
    expect(migrateLegacyKeys(s)).toBe(0);
    expect(s.getItem('a2home:state:v1')).toBe('récent');
  });

  it('ne recopie rien une fois faite (ex. après une remise à zéro)', () => {
    const s = memoryStorage({ 'a2-budget:state:v1': 'ancien' });
    migrateLegacyKeys(s);
    s.map.delete('a2home:state:v1');
    expect(migrateLegacyKeys(s)).toBe(0);
    expect(s.getItem('a2home:state:v1')).toBeNull();
  });

  it('ne lève pas si le stockage est inaccessible', () => {
    const broken = {
      length: 0,
      key: () => null,
      getItem: () => {
        throw new Error('refusé');
      },
      setItem: () => {
        throw new Error('refusé');
      },
    };
    expect(migrateLegacyKeys(broken)).toBe(0);
  });
});
