import * as G from './rules.ts';
import { C } from './look.ts';
import { POSE, cloth, fighter, grenade, hands, helicopter, sentry, banner, type Hold, type Pose } from './models.ts';
import { Sketch } from './sketch.ts';
import { chance } from './chance.ts';
import { ramp, type Kit, type Picture, type Step, type Tutorial } from '../../shared/client/tutorial.ts';
import { COLORS, type Settings } from '../../shared/protocol.ts';

const W = 1000, H = 562.5, VIEW: Picture['view'] = [0, 0, W], [RED, BLUE] = G.TEAM_COLORS, WOOD = '#c98d4d', DARK = '#a96f38';
const GRASS = ['#78bd4e', '#83c957'];
function field(k: Kit, set: (s: Sketch) => void) {
  const g = k.g, s = new Sketch(g, W, H);
  g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip();
  k.box(0, 0, W, H, '#7fd0f2');
  set(s);
  g.restore();
  return s;
}
const ground = (s: Sketch) => { s.layer = 0; s.flat(-60, -60, 60, 12, 0, GRASS[0]); s.paint(); s.layer = 0; for (let x = -15; x < 15; x += 3) for (let z = -15; z < 9; z += 3) if ((x + z) / 3 & 1) s.flat(x, z, x + 3, z + 3, 0, GRASS[1]); s.paint(); };
const man = (s: Sketch, x: number, y: number, z: number, yaw: number, p: Partial<Pose>) => { s.rig.reset().move(x, y, z).ry(yaw); fighter(s.rig, { ...POSE, ...p }); };
const crate = (s: Sketch, x: number, z: number, w = 1.4) => { s.rig.reset().up(w, w, w, WOOD, x, 0, z).up(w + 0.1, 0.16, w + 0.1, DARK, x, w - 0.16, z).up(w + 0.1, 0.16, w + 0.1, DARK, x, 0, z); };
const cover = (s: Sketch, x: number, z: number, w: number, d: number, c: string, h = 1.3) => { s.rig.reset().up(w, h, d, c, x, 0, z).up(w + 0.12, 0.14, d + 0.12, C.cream, x, h - 0.02, z); };
const tree = (s: Sketch, x: number, z: number, k = 1) => { s.rig.reset().up(0.7 * k, 2.4 * k, 0.7 * k, '#8c5a35', x, 0, z).up(3 * k, 1.6 * k, 3 * k, '#3f9148', x, 2 * k, z).up(2.1 * k, 1.3 * k, 2.1 * k, '#4faa52', x, 3.5 * k, z).up(k, 0.8 * k, k, '#66bd5c', x, 4.8 * k, z); };
const fence = (s: Sketch, z: number) => { for (let x = -14; x <= 14; x += 2.5) s.rig.reset().up(0.25, 1.5, 0.25, C.cream, x, 0, z); for (const y of [0.5, 1.1]) s.rig.reset().up(28, 0.2, 0.1, C.cream, 0, y, z); };
const HOLD: Hold = { c: BLUE, outfit: 0, ammo: 20, reload: -1, kick: 0, bobX: 0, bobY: 0, lagX: 0, lagY: 0, tall: false, draw: 0, item: G.STANDARD, aim: 0 };
/** Your own hands, drawn over everything painted so far. */
const mine = (s: Sketch, h: Partial<Hold>) => { s.paint(); s.eye(0, 0, 0, 0, 0, 62); s.stacked = true; hands(s.rig.reset(), { ...HOLD, ...h }); s.paint(); };
const cross = (k: Kit, hit = false) => {
  const x = W / 2, y = H / 2;
  const arms = (c: string, from: number, to: number, w: number) => { k.g.fillStyle = c; for (const a of [-to, from]) { k.g.fillRect(x + a, y - w / 2, to - from, w); k.g.fillRect(x - w / 2, y + a, w, to - from); } };
  arms(C.navy, 6, 20, 10); arms('#fff', 8.5, 17.5, 5);
  if (hit) for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.line(x + i * 20, y + j * 20, x + i * 32, y + j * 32, '#fff', 6);
};
const blot = (s: Sketch, x: number, y: number, z: number, c: string, seed: number, size = 0.09) => { const r = chance(seed); for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) if (Math.hypot(i, j) + r() * 1.8 - 0.9 < 3.2) s.rig.reset().box(size, size, 0.02, c, x + i * size, y + j * size, z); };
const ammoBar = (k: Kit, n: number, c: string) => { for (let i = 0; i < 20; i++) { k.box(26 + i * 17, 500, 13, 34, C.navy); k.box(29 + i * 17, 503, 7, 28, i < n ? c : '#ffffff88'); } k.box(374, 494, 66, 46, C.navy); k.say(String(n), 407, 518, { size: 3.4, edge: null }); };
const pic = (loop: number, at: number, draw: Picture['draw']): Picture => ({ view: VIEW, loop, still: at, draw });

