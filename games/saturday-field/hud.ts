// What is written over the field. Plain elements, touched only when something in them changes.
import * as G from './rules.ts';
import * as K from './protocol.ts';
import { chance } from './chance.ts';
import { colorOf } from './look.ts';
import type { Person } from '../../shared/protocol.ts';

export const el = (tag: string, cls: string, ...kids: (Node | string)[]) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };
const text = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
const show = (e: HTMLElement, on: boolean) => { if (e.hidden === on) e.hidden = !on; };
const css = (e: HTMLElement, k: string, v: string) => { if (e.style.getPropertyValue(k) !== v) e.style.setProperty(k, v); };
export const mmss = (s: number) => { const n = Math.max(0, Math.ceil(s)); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };
/** A team's badge, as on its vests: a square for red, two bars for blue. */
const badge = (team: number) => el('i', `sf-badge t${team}`);

type Line = { on: HTMLElement; x: number };
export type State = {
  v: K.View; own: K.Own; now: number; myId: number; spectating: boolean;
  ammo: number; reload: number; alive: boolean;
  /** Who is being watched, by a spectator. 0 is the whole field. */
  watching: number; auto: boolean;
  scores: boolean; touch: boolean; pad: boolean; playing: boolean;
  settings: G.Settings;
};

export class Hud {
  readonly root = el('div', 'sf-hud');
  private left = el('span', 'l'); private time = el('b', ''); private right = el('span', 'r');
  private top = el('div', 'sf-top', this.left, this.time, this.right);
  private status = el('div', 'sf-status');
  private feed = el('div', 'sf-feed');
  private cross = el('div', 'sf-cross', el('i', ''), el('b', ''));
  private cells = Array.from({ length: G.HOPPER }, () => el('i', ''));
  private count = el('span', '');
  private ammo = el('div', 'sf-ammo', el('div', '', ...this.cells), this.count);
  private health = el('div', 'sf-health');
  private big = el('div', 'sf-big'); private sub = el('div', 'sf-sub');
  private note = el('div', 'sf-note');
  private board = el('div', 'sf-board');
  private mark = el('div', 'sf-mark', el('i', ''), el('span', ''));
  private tags = new Map<number, HTMLElement>();
  private tagBox = el('div', 'sf-tags');
  private splash = document.createElement('canvas');
  private lines: Line[] = [];
  private boardKey = ''; private hitAt = -9; private noteAt = -9;
  private people: () => readonly Person[];

