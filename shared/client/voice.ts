// The room's voice call. Browsers talk straight to each other (WebRTC); the server only introduces them, and no sound passes through it.
import type { ClientMsg, Person, RoomView } from '../protocol.ts';
import { gainOf } from './volume.ts';
import { setVoiceLevel, voiceLevel } from './voices.ts';

/** Tells a browser its own address from outside, so others can reach it. Nothing is relayed, so some networks can't connect. */
const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
const RETRY = 10, LOUD = 0.02, HOLD = 0.35; // seconds, a level from 0 to 1, and seconds

/** Everything one browser says to another. */
type Note = { sdp?: RTCSessionDescriptionInit; ice?: RTCIceCandidateInit[] };
type Ports = { send: (m: ClientMsg) => void; changed: () => void; tell: (text: string) => void };
export type Talk = '' | 'on' | 'muted' | 'connecting' | 'unreachable';

/** The connection to one other person, for as long as both of their calls last. */
class Peer {
  readonly pc = new RTCPeerConnection({ iceServers: ICE });
  readonly audio = new Audio();
  readonly call: number;
  /** Whoever joined the call later does the offering, so they never both do. */
  readonly offers: boolean;
  tried = 0; heard = -1;
  /** Took too long or fell apart, and hasn't worked since. */
  lost = false;
  private queue = Promise.resolve();
  private out: RTCIceCandidateInit[] = [];
  private timer = 0;
  private gain = 1;
  private mixer: AudioContext | null = null;
  private amp: { from: MediaStreamAudioSourceNode; gain: GainNode } | null = null;
  private post: (n: Note) => void;
  constructor(call: number, offers: boolean, mic: MediaStream | null, post: (n: Note) => void, changed: () => void) {
    this.call = call; this.offers = offers; this.post = post;
    const { pc, audio } = this, track = mic?.getAudioTracks()[0];
    audio.autoplay = true;
    if (track) pc.addTrack(track, mic!); else if (offers) pc.addTransceiver('audio', { direction: 'recvonly' });
    pc.ontrack = e => { audio.srcObject = new MediaStream([e.track]); this.unplug(); this.loud(this.gain, this.mixer); this.play(); };
    // Sent in batches: each costs a message, and the server only takes so many.
    pc.onicecandidate = e => { if (e.candidate) { this.out.push(e.candidate.toJSON()); this.timer ||= window.setTimeout(() => this.flush(), 60); } };
    pc.onconnectionstatechange = () => { if (this.connected) this.lost = false; if (pc.connectionState === 'failed') this.lost = true; changed(); };
    if (offers) this.offer(); else this.tried = performance.now() / 1000;
  }
  get connected() { return this.pc.connectionState === 'connected'; }
  play() { if (this.audio.srcObject) void this.audio.play().catch(() => {}); }
  /** Sets how loud they are. An <audio> can't go above normal, and on iPhone can't be turned down either, so anything between off and normal, or above, is mixed. */
  loud(gain: number, mixer: AudioContext | null) {
    this.gain = gain; this.mixer = mixer;
    const { audio } = this, stream = audio.srcObject as MediaStream | null, mixed = !!gain && gain !== 1 && mixer?.state === 'running';
    if (mixed && stream && !this.amp) {
      const from = mixer.createMediaStreamSource(stream), amp = mixer.createGain();
      amp.gain.value = gain;
      from.connect(amp).connect(mixer.destination);
      this.amp = { from, gain: amp };
    }
    if (!mixed) this.unplug();
    this.amp?.gain.gain.setTargetAtTime(gain, mixer!.currentTime, 0.02);
    // It has to keep playing even so, or Chrome mixes silence. Until mixing can start, they are at their normal level.
    audio.muted = !gain || !!this.amp;
  }
  private unplug() { this.amp?.from.disconnect(); this.amp?.gain.disconnect(); this.amp = null; }
  offer() {
    this.tried = performance.now() / 1000;
    this.then(async () => {
      await this.pc.setLocalDescription(await this.pc.createOffer({ iceRestart: true }));
      this.flush({ sdp: this.pc.localDescription!.toJSON() });
    });
  }
  hear(n: Note) {
    this.then(async () => {
      if (n.sdp && (n.sdp.type === 'offer') !== this.offers) {
        await this.pc.setRemoteDescription(n.sdp);
        if (!this.offers) {
          await this.pc.setLocalDescription();
          this.flush({ sdp: this.pc.localDescription!.toJSON() });
        }
      }
      // Ones from before a restart are of no use, and refused.
      for (const c of Array.isArray(n.ice) ? n.ice : []) await this.pc.addIceCandidate(c).catch(() => {});
    });
  }
  level() { return Math.max(0, ...this.pc.getReceivers().flatMap(r => r.getSynchronizationSources().map(s => s.audioLevel ?? 0))); }
  close() { clearTimeout(this.timer); this.pc.close(); this.unplug(); this.audio.srcObject = null; }
  private flush(n: Note = {}) {
    clearTimeout(this.timer); this.timer = 0;
    const ice = this.out.splice(0);
    if (n.sdp || ice.length) this.post({ ...n, ice });
  }
  /** One at a time, in the order they came. What another browser sent may be nonsense. */
  private then(run: () => Promise<void>) {
    this.queue = this.queue.then(async () => { if (this.pc.connectionState !== 'closed') await run(); }).catch(e => { if (this.pc.connectionState !== 'closed') console.warn('Voice:', e); });
  }
}

