// What is written over the field. What moves or changes every frame is plain elements; the rest only draws when it has changed.
import * as G from './rules.ts';
import * as K from './protocol.ts';
import { chance } from './chance.ts';
import { colorOf } from './look.ts';
import { POSE, fighter } from './models.ts';
import { Sketch } from './sketch.ts';
import { mmss } from '../../kit/format.ts';
import { ranked } from '../../kit/match/standings.ts';
import { el, replay, show, text } from '../../kit/ui/dom.ts';
import { mount } from '../../kit/ui/mount.ts';
import { h, type ComponentChild } from '../../kit/ui/parts.ts';
import type { Person } from '../../shared/protocol.ts';

const css = (e: HTMLElement, k: string, v: string) => { if (e.style.getPropertyValue(k) !== v) e.style.setProperty(k, v); };
/** A team's badge, as on its vests: a square for red, two bars for blue. */
const badge = (team: number) => el('i', `pb-badge t${team}`);
const Badge = ({ team }: { team: number }) => (team < 0 ? null : h('i', { class: `pb-badge t${team}` }));
/** Someone as they were written, so a line stays as it was when they change or go. */
type Who = { name: string; team: number; color: string };
const Who = ({ name, team, color }: Who) => h('b', { style: { color: tint(color) } }, h(Badge, { team }), name);

type Line = { key: number; me: boolean; by: Who; on: Who | null; x: number };
type Score = { score: number; team: number; color: string };
const Score = ({ cls, side: s }: { cls: string; side: Score | null }) =>
  s && h('span', { class: cls, style: { background: s.color, color: s.team < 0 ? (dark(s.color) ? '#fff' : '#20283a') : undefined }, 'aria-label': G.TEAM_NAMES[s.team] }, h(Badge, { team: s.team }), s.team < 0 ? s.score : h('em', null, s.score));
type Slot = { key: number; name: string; n: number | null; on: boolean };
type Bar = { slots: Slot[]; streak: number; light: boolean | null };
type Board = { groups: { label: string; color?: string; rows: (Who & { id: number; me: boolean; away: boolean; nums: (string | number)[] })[] }[]; /** What heads the points, where they aren't splats. */ points: string | null };
/** Both teams in one table, so that their columns line up. */
const Table = ({ groups, points }: Board) => h('table', null, groups.map((g, i) => h('tbody', { key: i },
  h('tr', { class: 'head', style: { background: g.color } }, h('th', null, g.label), [...(points ? [points] : []), 'Splats', 'Out'].map(s => h('td', null, s))),
  g.rows.map(p => h('tr', { key: p.id, class: `${p.me ? 'me ' : ''}${p.away ? 'away' : ''}` },
    h('th', null, p.team >= 0 ? h(Badge, { team: p.team }) : h('i', { class: 'dot', style: { background: p.color } }), p.name),
    p.nums.map(n => h('td', null, n)))))));
export type State = {
  v: K.View; own: K.Own; now: number; myId: number; spectating: boolean;
  /** How far from the middle of the screen the next ball may go, in pixels. */
  gap: number;
  /** Where that is from the middle, in pixels, or null if it can't be seen. */
  aim: { x: number; y: number } | null;
  gun: G.Gun; item: G.Item; scoped: boolean;
  /** Looking through the binoculars. */
  thermal: boolean;
  /** Whether a light of theirs is on, or null by day. */
  light: boolean | null; ammo: number; reload: number; alive: boolean;
  /** Who is being watched, by a spectator. 0 is the whole field. */
  watching: number; auto: boolean;
  scores: boolean;
  /** In a base. */
  safe: boolean;
  /** Out, and watching whoever did it. */
  cam: boolean;
  /** The gun chosen so far, while there is a choice. */
  pick: G.Gun | null;
  settings: G.Settings;
  /** Where they could get into the helicopter: which button, and how far along they are. */
  board: { key: string; done: number } | null;
  /** At the stick: seconds of fuel, the hull's share that is left, and which button gets out. */
  flying: { fuel: number; hull: number; key: string; /** Which buttons take it up and down. */ lift: string } | null;
};