  constructor(people: () => readonly Person[], myId: number) {
    this.people = people; this.myId = myId;
    this.splash.className = 'sf-splash'; this.splash.hidden = true;
    for (const e of [this.splash, this.cross, this.tagBox, this.mark]) e.ariaHidden = 'true';
    this.status.role = 'status'; this.feed.ariaLive = 'off';
    this.root.append(this.tagBox, this.mark, this.splash, this.cross, this.top, this.status, this.feed, this.ammo, this.health, this.big, this.sub, this.note, this.board);
  }
  private myId: number;
  private robots = new Map<number, string>();
  private list: readonly K.PlayerView[] | null = null;
  /** Robots' names come with the view. */
  know(v: K.View) { if (this.list === v.players) return; this.list = v.players; for (const p of v.players) if (p.bot) this.robots.set(p.id, p.bot); }
  name(id: number) { return this.robots.get(id) ?? this.people().find(p => p.id === id)?.name ?? 'Someone'; }
  private span(v: K.View, id: number) {
    const p = v.players.find(q => q.id === id), s = el('b', '', ...(p && p.team >= 0 ? [badge(p.team)] : []), this.name(id));
    s.style.color = tint(colorOf(p));
    return s;
  }
  splat(v: K.View, s: K.Splat, now: number) {
    const on = el('p', s.by === this.myId || s.on === this.myId ? 'me' : '', this.span(v, s.by), s.by === s.on ? ' splatted themselves' : ' splatted ', ...(s.by === s.on ? [] : [this.span(v, s.on)]));
    this.feed.append(on); this.lines.push({ on, x: now + 6 });
    while (this.lines.length > 5) this.lines.shift()!.on.remove();
  }
  clearFeed() { this.feed.replaceChildren(); this.lines = []; }
  hit(now: number, kind: 'hit' | 'out' | 'safe') { this.hitAt = now; this.cross.className = 'sf-cross'; void this.cross.offsetWidth; this.cross.className = 'sf-cross ' + kind; }
  say(s: string, now: number) { text(this.note, s); this.noteAt = now; show(this.note, true); }
  /** Paint all over your mask. */
  mask(c: string, seed: number, full: boolean) {
    const cv = this.splash, W = 64, H = 36, g = cv.getContext('2d', { willReadFrequently: true })!, off = cv.hidden || cv.classList.contains('off');
    if (cv.width !== W) { cv.width = W; cv.height = H; }
    const img = off ? g.createImageData(W, H) : g.getImageData(0, 0, W, H), n = parseInt(c.slice(1), 16), rnd = chance(seed);
    const dot = (x: number, y: number, white = 0) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= W || y >= H) return; const o = (y * W + x) * 4; for (let k = 0; k < 3; k++) { const v = n >> 16 - k * 8 & 255; img.data[o + k] = v + (255 - v) * white; } img.data[o + 3] = 255; };
    for (let i = 0; i < (full ? 10 : 3); i++) {
      const x = W * (0.5 + (rnd() - 0.5) * 1.05), y = H * (0.5 + (rnd() - 0.5) * 1.05), R = (full && i < 3 ? 7 : 3.5) + rnd() * 3.5;
      for (let a = -14; a <= 14; a++) for (let b = -14; b <= 14; b++) {
        const d = Math.hypot(a, b) + rnd() * 2.2 - 1.1;
        if (d < R || d < R * 1.5 && rnd() < 0.1) dot(x + a, y + b, d < R * 0.5 && rnd() < 0.16 ? 0.2 : 0);
      }
      if (full) for (let k = 0; k < 2; k++) { const dx = (rnd() - 0.5) * R, l = R + rnd() * 8; for (let q = 0; q < l; q++) dot(x + dx, y + q); }
    }
    g.putImageData(img, 0, 0);
    cv.className = 'sf-splash'; show(cv, true); void cv.offsetWidth;
    cv.classList.add(full ? 'full' : 'part');
  }
  wipe() { if (!this.splash.hidden) { this.splash.className = 'sf-splash off'; } }

  update(s: State) {
    const { v, own, now } = s, me = v.players.find(p => p.id === s.myId), teams = G.isTeams(v.mode), hill = G.isHill(v.mode);
    while (this.lines.length && this.lines[0].x < now) this.lines.shift()!.on.remove();
    if (now - this.noteAt > 1.6) show(this.note, false);
    // Scores, yours on the left.
    const a = teams ? (me?.team === G.BLUE ? G.BLUE : G.RED) : -1, solo = teams ? [] : [...v.players].sort((p, q) => q.score - p.score);
    if (teams && v.teams) {
      for (const [e, t] of [[this.left, a], [this.right, 1 - a]] as const) { if (e.dataset.t !== String(t)) { e.dataset.t = String(t); e.replaceChildren(badge(t), el('em', '')); css(e, 'background', G.TEAM_COLORS[t]); e.ariaLabel = G.TEAM_NAMES[t]; } text(e.lastElementChild as HTMLElement, String(v.teams[t])); }
    } else {
      const first = me ?? solo[0], rival = solo.find(p => p !== first);
      for (const [e, p] of [[this.left, first], [this.right, rival]] as const) { show(e, !!p); if (!p) continue; const c = colorOf(p); css(e, 'background', c); css(e, 'color', dark(c) ? '#fff' : '#20283a'); text(e, String(p.score)); }
    }
    text(this.time, v.phase === 'ready' ? mmss(s.settings.minutes * 60) : v.phase === 'over' ? '0:00' : mmss(v.left));
    this.time.classList.toggle('hurry', v.phase === 'play' && v.left <= 30);
    text(this.status, this.line(s, me));
    show(this.status, !!this.status.textContent);
    // Your own things.
    const mine = !s.spectating && s.alive && v.phase !== 'over';
    show(this.cross, mine);
    show(this.ammo, mine);
    if (mine) {
      css(this.ammo, '--c', colorOf(me));
      const n = s.reload > 0 ? Math.floor((1 - s.reload / G.RELOAD_TICKS) * G.HOPPER) : s.ammo;
      this.cells.forEach((e, i) => { const on = i < n; if ((e.className === 'e') === on) e.className = on ? '' : 'e'; });
      text(this.count, s.reload > 0 ? '…' : String(s.ammo));
      this.ammo.classList.toggle('low', s.ammo <= 4 || s.reload > 0);
    }
    const left = s.settings.hits - (me?.hurt ?? 0);
    show(this.health, mine && s.settings.hits > 1);
    if (!this.health.hidden && this.health.dataset.k !== `${left}/${s.settings.hits}`) { this.health.dataset.k = `${left}/${s.settings.hits}`; this.health.replaceChildren(...Array.from({ length: s.settings.hits }, (_, i) => el('i', i < left ? '' : 'e'))); this.health.ariaLabel = `${left} of ${s.settings.hits} hits left`; }
    // The middle of the screen.
    let big = '', sub = '';
    if (v.phase === 'ready') { big = String(Math.max(1, Math.ceil(v.left))); sub = me && teams ? `You’re on ${G.TEAM_NAMES[me.team]}` : hill ? 'Hold the hill' : 'Everyone for themselves'; }
    else if (v.phase === 'over') { big = verdict(v.won ?? []); }
    else if (!s.spectating && own.back !== undefined) { big = `Back in ${Math.max(1, Math.ceil(own.back / 60))}`; }
    else if (v.phase === 'play' && v.left > s.settings.minutes * 60 - 0.9) big = 'Go!';
    if (!s.spectating && own.back !== undefined && v.phase === 'play') {
      const key = `${own.by}`;
      if (this.sub.dataset.by !== key) { this.sub.dataset.by = key; this.sub.replaceChildren(...(own.by === s.myId ? ['Your own paint!'] : ['Splatted by ', this.span(v, own.by!)])); }
    } else { if (this.sub.dataset.by) { delete this.sub.dataset.by; this.sub.replaceChildren(); } text(this.sub, sub); }
    text(this.big, big);
    this.big.className = `sf-big ${v.phase}${!s.alive && v.phase === 'play' ? ' back' : ''}`;
    if (v.phase === 'over') css(this.big, '--c', '#fff');
    show(this.big, !!big); show(this.sub, !!this.sub.textContent);
    show(this.board, s.scores || v.phase === 'over');
    if (!this.board.hidden) this.table(s);
    this.root.classList.toggle('over', v.phase === 'over');
  }
  private line(s: State, me: K.PlayerView | undefined): string {
    const { v } = s, goal = G.goalOf(s.settings);
    if (v.phase === 'ready') return `${G.SETTINGS.mode.options[v.mode][1]}${goal ? `: first to ${goal}` : ''}`;
    if (v.phase === 'over') return '';
    if (v.hill) {
      const h = v.hill, team = G.isTeams(v.mode), who = h.by === null ? '' : team ? G.TEAM_NAMES[h.by] : h.by === s.myId ? 'You' : this.name(h.by);
      if (h.state === 'contested') return 'The hill is contested';
      if (h.by === null) return 'Nobody holds the hill';
      return h.state === 'held' ? `${who} ${who === 'You' ? 'hold' : 'holds'} the hill` : `${who} held the hill`;
    }
    if (s.own.shield && me && s.alive) return 'Protected until you shoot';
    return goal ? `First to ${goal}` : '';
  }
  private table(s: State) {
    const { v } = s, teams = G.isTeams(v.mode), hill = G.isHill(v.mode), key = JSON.stringify([v.players.map(p => [p.id, p.score, p.splats, p.outs, p.team, p.f & K.AWAY, this.name(p.id)]), v.teams]);
    if (key === this.boardKey) return;
    this.boardKey = key;
    const rows = (list: K.PlayerView[]) => [...list].sort((a, b) => b.score - a.score || b.splats - a.splats || a.outs - b.outs).map(p => {
      const dot = el('i', 'dot'); dot.style.background = colorOf(p);
      return el('tr', (p.id === s.myId ? 'me ' : '') + (p.f & K.AWAY ? 'away' : ''), el('th', '', p.team >= 0 ? badge(p.team) : dot, this.name(p.id)), ...(hill ? [el('td', '', `${p.score}s`)] : []), el('td', '', String(p.splats)), el('td', '', String(p.outs)));
    });
    const head = (label: string, c?: string) => { const t = el('tr', 'head', el('th', '', label), ...(hill ? [el('td', '', 'Hill')] : []), el('td', '', 'Splats'), el('td', '', 'Out')); if (c) t.style.background = c; return t; };
    this.board.replaceChildren(el('table', '', ...(teams
      ? [G.RED, G.BLUE].flatMap(t => [head(`${G.TEAM_NAMES[t]} ${v.teams?.[t] ?? 0}`, G.TEAM_COLORS[t]), ...rows(v.players.filter(p => p.team === t))])
      : [head(G.SETTINGS.mode.options[v.mode][1]), ...rows(v.players)])));
  }
  /** The hill's marker, always in reach of the eye. */
  hill(on: boolean, x: number, y: number, edge: boolean, c: string, label: string) {
    show(this.mark, on);
    if (!on) return;
    this.mark.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    css(this.mark, '--c', c); this.mark.classList.toggle('edge', edge);
    text(this.mark.lastElementChild as HTMLElement, label);
  }
  private used = new Set<number>();
  startTags() { this.used.clear(); }
  tag(p: K.PlayerView, x: number, y: number, faint: boolean, mate: boolean) {
    let t = this.tags.get(p.id);
    if (!t) { t = el('span', ''); this.tagBox.append(t); this.tags.set(p.id, t); }
    this.used.add(p.id);
    const key = `${this.name(p.id)}|${p.team}|${p.color}|${mate}`;
    if (t.dataset.k !== key) { t.dataset.k = key; t.replaceChildren(...(p.team >= 0 ? [badge(p.team)] : []), this.name(p.id)); t.style.setProperty('--c', colorOf(p)); t.style.color = tint(colorOf(p)); t.className = mate ? 'mate' : ''; }
    t.hidden = false; t.style.opacity = faint ? '0.45' : '1';
    t.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`;
  }
  endTags() { for (const [id, t] of this.tags) if (!this.used.has(id)) show(t, false); }
}
const dark = (c: string) => { const n = parseInt(c.slice(1), 16); return (n >> 16 & 255) * 0.3 + (n >> 8 & 255) * 0.59 + (n & 255) * 0.11 < 165; };
/** Light enough to read on the dark panels. */
const tint = (c: string) => `color-mix(in srgb, ${c} 62%, #fff)`;
export const verdict = (won: string[]) => (won.length === 1 ? `${won[0]} wins!` : won.length ? 'It’s a tie!' : 'Nobody is left.');