export class Voice {
  /** In the call, or on the way into it. */
  on = false;
  muted = false;
  /** No microphone, so they only listen. */
  listening = false;
  static readonly works = typeof RTCPeerConnection === 'function';
  private mic: MediaStream | null = null;
  private meter: { ctx: AudioContext; node: AnalyserNode; data: Float32Array<ArrayBuffer> } | null = null;
  private mixer: AudioContext | null = null;
  private peers = new Map<number, Peer>();
  /** Which call of ours this is, as the server counts them. 0 until it has let us in. */
  private call = 0;
  private spoke = -1;
  private tries = 0;
  private timer = 0;
  private room: RoomView | null = null;
  private id = 0;
  private ports: Ports;
  constructor(ports: Ports) {
    this.ports = ports;
    // A browser may not let sound start by itself.
    if (Voice.works) for (const e of ['pointerup', 'keydown']) addEventListener(e, () => {
      if (this.mixer && this.mixer.state !== 'running') void this.mixer.resume().catch(() => {});
      for (const p of this.peers.values()) if (p.audio.paused) p.play();
    });
  }

  async join() {
    if (this.on) return;
    const n = ++this.tries;
    this.on = true; this.muted = false; this.listening = false;
    this.ports.changed();
    let mic: MediaStream | null = null, why = '';
    try {
      if (!navigator.mediaDevices) why = 'Microphones only work over https.';
      else mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      why = (e as Error).name === 'NotAllowedError' ? 'Your browser didn’t allow the microphone.' : 'No microphone could be used.';
    }
    if (n !== this.tries) { for (const t of mic?.getTracks() ?? []) t.stop(); return; } // they left again meanwhile
    this.mic = mic; this.listening = !mic; this.muted = !mic;
    for (const t of mic?.getAudioTracks() ?? []) t.onended = () => { this.leave(); this.ports.tell('You left the call because the microphone stopped.'); };
    if (mic) this.measure(mic);
    if (why) this.ports.tell(`${why} You can hear the call but not speak.`);
    this.timer = window.setInterval(() => this.watch(), 120);
    this.say(); this.ports.changed();
  }
  leave() {
    if (!this.on) return;
    this.tries++; this.on = false;
    clearInterval(this.timer);
    this.drop();
    for (const t of this.mic?.getTracks() ?? []) { t.onended = null; t.stop(); }
    void this.meter?.ctx.close();
    void this.mixer?.close().catch(() => {});
    this.mic = this.meter = this.mixer = null;
    this.say(); this.show(); this.ports.changed();
  }
  toggleMute() {
    if (!this.on || this.listening || !this.mic) return;
    this.muted = !this.muted;
    for (const t of this.mic.getAudioTracks()) t.enabled = !this.muted;
    this.say(); this.ports.changed();
  }