const walk = pic(4, 1.2, (k, t) => {
  const turn = Math.sin(t / 4 * Math.PI * 2) * 0.35, go = Math.max(0, Math.sin(t / 4 * Math.PI * 4)) * 0.4;
  field(k, s => {
    s.eye(Math.sin(t / 4 * Math.PI * 2) * 0.6, 1.65, 6 - go * 2, turn, 0.02, 62);
    ground(s); fence(s, -13); tree(s, -8, -10, 1.3); tree(s, 9, -11, 1.5); crate(s, -3.2, -2); crate(s, 3.4, -3); cover(s, 0.6, -6, 3.4, 0.8, RED); man(s, 5, 0, -7, -0.5, { c: RED, team: 0, outfit: 2 });
    mine(s, { bobX: Math.sin(t * 9) * 0.012, bobY: -Math.abs(Math.cos(t * 9)) * 0.012 });
  });
  cross(k);
  const on = (a: number) => Math.sin(t / 4 * Math.PI * 4 + a) > 0.4;
  k.key('W', 120, 400, on(0)); k.key('A', 45, 485, on(2)); k.key('S', 120, 485, on(4)); k.key('D', 195, 485, on(5));
});
const shoot = pic(2.4, 0.75, (k, t) => {
  const n = t < 1.5 ? Math.floor(t * 6) : 9, kick = t < 1.5 ? 1 - (t * 6) % 1 : 0, hit = t > 0.9;
  field(k, s => {
    s.eye(0, 1.65, 6, 0.02, 0.0, 62);
    ground(s); fence(s, -13); tree(s, -7, -11, 1.4); tree(s, 8, -11, 1.2); cover(s, -3.4, -3, 3, 0.8, BLUE); blot(s, -3, 0.7, -2.55, RED, 5); crate(s, 3.6, -2.6);
    man(s, 0.1, 0, -3.5, 0.2, hit ? { c: RED, team: 0, outfit: 1, out: Math.min(1.1, t - 0.9), paint: BLUE } : { c: RED, team: 0, outfit: 1 });
    for (let i = 0; i < n; i++) { const u = (t - i / 6) / 0.3; if (u > 0 && u < 1 && !(hit && i > 3)) s.rig.reset().move(0.3 * (1 - u), 1.35 + u * 0.1 + Math.sin(u * 3) * 0.1, 5.2 - u * 8.4).ry(i + t * 8).box(0.14, 0.14, 0.14, BLUE); }
    mine(s, { ammo: 20 - n, kick });
  });
  cross(k, hit && t < 1.4); ammoBar(k, 20 - n, BLUE);
});
const reload = pic(3.4, 1.9, (k, t) => {
  const u = t < 0.8 ? -1 : t < 2.8 ? (t - 0.8) / 2 : -1, n = t < 0.8 ? 4 - Math.floor(t * 6) : t < 2.8 ? 0 : 20;
  field(k, s => { s.eye(0, 1.65, 6, 0, 0, 62); ground(s); fence(s, -13); cover(s, 1, -4, 4, 0.8, BLUE); tree(s, -6, -10, 1.3); mine(s, { ammo: Math.max(0, n), reload: u, kick: t < 0.66 ? 1 - (t * 6) % 1 : 0 }); });
  cross(k); ammoBar(k, u >= 0 ? Math.floor(u * 20) : Math.max(0, n), BLUE); k.key('R', 120, 420, t > 0.7 && t < 1.1);
});
const snipe = pic(4, 2, (k, t) => {
  const up = ramp(t, 1, 1.15) - ramp(t, 3.3, 3.45), n = t < 2.4 ? 5 : 4, hit = t > 2.5;
  field(k, s => {
    s.eye(0, 1.65, 6, 0, 0, up > 0.5 ? 18 : 62);
    ground(s); fence(s, -13); tree(s, -7, -11, 1.4); tree(s, 8, -11, 1.2); cover(s, 2.2, -8, 2, 0.8, RED);
    man(s, 0, 0, -11, 0.2, hit ? { c: RED, team: 0, outfit: 2, out: Math.min(1.1, t - 2.5), paint: BLUE } : { c: RED, team: 0, outfit: 2 });
    if (up > 0.5) s.paint(); else mine(s, { item: G.SNIPER, ammo: n });
  });
  if (up > 0.5) {
    const { g } = k;
    g.fillStyle = '#0b0f18'; g.beginPath(); g.rect(0, 0, W, H); g.moveTo(W / 2 + H * 0.46, H / 2); g.arc(W / 2, H / 2, H * 0.46, 0, Math.PI * 2, true); g.fill();
    k.line(W / 2 - H * 0.46, H / 2, W / 2 + H * 0.46, H / 2, '#0b0f18', 3); k.line(W / 2, H * 0.04, W / 2, H * 0.96, '#0b0f18', 3);
  } else cross(k);
  k.key('F', 120, 500, t > 0.9 && t < 1.2 || t > 3.2 && t < 3.5);
});
const throwing = pic(3.4, 2, (k, t) => {
  const gone = t > 0.9, u = Math.min(1, Math.max(0, t - 0.9) / 1.1), boom = t - 2;
  field(k, s => {
    s.eye(0, 1.65, 6, 0, 0, 62);
    ground(s); fence(s, -13); tree(s, -7, -11, 1.4); cover(s, 0, -1.6, 4, 0.8, RED, 1.1);
    for (const x of [-0.9, 0.9]) man(s, x, 0, -3.4, 0.2, { c: RED, team: 0, outfit: x < 0 ? 1 : 2, ...(boom > 0 ? { out: Math.min(1.1, boom), paint: BLUE } : {}) });
    if (gone && boom < 0) grenade(s.rig.reset().move(0.3 * (1 - u), 1.5 + Math.sin(u * 2.6) * 1.2 - u, 5 - u * 8.2).rx(t * 9), BLUE);
    if (boom > 0 && boom < 0.4) for (let i = 0; i < 16; i++) s.rig.reset().box(0.2, 0.2, 0.2, BLUE, Math.cos(i * 2.4) * boom * 6, 0.6 + (i % 4) * boom * 1.6, -3 + Math.sin(i * 2.4) * boom * 3);
    mine(s, { item: gone ? G.STANDARD : G.GRENADE });
  });
  cross(k); k.key('2', 120, 490, t < 0.5);
});
const guard = pic(4, 1.6, (k, t) => {
  const hit = t > 1.7;
  field(k, s => {
    s.look(5.4, 4.2, 6.4, -0.2, 0.7, -0.8, 42); ground(s); fence(s, -13); tree(s, -8, -8, 1.4);
    s.layer = 1; for (const a of [-1, 1]) s.rig.reset().move(0, 0.03, 2.4).ry(a * G.SENTRY_ARC).box(0.1, 0.03, 8, C.yellow, 0, 0, -4);
    s.layer = 2; man(s, Math.min(0.2, -2.4 + t * 1.6), 0, -4, -Math.PI / 2, { c: RED, team: 0, outfit: 1, ...(hit ? { out: Math.min(1.1, t - 1.7), paint: BLUE } : { stride: t * 9, pace: 0.8 }) });
    s.layer = 3; const u = (t - 1.45) / 0.25; if (u > 0 && u < 1) s.rig.reset().box(0.16, 0.16, 0.16, BLUE, 0, 0.9, 1.8 - u * 5.6);
    s.layer = 4; sentry(s.rig.reset().move(0, 0, 2.4), BLUE, 0, Math.sin(t) * 0.08, 0);
    s.paint();
  });
});
const duck = pic(3.6, 1.6, (k, t) => {
  const d = ramp(t, 0.8, 1) - ramp(t, 2.6, 2.8);
  field(k, s => {
    s.look(5.2, 2.6, 6.4, -0.3, 0.9, 0.2, 40); ground(s); fence(s, -13); tree(s, -7, -8, 1.3);
    cover(s, 0, 0, 3, 0.8, BLUE); man(s, 0, 0, 1.1, 0, { c: BLUE, team: 1, crouch: d });
    for (let i = 0; i < 3; i++) { const u = (t - 1.1 - i * 0.25) / 0.5; if (u > 0 && u < 1.3) s.rig.reset().move(0.1, 1.55 - u * 0.06, -6 + u * 12).box(0.16, 0.16, 0.16, RED); }
    s.paint();
  });
  k.key('C', 120, 480, d > 0.5);
});
const climb = pic(4, 1.3, (k, t) => {
  const y = Math.min(3, Math.max(0, t - 0.4) * 1.5), up = y >= 3;
  field(k, s => {
    s.look(6.4, 3.6, 6.4, -0.2, 2.1, -0.6, 44); ground(s); tree(s, -8, -9, 1.4);
    s.rig.reset().up(4.4, 3, 4, '#f0b8a0', 0, 0, -2.2).up(4.6, 0.25, 4.2, WOOD, 0, 2.85, -2.2);
    s.layer = 2; s.rig.reset().up(1, 3, 0.1, DARK, 0, 0, -0.05);
    for (let i = 0; i < 6; i++) s.rig.reset().up(1, 0.1, 0.1, C.cream, 0, 0.35 + i * 0.5, 0.04);
    s.layer = 3; man(s, 0, y, up ? 0.4 - Math.min(1.6, (t - 2.4) * 2) : 0.4, 0, { c: BLUE, team: 1, outfit: 2, climb: !up && t > 0.4, stride: up ? t * 9 : y * 5, pace: up && t < 3.2 ? 0.8 : 0 });
    s.paint();
  });
  k.key('W', 120, 480, t > 0.3);
});
const under = pic(4, 1, (k, t) => {
  k.box(0, 0, W, H, '#6b5230');
  const s = new Sketch(k.g, W, H);
  k.g.save(); k.g.beginPath(); k.g.rect(0, 0, W, H); k.g.clip();
  s.eye(0.2, 1.6, 0.5, 0.02, -0.03, 64);
  for (let z = 0; z < 8; z++) { const f = (c: number[]) => `#${c.map(v => Math.round(v * (1 - z * 0.06)).toString(16).padStart(2, '0')).join('')}`, a = -z * 2; s.layer = 0; s.flat(-2, a - 2, 2, a + 0.2, 0, f([200, 162, 96])); s.rig.reset().up(0.2, 2.7, 2.02, f([178, 140, 86]), -2.1, 0, a - 1).up(0.2, 2.7, 2.02, f([178, 140, 86]), 2.1, 0, a - 1).box(4.2, 0.1, 2.02, f([120, 96, 52]), 0, 2.7, a - 1); s.layer = 1; if (z % 2) { s.rig.reset().up(0.3, 2.5, 0.3, f([169, 111, 56]), -1.85, 0, a).up(0.3, 2.5, 0.3, f([169, 111, 56]), 1.85, 0, a).box(4, 0.25, 0.35, f([201, 141, 77]), 0, 2.5, a); } else if (z) s.rig.reset().box(0.4, 0.2, 0.4, '#fff0b0', 0, 2.5, a); }
  s.layer = 2; man(s, -0.5, 0, -6.5 + t * 0.5, Math.PI + 0.1, { c: RED, team: 0, outfit: 1, stride: t * 8, pace: 0.6 });
  mine(s, {}); k.g.restore(); cross(k);
});
const out = (seconds: number) => pic(seconds + 2.2, 1.2, (k, t) => {
  const d = t - 0.8, back = d > seconds, watch = d > 1.4 && !back;
  field(k, s => {
    s.look(4.6, 2.8, 5.4, 0, 0.9, 0, 40); ground(s); fence(s, -13); crate(s, -2.6, -1.6);
    if (watch) man(s, 0, 0, 0, Math.PI + 0.6, { c: RED, team: 0, outfit: 1, stride: t * 9, pace: 0.8 });
    if (back) { if (Math.sin(t * 22) > -0.4) man(s, 0, 0, 0, 0.6, { c: BLUE, team: 1 }); } else if (d < 1.4) man(s, 0, 0, 0, 0.6, d < 0 ? { c: BLUE, team: 1 } : { c: BLUE, team: 1, out: d, paint: RED });
    const u = (t - 0.45) / 0.35; if (u > 0 && u < 1) s.rig.reset().move(1.4 * (1 - u) * -3, 1.4, -5 * (1 - u)).box(0.16, 0.16, 0.16, RED);
    s.paint();
  });
  if (d >= 0 && !back) k.tag(`Back in ${Math.max(1, Math.ceil(seconds - d))}`, 500, 90, { size: 5.4, color: C.navy, ink: '#fff' });
  else if (back) k.tag('Safe in a base', 500, 90, { size: 5.4, color: C.navy, ink: '#fff' });
  if (watch) k.tag('Watching whoever got you', 500, 500, { size: 4.4, color: RED, ink: '#fff' });
});
const teams = pic(6, 1, (k, t) => {
  field(k, s => { s.look(0, 1.7, 5.6, 0, 1.05, 0, 40); ground(s); fence(s, -13); tree(s, -7, -11, 1.3); tree(s, 7, -11, 1.5); const a = Math.sin(t * Math.PI / 3) * 0.5; man(s, -1.3, 0, 0, Math.PI + a, { c: RED, team: 0, outfit: 1 }); man(s, 1.3, 0, 0, Math.PI + a, { c: BLUE, team: 1 }); s.paint(); });
  k.tag('Red: a square', 270, 500, { size: 4.4, color: RED, ink: '#fff' }); k.tag('Blue: two bars', 730, 500, { size: 4.4, color: BLUE, ink: '#fff' });
});
const everyone = pic(6, 1, (k, t) => { field(k, s => { s.look(0, 2.2, 8, 0, 1, 0, 42); ground(s); fence(s, -13); for (let i = 0; i < 5; i++) man(s, (i - 2) * 1.5, 0, -Math.abs(i - 2) * 0.4, Math.PI + Math.sin(t + i) * 0.4, { c: COLORS[i], team: -1, outfit: i % 3 }); s.paint(); }); k.tag('Everyone else is a target', 500, 500, { size: 4.4, color: C.navy, ink: '#fff' }); });
const hill = (team: boolean) => pic(7, 1.6, (k, t) => {
  const contested = t > 2.8 && t < 5.2, a = team ? RED : COLORS[0], b = team ? BLUE : COLORS[1], secs = t < 2.8 ? Math.floor(t) : t < 5.2 ? 2 : 2 + Math.floor(t - 5.2);
  field(k, s => {
    s.look(6.4, 5, 8, 0, 1.4, 0, 42); ground(s); fence(s, -13); tree(s, -8, -8, 1.4); s.layer = 1; s.rig.reset().up(7, 0.7, 6, '#d0b070', 0, 0, 0); s.layer = 2;
    for (const i of [-1, 1]) { s.flat(-2.8, i * 2.3 - 0.1, 2.8, i * 2.3 + 0.1, 0.72, C.yellow); s.flat(i * 2.8 - 0.1, -2.3, i * 2.8 + 0.1, 2.3, 0.72, C.yellow); }
    s.layer = 3; s.rig.reset().up(0.16, 4.6, 0.16, C.cream, -1.8, 0.7, -1.4); cloth(s.rig.reset().move(-1.8, 0.7, -1.4), a, team ? 0 : -1, t);
    s.layer = 4; man(s, -0.5, 0.7, 0.5, 0.4 + Math.PI, { c: a, team: team ? 0 : -1 });
    if (t > 2.2) { const u = ramp(t, 2.2, 3), dead = t > 5.2; if (!dead || t < 6.4) man(s, 3.9 - u * 2.2, u > 0.4 ? 0.7 : u * 1.7, 0.6, 1.3, { c: b, team: team ? 1 : -1, outfit: 2, stride: t * 9, pace: u < 1 ? 0.8 : 0, ...(dead ? { out: t - 5.2, paint: a } : {}) }); }
    s.paint();
  });
  k.tag(contested ? 'Contested: nobody scores' : `${team ? 'Red holds' : 'Held'}: +${secs}`, 500, 505, { size: 5, color: contested ? C.yellow : C.navy, ink: contested ? C.navy : '#fff' });
});

