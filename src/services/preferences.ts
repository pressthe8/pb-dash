import { doc, getDoc, setDoc } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db } from '../config/firebase';
import { asErgSport, type ErgSport } from '../../functions/src/workoutSport';

export interface Preferences {
  default_sport?: ErgSport;
  season_view: boolean;
}

export const defaultPreferences: Preferences = { season_view: true };
const memory = new Map<string, Preferences>();
const storageKey = (uid: string) => 'pb-dash:preferences:' + uid;

function readPreferences(data?: Partial<Preferences>): Preferences {
  return { season_view: data?.season_view !== false, default_sport: asErgSport(data?.default_sport) ?? undefined };
}

function readLocal(uid: string) {
  if (memory.has(uid)) return memory.get(uid)!;
  try {
    return readPreferences(JSON.parse(localStorage.getItem(storageKey(uid)) ?? 'null') ?? undefined);
  } catch {
    return defaultPreferences;
  }
}

function writeLocal(uid: string, preferences: Preferences) {
  memory.set(uid, preferences);
  try { localStorage.setItem(storageKey(uid), JSON.stringify(preferences)); } catch { /* Keep preferences for this session. */ }
}

export async function loadPreferences(user: User) {
  if (!user.isAnonymous) {
    const result = await getDoc(doc(db, 'users', user.uid)).catch(() => null);
    if (result?.exists()) {
      const preferences = readPreferences(result.data());
      writeLocal(user.uid, preferences);
      return preferences;
    }
  }
  return readLocal(user.uid);
}

export async function savePreferences(user: User, preferences: Preferences) {
  writeLocal(user.uid, preferences);
  if (!user.isAnonymous) {
    await setDoc(doc(db, 'users', user.uid), {
      season_view: preferences.season_view,
      ...(preferences.default_sport ? { default_sport: preferences.default_sport } : {}),
    }, { merge: true });
  }
}

export function clearPreferences(uid: string) {
  memory.delete(uid);
  try { localStorage.removeItem(storageKey(uid)); } catch { /* Storage may be unavailable. */ }
}