/** The guns, to choose one of for this life. */
export const Guns = ({ on, choose }: { on: G.Gun; choose: (g: G.Gun) => void }) => h('div', { class: 'pb-guns', role: 'group', 'aria-label': 'Your gun for this life' }, G.GUNS.map((g, i) =>
  h('button', { type: 'button', class: i === on ? 'on' : '', 'aria-pressed': i === on, onClick: () => choose(i as G.Gun) }, h('b', null, i !== on && h('kbd', null, 1), g.name), h('span', null, ['Fast, holds 20', 'Long range, holds 5'][i]))));

/** One outfit, worn in their colour, on a canvas that is only drawn again when that changes. */
function portrait(e: HTMLCanvasElement | null, outfit: number, c: string, team: number) {
  const key = `${outfit}${c}${team}`, g = e?.getContext('2d');
  if (!e || !g || e.dataset.drawn === key) return;
  e.dataset.drawn = key;
  g.clearRect(0, 0, e.width, e.height);
  const s = new Sketch(g, e.width, e.height);
  s.look(1.3, 1.5, -2.6, 0, 0.95, 0, 34);
  fighter(s.rig.reset(), { ...POSE, c, team, outfit, pitch: -0.1 });
  s.paint();
}
/** What to wear, for everyone to see. It stays chosen on this device. */
export const Outfits = ({ on, c, team, pad, choose }: { on: number; c: string; team: number; pad: boolean; choose: (n: number) => void }) => h('div', { class: 'pb-outfits', role: 'group', 'aria-label': 'What you wear' },
  G.OUTFIT_NAMES.map((n, i) => h('button', { type: 'button', class: i === on ? 'on' : '', 'aria-pressed': i === on, onClick: () => choose(i) }, h('canvas', { width: 160, height: 200, 'aria-hidden': 'true', ref: (e: HTMLCanvasElement | null) => portrait(e, i, c, team) }), n)),
  pad && h('p', null, 'Left and right change what you wear'));

export class Hud {
  readonly root = el('div', 'pb-hud');
  private cross = el('div', 'pb-cross', el('s', ''), el('s', ''), el('s', ''), el('s', ''), el('i', ''));
  private wide = 0;
  private cells = Array.from({ length: G.HOPPER }, () => el('i', ''));
  private count = el('span', '');
  private ammo = el('div', 'pb-ammo', el('div', '', ...this.cells), this.count);
  private scope = el('div', 'pb-scope');
  private lenses = el('div', 'pb-lenses');
  /** The hill's marker, or one for each flag, and the helicopter's. */
  private marks = [0, 1, 2].map(() => el('div', 'pb-mark', el('i', ''), el('span', '')));
  private tags = new Map<number, HTMLElement>();
  private tagBox = el('div', 'pb-tags');
  private splash = document.createElement('canvas');
  private lines: Line[] = [];
  private made = 0; private noteAt = -9;
  private people: () => readonly Person[];