const flags = pic(6, 1.6, (k, t) => {
  const got = t > 1.4, home = t > 4.4, x = t < 1.4 ? 1.2 + t * 1.4 : Math.max(-3.2, 3.2 - (t - 1.4) * 2.14), run = t < 4.4;
  field(k, s => {
    s.look(0, 4.4, 9, 0, 1.2, 0, 46); ground(s); fence(s, -13); tree(s, -8, -8, 1.4); tree(s, 8, -9, 1.2);
    s.layer = 1; for (const [a, c] of [[-3.2, BLUE], [3.2, RED]] as const) s.rig.reset().up(1.8, 0.1, 1.8, c, a, 0, 0);
    s.layer = 2; banner(s.rig.reset().move(-3.2, 0.1, -0.5), BLUE, 1, t);
    if (!got || home) banner(s.rig.reset().move(3.2, 0.1, -0.5), RED, 0, t);
    else banner(s.rig.reset().move(x + 0.4, 0.6, 0), RED, 0, t);
    s.layer = 3; man(s, x, 0, 0.1, got ? Math.PI / 2 : -Math.PI / 2, { c: BLUE, team: 1, stride: t * 9, pace: run ? 0.8 : 0 });
    s.paint();
  });
  k.tag(home ? 'Captured: +1' : got ? 'Bring it to your stand' : 'Take their flag', 500, 505, { size: 5, color: C.navy, ink: '#fff' });
});

