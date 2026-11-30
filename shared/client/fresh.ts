// Noticing that the server has been updated since this page was loaded.
declare const __BUILD__: string;
/** This page's build, put there by the bundler. Nothing in development. */
export const BUILD = typeof __BUILD__ === 'string' ? __BUILD__ : '';

/** What to do about the server being on another build: say so, or reload by itself. That only happens in the lobby, and once for each build, so that it can't go round in circles. */
export function stale(mine: string, theirs: string, screen: string | undefined, tried: string | null): '' | 'say' | 'reload' {
  if (!mine || !theirs || mine === theirs) return '';
  return screen === 'lobby' && tried !== null && tried !== theirs ? 'reload' : 'say';
}
const TRIED = 'reloaded', BACK = 'rejoin';
/** The build last reloaded for, or null if that can't be remembered. */
export function tried() { try { return sessionStorage.getItem(TRIED) ?? ''; } catch { return null; } }
/** Reloads, and comes back into the same room. */
export function reload(to: { code: string; spectating: boolean; name: string }, build: string) {
  try { sessionStorage.setItem(BACK, JSON.stringify(to)); sessionStorage.setItem(TRIED, build); } catch { /* private mode: the join screen has the code */ }
  location.reload();
}
/** Where this page was before it reloaded itself. Only told once. */
export function comingBack(): { code: string; spectating: boolean; name: string } | null {
  try {
    const raw = sessionStorage.getItem(BACK);
    sessionStorage.removeItem(BACK);
    const to = raw ? JSON.parse(raw) : null;
    return typeof to?.code === 'string' && to.code && (to.spectating || to.name) ? to : null;
  } catch { return null; }
}
