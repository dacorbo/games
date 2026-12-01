import * as G from './rules.ts';
import { KRAFT, paintBomb, paintCrate, paintSteel, paintTank } from './board.ts';
import { along, film, ramp, type Kit, type Picture, type Tutorial } from '../../shared/client/tutorial.ts';

const W = 12, H = 7, grid = G.makeGrid(W, H), VIEW: Picture['view'] = [-0.2, -0.1, 12.4];
const plan = (rows: string) => [...rows.replace(/\s/g, '')].map(c => '.+#'.indexOf(c));
const cell = (x: number, y: number) => y * W + x;

export function tutorial(all: G.Settings): Tutorial {
  const s = G.inEffect(all), guns = !!s.turrets, squares = s.blast === 1 ? '1 square' : `${s.blast} squares`;
  function board(k: Kit, map: number[]) {
    k.box(-1, -1, W + 2, H + 2, '#0e0d0c');
    for (let x = 0; x <= W; x++) for (let y = 0; y <= H; y++) { k.box(x - 0.07, y - 0.01, 0.14, 0.02, '#f0d3a33d'); k.box(x - 0.01, y - 0.07, 0.02, 0.14, '#f0d3a33d'); }
    map.forEach((v, c) => { const x = c % W, y = Math.floor(c / W); if (v === G.BOX) paintCrate(k.g, x, y); else if (v === G.FIXED) paintSteel(k.g, x, y); });
  }
  function tank(k: Kit, p: { x: number; y: number; angle: number }, color: number, t: number, o: { aim?: number; ghost?: boolean; name?: string; gas?: number; shield?: number; reload?: number } = {}) {
    const { g } = k;
    g.save(); g.translate(p.x, p.y + (o.ghost ? Math.sin(t * 3) * 0.08 : 0)); g.scale(1.15, 1.15);
    paintTank(g, { id: color, color, life: o.ghost ? 'ghost' : 'alive', reload: o.reload ?? 0 }, p.angle, o.aim ?? p.angle, t, guns, !color); g.restore();
    if (o.shield) { k.disc(p.x, p.y, 0.62, '#8fe3ff33'); k.ring(p.x, p.y, 0.62, '#8fe3ff', 0.06); }
    if (o.gas) { k.box(p.x - 0.42, p.y + 0.5, 0.84, 0.17, '#1d1712'); k.box(p.x - 0.38, p.y + 0.54, 0.76 * (1 - o.gas), 0.09, '#d6e04f'); }
    if (o.name) k.say(o.name, p.x, p.y - 0.82, { size: 3.6 });
  }
  const stripes = (k: Kit, map: number[], at: number, range: number, u: number) => {
    for (const c of grid.blast(map, at, range).cells) {
      const x = c % W, y = Math.floor(c / W), { g } = k;
      g.save(); g.beginPath(); g.rect(x, y, 1, 1); g.clip(); g.globalAlpha = 0.35 + u * 0.6;
      for (let i = -5; i < 5; i++) k.line(x + i * 0.25, y, x + i * 0.25 + 1, y + 1, '#e2402b', 0.09);
      g.restore();
    }
  };
  const flames = (k: Kit, cells: number[], u: number) => { if (u > 0 && u < 1) for (const c of cells) { const p = grid.center(c), r = 0.5 - u * 0.25; k.box(p.x - r, p.y - r, r * 2, r * 2, `rgba(242,138,36,${1 - u})`); k.box(p.x - r / 2, p.y - r / 2, r, r, `rgba(255,243,200,${1 - u})`); } };
  const broken = (map: number[], boxes: number[]) => map.map((v, c) => (boxes.includes(c) ? G.FLOOR : v));

  // ---- pictures ----
  const digMap = plan('############ #++++++++++# #+...+++...# #++#.+++.++# #++..+++..+# #++++++++++# ############');
  const dig: Picture = { view: VIEW, loop: 6, still: 2.4, draw(k, t) {
    const at = cell(4, 2), hit = grid.blast(digMap, at, s.blast), map = t > 4 ? broken(digMap, hit.boxes) : digMap;
    board(k, map);
    const p = along(t, [0, 2.5, 2.5], [0.9, 4.5, 2.5], [1.3, 4.5, 2.5], [2.6, 4.5, 4.5], [3, 3.5, 4.5], [4.7, 3.5, 4.5], [5, 4.5, 4.5], [5.5, 4.5, 2.8]);
    if (t > 1.3 && t < 4) { stripes(k, digMap, at, s.blast, (t - 1.3) / 2.7); paintBomb(k.g, 4.5, 2.5, 4 - t, 2.7, false, 0, 1.15); }
    flames(k, hit.cells, (t - 4) / 0.5);
    tank(k, p, 0, t, { name: 'You' }); tank(k, { x: 8.5, y: 2.5, angle: 2.6 }, 1, t);
    if (t < 1.8) k.key('Space', 4.5, 6.1, t > 1.2); else if (t < 4) k.tag('Run!', 4.5, 6.1);
  } };
  const pourMap = plan('............ .####.####.. .#...#...#.. .#.#...#.#.. .#.#.#.#.#.. .....#...... ....########');
  const pour: Picture = { view: VIEW, loop: 4, still: 1.7, draw(k, t) {
    board(k, pourMap);
    const at = cell(4, 3), u = ramp(t, 0.6, 2.4), hit = grid.blast(pourMap, at, s.blast);
    if (t < 2.6) { stripes(k, pourMap, at, s.blast, u); paintBomb(k.g, 4.5, 3.5, 2.6 - t, 2.6, false, 0, 1.15); }
    flames(k, hit.cells, (t - 2.6) / 0.6);
    tank(k, { x: 8.5, y: 3.5, angle: Math.PI }, 1, t);
    k.tag('Red stripes: about to blow', 6, 6.2);
  } };
  const open = plan('............'.repeat(H)), chain: Picture = { view: VIEW, loop: 4, still: 1.5, draw(k, t) {
    const spots = [2, 2 + Math.min(3, s.blast), 2 + Math.min(3, s.blast) * 2].map(x => cell(x, 3)), map = open.map((v, c) => (Math.floor(c / W) === 1 || Math.floor(c / W) === 5 ? G.FIXED : v));
    board(k, map);
    spots.forEach((c, i) => { if (t < 2.5) { stripes(k, map, c, s.blast, t / 2.5); const p = grid.center(c); paintBomb(k.g, p.x, p.y, (i ? 3.8 : 2.5) - t, 3.8, false, i % 2, 1.15); } else flames(k, grid.blast(map, c, s.blast).cells, (t - 2.5) / 0.6); });
    tank(k, { x: 10.6, y: 3.5, angle: 0 }, 2, t);
    if (t < 2.4) k.tag('Only this fuse runs out…', 3.4, 6.2); else k.tag('…and they all go', 6, 6.2);
  } };
  const trap: Picture = { view: VIEW, loop: 4.6, still: 2.2, draw(k, t) {
    const map = plan('############ #....+....+# #.##.+.##.+# ####...##### ######.##### ######.##### ############'), at = cell(6, 3);
    board(k, map);
    const hit = grid.blast(map, at, Math.max(2, s.blast));
    if (t > 1 && t < 3.4) { stripes(k, map, at, Math.max(2, s.blast), (t - 1) / 2.4); paintBomb(k.g, 6.5, 3.5, 3.4 - t, 2.4, false, 0, 1.15); }
    flames(k, hit.cells, (t - 3.4) / 0.5);
    tank(k, along(t, [0, 5.5, 3.5], [0.6, 6.5, 3.5], [1.1, 6.5, 3.5], [1.6, 4.5, 3.5], [2, 4.5, 1.5], [2.4, 2.5, 1.5]), 0, t, { name: 'You' });
    if (t < 3.6) tank(k, { x: 6.5, y: 5.5, angle: -Math.PI / 2 }, 1, t);
    k.tag('A bomb is a wall until it blows', 6, 6.2);
  } };
  const shotMap = plan('############ #..........# #..##......# #..##...#..# #.......#..# #..........# ############');
  const bullets = film(4, () => {
    const b = grid.fire({ x: 2, y: 4.5 }, -0.62, shotMap), trail: { x: number; y: number }[] = [];
    b.vx *= 0.37; b.vy *= 0.37; // slowed down to follow by eye
    return t => { if (t > 0.9 && b.bounces >= 0) { grid.moveShot(b, 1 / 60, shotMap); trail.push({ x: b.x, y: b.y }); } return { x: b.x, y: b.y, bounces: b.bounces, trail: [...trail] }; };
  });
  const shoot: Picture = { view: VIEW, loop: 4, still: 2.5, draw(k, t) {
    const b = bullets(t), hits = G.SHOT_BOUNCES - Math.max(0, b.bounces);
    board(k, shotMap);
    b.trail.forEach((p, i) => { if (i % 4 === 0) k.disc(p.x, p.y, 0.05, '#f7d9d588'); });
    tank(k, { x: 2, y: 4.5, angle: 0 }, 0, t, { aim: -0.62, reload: t > 0.9 ? Math.max(0, G.SHOT_RELOAD - t + 0.9) : 0, name: 'You' });
    if (t > 0.9 && b.bounces >= 0) { k.disc(b.x, b.y, 0.2, '#1d1712'); k.disc(b.x, b.y, 0.15, '#f7a59a'); }
    if (t < 1.3) k.mouse(4.6, 2.7, t > 0.8);
    k.tag(t < 0.9 ? 'Aim and click' : `Bounces: ${hits} of ${G.SHOT_BOUNCES}`, 6, 6.2);
  } };
  const gas: Picture = { view: VIEW, loop: 6, still: 3, draw(k, t) {
    const map = plan('............ .+...#...+.. ...#....+... ......#..... ..+....#..+. ...#.+...... ............'), from = cell(6, 3), dist = grid.gasDistances(map, from);
    const radius = 8 - ramp(t, 1.4, 4.4) * 4, next = 4;
    board(k, map.map((v, c) => (v === G.BOX && dist[c] > radius - G.GAS_CRUMBLE ? G.FLOOR : v)));
    k.g.beginPath();
    map.forEach((_, c) => {
      const x = c % W, y = Math.floor(c / W), out = (cx: number, cy: number) => cx < 0 || cy < 0 || cx >= W || cy >= H || dist[cell(cx, cy)] > next;
      if (dist[c] > radius) { k.box(x, y, 1, 1, '#a6b22c88'); k.box(x + 0.25, y + 0.25, 0.4, 0.4, '#e6ec8b2e'); }
      if (dist[c] > next) return;
      for (const [ox, oy, x1, y1, x2, y2] of [[0, -1, 0, 0, 1, 0], [0, 1, 0, 1, 1, 1], [-1, 0, 0, 0, 0, 1], [1, 0, 1, 0, 1, 1]]) if (out(x + ox, y + oy)) { k.g.moveTo(x + x1, y + y1); k.g.lineTo(x + x2, y + y2); }
    });
    k.g.strokeStyle = '#fff'; k.g.lineWidth = 0.1; k.g.stroke();
    const p = along(t, [0, 1.5, 3.5], [2.9, 1.5, 3.5], [4.4, 5.5, 3.5]);
    tank(k, p, 0, t, { name: 'You', gas: Math.max(0.01, ramp(t, 1.8, 5) * 0.75) });
    if (t < 1.4) k.tag('The gas stops at the white line next', 6, 6.2);
  } };
  const ghost: Picture = { view: [-1.8, -1.5, 15.6], loop: 5, still: 2.9, draw(k, t) {
    k.box(-3, -2, 20, 12, '#000'); k.g.setLineDash([0.3, 0.3]); k.g.strokeStyle = '#f0d3a377'; k.g.lineWidth = 0.06; k.g.strokeRect(-1, -1, W + 2, H + 2); k.g.setLineDash([]);
    k.g.save(); k.g.beginPath(); k.g.rect(0, 0, W, H); k.g.clip(); board(k, plan('............ ..#......#.. .....+...... ..+.....#... ....#....... .........+.. ............')); k.g.restore();
    const p = along(t, [0, 3.5, -1], [1.2, 6.5, -1]), hold = ramp(t, 1.4, 2.4), fly = ramp(t, 2.5, 3.4);
    tank(k, { ...p, angle: Math.PI / 2 }, 0, t, { ghost: true, name: 'You' });
    tank(k, { x: 7.5, y: 4.5, angle: 0 }, 1, t);
    if (hold && fly < 1) { k.g.setLineDash([0.12, 0.09]); k.ring(6.5, 0.5 + hold * 4, 0.4, fly ? '#ff4d3d' : '#fff', 0.08); k.g.setLineDash([]); }
    if (fly > 0 && fly < 1) paintBomb(k.g, 6.5, -1 + fly * 5.5 - Math.sin(fly * Math.PI) * 1.4, 1, G.LOB_FUSE, true, 0, 1 + Math.sin(fly * Math.PI) * 0.5);
    else if (fly && t < 4.5) paintBomb(k.g, 6.5, 4.5, 4.6 - t, G.LOB_FUSE, true, 0, 1.15);
    else if (t > 4.5) flames(k, [cell(6, 4), cell(7, 4), cell(6, 3), cell(6, 5), cell(5, 4)], (t - 4.5) / 0.5);
    if (t < 2.5) k.key('Space', 10, 1.2, t > 1.4); else k.tag('Let go!', 10, 1.2);
  } };
  const lives: Picture = { view: VIEW, loop: 5, still: 3.4, draw(k, t) {
    board(k, open);
    if (t < 1.2) { tank(k, { x: 3, y: 3.5, angle: 0 }, 0, t, { name: 'You' }); } else if (t > 2.4) tank(k, { x: 8.5, y: 2.5, angle: Math.PI }, 0, t, { name: 'You', shield: t < 4.4 ? 1 : 0 });
    flames(k, [cell(2, 3), cell(3, 3), cell(1, 3), cell(2, 2), cell(2, 4), cell(4, 3)], (t - 1.1) / 0.6);
    tank(k, { x: 10.5, y: 5, angle: Math.PI }, 1, t);
    for (let i = 0; i < Math.min(5, s.lives); i++) { k.disc(1 + i * 0.8, 6.2, 0.32, '#1d1712'); k.disc(1 + i * 0.8, 6.2, 0.26, i < s.lives - (t > 1.2 ? 1 : 0) ? '#e2402b' : '#4a423c'); }
    if (t > 2.4 && t < 4.4) k.tag('Shielded', 8.5, 4);
  } };
  const win: Picture = { view: VIEW, loop: 3, still: 1, draw(k, t) {
    board(k, plan('............ ..#......#.. ............ ............ ............ ..#......#.. ............'));
    for (const [x, y] of [[2.5, 3.5], [9.5, 2.5], [8.5, 5.5]]) { k.disc(x, y, 0.4, '#3a2a1c'); k.disc(x + 0.2, y + 0.2, 0.2, '#191410'); k.mark(false, x, y, 4); }
    tank(k, { x: 6, y: 3.5, angle: t * 2.1 }, 0, t, { name: 'You' }); k.say('Last tank standing!', 6, 1.4, { size: 6.5, color: KRAFT });
  } };

  const bots = G.robotsFor(s, 1), robots: Picture = { view: VIEW, loop: 4, still: 1, draw(k, t) {
    board(k, plan('############ #..........# #..........# #..##..##..# #..........# #..........# ############'));
    const sway = Math.sin(t * Math.PI / 2) * 0.6, spots = [[9.5, 2.2], [9.5, 4.8], [6.5, 4.8], [6.5, 2.2], [4.5, 4.8], [4.5, 2.2], [2.5, 2.2]];
    tank(k, { x: 2.5, y: bots ? 4.8 : 3.5, angle: 0 }, 0, t, { name: 'You' });
    spots.slice(0, bots).forEach(([x, y], i) => tank(k, { x: x + sway, y, angle: Math.cos(t * Math.PI / 2) > 0 ? 0 : Math.PI }, i + 1, t, bots > 3 ? {} : { name: G.ROBOTS[i] }));
  } };

  return {
    goal: s.boxes ? 'You start in a small space with bricks all around you. **Blow up the bricks to get out. Blow up the other tanks. Be the last tank left.**' : '**Blow up the other tanks. Be the last tank left.**',
    controls: [
      ['Drive', '[W] [A] [S] [D] or arrows'],
      ...(s.bombs ? [['Drop a bomb', '[Space]']] as [string, string][] : []),
      ...(guns ? [['Shoot', 'Aim with the mouse. Then click or press [F].']] as [string, string][] : []),
      ...(s.lobs ? [['As a ghost', 'Hold [Space] to aim. Let go to throw.']] as [string, string][] : []),
      ['Controller', `The left stick drives.${s.bombs ? ' [A] or [LT] drops a bomb.' : ''}${guns ? ' The right stick aims. [RT] shoots.' : ''}`],
      ['Touch', `Drag on the left to drive.${s.bombs ? ' Tap the bomb to drop it.' : ''}${guns ? ' Drag on the right to aim. Let go to shoot.' : ''}`],
    ],
    chapters: [
      ...(s.bombs ? [{ title: 'Bombs', steps: [
        ...(s.boxes ? [{ title: 'Dig yourself out', text: `Press [Space] to drop a bomb. Then drive away so the blast can’t reach you. The bomb blows up after ${s.fuse} seconds and breaks the bricks near it. Steel blocks never break.`, picture: dig }] : []),
        { title: 'Blasts turn corners', text: `A blast spreads ${squares} across open floor in every direction. It also goes around corners. Red stripes show every square that will burn. Hiding behind steel is not enough. You are only safe if the drive from the bomb to you is longer than the blast.`, picture: pour },
        { title: 'Bombs set off bombs', text: `You can have ${s.bombs === 1 ? '1 bomb' : `${s.bombs} bombs`} on the map at one time. If a blast reaches another bomb, that bomb blows up too. It does not matter who dropped it or how much time it had left.`, picture: chain },
        { title: 'Trap people', text: 'Nobody can drive through a bomb. If you are on top of a bomb, you can still drive off it. Drop a bomb in a dead end, and any tank inside is stuck.', picture: trap },
      ] }] : []),
      ...(guns ? [{ title: 'Shooting', steps: [{ title: 'Shots bounce', text: `A shot can bounce off walls up to ${G.SHOT_BOUNCES} times. It blows up any tank it touches. After you shoot, you wait ${G.SHOT_RELOAD} seconds before you can shoot again. Shots don’t break bricks.${s.friendly ? ' Your own shot can bounce back and hit you.' : ''}`, picture: shoot }] }] : []),
      { title: 'How it ends', steps: [
        ...(s.gas ? [{ title: 'Stay ahead of the gas', text: `Poison gas closes in on a random spot. It moves in steps and rests between them, until it covers the whole map. The white line shows where the gas will stop next. You can stay alive in the gas for ${G.GAS_LIMIT} seconds. Outside the gas, you slowly get better. Bricks fall apart just before the gas reaches them.`, picture: gas }] : []),
        ...(s.lives > 1 ? [{ title: `${s.lives} lives each`, text: `If you lose a life, you come back in a safe place. A shield protects you for ${G.SHIELD} seconds. If you shoot, the shield goes away early.`, picture: lives }] : []),
        ...(s.lobs ? [{ title: 'Come back as a ghost', text: `When you’re out, you become a ghost. You ride around the outside edge of the map. Hold [Space] to choose how far to throw. Let go to throw a bomb. You can throw one every ${s.lobs} seconds. When only two tanks are left, ghosts throw half as often. Ghost bombs don’t break bricks.`, picture: ghost }] : []),
        { title: 'Winning', text: `The last tank left wins. If the last tanks blow up at the same time, it’s a draw. ${s.lives > 1 ? 'If time runs out, the tank with the most lives wins. If lives are tied, the tank with the most kills wins.' : 'If time runs out and more than one tank is left, it’s a draw.'}`, picture: win },
      ] },
      { title: 'Who you’re up against', steps: [
        bots ? { title: 'Robots', text: `When you play alone, you play against **${bots}** ${['slow and clumsy', 'fairly good', 'very good'][s.skill]} robot${bots === 1 ? '' : 's'}. ${s.robots < 0 ? 'When two or more people play, the robots don’t play.' : `The robots also play when more people join, if there is room. A match starts with at most ${G.MAX_PLAYERS} tanks.`} Robots follow the same rules as you.${s.lobs ? ' They come back as ghosts too.' : ''}`, picture: robots }
          : { title: 'Practice alone', text: `Robots are off. When you play alone, you have the map to yourself. The match ends when ${s.lives > 1 ? 'you lose your last life' : 'you’re out'} or when time runs out.`, picture: robots },
      ] },
    ],
    tips: [
      'If you join late, you watch this match. You play in the next one.',
      ...(s.bombs ? ['Before you drop a bomb, plan where you will drive to get away.'] : []),
      s.friendly ? '**Friendly fire is on:** your own bombs and shots can blow you up.' : '**Friendly fire is off:** your own bombs and shots can’t blow you up. Other players’ bombs and shots can.',
      ...(guns && s.bombs ? ['If you shoot a bomb, it blows up right away. It does not matter who dropped it.'] : []),
      ...(s.bombs && s.boxes ? ['Bricks only break if they are next to the bomb or one square farther away. This is true even when the blast spreads farther.'] : []),
    ],
  };
}
