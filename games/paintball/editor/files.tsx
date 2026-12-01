// Levels in and out: a blank one, a shipped one to start from, text pasted or a file opened or dropped, and the text to copy or download. Nothing goes to the server.
import { useEffect, useRef, useState } from 'preact/hooks';
import { MAPS } from '../maps/index.ts';
import { checkers, exportNote } from './check.ts';
import { blank } from './doc.ts';
import { read, write } from './text.ts';
import type { Editor } from './store.ts';

export type Dialog = 'new' | 'import' | 'export' | null;
/** The file name a level would have among the shipped ones. */
export const fileName = (name: string) => (name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'level') + '.json';

/** Reads a file or text into the editor, or says what is wrong with it. */
export function open(ed: Editor, text: string): string[] | null {
  const r = read(text);
  if (r.wrong) return r.wrong;
  ed.load(r.level);
  return null;
}

/** `dropped` is a file dropped on the page that couldn't be read, to show in Import. */
export function Files({ ed, dialog, show, dropped }: { ed: Editor; dialog: Dialog; show(d: Dialog): void; dropped?: { text: string; wrong: string[] } | null }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = box.current!; if (dialog && !d.open) d.showModal(); else if (!dialog && d.open) d.close(); }, [dialog]);
  return <dialog ref={box} class="pe-dialog" onClose={() => show(null)} onCancel={() => show(null)}>
    {dialog === 'new' && <New ed={ed} done={() => show(null)} />}
    {dialog === 'import' && <Import ed={ed} done={() => show(null)} dropped={dropped} />}
    {dialog === 'export' && <Export ed={ed} done={() => show(null)} />}
  </dialog>;
}

function New({ ed, done }: { ed: Editor; done(): void }) {
  const [name, setName] = useState('New level'), [w, setW] = useState(80), [d, setD] = useState(80);
  const ok = w >= 10 && d >= 10 && w % 2 === 0 && d % 2 === 0 && w <= 400 && d <= 400;
  return <form method="dialog" onSubmit={e => { e.preventDefault(); if (ok) { ed.load(blank(name.trim() || 'New level', w, d)); done(); } }}>
    <h2>New level</h2>
    <p>An empty map with only its hill on it. What you had can be got back with Undo.</p>
    <label>Name <input value={name} onInput={e => setName(e.currentTarget.value)} /></label>
    <div class="pe-two">
      <label>Width (m) <input type="number" min={10} max={400} step={2} value={w} onInput={e => setW(+e.currentTarget.value)} /></label>
      <label>Depth (m) <input type="number" min={10} max={400} step={2} value={d} onInput={e => setD(+e.currentTarget.value)} /></label>
    </div>
    {!ok && <p class="pe-bad">Width and depth are even numbers of metres, from 10 to 400. The shipped maps are about 100 by 90.</p>}
    <div class="pe-menu"><button type="button" onClick={done}>Cancel</button><button class="pe-go" disabled={!ok}>Make it</button></div>
  </form>;
}

function Import({ ed, done, dropped }: { ed: Editor; done(): void; dropped?: { text: string; wrong: string[] } | null }) {
  const [text, setText] = useState(dropped?.text ?? ''), [wrong, setWrong] = useState<string[] | null>(dropped?.wrong ?? null), file = useRef<HTMLInputElement>(null);
  const go = (t: string) => { const w = open(ed, t); setWrong(w); if (!w) done(); };
  return <form method="dialog" onSubmit={e => { e.preventDefault(); go(text); }}>
    <h2>Import a level</h2>
    <p>Paste a level’s text, open a .json file, or drop one anywhere on the page. It replaces what is open, which Undo brings back.</p>
    <textarea class="pe-text" rows={12} spellcheck={false} placeholder={'{\n  "name": "…",\n  "w": 100,\n  …'} value={text} onInput={e => { setText(e.currentTarget.value); setWrong(null); }} />
    {wrong && <ul class="pe-wrong" role="alert">{wrong.map((w, i) => <li key={i}>{w}</li>)}</ul>}
    <input ref={file} type="file" accept=".json,application/json,text/plain" hidden onChange={async e => { const f = e.currentTarget.files?.[0]; if (f) { const t = await f.text(); setText(t); go(t); } e.currentTarget.value = ''; }} />
    <div class="pe-menu"><button type="button" onClick={() => file.current!.click()}>Open file…</button><span /><button type="button" onClick={done}>Cancel</button><button class="pe-go" disabled={!text.trim()}>Import</button></div>
  </form>;
}

function Export({ ed, done }: { ed: Editor; done(): void }) {
  const text = write(ed.level), name = fileName(ed.level.name), faults = ed.faults, [said, say] = useState('');
  // How it plays is only worth saying once it is written properly, which the faults are about.
  const c = checkers.get(ed), plays = c && !faults.length ? exportNote(c.state()) : null;
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); say('Copied.'); }
    catch { const t = document.querySelector<HTMLTextAreaElement>('.pe-dialog .pe-text'); t?.select(); say(document.execCommand('copy') ? 'Copied.' : 'Select the text and copy it.'); }
  };
  const download = () => {
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    // Kept a while: an iPad asks first whether to download it.
    a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60_000); say(`Downloaded ${name}.`);
  };
  return <div>
    <h2>Export</h2>
    {faults.length > 0 && <div class="pe-warn" role="alert"><b>This level has {faults.length} fault{faults.length > 1 ? 's' : ''}.</b> It can be saved, but the game’s tests will refuse it until they are fixed:<ul>{faults.slice(0, 5).map((f, i) => <li key={i}>{f}</li>)}{faults.length > 5 && <li>…and {faults.length - 5} more.</li>}</ul></div>}
    {plays && <div class="pe-warn" role="status"><b>It hasn’t passed the check.</b> {plays}</div>}
    <p>To put it in the game, save it as <code>games/paintball/levels/{name}</code>, list it in <code>games/paintball/maps/index.ts</code>, and run <code>node --test games/paintball/level.test.ts</code>.</p>
    <textarea class="pe-text" rows={14} readOnly spellcheck={false} value={text} onFocus={e => e.currentTarget.select()} />
    <div class="pe-menu"><span role="status">{said}</span><span /><button type="button" onClick={done}>Close</button><button type="button" onClick={download}>Download .json</button><button type="button" class="pe-go" onClick={copy}>Copy</button></div>
  </div>;
}

/** Starts from one of the levels the game ships with. */
export function Shipped({ ed }: { ed: Editor }) {
  return <select class="pe-shipped" aria-label="Start from a shipped level" value="" onChange={e => { const m = MAPS[+e.currentTarget.value]; e.currentTarget.value = ''; if (m) ed.load(structuredClone(m.level)); }}>
    <option value="" disabled>Start from…</option>
    {MAPS.map((m, i) => <option key={i} value={i}>{m.name}</option>)}
  </select>;
}
