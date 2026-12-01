// What surrounds a game on screen.
import { COLORS, type RoomView } from '../protocol.ts';
import { blocked, isHost } from './facts.ts';
import { TalkMark } from './call.tsx';
import type { GameContext } from './game.ts';
import { gameOf } from './games.ts';
import type { Session } from './session.ts';
import type { Voice } from './voice.ts';

export type Marks = Parameters<GameContext['marks']>[0];
export function Roster({ s, v, room, marks }: { s: Session; v: Voice; room: RoomView; marks: Marks }) {
  return <>{room.players.map(p => {
    const mark = marks.get(p.id), note = p.connected ? mark?.note : 'away';
    return <li key={p.id} class={mark?.out ? 'out' : ''} data-who={p.id} style={s.spectating ? { '--c': COLORS[p.color] } : undefined}>
      <i style={{ background: COLORS[p.color] }} />
      {s.spectating ? <span>{p.name}<small>{note ?? ''}</small></span> : <span>{p.name + (p.id === s.id ? ' (you)' : '') + (note ? ` (${note})` : '')}</span>}
      <TalkMark talk={v.talk(p.id)} />
    </li>;
  })}</>;
}
export function End({ s, room }: { s: Session; room: RoomView }) {
  const host = isHost({ room, id: s.id });
  return <>
    <h2 id="champ">{room.result ?? ''}</h2>
    <div id="endbtns" hidden={!host}>
      <button id="rematch" class="go" disabled={!!blocked(room, gameOf(room.game)?.info)} onClick={() => s.send({ t: 'start' })}>Rematch</button>
      <button id="again" onClick={() => s.send({ t: 'setup' })}>Change settings</button><button id="other" onClick={() => s.send({ t: 'pick', game: '' })}>Choose another game</button>
    </div>
    <p id="endwait" hidden={host}>Waiting for the host to choose what’s next</p>
  </>;
}
