import { MAX_PLAYERS, MAX_SPECTATORS, SPECTATOR, TICK, allowed, cleanSettings, defaultsOf, type Person, type Phase, type ServerMsg, type Settings } from '../protocol.ts';
import type { Match, ServerGame } from './match.ts';
import { Music, clock } from './music.ts';
import { deliver } from '../../kit/game.ts';

export type Player = Person & { token: string; send: ((s: string) => void) | null; gone: number };
export type Spectator = { send: (s: string) => void; close: () => void };

/** A group of players under one code. It outlives the matches they play. */
export class Room {
  players: Player[] = [];
  readonly spectators = new Set<Spectator>();
  phase: Phase = 'pick';
  game: ServerGame | null = null;
  match: Match | null = null;
  host = 0; empty = 0; matches = 0;
  readonly music: Music;
  readonly code: string;
  private games: ServerGame[];
  private saved = new Map<string, Settings>(); // per game, so switching games and back loses nothing
  private nextId = 1;
  private calls = 0;
  private ticks = 0;
  private dirty = true;
  constructor(code: string, games: ServerGame[], now: () => number = clock) {
    this.code = code; this.games = games; this.music = new Music(now); this.music.cue('lobby');
  }

  get settings(): Settings { return this.game ? this.saved.get(this.game.info.id)! : {}; }

  join(name: string, token: string, send: (s: string) => void): Player | string {
    const back = this.players.find(p => p.token === token);
    if (!back && this.players.length >= MAX_PLAYERS) return 'That room is full.';
    const used = this.players.map(p => p.color);
    const p = back ?? { id: this.nextId++, name, color: [...Array(MAX_PLAYERS).keys()].find(c => !used.includes(c))!, token, send, connected: true, gone: 0 };
    if (back) Object.assign(back, { send, connected: true, gone: 0, name, voice: 0 });
    else this.players.push(p);
    if (!this.players.some(q => q.id === this.host)) this.host = p.id;
    this.match?.join(p.id, p.color);
    this.dirty = true;
    return p;
  }

  leave(p: Player, forGood = false) {
    Object.assign(p, { send: null, connected: false, gone: forGood ? Infinity : 0, voice: 0 });
    this.match?.leave(p.id);
    this.dirty = true;
  }

  /** Spectators only look on: they take no seat, can't play or host, and don't keep the room open. */
  watch(s: Spectator): string | null {
    if (this.spectators.size >= MAX_SPECTATORS) return 'That room has too many spectators.';
    this.spectators.add(s);
    this.match?.watch?.();
    this.dirty = true;
    return null;
  }
  unwatch(s: Spectator) { if (this.spectators.delete(s)) this.dirty = true; }

  /** `picks` are the host's remembered settings, used the first time this room opens the game. */
  pick(p: Player, id: unknown, picks?: unknown) {
    if (p.id !== this.host || this.phase === 'match') return;
    const game = this.games.find(g => g.info.id === id);
    if (!game && id !== '') return;
    this.game = game ?? null; this.match = null; this.phase = game ? 'setup' : 'pick';
    if (game && !this.saved.has(game.info.id)) this.saved.set(game.info.id, { ...defaultsOf(game.info.settings), ...cleanSettings(game.info.settings, picks) });
    this.dirty = true;
  }

  /** Only during setup, so the rules never change mid-match. */
  configure(p: Player, key: unknown, value: unknown) {
    if (p.id !== this.host || this.phase !== 'setup' || !allowed(this.game!.info.settings, key, value)) return;
    this.settings[key] = value as number;
    this.dirty = true;
  }
  reset(p: Player) {
    if (p.id !== this.host || this.phase !== 'setup') return;
    Object.assign(this.settings, defaultsOf(this.game!.info.settings));
    this.dirty = true;
  }