  /** In the room on a new connection, where the server has forgotten the call. */
  entered() { this.drop(); this.room = null; if (this.timer && this.on) this.say(); }
  /** The server let us in. Everyone hears of it after this. */
  joined(call: number) {
    if (!this.on || call === this.call) return;
    this.drop(); this.call = call;
    this.match();
  }
  saw(room: RoomView, id: number) { this.room = room; this.id = id; this.match(); }
  heard(from: number, call: number, data: string) {
    if (!this.on || !this.call) return;
    let n: Note | null = null;
    try { n = JSON.parse(data); } catch { /* nonsense */ }
    if (!n || typeof n !== 'object') return;
    const p = this.peers.get(from);
    // Theirs may come before word that they joined.
    if (p && call < p.call) return;
    (p?.call === call ? p : this.add(from, call)).hear(n);
  }
  /** How someone is in the call, to show beside their name. */
  talk(id: number): Talk {
    const p = this.room?.players.find(q => q.id === id), peer = this.peers.get(id);
    if (!p?.voice) return '';
    if (this.on && id !== this.id && !peer?.connected) return peer?.lost ? 'unreachable' : 'connecting';
    return p.muted ? 'muted' : 'on';
  }

  /** Everyone else in our call. */
  others(): Person[] { return this.on ? this.room?.players.filter(p => p.voice && p.id !== this.id) ?? [] : []; }
  setLevel(name: string, level: number) { setVoiceLevel(name, level); this.levels(); this.ports.changed(); }

  private levels() {
    for (const { id, name } of this.others()) {
      const gain = gainOf(voiceLevel(name)), p = this.peers.get(id);
      if (gain && gain !== 1 && !this.mixer) this.startMixer();
      p?.loud(gain, this.mixer);
    }
  }
  private startMixer() {
    try {
      const m = this.mixer = new AudioContext({ latencyHint: 'interactive' });
      m.onstatechange = () => { if (this.mixer === m) this.levels(); };
      void m.resume().catch(() => {});
    } catch { /* they stay at their normal level */ }
  }
  private say() { this.ports.send({ t: 'call', on: this.on, muted: this.muted }); }
  private drop() { for (const p of this.peers.values()) p.close(); this.peers.clear(); this.call = 0; }
  /** Has a connection to everyone else in the call, and no one who isn't. */
  private match() {
    if (!this.on || !this.call || !this.room) return;
    const there = new Map(this.room.players.filter(p => p.voice && p.id !== this.id).map(p => [p.id, p.voice!]));
    for (const [id, p] of this.peers) if (!there.has(id)) { p.close(); this.peers.delete(id); }
    for (const [id, call] of there) if (this.peers.get(id)?.call !== call) this.add(id, call);
    this.levels();
  }
  private add(id: number, call: number) {
    const mine = this.call;
    this.peers.get(id)?.close();
    const p = new Peer(call, mine > call, this.mic, n => this.ports.send({ t: 'signal', to: id, call, mine, data: JSON.stringify(n) }), () => this.ports.changed());
    this.peers.set(id, p);
    this.levels();
    return p;
  }
  private measure(mic: MediaStream) {
    try {
      const ctx = new AudioContext(), node = ctx.createAnalyser();
      ctx.createMediaStreamSource(mic).connect(node);
      this.meter = { ctx, node, data: new Float32Array(node.fftSize) };
    } catch { /* only the picture of their own voice is lost */ }
  }
  private watch() {
    const now = performance.now() / 1000;
    if (this.meter && !this.muted) {
      const { node, data } = this.meter;
      node.getFloatTimeDomainData(data);
      if (Math.sqrt(data.reduce((a, v) => a + v * v, 0) / data.length) > LOUD) this.spoke = now;
    }
    for (const p of this.peers.values()) {
      if (p.connected) { if (p.level() > LOUD) p.heard = now; continue; }
      if (now - p.tried < RETRY) continue;
      p.lost = true;
      if (p.offers) p.offer(); else p.tried = now;
      this.ports.changed();
    }
    this.show();
  }
  /** Lights up whoever is speaking, wherever they are on the page. Straight to the page, as it changes too often to draw everything again. */
  private show() {
    const now = performance.now() / 1000;
    for (const e of document.querySelectorAll<HTMLElement>('[data-who]')) {
      const id = Number(e.dataset.who), at = id === this.id ? this.spoke : this.peers.get(id)?.heard ?? -1;
      e.toggleAttribute('data-speaking', this.on && at >= 0 && now - at < HOLD && this.talk(id) === 'on');
    }
  }
}
