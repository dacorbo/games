// A simulated thief, for tests and for trying out balance changes. People play better than this.
import { steer } from './bot.ts';
import type { NightMatch } from './match.ts';
import type { Vec } from './map.ts';
import * as G from './rules.ts';

export function robber(id: number, nerve = 5) {
  let seq = 0, posedFor = 0, flip = false, calm = 0, flee: Vec | null = null;
  return (n: NightMatch) => {
    const t = n.thieves.find(q => q.id === id), m = n.museum, g = n.guard;
    if (!t || !n.phase.is('play')) return;
    const press = (i: Partial<G.Input>) => n.input(id, { ...G.NO_INPUT, seq: ++seq, ...i });
    flip = !flip;
    const danger = Math.hypot(g.x - t.x, g.y - t.y), lit = G.inLight(m, g, t, n.settings.beam);
    const toMe = Math.abs(G.turn(g.aim, Math.atan2(t.y - g.y, t.x - g.x))) < 1 && m.clear(g, t);
    if (t.jailed) return press({ a: false });
    if (t.plinth >= 0) {
      posedFor++;
      return press({ b: flip && posedFor > 60 && (danger > nerve + 1 || (danger > 2.5 && !toMe)), c: false });
    }
    posedFor = 0;
    const spot = m.plinths.map((p, i) => ({ p, i, d: Math.hypot(p.x - t.x, p.y - t.y) })).filter(o => n.poseOn(o.i) < 0 && o.d < G.POSE_REACH)[0];
    if (((danger < nerve && toMe) || calm > 0) && !lit && spot) return press({ b: flip });
    const jailed = n.thieves.some(q => q.jailed) && Math.hypot(g.x - m.door.x, g.y - m.door.y) > 6 && n.settings.rescue;
    const far = (p: Vec) => Math.max(0, 8 - Math.hypot(p.x - g.x, p.y - g.y)) * 3;
    calm = danger < (toMe ? 6 : 2.5) ? 50 : calm - 1;
    const here = m.distances(t), cost = (p: Vec) => here[m.cellOf(p)] + far(p);
    const beside = (p: Vec) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => ({ x: p.x + x, y: p.y + y })).filter(q => !m.solid(Math.floor(q.x), Math.floor(q.y)));
    // Running away means heading wherever the thief beats the guard by most.
    const theirs = m.distances(g), corners = [...m.exits, ...m.plinths.filter((_, i) => n.poseOn(i) < 0).flatMap(beside)];
    const lead = (p: Vec) => theirs[m.cellOf(p)] - here[m.cellOf(p)] * 0.8;
    if (calm > 0) {
      flee ??= corners.reduce((a, b) => (lead(b) > lead(a) ? b : a));
      if (calm % 25 === 0) flee = corners.reduce((a, b) => (lead(b) > lead(a) ? b : a));
      return press(steer(m, t, m.distances(flee), flee));
    }
    flee = null;
    const goals = jailed ? [m.door] : t.carry >= 0 ? m.exits.filter((_, i) => n.jams[i] < 4) : m.cases.filter((_, i) => n.cases[i]).flatMap(beside);
    const goal = [...goals].sort((a, b) => cost(a) - cost(b))[0];
    if (!goal) return press({});
    const at = Math.hypot(goal.x - t.x, goal.y - t.y) < 0.2;
    if (at && t.carry < 0) return press({ a: true });
    if (at && jailed) return press({ a: true });
    press(steer(m, t, m.distances(goal), goal));
  };
}
