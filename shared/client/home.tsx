// iPhones can't make a page full screen, but one opened from the Home Screen has no browser around it.
import { useEffect, useState } from 'preact/hooks';
import { preference } from '../../kit/input/store.ts';

const seen = preference('home-tip', false, v => v === true);
const could = /iPhone|iPod/.test(navigator.userAgent) && !(navigator as { standalone?: boolean }).standalone && !matchMedia('(display-mode: standalone)').matches;
/** For the first visit to a lobby. It stays until dismissed or the page is left, and never comes back. */
let shown = could && !seen.get();
export function HomeTip() {
  const [open, set] = useState(shown);
  useEffect(() => { if (open) seen.set(true); }, []);
  return open ? <div id="hometip">
    <p><b>Play without the browser bars.</b> In the Share menu, choose Add to Home Screen, then open Bonus Room from there and enter your room code.</p>
    <button onClick={() => { shown = false; set(false); }}>Got it</button>
  </div> : null;
}
