import './style.css';
import * as G from './rules.ts';
import * as P from './physics.ts';
import * as S from './sounds.ts';
import { INK, paintAcorn, paintField, paintHome, paintSquirrel } from './board.ts';
import { predict } from './predict.ts';
import { tutorial } from './tutorial.ts';
import art from './art.svg';
import { COLORS, TICK } from '../../shared/protocol.ts';
import * as A from '../../shared/client/audio.ts';
import { Floats, Particles, Shake } from '../../kit/canvas/fx.ts';
import { still } from '../../kit/canvas/motion.ts';
import { Owed, glideAngle } from '../../kit/canvas/smooth.ts';
import { Stage } from '../../kit/canvas/stage.ts';
import { BODY, labelAt } from '../../kit/canvas/text.ts';
import { fitWorld } from '../../kit/canvas/view.ts';
import { mmss, nth, plural } from '../../kit/format.ts';
import type { Context, Screen } from '../../kit/game.ts';
import { actions, button, stick } from '../../kit/input/actions.ts';
import { forDevice } from '../../kit/input/device.ts';
import { placeOf, ranked } from '../../kit/match/standings.ts';
import { isRobot, robotName } from '../../kit/robots.ts';
import { el } from '../../kit/ui/dom.ts';
import { mount } from '../../kit/ui/mount.ts';
import { Card, Countdown, Intro, Meter, Scores, h } from '../../kit/ui/parts.ts';

const HINT = { keys: 'Run with WASD or arrows. Space dashes.', pad: 'Run with the left stick. A dashes.', touch: 'Drag on the left to run. Tap Dash to dash.' };