const chopper = pic(6, 2.6, (k, t) => {
  const up = ramp(t, 1.4, 3), y = up * 2.2;
  field(k, s => {
    s.look(6.5, 3.4, 8.5, 0, 2, 0, 44); ground(s); fence(s, -13); tree(s, -8, -8, 1.4); tree(s, 8, -9, 1.2);
    s.layer = 1; s.rig.reset().up(4.4, 0.06, 4.4, C.yellow, 0, 0, 0).up(4, 0.08, 4, '#8d97a8', 0, 0, 0);
    s.layer = 2; helicopter(s.rig.reset().move(0, 0.08 + y, 0).ry(0.5 + up * 0.4), t < 1.4 ? '#f0a23c' : BLUE, t * (up ? 8 : 0), t > 1.4);
    s.layer = 3; if (t < 1.4) man(s, 1.9, 0, 1.2, 1, { c: BLUE, team: 1 }); else man(s, 0, 0.58 + y, 0, 0.5 + up * 0.4, { c: BLUE, team: 1, crouch: 1 });
    s.paint();
  });
  k.key('E', 120, 490, t > 0.2 && t < 1.4);
  k.tag(t < 1.4 ? 'Hold to get in' : 'Anyone can shoot you out', 560, 505, { size: 4.8, color: C.navy, ink: '#fff' });
});