  private signal: AbortSignal;
  private myId: number;
  /** In the order they are drawn over each other. */
  private picks; private top; private status; private feed; private bar; private big; private sub; private note; private board; private copter;
  constructor(stage: HTMLElement, signal: AbortSignal, people: () => readonly Person[], myId: number, choose: (g: G.Gun) => void) {
    this.people = people; this.myId = myId; this.signal = signal;
    this.splash.className = 'pb-splash'; this.splash.hidden = true;
    for (const e of [this.scope, this.lenses, this.splash, this.cross, this.tagBox, ...this.marks]) e.ariaHidden = 'true';
    stage.append(this.root);
    this.root.append(this.scope, this.lenses, this.tagBox, ...this.marks, this.splash, this.cross);
    this.top = this.part<{ left: Score | null; right: Score | null; time: string; hurry: boolean }>('pb-top', m => [
      h(Score, { cls: 'l', side: m.left }), h('b', { class: m.hurry ? 'hurry' : '' }, m.time), h(Score, { cls: 'r', side: m.right }),
    ]);
    this.status = this.part<string>('pb-status', s => s);
    this.feed = this.part<Line[]>('pb-feed', lines => lines.map(l => h('p', { key: l.key, class: l.me ? 'me' : '' }, h(Who, l.by), l.on ? [' splatted ', h(Who, l.on)] : ' splatted themselves')));
    this.root.append(this.ammo);
    this.bar = this.part<Bar>('pb-bar', m => [
      m.slots.map((s, i) => h('div', { key: i, class: `${s.on ? 'on ' : ''}${s.n === 0 ? 'none' : ''}` }, h('kbd', null, s.key), s.name, s.n ? h('b', null, `×${s.n}`) : null)),
      m.light !== null && h('div', { key: 'light', class: m.light ? 'on' : '' }, h('kbd', null, 'T'), m.light ? 'Light on' : 'Light off'),
      h('p', { key: 'streak' }, m.streak ? `${m.streak} in a row` : ''),
    ]);
    this.big = this.part<string>('pb-big', s => s);
    this.sub = this.part<{ words: string; by?: Who }>('pb-sub', m => [m.words, m.by && h(Who, m.by)]);
    this.picks = this.part<G.Gun>('pb-pick', on => h(Guns, { on, choose }));
    this.note = this.part<string>('pb-note', s => s);
    this.board = this.part<Board>('pb-board', m => h(Table, m));
    this.copter = this.part<{ words: string; bars: { name: string; k: number; low: boolean }[] }>('pb-copter', m => [h('p', null, m.words), m.bars.map(b => h('div', { key: b.name, class: b.low ? 'low' : '' }, b.name, h('i', null, h('s', { style: { width: `${Math.round(b.k * 100)}%` } }))))]);
    this.status.root.role = 'status'; this.feed.root.ariaLive = 'off';
  }
  private part<D>(cls: string, draw: (data: D) => ComponentChild) { const m = mount<D>(this.root, this.signal, draw, { cls }); m.root.hidden = true; return m; }
  /** What opens the scores when it is tapped. */
  get scores() { return this.top.root; }
  private robots = new Map<number, string>();
  private list: readonly K.PlayerView[] | null = null;
  /** Robots' names come with the view. */
  know(v: K.View) { if (this.list === v.players) return; this.list = v.players; for (const p of v.players) if (p.bot) this.robots.set(p.id, p.bot); }
  name(id: number) { return this.robots.get(id) ?? this.people().find(p => p.id === id)?.name ?? 'Someone'; }
  private who(v: K.View, id: number): Who { const p = v.players.find(q => q.id === id); return { name: this.name(id), team: p?.team ?? -1, color: colorOf(p) }; }
  splat(v: K.View, s: K.Splat, now: number) {
    this.lines.push({ key: this.made++, me: s.by === this.myId || s.on === this.myId, by: this.who(v, s.by), on: s.by === s.on ? null : this.who(v, s.on), x: now + 6 });
    if (this.lines.length > 5) this.lines.shift();
  }
  clearFeed() { this.lines = []; }
  hit(kind: 'out' | 'safe') { this.cross.className = 'pb-cross'; replay(this.cross, kind); }
  say(s: string, now: number) { this.note.show(s); this.noteAt = now; }
  /** Paint all over your mask. */
  mask(c: string, seed: number) {
    const cv = this.splash, W = 64, H = 36, g = cv.getContext('2d', { willReadFrequently: true })!, off = cv.hidden || cv.classList.contains('off');
    if (cv.width !== W) { cv.width = W; cv.height = H; }
    const img = off ? g.createImageData(W, H) : g.getImageData(0, 0, W, H), n = parseInt(c.slice(1), 16), rnd = chance(seed);
    const dot = (x: number, y: number, white = 0) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= W || y >= H) return; const o = (y * W + x) * 4; for (let k = 0; k < 3; k++) { const v = n >> 16 - k * 8 & 255; img.data[o + k] = v + (255 - v) * white; } img.data[o + 3] = 255; };
    for (let i = 0; i < 10; i++) {
      const x = W * (0.5 + (rnd() - 0.5) * 1.05), y = H * (0.5 + (rnd() - 0.5) * 1.05), R = (i < 3 ? 7 : 3.5) + rnd() * 3.5;
      for (let a = -14; a <= 14; a++) for (let b = -14; b <= 14; b++) {
        const d = Math.hypot(a, b) + rnd() * 2.2 - 1.1;
        if (d < R || d < R * 1.5 && rnd() < 0.1) dot(x + a, y + b, d < R * 0.5 && rnd() < 0.16 ? 0.2 : 0);
      }
      for (let k = 0; k < 2; k++) { const dx = (rnd() - 0.5) * R, l = R + rnd() * 8; for (let q = 0; q < l; q++) dot(x + dx, y + q); }
    }
    g.putImageData(img, 0, 0);
    cv.className = 'pb-splash'; show(cv, true); void cv.offsetWidth;
    cv.classList.add('full');
  }
  wipe() { if (!this.splash.hidden) { this.splash.className = 'pb-splash off'; } }

  update(s: State) {
    const { v, own, now } = s, me = v.players.find(p => p.id === s.myId), teams = G.isTeams(v.mode), hill = G.isHill(v.mode);
    while (this.lines.length && this.lines[0].x < now) this.lines.shift();
    this.feed.show(this.lines);
    if (now - this.noteAt > 1.6) this.note.show(null);
    // Scores, yours on the left.
    const mineFirst = me?.team === G.BLUE ? [G.BLUE, G.RED] : [G.RED, G.BLUE], solo = ranked(v.players, p => p.score), first = me ?? solo[0];
    const [left, right] = teams ? mineFirst.map((t): Score => ({ score: v.teams?.[t] ?? 0, team: t, color: G.TEAM_COLORS[t] }))
      : [first, solo.find(p => p !== first)].map((p): Score | null => p ? { score: p.score, team: -1, color: colorOf(p) } : null);
    this.top.show({ left, right, time: v.phase === 'ready' ? mmss(s.settings.minutes * 60) : v.phase === 'over' ? '0:00' : mmss(v.left), hurry: v.phase === 'play' && v.left <= 30 });
    this.status.show(this.line(s, me) || null);
    // Your own things.
    const mine = !s.spectating && s.alive && v.phase !== 'over';
    show(this.cross, mine && !s.thermal && !!s.aim);
    if (s.aim) this.cross.style.transform = s.aim.x || s.aim.y ? `translate(${s.aim.x.toFixed(1)}px,${s.aim.y.toFixed(1)}px)` : '';
    show(this.lenses, mine && s.thermal);
    this.wide += (s.gap - this.wide) * 0.4;
    // Through the scope, its own lines are enough while the aim is true.
    css(this.cross, '--g', `${Math.max(2, this.wide).toFixed(1)}px`); this.cross.classList.toggle('true', this.wide < 3);
    show(this.ammo, mine);
    show(this.scope, mine && s.scoped); this.root.classList.toggle('scoped', mine && s.scoped);
    if (mine) {
      css(this.ammo, '--c', colorOf(me));
      const g = G.GUNS[s.gun], n = s.reload > 0 ? Math.floor((1 - s.reload / g.reload) * g.hopper) : s.ammo;
      this.cells.forEach((e, i) => { show(e, i < g.hopper); const on = i < n; if ((e.className === 'e') === on) e.className = on ? '' : 'e'; });
      text(this.count, s.reload > 0 ? '…' : String(s.ammo));
      this.ammo.classList.toggle('low', s.ammo <= g.hopper / 5 || s.reload > 0);
    }
    const at = mine ? s.flying : null, get = mine ? s.board : null;
    this.copter.show(at ? { words: at.fuel <= 0 ? 'No power: going down' : at.hull * G.HULL <= G.HULL_WILD ? `Out of control! Hold ${at.key} to bail out` : `${at.lift}. Hold ${at.key} to get out`, bars: [{ name: 'Fuel', k: at.fuel / (G.FUEL / 60), low: at.fuel < 10 }, { name: 'Hull', k: at.hull, low: at.hull <= 0.3 }] }
      : get ? { words: `Hold ${get.key} to fly`, bars: get.done > 0 ? [{ name: '', k: get.done, low: false }] : [] } : null);
    this.copter.root.classList.toggle('ask', !at);
    const kit = own.kit ?? { streak: 0, grenades: 0, sentries: 0 }, count = [null, null, kit.grenades, kit.sentries, null];
    this.bar.show(mine ? { slots: G.ITEMS.map((name, i) => ({ name, n: count[i], on: i === s.item, key: G.slotOf(i as G.Item) })).filter((_, i) => i === G.THERMAL ? s.light !== null : i > G.SNIPER || i === s.gun), light: s.light, streak: kit.streak } : null);
    // The middle of the screen.
    let big = '', sub: { words: string; by?: Who } = { words: '' };
    const out = !s.spectating && own.back !== undefined;
    if (v.phase === 'ready') { big = String(Math.max(1, Math.ceil(v.left))); sub.words = me && teams ? `You’re on ${G.TEAM_NAMES[me.team]}` : hill ? 'Hold the hill' : 'Everyone for themselves'; }
    else if (v.phase === 'over') big = verdict(v.won ?? []);
    else if (out) {
      big = `Back in ${Math.max(1, Math.ceil(own.back! / 60))}`;
      sub = own.by === s.myId ? { words: 'Your own paint!' } : { words: 'Splatted by ', by: this.who(v, own.by!) };
    } else if (v.left > s.settings.minutes * 60 - 0.9) big = 'Go!';
    this.big.show(big || null);
    this.big.root.className = `pb-big ${v.phase}${!s.alive && v.phase === 'play' ? ' back' : ''}`;
    this.sub.show(sub.words ? sub : null);
    this.picks.show(!s.spectating && v.phase !== 'over' ? s.pick : null);
    this.board.show(s.scores || v.phase === 'over' ? this.rows(s) : null);
    this.root.classList.toggle('over', v.phase === 'over'); this.root.classList.toggle('cam', s.cam);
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
    const said = this.flagLine(s, me);
    if (said) return said;
    if (s.safe) return 'Safe: no paint gets in or out';
    if (s.own.shield && me && s.alive) return 'Protected until you shoot';
    return goal ? `First to ${goal}` : '';
  }
  /** What there is to do about the flags, or nothing while both are home. */
  private flagLine({ v, myId, spectating }: State, me: K.PlayerView | undefined): string {
    if (!v.flags) return '';
    const name = (t: number) => (spectating || !me ? `the ${G.TEAM_NAMES[t]} flag` : t === me.team ? 'your flag' : 'their flag');
    const t = me?.team === G.BLUE ? 1 : 0, own = v.flags[t], theirs = v.flags[1 - t];
    if (!spectating && theirs.by === myId) return own.state === 'home' ? 'Take their flag to your stand' : own.state === 'dropped' ? 'Return your flag so you can score' : 'You can’t score while they have your flag';
    for (const i of [t, 1 - t]) {
      const f = v.flags[i], n = name(i);
      if (f.state === 'carried') return `${this.name(f.by!)} has ${n}`;
      if (f.state === 'dropped') return `${n[0].toUpperCase()}${n.slice(1)} is on the ground`;
    }
    return '';
  }
  private rows({ v, myId }: State): Board {
    const hill = G.isHill(v.mode), flag = G.isFlag(v.mode), group = (label: string, list: K.PlayerView[], color?: string) => ({ label, color, rows: ranked(list, p => p.score, p => p.splats, p => -p.outs).map(p =>
      ({ id: p.id, name: this.name(p.id), team: p.team, color: colorOf(p), me: p.id === myId, away: !!(p.f & K.AWAY), nums: [...(hill ? [`${p.score}s`] : flag ? [p.score] : []), p.splats, p.outs] })) });
    return { points: hill ? 'Hill' : flag ? 'Flags' : null, groups: G.isTeams(v.mode) ? [G.RED, G.BLUE].map(t => group(`${G.TEAM_NAMES[t]} ${v.teams?.[t] ?? 0}`, v.players.filter(p => p.team === t), G.TEAM_COLORS[t])) : [group(G.SETTINGS.mode.options[v.mode][1], v.players)] };
  }
  /** The hill's marker or a flag's, always in reach of the eye. */
  mark(i: number, on: boolean, x: number, y: number, edge: boolean, c: string, label: string) {
    const m = this.marks[i];
    show(m, on);
    if (!on) return;
    m.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    css(m, '--c', c); m.classList.toggle('edge', edge);
    text(m.lastElementChild as HTMLElement, label);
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