function open(ctx: Context<G.Settings, G.Input>): Screen<G.View, G.Own> {
  const { myId, signal, spectating } = ctx;
  // Parts of the page, in the order they lie on it: the field, the thumbs, then what goes over both.
  const field = el('div', 'acorn-rush-field'), stage = new Stage(field, 'A field of squirrels and acorns'), { g } = stage;
  ctx.stage.append(field);
  const input = actions(ctx, {
    way: stick({ touch: { label: 'Run' } }),
    dash: button({ keys: ['Space'], pad: ['A', 'RT'], touch: { label: 'Dash', text: 'Dash' } }),
  });
  const breath = mount<number>(ctx.stage, signal, value => Meter({ label: 'Dash', value }), { cls: 'acorn-rush-dash' });
  const intro = mount<number>(ctx.stage, signal, left => [left > 2 ? Intro({ name: 'Acorn Rush', tip: spectating ? '' : 'Your stump has your color round it.' }) : null, Countdown({ left, from: 2 })]);
  const card = mount<Standing[]>(ctx.stage, signal, rows => Card({ title: 'Acorns', children: Scores({
    rows, id: r => r.id, me: r => r.id === myId, color: r => r.color,
    columns: [{ cell: r => nth(r.place) }, { name: true, cell: r => r.name }, { cell: r => r.score }],
  }) }));
  type Standing = { id: number; name: string; color: number; score: number; place: number };

  const ahead = predict(myId), owed = new Owed(TICK), faces = new Map<number, number>();
  const bits = new Particles({ calm: 3 }), words = new Floats({ rise: 1, size: 0.6 }), shake = new Shake();
  let snap: G.View | null = null, last = 0;
  const who = (id: number) => (isRobot(id) ? robotName(G.NAMES, id) : ctx.players().find(p => p.id === id)?.name ?? 'Someone');
  const pan = (x: number) => x / P.W * 2 - 1;

  function view(m: G.View, own: G.Own) {
    const was = snap?.phase;
    snap = m;
    ahead.snap(m.players, m.time, own.ack, m.phase === 'play');
    for (const e of m.events) happen(e, m.clock);
    const left = Math.ceil(m.left), playing = m.phase === 'play';
    if (playing && left <= 5 && left !== last) A.effect(S.tick, m.clock);
    last = left;
    if (was === 'ready' && playing) ctx.banner('Go!'); else if (!playing || m.left < ctx.settings.minutes * 60 - 1) ctx.banner('');
    ctx.clock(playing ? mmss(m.left) : '');
    ctx.hint(spectating || !playing ? '' : forDevice(HINT));
    ctx.marks(new Map(m.players.map(s => [s.id, { note: plural(s.score, 'acorn') }])));
    intro.show(m.phase === 'ready' ? left : null);
    card.show(m.phase === 'over' ? ranked(m.players, s => s.score).map(({ id, color, score }) => ({ id, color, score, name: who(id), place: placeOf(m.players, m.players.find(s => s.id === id)!, s => s.score) })) : null);
    input.show(playing);
  }
  function happen(e: G.Event, clock: number) {
    const mine = e.id === myId, color = COLORS[snap!.players.find(s => s.id === e.id)?.color ?? 0];
    if (e.e === 'pick') { if (mine) A.effect(S.pick(e.n), clock, pan(e.x)); }
    else if (e.e === 'home') {
      A.effect(S.home(e.n), clock, pan(e.x));
      words.add(`+${e.n}`, e.x, e.y - 0.5, { color });
      bits.burst(e, 10, [color, '#fff6e0'], { speed: 4, r: 0.09 });
    } else if (e.e === 'dash') { if (!mine) A.effect(S.dash, clock, pan(e.x)); } // our own was heard when it was pressed
    else if (e.e === 'bump') {
      A.effect(S.bump, clock, pan(e.x));
      bits.burst(e, 12, ['#fff6e0', '#d98f3c'], { speed: 5, r: 0.08 });
      if (e.lost) words.add('Dropped!', e.x, e.y - 0.5, { color: '#ffd75a' });
      if (mine || e.to === myId) shake.hit(0.25);
    }
  }

  function tick() {
    // Read in every phase, so a press from before one isn't waiting in it.
    const { way, dash } = input.read();
    owed.tick();
    if (snap?.phase !== 'play') return;
    const k = ahead.send({ dx: way.x, dy: way.y, dash: dash.on }, !spectating); // the server never answers a spectator
    ctx.send(k);
    for (const e of ahead.run(k)) if (e.e === 'dash' && e.id === myId) A.effect(S.dash, snap.clock, pan(e.x));
    breath.show(spectating ? null : Math.round((1 - (ahead.find(myId)?.rest ?? 0) / P.REST) * 20) / 20);
  }
  function frame(now: number, dt: number) {
    if (!stage.begin() || !snap) return;
    const v = fitWorld(stage, { x: 0, y: 0, w: P.W, h: P.H }, { room: 0.4 }), on = snap.phase === 'play' ? owed.frame(dt) : 0;
    stage.still('field', v, paintField);
    v.apply(g, shake.step(dt, v.k));
    ahead.off.fade(dt);
    for (const s of snap.players) paintHome(g, s.slot, s.color);
    for (const a of snap.acorns) paintAcorn(g, a.x, a.y + (still() ? 0 : Math.sin(now * 3 + a.id) * 0.05));
    const all = ahead.bodies.map(s => { const o = ahead.off.get(s.id); return { ...s, x: s.x + s.vx * on + o.x, y: s.y + s.vy * on + o.y }; });
    for (const s of all) {
      const was = faces.get(s.id) ?? 0, face = Math.hypot(s.vx, s.vy) > 0.4 ? glideAngle(was, Math.atan2(s.vy, s.vx), 14, dt) : was;
      faces.set(s.id, face);
      paintSquirrel(g, s, face, now, s.id === myId);
    }
    for (const s of all) labelAt(g, `${who(s.id)} ${s.score}`, s.x, s.y + 0.75, 0.32, { font: BODY, edge: INK, min: 11 * stage.dpr });
    bits.step(dt); bits.draw(g, v.at); words.draw(g, v.at, now, { edge: INK, min: 14 * stage.dpr });
  }
  return { view, tick, frame };
}

export const acornRush = G.GAME.client({ art, tutorial, open });