/** In the dark: what a light shows, and who can see it. */
const dark = (key: string) => pic(5, 1.6, (k, t) => {
  const on = t > 0.8 && t < 4, { g } = k;
  field(k, s => { s.eye(0, 1.65, 6, 0, 0, 62); ground(s); fence(s, -13); tree(s, -6, -10, 1.3); tree(s, 7, -11, 1.5); crate(s, 3.4, -3); man(s, 0.2, 0, -3, 0.2, { c: RED, team: 0, outfit: 1 }); s.paint(); });
  if (on) { const l = g.createRadialGradient(W / 2, H / 2, H * 0.2, W / 2, H / 2, H * 0.7); l.addColorStop(0, '#05070e22'); l.addColorStop(1, '#05070eee'); g.fillStyle = l; } else g.fillStyle = '#05070ee0';
  g.fillRect(0, 0, W, H);
  cross(k); k.key(key, 120, 490, on && t < 1.2);
  if (on) k.tag('Others see it too', 500, 500, { size: 4.4, color: C.navy, ink: '#fff' });
});
const heat = pic(5, 2, (k, t) => {
  const up = t > 1 && t < 4.2, { g } = k, x = Math.sin(t) * 0.8;
  field(k, s => { s.eye(0, 1.65, 6, 0, 0, up ? 30 : 62); ground(s); fence(s, -13); tree(s, -6, -10, 1.3); cover(s, 1.6, -2.6, 2, 0.8, BLUE); s.paint(); });
  g.fillStyle = up ? '#0b0d10e8' : '#05070ee0'; g.fillRect(0, 0, W, H);
  if (!up) return;
  const s = new Sketch(g, W, H);
  const put = s.rig.put; s.rig.put = (m, w, h, d, c) => put(m, w, h, d, c === C.ink || c === C.lens ? '#b4b8bd' : '#f4f6f8');
  s.eye(0, 1.65, 6, 0, 0, 30); man(s, x, 0, -3.4, 0.2, { c: '#ffffff', team: -1, stride: t * 7, pace: 0.5 }); s.paint();
  g.fillStyle = '#020304'; g.beginPath(); g.rect(0, 0, W, H); g.moveTo(W / 2 + H * 0.62, H / 2); g.ellipse(W / 2, H / 2, H * 0.62, H * 0.4, 0, 0, Math.PI * 2); g.fill('evenodd');
});

