// 録音した声。最初は切。声のボタンを押した瞬間に unlock() しておくと、後からでも鳴らせる（iPhone の決まり）
import {envelope} from './lines.js';

let ctx = null, on = false, source = null, turn = 0;
const files = new Map();

export function unlock() {
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  } catch (e) { ctx = null; }
}
export function load(path) {
  if (!ctx) return Promise.resolve(null);
  if (!files.has(path)) {
    files.set(path, fetch(`voice/${path}.m4a`).then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('voice'))))
      .then(b => new Promise((ok, ng) => ctx.decodeAudioData(b, ok, ng)))
      .catch(() => { files.delete(path); return null; }));
  }
  return files.get(path);
}
export function stop() {
  turn++;
  try { source && source.stop(); } catch (e) {}
  source = null;
}
/** 鳴らし始めたら口の動きの元を onStart に渡す。声が切・読めないときは黙って何もしない */
export async function play(path, onStart) {
  stop();
  const mine = turn;
  const buffer = on ? await load(path) : null;
  if (!buffer || mine !== turn || !on) return;
  if (ctx.state !== 'running') { try { await ctx.resume(); } catch (e) { return; } }
  if (mine !== turn || !on) return;
  source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination);
  source.start();
  onStart(envelope(buffer.getChannelData(0), buffer.sampleRate));
}
export function setOn(v) { on = v; if (!v) stop(); }
