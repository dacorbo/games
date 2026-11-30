// What this browser remembers between visits.
import { cleanSettings, type GameInfo, type Settings } from '../protocol.ts';
import { preference } from '../../kit/input/store.ts';

const load = (k: string) => { try { return sessionStorage.getItem(k) ?? ''; } catch { return ''; } };
const save = (k: string, v: string) => { try { sessionStorage.setItem(k, v); } catch { /* private mode */ } };
export const tokens = { get: (code: string) => load('token:' + code), set: (code: string, token: string) => save('token:' + code, token) };
/** A tab keeps its own name; a new tab starts with the last name used in this browser. */
export const names = {
  get: () => { try { return sessionStorage.getItem('name') || localStorage.getItem('name') || ''; } catch { return ''; } },
  set: (n: string) => { save('name', n); try { localStorage.setItem('name', n); } catch { /* private mode */ } },
};
const kept = new Map<string, ReturnType<typeof preference<Settings>>>();
/** Settings this player picked as host. They carry over to the next room they host. */
export function picks(g: GameInfo) {
  if (!kept.has(g.id)) kept.set(g.id, preference<Settings>('settings:' + g.id, {}, v => cleanSettings(g.settings, v)));
  return kept.get(g.id)!;
}