export function tutorial(all: Settings): Tutorial {
  const s = all as G.Settings, team = G.isTeams(s.mode), hills = G.isHill(s.mode), flag = G.isFlag(s.mode), goal = G.goalOf(s), side = team ? 'your team' : 'you';
  const after: Step[] = [
    { title: 'Find your way', text: 'It is dark. Lanterns and lamps give a little light, but you can’t see much else. Press [T] to turn on your **flashlight**. Its beam is wide. But everyone can see the light, and they can see who is holding it.', picture: dark('T') },
    { title: 'Look for heat', text: 'Everyone carries **thermal binoculars**. Press [4] to take them out. Then hold the right mouse button or press [F] to look through them. People show up white, even in the dark. But you can’t tell which side they are on. Your view is narrow, and you can’t shoot. The binoculars make no light, so nobody can see you use them.', picture: heat },
    { title: 'Aim in the dark', text: 'When you zoom in with the **standard**, a light under its barrel turns on. Others can see that light, just like a flashlight. The **sniper’s** scope has night vision instead. It has the narrowest view of all, but it makes no light for others to see.', picture: dark('F') },
    { title: 'Robots and sentries', text: 'Robots have flashlights too. A robot can only see you if you are close, under a lamp, in someone’s beam, showing a light, firing, or in a sniper’s scope. Sentries find you by your heat, so the dark does not hide you from them.', picture: heat },
  ];
  const modes: Step[] = [
    team ? { title: 'Red against blue', text: `Everyone is split into two even teams. Red wears a **square** and blue wears **two bars**. You can see these on vests, caps and flags. ${s.friendly ? 'Friendly fire is **on**, so your paint can hit your own team. Be careful who you shoot.' : 'Your paint can’t hurt your own team.'}`, picture: teams }
      : { title: 'Everyone for themselves', text: 'You wear your own colour. Your paint is that colour too.', picture: everyone },
    ...(s.robots ? [{ title: 'Practice', text: `If you play alone, you play against **${G.robotsFor(s, 1)}** ${['slow and clumsy', 'fairly good', 'very good'][s.skill]} robot${G.robotsFor(s, 1) === 1 ? '' : 's'}. Robots can only see and hear what a player could. ${s.robots < 0 ? 'When two or more people play, the robots do not join.' : 'Robots also play when there are more people. If there is no room, robots leave to make space for people.'}`, picture: everyone }] : [{ title: 'Practice', text: 'If you play alone with no robots, nobody is against you. You can look around the field and shoot at things until time runs out.', picture: walk }]),
    ...(hills ? [{ title: 'Hold the hill', text: `Stand inside the yellow outline by the flag. For each second that ${side} hold it alone, ${side} get a point. If anyone else is inside it too, nobody scores. The marker on your screen shows the way to the hill. It also shows who holds it.`, picture: hill(team) }] : []),
    ...(flag ? [
      { title: 'Capture their flag', text: 'Walk into the other team’s flag to take it. Then carry it to your own stand. The capture only counts while **your own flag is there**. When you take a flag, your protection ends. You can’t carry the flag into your base. It drops at the door.', picture: flags },
      { title: 'Win yours back', text: `If you splat the player who has your flag, they drop it. Touch your flag to send it home. Do this before the other team picks it up again. If nobody touches it, it goes home after **${G.FLAG_HOME / 60} seconds**. Markers on everyone’s screen show where both flags are.`, picture: flags },
    ] : []),
    { title: 'Getting splatted', text: `**One hit** splats you. You come back ${s.respawn} seconds later. While you wait, you watch the player who splatted you. ${team ? 'You come back in your base. Only your team can go in, and no paint can get in or out. After you leave your base' : 'You come back somewhere else on the map, away from everyone. At first'}, nothing can hurt you for ${team ? G.SHIELD : G.SOLO_SHIELD} seconds. This protection ends early if you shoot, throw a grenade or place a sentry.`, picture: out(s.respawn) },
  ];
  return {
    goal: flag ? `Carry the other team’s flag to your own stand. ${goal ? `The first team to make **${goal}** captures wins. If no team does that, the team with the most captures` : 'The team with the most captures'} after ${s.minutes} minutes wins.` : hills ? `Hold the hill for as many seconds as you can. ${team ? 'A team gets a point for every second it holds the hill alone' : 'You get a point for every second you hold the hill alone'}. ${goal ? `The first ${team ? 'team' : 'player'} to reach **${goal}** points wins. If nobody does that, the ${team ? 'team' : 'player'} with the most points` : `The ${team ? 'team' : 'player'} with the most points`} after ${s.minutes} minutes wins.` : `Splat ${team ? 'the other team' : 'everyone'} with paintballs. ${goal ? `The first ${team ? 'team' : 'player'} to get **${goal}** splats wins. If nobody does that, the ${team ? 'team' : 'player'} with the most splats` : `The ${team ? 'team' : 'player'} with the most splats`} after ${s.minutes} minutes wins.`,
    controls: [['Move', '[W] [A] [S] [D] or arrows'], ['Look and fire', 'Move the mouse to look. Click to fire.'], ['Jump, crouch', '[Space] to jump. [C] or [Shift] to crouch.'], ['Reload', '[R]. Your gun also reloads by itself when it runs out.'], ['Zoom, throw or place', 'Right-click, or [F]'], ['Hotbar', `Press [1] to [${G.isNight(s) ? 4 : 3}] to pick an item, or [Q] for the next one. While you can still choose a gun, press [1] again to switch guns.`], ...(G.isNight(s) ? [['Flashlight', '[T], Up on a controller, or Light on a touch screen'] as [string, string]] : []), ['See yourself', '[V], Down on a controller, or View on a touch screen. Press it again to see yourself from the front. Press it once more to go back to first person.'], ['Scores, menu', 'Hold [Tab] to see the scores. Press [Esc] for the menu.'], ['Controller', 'The sticks move and look. RT fires. A jumps. B crouches. X reloads. LT zooms, throws or places. LB picks the next item. Y shows the scores.'], ['Touch', 'Drag on the left to move. Drag on the right to look. There are buttons for everything else.']],
    chapters: [
      { title: 'Playing', steps: [
        { title: 'Get about', text: 'Click the game. After that, moving the mouse looks around. Walk with [W] [A] [S] [D]. Press [Esc] to get your mouse back. You can also change how fast you look there.', picture: walk },
        { title: 'Splat someone', text: 'Hold the mouse button to fire. Paintballs take time to reach their target, and they drop a little on the way. If someone is running, aim a little ahead of them. If someone is far away, aim a little high.', picture: shoot },
        { title: 'Choose a gun', text: `You choose a gun before a match and each time you are splatted. Press [1] to switch between the **standard** and the **sniper**. You carry only the gun you choose. You can change your choice until you fire or ${team ? 'leave your base for the first time' : 'your protection at the start runs out'}.`, picture: snipe },
        { title: 'Watch your hopper', text: `The hopper holds your paintballs. The standard’s hopper holds ${G.HOPPER}, and the sniper’s holds ${G.GUNS[G.SNIPER].hopper}. You can see how much paint is left in it. Press [R] to fill it when you are behind cover. Filling it takes **${G.RELOAD_TICKS / 60} seconds**, or ${G.GUNS[G.SNIPER].reload / 60} seconds for the sniper.`, picture: reload },
        { title: 'Steady your aim', text: `Your crosshair shows how far a shot can miss. Your aim is steadiest when you **crouch and stay still**. Standing still is the next best. Your aim is worse when you move while crouched. It is worse again when you run, and worst of all when you jump. After you stop, your aim takes a moment to get steady. Fire in short bursts too. After ${G.WARM} quick shots, the standard shoots wider and wider. It steams when it gets hot. To cool it, stop firing for a second or reload.`, picture: duck },
        { title: 'Zoom in and snipe', text: `Hold the right mouse button or press [F] to zoom in. Zooming makes your aim a little steadier. The **sniper** zooms in **${G.GUNS[G.SNIPER].zoom} times**. Its paint flies faster and farther. If you stay still and zoom in, its paint flies perfectly straight. But it can only fire once every ${G.GUNS[G.SNIPER].fire / 60} seconds.`, picture: snipe },
        { title: 'Earn grenades', text: `Each time you get **${G.GRENADE_STREAK}** splats without being splatted, you earn a grenade. You can save grenades up. Press [2] to take one out. Then right-click or fire to throw it. It blows up after a moment. It splats ${team && s.friendly ? '**anyone else** near it, even your own team,' : 'any enemy near it'} who is not behind something. It can’t hurt you. When you are splatted, you keep your grenades, but your count of splats in a row starts again.`, picture: throwing },
        { title: 'Earn a sentry', text: `Get **${G.SENTRY_STREAK}** splats in a row to earn a sentry. Press [3] and look where it should guard. Then right-click or fire to put it down. You can put it anywhere except in a base. It shoots enemies up to ${G.SENTRY_RANGE} metres in front of it, but it can only turn 40 degrees. It stays for **${G.SENTRY_LIFE / 60} seconds**, or until you leave the game. It blinks for its last ${G.SENTRY_ENDS / 60} seconds. Its splats add to your score, but they don’t count as splats in a row. Put it at least ${G.SENTRY_GAP} metres from ${team ? 'your team’s' : 'your'} other sentries and ${G.SENTRY_BASE} metres from ${team ? 'the other team’s base' : 'both bases'}.`, picture: guard },
        { title: 'Keep your head down', text: 'Press [C] or [Shift] to crouch. Most cover hides you when you crouch. You move slowly, and your steps make no sound.', picture: duck },
      ] },
      { title: 'The field', steps: [
        { title: 'Climb', text: 'Walk into a ladder to climb it. Almost every roof, tower, fort wall and treehouse has a way up. You can jump off anything and you will not get hurt.', picture: climb },
        { title: 'Go underground', text: 'Every field has tunnels. They are a safe way to cross the field, unless someone is waiting at the other end.', picture: under },
      ] },
      ...(G.hasCopter(s) ? [{ title: 'The helicopter', steps: [
        { title: 'Get to it first', text: `One **helicopter** lands on its pad after ${G.COPTER_FIRST / 60} seconds. Either team can take it. Stand next to it and hold [E] for ${G.COPTER_BOARD / 60} seconds to get in. You can be splatted while you get in, and your protection ends. If you are carrying a flag, you drop it.`, picture: chopper },
        { title: 'Fly it', text: `You move the same way you do on foot. Press [Space] to go up and [C] to go down. You have the **gun you came with**, and nothing else. A full tank lasts **${G.FUEL / 60} seconds**. It fills up again on the pad. You can’t fly near the other team’s base or shoot into it. You can’t hold the hill from the helicopter. Splats from the air add to your score, but they don’t earn grenades or sentries. Hold [E] again to get out.`, picture: chopper },
        { title: 'Bring it down', text: `**One hit** on the pilot splats them. Then the helicopter comes down, and anyone can take it. From below, the body of the helicopter blocks your shots at the pilot. But every hit on the body makes it harder to fly. It is slower to do what the pilot wants, and it drifts and swings around. After **${G.HULL - G.HULL_WILD} hits**, it flies out of control until it crashes. After ${G.HULL} hits, it has no power left. The pilot can always get out. After ${G.COPTER_DOWN / 60} seconds on the ground, the helicopter disappears. A new one lands on the pad ${G.COPTER_AGAIN / 60} seconds later.`, picture: chopper },
      ] }] : []),
      ...(G.isNight(s) ? [{ title: 'At night', steps: after }] : []),
      { title: hills || flag ? 'Scoring' : 'Teams and scores', steps: modes },
    ].map(c => ({ ...c, title: c.title === 'Teams and scores' && !team ? 'Scores' : c.title })),
    tips: ['Press [Esc] to open the menu and choose what you wear. Everyone can see it.', 'Paint stays where it lands. You can use it to see where people have been shooting.', 'You only see another player’s name when you can see them and aim near them.' + (team ? ' You always see the names of your own team.' : ''), 'You can walk up steps that are about knee high without jumping.', ...(hills ? ['The flag turns the colour of whoever held the hill last.'] : []), ...(s.map < 0 ? ['The map is a surprise each match.'] : [])],
  };
}
