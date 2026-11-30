// Who is in a match: people, and robots for the seats they leave empty.
import { COLORS, MAX_PLAYERS, type Person } from '../../shared/protocol.ts';
import { isRobot, robotId, robotName } from '../robots.ts';

export type Seat = { id: number; color: number };
export type Room = { players: () => readonly Person[] };

export class Seats<S extends Seat> {
  list: S[] = [];
  private room: Room;
  private make: (id: number, color: number) => S;
  private names: readonly string[];
  private made = 0;
  /** `names` are the robots', if they go by their ids. */
  constructor(room: Room, make: (id: number, color: number) => S, names: readonly string[] = []) { this.room = room; this.make = make; this.names = names; }

  find(id: number) { return this.list.find(s => s.id === id); }
  get people() { return this.list.filter(s => !isRobot(s.id)); }
  get robots() { return this.list.filter(s => isRobot(s.id)); }
  person(id: number): Person | undefined { return id > 0 ? this.room.players().find(p => p.id === id) : undefined; }
  connected(id: number) { return !!this.person(id)?.connected; }
  /** A robot, or a person whose connection is up. */
  here(id: number) { return isRobot(id) || this.connected(id); }
  /** What to call them, or '' for someone who has left the room. */
  name(id: number) { return isRobot(id) ? (this.names.length ? robotName(this.names, id) : '') : this.person(id)?.name ?? ''; }
  /** A color worn by nobody in the match or the room, or -1. `but` is about to give theirs up, and `not` is spoken for. */
  spare({ not = -1, but, from = [...COLORS.keys()] }: { not?: number; but?: S; from?: readonly number[] } = {}) {
    const people = this.room.players();
    return from.find(c => c !== not && !this.list.some(s => s !== but && s.color === c) && !people.some(p => p.color === c)) ?? -1;
  }
  /** Colors are the room's to give out, so a robot wearing one of theirs changes. */
  recolor() {
    for (const s of this.robots) if (this.room.players().some(p => p.color === s.color)) { const c = this.spare({ but: s }); if (c >= 0) s.color = c; }
  }

  /** Everyone who is there as the match starts. */
  addPeople() { for (const p of this.room.players()) if (p.connected) this.add(p.id, p.color); }
  add(id: number, color: number): S { const s = this.make(id, color); this.list.push(s); return s; }
  drop(s: S) { this.list = this.list.filter(q => q !== s); }
  /** An id no robot in this match has had. */
  newRobotId() { while (this.find(robotId(this.made))) this.made++; return robotId(this.made++); }
  addRobot(color = this.spare()): S { return this.add(this.newRobotId(), Math.max(0, color)); }
  /**
   * Makes there be `want` robots, as far as there are seats and colors. The newest go first, unless `worst` says otherwise.
   * `gone` hears of each before it goes.
   */
  staff(want: number, { worst = r => r.at(-1)!, gone = () => {} }: { worst?: (robots: S[]) => S; gone?: (s: S) => void } = {}) {
    for (let r = this.robots; r.length > Math.max(0, want); r = this.robots) { const s = worst(r); gone(s); this.drop(s); }
    for (let n = this.robots.length; n < want && this.list.length < MAX_PLAYERS; n++) {
      const c = this.spare();
      if (c < 0) break;
      this.addRobot(c);
    }
  }
  /**
   * Seats a newcomer. `take` picks the robot they take over, if they may and one will do, and `hand` gives them what else it had to its name.
   * Otherwise they get a seat of their own. A game that makes them wait calls this when the waiting is over.
   */
  newcomer(id: number, color: number, take: (robots: S[]) => S | undefined = () => undefined, hand: (s: S, from: number) => void = () => {}): S {
    const bot = take(this.robots), clash = this.list.find(s => s !== bot && isRobot(s.id) && s.color === color);
    // Trading colors can't fail, even with every color worn.
    if (clash) { const c = bot ? bot.color : this.spare({ not: color }); clash.color = c < 0 ? clash.color : c; }
    if (!bot) return this.add(id, color);
    const from = bot.id;
    bot.id = id; bot.color = color;
    hand(bot, from);
    return bot;
  }
  /** Gives a person's seat to a robot, as when they are gone for good. */
  vacate(s: S, hand: (s: S, from: number) => void = () => {}) {
    const from = s.id;
    s.id = this.newRobotId();
    hand(s, from);
  }
}
