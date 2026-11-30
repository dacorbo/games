import './style.css';
import * as G from './rules.ts';
import * as S from './sounds.ts';
import { FEATHER, INK, LAMP, glyph, icon, paintCat, paintLetter, paintPigeon, paintRoom, paintVote, stationSvg, svg } from './board.ts';
import { tutorial } from './tutorial.ts';
import art from './art.svg';
import { COLORS, TICK } from '../../shared/protocol.ts';
import * as A from '../../shared/client/audio.ts';
import { controls } from '../../shared/client/controls.ts';
import { fit, pen } from '../../shared/client/draw.ts';
import type { ClientGame, GameContext, GameScreen } from '../../shared/client/game.ts';
import { Timeline } from '../../shared/client/timeline.ts';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = matchMedia('(pointer: coarse)').matches;
const el = (tag: string, cls: string, ...kids: (Node | string)[]) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };
const text = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
/** Only redraws a piece of the page when what it shows has changed. */
const changed = (e: HTMLElement, key: string) => e.dataset.key !== key && ((e.dataset.key = key), true);
const mmss = (s: number) => `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, '0')}`;
const SECRET: Record<G.Own['role'], [title: string, text: string]> = {
  crew: ['You are an honest pigeon', 'Get the letters out. One of you is fouling the tools, so watch who was where. Wipe a tool if you don’t trust it.'],
  cat: ['You are the stool pigeon', (touch ? 'Press Foul' : 'Press F') + ', then do a job or wipe a tool. It looks the same, but that tool ruins the next letter. Working leaves your feather on it. Wiping doesn’t.'],
  watching: ['Who is the stool pigeon?', 'One of these pigeons is secretly fouling the tools. Keep an eye on who works where.'],
};