  start(p: Player) {
    if (p.id !== this.host || (this.phase !== 'setup' && this.phase !== 'ended')) return;
    const [min, max] = this.game!.info.players, count = this.players.filter(q => q.connected).length;
    if (count < min || count > max) return;
    this.match = this.game!.start({ players: () => this.players, settings: { ...this.settings }, music: this.music });
    this.phase = 'match'; this.matches++;
    this.dirty = true;
  }

  /** After a match, or partway through to end it early for everyone. */
  toSetup(p: Player) {
    if (p.id !== this.host || (this.phase !== 'match' && this.phase !== 'ended')) return;
    if (this.phase === 'match') this.music.cue('lobby'); // once ended, lobby music is already on
    this.phase = 'setup'; this.match = null;
    this.dirty = true;
  }

  /** Only in the lobby, never during a match or on its result. Nobody away can be made host. */
  handOver(p: Player, id: unknown) {
    if (p.id !== this.host || (this.phase !== 'pick' && this.phase !== 'setup')) return;
    if (id === p.id || !this.players.some(q => q.id === id && q.connected)) return;
    this.host = id as number;
    this.dirty = true;
  }

  /** The voice call. Browsers talk to each other, so the room only keeps who is in it. It goes on from match to match. */
  call(p: Player, on: boolean, muted: boolean) {
    Object.assign(p, { voice: on ? p.voice || ++this.calls : 0, muted });
    this.dirty = true;
    if (on) p.send?.(JSON.stringify({ t: 'call', call: p.voice! } satisfies ServerMsg));
  }
  /** Passes on what one browser says to another to set the call up. Late words, from or for a call that is over, go no further. */
  signal(p: Player, to: number, call: number, mine: number, data: string) {
    const q = this.players.find(o => o.id === to);
    if (q && q !== p && mine && p.voice === mine && call && q.voice === call) q.send?.(JSON.stringify({ t: 'signal', from: p.id, call: mine, data } satisfies ServerMsg));
  }

  input(p: Player, data: unknown) { if (this.phase === 'match') deliver(this.game!, this.match!, p.id, data); }

  tick() {
    this.empty = this.players.some(p => p.connected) ? 0 : this.empty + TICK;
    for (const p of this.players) if (!p.connected) p.gone += TICK;
    const gone = this.players.filter(p => p.gone >= 15);
    if (gone.length) {
      this.players = this.players.filter(p => p.gone < 15);
      for (const p of gone) this.match?.remove(p.id);
      this.dirty = true;
    }
    // The host keeps the role through a refresh; it passes on only once they are gone for good.
    if (this.players.length && !this.players.some(p => p.id === this.host))
      this.host = (this.players.find(p => p.connected) ?? this.players[0]).id;

    if (this.phase === 'match') {
      this.match!.tick();
      if (this.match!.result) { this.phase = 'ended'; this.dirty = true; }
    }
    if (++this.ticks % 2 === 0) this.broadcast();
  }

  private broadcast() {
    // The room goes first, so a browser has the game open before its first view arrives.
    if (this.dirty || this.music.dirty) {
      const msg = JSON.stringify({
        t: 'room', room: {
          spectators: this.spectators.size, phase: this.phase, game: this.game?.info.id ?? '', settings: this.settings, host: this.host, matches: this.matches,
          result: this.match?.result ?? null, music: this.music.cues, clock: this.music.now(),
          players: this.players.map(({ id, name, color, connected, voice, muted }) => ({ id, name, color, connected, ...(voice && { voice, muted }) })),
        },
      } satisfies ServerMsg);
      for (const p of this.players) p.send?.(msg);
      for (const s of this.spectators) s.send(msg);
      this.dirty = this.music.dirty = false;
    }
    if (!this.match) return;
    const view = this.match.view();
    for (const p of this.players) p.send?.(JSON.stringify({ t: 'view', view, own: this.match.viewFor?.(p.id) ?? null } satisfies ServerMsg));
    if (!this.spectators.size) return;
    const seen = JSON.stringify({ t: 'view', view, own: this.match.viewFor?.(SPECTATOR) ?? null } satisfies ServerMsg);
    for (const s of this.spectators) s.send(seen);
  }
}
