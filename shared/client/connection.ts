import type { ClientMsg } from '../protocol.ts';
import { receive, write, type Handlers } from './wire.ts';

/** As much of a WebSocket as is used. */
export type Socket = {
  readonly readyState: number;
  send(data: string): void; close(): void;
  onopen: ((e: any) => void) | null; onmessage: ((e: any) => void) | null; onclose: ((e: any) => void) | null;
};
type Events = {
  /** The first thing to say. */
  hello: () => ClientMsg;
  heard: Handlers;
  /** It closed, and not because we let go of it. */
  lost: (code: number) => void;
};
/** One connection at a time. Whatever an earlier one still has to say is ignored. */
export class Connection {
  private ws: Socket | null = null;
  private open: () => Socket;
  private on: Events;
  constructor(open: () => Socket, on: Events) { this.open = open; this.on = on; }
  get ready() { return this.ws?.readyState === 1; }
  send(m: ClientMsg) { if (this.ready) this.ws!.send(write(m)); }
  connect() {
    this.drop();
    const ws = (this.ws = this.open());
    ws.onopen = () => { if (ws === this.ws) this.send(this.on.hello()); };
    ws.onmessage = e => { if (ws === this.ws) receive(String(e.data), this.on.heard); };
    ws.onclose = e => { if (ws === this.ws) this.on.lost(e.code); };
  }
  drop() { const ws = this.ws; this.ws = null; ws?.close(); }
  /** Asks, later on, whether it is still the same connection as now. */
  mark() { const { ws } = this; return () => ws === this.ws; }
}