function open(ctx: GameContext): GameScreen {
  const { myId, signal } = ctx;
  const read = controls(signal), timeline = new Timeline<G.View>();
  const cv = document.createElement('canvas'), g = cv.getContext('2d')!;
  cv.setAttribute('aria-label', 'The post loft');
  const status = el('div', 'sp-status'), card = el('div', 'sp-card'), secret = el('button', 'sp-secret') as HTMLButtonElement;
  const files = el('div', 'sp-files'), line = el('div', 'sp-line'), acts = el('div', 'sp-acts');
  const hold = { act: false, wipe: false };
  const field = document.createElement('input');
  Object.assign(field, { placeholder: 'Say something (Enter)', maxLength: G.TALK_MAX, autocomplete: 'off', ariaLabel: 'Say something' });
  const button = (label: string, run: () => void) => { const b = el('button', '', label) as HTMLButtonElement; b.type = 'button'; b.onclick = () => { b.blur(); run(); }; return b; };
  const call = (n: number) => ctx.send({ a: 'call', n } satisfies G.Input);
  const form = document.createElement('form');
  form.append(field);
  form.onsubmit = e => {
    e.preventDefault();
    if (field.value.trim()) ctx.send({ a: 'talk', text: field.value } satisfies G.Input);
    field.value = ''; field.blur();
  };
  const calls = ['Z  Not me', 'X  Saw something', 'C  Was fouled', 'V  Was clean'].map((s, n) => button(touch ? s.slice(3) : s, () => call(n)));
  acts.append(...calls, form);
  const dirty = button('Foul', () => ctx.send({ a: 'dirty' } satisfies G.Input));
  if (touch) {
    const pad = el('div', 'sp-pad');
    for (const [label, k] of [['Wipe', 'wipe'], ['Work', 'act']] as const) {
      const b = el('button', '', label);
      b.onpointerdown = e => { e.preventDefault(); b.setPointerCapture(e.pointerId); hold[k] = true; };
      b.onpointerup = b.onpointercancel = () => (hold[k] = false);
      pad.append(b);
    }
    pad.append(dirty);
    acts.prepend(pad);
  }
  const view3 = el('div', 'sp-view', cv, secret, card), root = el('div', 'sp', status, view3, files, line, acts);
  acts.hidden = ctx.spectating;
  ctx.stage.append(root);
  const { disc, ring, pill, box } = pen(g);
  const still = document.createElement('canvas'), sg = still.getContext('2d')!;
  let stillKey = '', snap: G.View | null = null, own: G.Own | null = null, cam = { k: 1, x: 0, y: 0 };
  let seq = 0, pending: { seq: number; dx: number; dy: number }[] = [], body: G.Body | null = null, err = { x: 0, y: 0 };
  let target: { x: number; y: number } | null = null, foundSeen: number | null = null, covered = false;
  let faces = new Map<number, { x: number; y: number; face: number; step: number }>(), says = new Map<number, { text: string; at: number }>();
  let puffs: { text: string; x: number; y: number; at: number; c: string }[] = [], birds: { at: number; y: number }[] = [], flash = -9;

  const who = (id: number) => ctx.players().find(p => p.id === id)?.name ?? 'A pigeon';
  const mine = () => snap?.players.find(p => p.id === myId);
  const free = () => { const p = mine(); return !!p && !p.caged && (snap!.phase === 'play' || (snap!.phase === 'grill' && snap!.trial?.id !== myId)); };

  function view(m: G.View, o: G.Own) {
    const now = performance.now() / 1000;
    snap = m; own = o;
    timeline.push(m, now);
    reconcile(m, o.ack);
    // What a wipe found is said only on screen, and only to whoever wiped.
    if (o.found && foundSeen !== null && o.found.n !== foundSeen) {
      const [x, y] = G.SPOTS[o.found.station];
      puffs.push({ text: o.found.fouled ? 'It was fouled!' : 'It was clean', x, y: y - 0.7, at: now, c: o.found.fouled ? '#ff8f7a' : '#a9f0c8' });
    }
    foundSeen = o.found?.n ?? 0;
    for (const e of m.events) onEvent(e, m, now);
    hud(m, o);
  }
  function reconcile(m: G.View, ack: number) {
    const me = mine(), before = body;
    body = me ? { x: me.x, y: me.y } : null;
    pending = pending.filter(i => i.seq > ack);
    if (!free()) pending = [];
    if (!body) return;
    for (const i of pending) G.walk(body, i.dx, i.dy, TICK);
    if (before) { err.x += before.x - body.x; err.y += before.y - body.y; }
    if (Math.hypot(err.x, err.y) > 1.5) err = { x: 0, y: 0 };
  }

  // ---- controls ----
  const keys = new Set<string>();
  const typing = (e: Event) => e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement;
  const point = (id: number) => {
    if (!snap || id === myId) return;
    if (snap.phase === 'grill' && snap.trial?.id === myId) ctx.send({ a: 'sing', id } satisfies G.Input);
    else ctx.send({ a: 'eye', id: mine()?.eye === id ? 0 : id } satisfies G.Input);
  };
  addEventListener('keydown', e => {
    if (e.code === 'Escape' && e.target === field) field.blur();
    if (ctx.spectating || typing(e) || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Enter' && !(e.target instanceof HTMLButtonElement) && snap?.phase !== 'over') { e.preventDefault(); field.focus(); }
    else if (e.code === 'KeyF') ctx.send({ a: 'dirty' } satisfies G.Input);
    else if (e.code === 'KeyQ') covered = !covered;
    else if (e.code === 'KeyE') keys.add('e');
    else if (['KeyZ', 'KeyX', 'KeyC', 'KeyV'].includes(e.code)) call('ZXCV'.indexOf(e.code[3]));
    else if (/^Digit[1-8]$/.test(e.code)) { const p = snap?.players[Number(e.code[5]) - 1]; if (p) point(p.id); }
  }, { signal });
  addEventListener('keyup', e => { if (e.code === 'KeyE') keys.delete('e'); }, { signal });
  addEventListener('blur', () => { keys.clear(); hold.act = hold.wipe = false; }, { signal });
  field.onfocus = () => keys.clear();
  secret.onclick = () => { secret.blur(); covered = !covered; };
  cv.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const r = cv.getBoundingClientRect(), d = cv.width / r.width;
    target = { x: ((e.clientX - r.left) * d - cam.x) / cam.k, y: ((e.clientY - r.top) * d - cam.y) / cam.k };
  }, { signal });
  function tick() {
    let { dx, dy, a } = read() as { dx: number; dy: number; a: boolean };
    if (dx || dy) target = null;
    else if (target && body) {
      const x = target.x - body.x, y = target.y - body.y, d = Math.hypot(x, y);
      const near = G.spotAt(body), same = near >= 0 && near === G.spotAt(target) && Math.hypot(body.x - G.SPOTS[near][0], body.y - G.SPOTS[near][1]) < 1.3;
      if (d < 0.12 || (same && snap?.phase === 'play')) target = null; else { dx = x / Math.max(d, 0.1); dy = y / Math.max(d, 0.1); }
    }
    if (!own || own.role === 'watching' || snap?.phase === 'over') return;
    ctx.send({ a: 'move', seq: ++seq, dx, dy, act: a || hold.act, wipe: keys.has('e') || hold.wipe } satisfies G.Input);
    if (!free() || !body) { target = null; return; }
    pending.push({ seq, dx, dy });
    if (pending.length > 120) pending.shift();
    G.walk(body, dx, dy, TICK);
  }

  // ---- words ----
  function hud(m: G.View, o: G.Own) {
    const me = mine();
    ctx.clock(m.phase === 'over' ? '' : m.phase === 'grill' ? `Grilling ${mmss(m.left)}` : mmss(m.shift));
    const key = [m.delivered, m.quota, m.strikes, m.limit, m.flying].join();
    if (changed(status, key)) status.replaceChildren(
      el('span', '', 'Delivered ', el('b', '', `${m.delivered} of ${m.quota}`)),
      el('span', '', 'Strikes ', el('b', 'sp-x', '✕'.repeat(Math.min(m.strikes, m.limit))), el('b', 'sp-o', '✕'.repeat(Math.max(0, m.limit - m.strikes)))),
      el('span', 'sp-air', m.flying ? `${m.flying} in the air` : ''));
    ctx.marks(new Map(m.players.map(p => [p.id, { out: p.caged > 0, note: p.caged ? `caged ${Math.ceil(p.caged)}` : p.cleared ? 'cleared' : '' }])));
    ctx.banner(m.phase !== 'verdict' || !m.trial ? '' : m.trial.caged ? `${who(m.trial.id)} was innocent. Strike!` : `${who(m.trial.id)} walks free`);
    secrets(m, o); cases(m); lineup(m); cards(m, o);
    calls.forEach(b => (b.disabled = !me));
    field.disabled = !me;
    ctx.hint(hint(m, o));
  }
  function hint(m: G.View, o: G.Own): string {
    const me = mine();
    if (o.role === 'watching' || !me) return ctx.spectating ? '' : 'You are watching. You play from the next match.';
    if (m.phase === 'grill') {
      if (m.trial!.id === myId) return 'You are on the stool. Press a number to sing on someone, or Enter to talk your way out.';
      return me.caged ? 'You are in the cage, so you have no vote.' : `Stand left to cage ${who(m.trial!.id)}, right to let them go.`;
    }
    if (m.phase !== 'play') return '';
    if (me.caged) return `You are caged for ${Math.ceil(me.caged)} more seconds.`;
    if (!m.shift) return 'The shift is over. Waiting for the last letters.';
    const at = G.spotAt(me), st = m.stations[at], work = touch ? 'Work' : 'Space', wipe = touch ? 'Wipe' : 'E', l = me.carry;
    if (l) {
      if (l.done === G.STEPS) return at === G.WINDOW ? `${work} sends the letter out.` : 'This letter is done. Take it to the window on the right.';
      const next = l.steps[l.done];
      if (at === G.TRAY) return `Take this to ${G.TITLES[next].toLowerCase()}. ${work} puts it back in the tray.`;
      if (at !== next) return `This letter needs ${G.TITLES[next].toLowerCase()} next.`;
      return st.letter && st.letter.steps[st.letter.done] === at ? `The ${G.TITLES[at].toLowerCase()} is taken. Wait, or put yours back in the tray.` : `${work} puts the letter down here.`;
    }
    if (me.job) return 'Keep holding…';
    if (at === G.TRAY) return m.tray ? `${work} takes a letter.` : 'No letters waiting. Finish the ones already out.';
    if (st?.letter) {
      if (st.letter.steps[st.letter.done] !== at) return `${work} picks up the letter. Hold ${wipe} to wipe the tool.`;
      if (st.letter.last === myId) return `You did the last job on this one, so someone else does this. Hold ${wipe} to wipe.`;
      return `Hold ${work} to work on it. Hold ${wipe} to wipe the tool first.`;
    }
    if (st) return `Nothing to work on here. Hold ${wipe} to wipe the tool.`;
    return touch ? 'Tap to walk. Get letters from the tray on the left.' : 'WASD or arrows to walk, or click. Get letters from the tray on the left. Press 1 to 8 to stare at a suspect.';
  }
  function secrets(m: G.View, o: G.Own) {
    const d = o.dirty, hide = covered && m.phase !== 'over';
    const label = hide ? 'Role hidden (Q)' : o.role === 'watching' ? 'Watching' : o.role === 'crew' ? 'Honest pigeon' : !d ? '' : d.armed ? 'Stool pigeon: your next job fouls the tool' : d.wait > 0 ? `Stool pigeon: dirty work in ${Math.ceil(d.wait)}` : touch ? 'Stool pigeon: press Foul for dirty work' : 'Stool pigeon: press F for dirty work';
    text(secret, label);
    secret.classList.toggle('cat', !hide && o.role === 'cat'); secret.classList.toggle('armed', !hide && !!d?.armed);
    secret.hidden = ctx.spectating || m.phase === 'intro' || m.phase === 'over';
    dirty.hidden = hide || o.role !== 'cat';
  }
  function cases(m: G.View) {
    files.hidden = !m.cases.length;
    if (!changed(files, `${m.cases.length}`)) return;
    files.replaceChildren(el('b', '', 'Caught by the cat'), ...m.cases.map((c, i) => {
      const f = el('span', 'sp-case', `${i + 1}`);
      for (const { station, print } of c.prints) {
        const s = el('i', '');
        s.innerHTML = stationSvg(station) + (print ? svg(FEATHER, COLORS[print.color]) : '<em>none</em>'); // our own drawings, no player text
        s.title = `${G.TITLES[station]}: ${print ? `${print.name}’s feather was on it` : 'no feather on it'}`;
        s.setAttribute('role', 'img'); s.ariaLabel = s.title;
        f.append(s);
      }
      return f;
    }));
  }
  function lineup(m: G.View) {
    const singing = m.phase === 'grill' && m.trial?.id === myId, me = mine(), n = new Map<number, number>();
    for (const p of m.players) if (p.eye) n.set(p.eye, (n.get(p.eye) ?? 0) + 1);
    const here = m.players.filter(p => ctx.players().find(q => q.id === p.id)?.connected).length;
    line.hidden = m.phase === 'over';
    if (!changed(line, JSON.stringify([m.players.map(p => [p.id, who(p.id), p.cleared, n.get(p.id)]), me?.eye, singing, m.trial?.sing, here, m.phase]))) return;
    line.replaceChildren(el('b', '', ctx.spectating ? 'Stares' : singing ? 'Sing on' : 'Stare at'), ...m.players.map((p, i) => {
      const dot = el('i', ''), b = button('', () => point(p.id));
      dot.style.background = COLORS[p.color];
      b.replaceChildren(el('small', '', `${i + 1}`), dot, el('span', '', who(p.id)), el('small', 'sp-n', p.cleared ? 'cleared' : n.get(p.id) ? `${n.get(p.id)}/${G.needed(here - 1)}` : ''));
      b.disabled = p.id === myId || !me || (singing ? false : p.cleared || m.phase !== 'play');
      b.setAttribute('aria-pressed', String(singing ? m.trial!.sing === p.id : me?.eye === p.id));
      return b;
    }));
  }
  function cards(m: G.View, o: G.Own) {
    const over = m.phase === 'over' && m.left > 0;
    card.hidden = m.phase !== 'intro' && !over;
    if (card.hidden || !changed(card, m.phase + o.role + covered)) return;
    if (m.phase === 'intro') {
      const [title, body] = covered ? ['Role hidden', 'Press Q to look.'] : SECRET[o.role];
      card.className = 'sp-card' + (o.role === 'cat' && !covered ? ' cat' : '');
      card.replaceChildren(el('h2', '', title), el('p', '', body), el('small', '', `Each letter needs three jobs, and nobody does two in a row. Send ${m.quota} before the shift ends. ${m.limit} strikes and the cat wins.`));
    } else if (m.reveal) {
      const r = m.reveal, dot = el('i', ''), head = el('h2', '', dot, `${r.name} was the stool pigeon`);
      dot.style.background = COLORS[r.color];
      card.className = 'sp-card';
      const list = el('ul', '', ...r.fouls.slice(-7).map(f => el('li', '', `${mmss(f.at)}  Fouled the ${G.TITLES[f.station].toLowerCase()} while ${f.how === 'work' ? 'working' : 'wiping'}${f.hit ? ', and it spoiled a letter' : ''}`)));
      card.replaceChildren(head, el('p', '', `${r.why} ${r.win === 'crew' ? 'The crew wins!' : r.win === 'cat' ? 'The stool pigeon wins!' : 'No winner.'}`), r.fouls.length ? list : el('p', '', 'They never fouled a thing.'));
    }
  }

  // ---- events ----
  function onEvent(e: G.GameEvent, m: G.View, now: number) {
    const p = 'id' in e ? m.players.find(q => q.id === e.id) : undefined, pan = p ? (p.x / G.W) * 2 - 1 : 0;
    const play = (s: (k: A.Kit) => void) => A.effect(s, m.clock, pan);
    const say = (id: number, s: string) => { says.set(id, { text: s, at: now }); ctx.feed(`${who(id)}: ${s}`); play(S.coo(p?.color ?? 0)); };
    switch (e.e) {
      case 'take': play(S.take); break;
      case 'put': play(S.put); break;
      case 'stamp': play(S.stamp); break;
      case 'wiped': play(S.wiped); break;
      case 'launch': play(S.launch); birds.push({ at: now, y: 5 }); break;
      case 'home': play(S.home); puffs.push({ text: 'Delivered!', x: 16.2, y: 3.4, at: now, c: '#a9f0c8' }); break;
      case 'caught': play(S.caught); flash = now; puffs.push({ text: 'The cat got it!', x: 15.6, y: 3.4, at: now, c: '#ff8f7a' }); ctx.feed('The cat caught a letter'); break;
      case 'call': say(e.id, e.n >= 2 ? `The ${G.TITLES[e.station].toLowerCase()} ${G.CALLS[e.n]}` : G.CALLS[e.n]); break;
      case 'talk': say(e.id, e.text); break;
      case 'grill': play(S.grill); target = null; ctx.feed(`${who(e.id)} is on the stool`); break;
      case 'sing': says.set(e.id, { text: `It was ${who(e.on)}!`, at: now }); ctx.feed(`${who(e.id)} sings on ${who(e.on)}`); play(S.coo(p?.color ?? 0)); break;
      case 'verdict': play(e.caged ? S.cage : S.spring); ctx.feed(e.caged ? `${who(e.id)} was caged` : `${who(e.id)} walks free`); break;
      case 'freed': play(S.spring); ctx.feed(`${who(e.id)} is out, and cleared`); break;
    }
  }

  // ---- drawing ----
  function label(s: string, x: number, y: number, size: number, color: string, font = 'Bricolage Grotesque') {
    g.save(); g.translate(x, y); g.scale(1 / cam.k, 1 / cam.k);
    g.font = `700 ${Math.max(11, cam.k * size)}px "${font}"`; g.textAlign = 'center'; g.lineJoin = 'round';
    g.lineWidth = Math.max(3, cam.k * size * 0.24); g.strokeStyle = INK; g.fillStyle = color;
    g.strokeText(s, 0, 0); g.fillText(s, 0, 0);
    g.restore();
  }
  function steps(l: G.LetterView, x: number, y: number) {
    pill(x - 0.72, y - 0.23, 1.44, 0.46, 0.2, '#1a1626dd');
    l.steps.forEach((s, i) => {
      const cx = x + (i - 1) * 0.45;
      if (i === l.done) disc(cx, y, 0.24, '#fff5');
      icon(g, s, cx, y, 0.34, i < l.done);
      if (i < l.done) { g.strokeStyle = '#a9f0c8'; g.lineWidth = 0.07; g.beginPath(); g.moveTo(cx - 0.12, y); g.lineTo(cx - 0.03, y + 0.1); g.lineTo(cx + 0.14, y - 0.12); g.stroke(); }
    });
  }
  function bubble(s: string, x: number, y: number) {
    g.save(); g.translate(x, y);
    const size = Math.max(12, cam.k * 0.34), words = s.split(' '), lines: string[] = [''];
    for (const w of words) for (const part of w.match(/.{1,26}/gu) ?? []) { const t = lines.at(-1)! + (lines.at(-1) ? ' ' : '') + part; if (t.length > 26 && lines.at(-1)) lines.push(part); else lines[lines.length - 1] = t; }
    g.scale(1 / cam.k, 1 / cam.k); g.font = `700 ${size}px "Bricolage Grotesque"`; g.textAlign = 'center';
    const w = Math.max(...lines.map(l => g.measureText(l).width)) + size, h = lines.length * size * 1.2 + size * 0.6;
    const cx = Math.max(w / 2 + 4 - (x * cam.k + cam.x), Math.min(0, cv.width - w / 2 - 4 - (x * cam.k + cam.x))) || 0, top = Math.max(-h, 4 - (y * cam.k + cam.y));
    pill(cx - w / 2, top, w, h, size * 0.45, '#fff6e0', INK, size * 0.14);
    g.fillStyle = INK; lines.forEach((l, i) => g.fillText(l, cx, top + size * (1.2 + i * 1.2)));
    g.restore();
  }
  function frame(now: number, dt: number) {
    const { w, h } = fit(g);
    if (!snap || !own) return;
    const m = snap, k = Math.min(w / (G.W + 1), h / (G.H + 1.4));
    cam = { k, x: (w - G.W * k) / 2, y: (h - (G.H - 0.2) * k) / 2 };
    const key = `${w},${h}`;
    if (key !== stillKey) { stillKey = key; still.width = w; still.height = h; sg.setTransform(k, 0, 0, k, cam.x, cam.y); paintRoom(sg); }
    g.drawImage(still, 0, 0);
    g.setTransform(k, 0, 0, k, cam.x, cam.y);
    paintCat(g, Math.min(1, m.strikes / m.limit), reduced ? 1 : now);
    if (m.phase === 'grill' || m.phase === 'verdict') {
      paintVote(g);
      label('Cage them', 3.5, 5.2, 0.8, '#ff9d8c', 'Bagel Fat One'); label('Let them go', 13.8, 5.2, 0.8, '#9ff0c4', 'Bagel Fat One');
      label(String(m.trial?.cage ?? 0), 3.5, 6.5, 1.1, '#fff', 'Bagel Fat One'); label(String(m.trial?.spring ?? 0), 13.8, 6.5, 1.1, '#fff', 'Bagel Fat One');
    }
    for (let i = 0; i < Math.min(5, m.tray); i++) paintLetter(g, 0.72 + (i % 2) * 0.06, 5.45 - i * 0.22, 0);
    label('In', 0.72, 3.95, 0.4, '#fff'); label('Out', 17.4, 3.3, 0.4, '#fff');
    m.stations.forEach((s, i) => {
      const [x, y] = G.SPOTS[i];
      if (s.print) glyph(g, FEATHER, x + 0.68, y + 0.16, 0.42, COLORS[s.print.color]);
      if (s.letter) { paintLetter(g, x + 0.26, y - 0.12, s.letter.done); steps(s.letter, x + 0.1, y - 0.78); }
      if (!covered && own!.dirty?.stations.includes(i)) { ring(x - 0.48, y - 0.08, 0.5, '#b7ff4a', 0.07); label('fouled', x, y + 0.95, 0.32, '#c9ff7a'); }
    });

    const { a, b, f } = timeline.at(now, 0.1), decay = Math.exp(-dt * 12);
    err.x *= decay; err.y *= decay;
    const spots = m.players.map(p => {
      const P = a.players.find(q => q.id === p.id) ?? p, Q = b.players.find(q => q.id === p.id) ?? P, jump = Math.hypot(P.x - Q.x, P.y - Q.y) > 1.5;
      const at = p.id === myId && body && free() ? { x: body.x + err.x, y: body.y + err.y } : jump ? { x: Q.x, y: Q.y } : { x: P.x + (Q.x - P.x) * f, y: P.y + (Q.y - P.y) * f };
      const s = faces.get(p.id) ?? { ...at, face: at.x < 9 ? 1 : -1, step: 0 }, vx = at.x - s.x, d = Math.hypot(vx, at.y - s.y);
      if (Math.abs(vx) > 0.008) s.face = Math.sign(vx);
      s.step = d > 0.004 ? s.step + d * 5 : 0;
      Object.assign(s, at); faces.set(p.id, s);
      return { p, ...at, s };
    }).sort((p, q) => p.y - q.y);
    for (const { p, x, y } of spots) {
      const t = spots.find(q => q.p.id === p.eye);
      if (!t) continue;
      g.setLineDash([0.12, 0.16]); g.strokeStyle = COLORS[p.color] + 'bb'; g.lineWidth = 0.06; g.beginPath(); g.moveTo(x, y - 0.3); g.lineTo(t.x, t.y - 0.3); g.stroke(); g.setLineDash([]);
    }
    for (const { p, x, y, s } of spots) {
      const t = spots.find(q => q.p.id === p.eye), d = t ? Math.hypot(t.x - x, t.y - y) || 1 : 1;
      const on = m.trial?.id === p.id && m.phase === 'grill', away = !ctx.players().find(q => q.id === p.id)?.connected;
      g.globalAlpha = away ? 0.4 : 1;
      if (p.id === myId) { g.strokeStyle = '#fff'; g.lineWidth = 0.06; g.beginPath(); g.ellipse(x, y + 0.42, 0.52, 0.19, 0, 0, 7); g.stroke(); }
      if (p.cleared) ring(x, y - 0.1, 0.72, '#a9f0c8', 0.06);
      paintPigeon(g, COLORS[p.color], { x, y, face: s.face, step: reduced ? 0 : s.step, peck: p.job?.kind === 'work' ? (reduced ? 1 : Math.abs(Math.sin(now * 9))) : 0, wipe: p.job?.kind === 'wipe' && !reduced, look: t ? [(t.x - x) / d, (t.y - y) / d] : null, now });
      if (p.carry) { paintLetter(g, x + s.face * 0.66, y - 0.28, p.carry.done); steps(p.carry, x, y - 1.15); }
      if (p.job) { box(x - 0.55, y - 1.02, 1.1, 0.17, INK); box(x - 0.5, y - 0.98, p.job.u, 0.09, p.job.kind === 'work' ? LAMP : '#8fd7ff'); }
      if (m.heat?.id === p.id) ring(x, y - 0.1, 0.85, '#ff5a48', 0.12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * m.heat.u);
      if (on) ring(x, y - 0.1, 0.85, LAMP, 0.07);
      if (p.caged) { g.strokeStyle = '#d8c9a8'; g.lineWidth = 0.06; for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(x + i * 0.3, 0.4 + Math.abs(i) * 0.1); g.lineTo(x + i * 0.3, 2.1); g.stroke(); } }
      label(who(p.id), x, y + 0.82, 0.32, p.id === myId ? LAMP : '#fff');
      g.globalAlpha = 1;
    }
    birds = birds.filter(q => now - q.at < 0.9);
    for (const q of birds) { const u = (now - q.at) / 0.9; g.globalAlpha = 1 - u; paintPigeon(g, '#cfd3de', { x: 16.6 + u * 1.2, y: q.y - u * 2.2, face: 1, step: 0, peck: 0, wipe: !reduced, look: null, now }); paintLetter(g, 17.2 + u * 1.2, q.y - u * 2.2, G.STEPS, 0.7); g.globalAlpha = 1; }
    puffs = puffs.filter(p => now - p.at < 2.2);
    puffs.forEach(p => { const u = (now - p.at) / 2.2; g.globalAlpha = Math.min(1, (1 - u) * 3); label(p.text, p.x, p.y - (reduced ? 0 : u * 0.6), 0.5, p.c, 'Bagel Fat One'); g.globalAlpha = 1; });
    for (const { p, x, y } of spots) {
      const s = says.get(p.id);
      if (s && now - s.at < 2.5 + s.text.length * 0.06) bubble(s.text, x, y - 1.3);
    }
    if (now - flash < 0.5 && !reduced) { g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = `rgba(217,56,43,${0.3 * (1 - (now - flash) / 0.5)})`; g.fillRect(0, 0, w, h); }
  }
  return { view, tick, frame };
}

export const stoolPigeon: ClientGame = { info: G.INFO, art, tutorial, open };
