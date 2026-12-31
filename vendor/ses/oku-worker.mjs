// Text to speech on this device: Supertonic 3 (Supertone Inc., OpenRAIL-M; inference after its MIT sample code) on ONNX Runtime Web, WebGPU first, else WebAssembly. A module worker, so the page never waits for it.
// The text is turned into sound here and forgotten: nothing is stored, nothing is sent. The one thing it ever fetches is the model, once, from one pinned revision or from the linked service of this computer that keeps the same files, each file against its SHA-256.
// in: {id, op:'state'|'get'|'load'|'say'|'drop', ...}  out: {id, ok, ...} and {op:'progress', got, all}
import * as ort from './ort.webgpu.bundle.min.mjs';
import { pull } from './indir.mjs';
const BASE = 'https://huggingface.co/Supertone/supertonic-3/resolve/3cadd1ee6394adea1bd021217a0e650ede09a323/', CACHE = 'pcc-ses-1', HERE = new URL('./', self.location.href).href;
export const FILES = {
  'onnx/tts.json': [8253, '42078d3aef1cd43ab43021f3c54f47d2d75ceb4e75f627f118890128b06a0d09'], 'onnx/unicode_indexer.json': [277676, '9bf7346e43883a81f8645c81224f786d43c5b57f3641f6e7671a7d6c493cb24f'],
  'voice_styles/M1.json': [291748, 'e35604687f5d23694b8e91593a93eec0e4eca6c0b02bb8ed69139ab2ea6b0a5b'], 'voice_styles/M2.json': [292055, 'b76cbf62bac707c710cf0ae5aba5e31eea1a6339a9734bfae33ab98499534a50'], 'voice_styles/M3.json': [290198, 'ea1ac35ccb91b0d7ecad533a2fbd0eec10c91513d8951e3b25fbba99954e159b'],
  'voice_styles/M4.json': [291522, 'ca8eefad4fcd989c9379032ff3e50738adc547eeb5e221b82593a6d7b3bac303'], 'voice_styles/M5.json': [291469, 'dd22b92740314321f8ae11c5e87f8dd60d060f15dd3a632b5adf77f471f77af2'],
  'onnx/duration_predictor.onnx': [3700147, 'c3eb91414d5ff8a7a239b7fe9e34e7e2bf8a8140d8375ffb14718b1c639325db'], 'onnx/text_encoder.onnx': [36416150, 'c7befd5ea8c3119769e8a6c1486c4edc6a3bc8365c67621c881bbb774b9902ff'],
  'onnx/vocoder.onnx': [101424195, '085de76dd8e8d5836d6ca66826601f615939218f90e519f70ee8a36ed2a4c4ba'], 'onnx/vector_estimator.onnx': [256534781, '883ac868ea0275ef0e991524dc64f16b3c0376efd7c320af6b53f5b780d7c61c']
};
const ALL = Object.values(FILES).reduce((s, x) => s + x[0], 0), store = () => caches.open(CACHE);
let S = null, where = '', styles = {};
async function have() { const c = await store(); for (const f of Object.keys(FILES)) if (!await c.match(BASE + f)) return false; return true; }
/** Large files are checked while they arrive as one piece of memory; a file that is already there is not fetched again, so a broken download goes on at the next file. */
async function get(from, key) {
  const c = await store(); let got = 0; const tell = () => postMessage({ op: 'progress', got, all: ALL }); tell();
  for (const [f, [size, sum]] of Object.entries(FILES)) {
    if (await c.match(BASE + f)) { got += size; tell(); continue; }
    let last = 0; const buf = await pull(c, BASE + f, [size, sum], n => { got += n; if (n < 0 || Date.now() - last > 250) { last = Date.now(); tell(); } }, from ? { at: from + f, headers: { 'x-jarvis': key } } : {});
    await c.put(BASE + f, new Response(buf, { headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(size) } })); tell();
  }
  return self.navigator.storage && navigator.storage.persisted ? navigator.storage.persisted() : false;
}
const file = async f => { const r = await (await store()).match(BASE + f); if (!r) throw new Error('model yok'); return r; }, json = async f => (await file(f)).json(), tensor = x => new ort.Tensor('float32', Float32Array.from(x.data.flat(Infinity)), x.dims);
async function style(v) { if (!styles[v]) { const j = await json(`voice_styles/${v}.json`); styles[v] = { ttl: tensor(j.style_ttl), dp: tensor(j.style_dp) }; } return styles[v]; }
async function load(device) {
  if (S) return where; if (!await have()) throw new Error('model yok'); ort.env.wasm.wasmPaths = { mjs: HERE + 'ort-wasm-simd-threaded.asyncify.mjs', wasm: HERE + 'ort-wasm-simd-threaded.asyncify.wasm' }; ort.env.wasm.numThreads = self.crossOriginIsolated ? 4 : 1; ort.env.logLevel = 'error';
  let gpu = false; try { gpu = !!(self.navigator.gpu && await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })); } catch (e) { /* no graphics path */ }
  const open = async (f, ep) => ort.InferenceSession.create(new Uint8Array(await (await file(f)).arrayBuffer()), { executionProviders: [ep], graphOptimizationLevel: 'all' }), make = async big => ({ dp: await open('onnx/duration_predictor.onnx', 'wasm'), te: await open('onnx/text_encoder.onnx', 'wasm'), ve: await open('onnx/vector_estimator.onnx', big), vo: await open('onnx/vocoder.onnx', big) });
  const cfg = await json('onnx/tts.json'), idx = await json('onnx/unicode_indexer.json'); let m; where = device || (gpu ? 'webgpu' : 'wasm'); try { m = await make(where); } catch (e) { if (device || where === 'wasm') throw e; where = 'wasm'; m = await make('wasm'); }
  S = { ...m, idx, sr: cfg.ae.sample_rate, chunk: cfg.ae.base_chunk_size * cfg.ttl.chunk_compress_factor, dim: cfg.ttl.latent_dim * cfg.ttl.chunk_compress_factor }; await say('Hazır.', 'tr', 'M3', 2); return where;   // the shaders are built now, not at the first answer
}
const clean = (t, l) => { t = t.normalize('NFKD').replace(/[–‑—]/g, '-').replace(/[\u201c\u201d]/g, '"').replace(/[\u2018\u2019´`]/g, "'").replace(/[[\]|/#→←_]/g, ' ').replace(/\s+([,.!?;:'])/g, '$1').replace(/\s+/g, ' ').trim(); return `<${l}>${/[.!?;:,'")]$/.test(t) ? t : t + '.'}</${l}>`; };
function noise(n) { const o = new Float32Array(n); for (let i = 0; i < n; i += 2) { const r = Math.sqrt(-2 * Math.log(1 - Math.random())), a = 2 * Math.PI * Math.random(); o[i] = r * Math.cos(a); if (i + 1 < n) o[i + 1] = r * Math.sin(a); } return o; }
async function say(text, lang, voice, steps, speed) {
  const T = clean(text, lang === 'en' ? 'en' : 'tr'), n = T.length, ids = new BigInt64Array(n); for (let i = 0; i < n; i++) { const v = S.idx[T.charCodeAt(i)]; ids[i] = BigInt(v == null || v < 0 ? S.idx[32] : v); }
  const st = await style(voice || 'M3'), text_ids = new ort.Tensor('int64', ids, [1, n]), text_mask = new ort.Tensor('float32', new Float32Array(n).fill(1), [1, 1, n]);
  const d = (await S.dp.run({ text_ids, style_dp: st.dp, text_mask })), sec = Number(Object.values(d)[0].data[0]) / (speed || 1.05), emb = Object.values(await S.te.run({ text_ids, style_ttl: st.ttl, text_mask }))[0], len = Math.max(1, Math.ceil(sec * S.sr / S.chunk)), K = steps || 8, one = x => new ort.Tensor('float32', new Float32Array([x]), [1]);
  let x = new ort.Tensor('float32', noise(S.dim * len), [1, S.dim, len]); const latent_mask = new ort.Tensor('float32', new Float32Array(len).fill(1), [1, 1, len]);
  for (let i = 0; i < K; i++) x = Object.values(await S.ve.run({ noisy_latent: x, text_emb: emb, style_ttl: st.ttl, text_mask, latent_mask, current_step: one(i), total_step: one(K) }))[0];
  const w = Object.values(await S.vo.run({ latent: x }))[0].data, pcm = new Float32Array(w.subarray(0, Math.min(w.length, Math.round(sec * S.sr)))); return pcm;
}
/** One fixed gain for every piece (the model speaks softly), no click at the edges, and no silence of the model's own on top of the pause the queue sets. */
function trim(p, sr) { const f = Math.min(Math.round(sr * 0.004), p.length >> 1); for (let i = 0; i < f; i++) { p[i] *= i / f; p[p.length - 1 - i] *= i / f; } for (let i = 0; i < p.length; i++) { const v = p[i] * 1.7; p[i] = v > 0.9 ? 0.9 + 0.1 * Math.tanh((v - 0.9) * 10) : v < -0.9 ? -0.9 + 0.1 * Math.tanh((v + 0.9) * 10) : v; } }
function edges(p, sr) { let a = 0, b = p.length; while (a < b && Math.abs(p[a]) < 0.006) a++; while (b > a && Math.abs(p[b - 1]) < 0.006) b--; a = Math.max(0, a - Math.round(sr * 0.03)); b = Math.min(p.length, b + Math.round(sr * 0.05)); return p.slice(a, b); }
let chain = Promise.resolve();
self.onmessage = e => { chain = chain.then(async () => {
  const q = e.data, t = performance.now(), out = (x, tr) => postMessage({ id: q.id, ok: true, ms: Math.round(performance.now() - t), ...x }, tr || []);
  try {
    if (q.op === 'state') return out({ have: await have(), loaded: !!S, where, bytes: ALL });
    if (q.op === 'get') return out({ kept: await get(q.from, q.key) });
    if (q.op === 'load') return out({ where: await load(q.device) });
    if (q.op === 'drop') { if (S) for (const k of ['dp', 'te', 've', 'vo']) await S[k].release(); S = null; styles = {}; return out({}); }
    if (q.op === 'say') { await load(q.device); const pcm = edges(await say(q.text, q.lang, q.voice, q.steps, q.speed), S.sr); trim(pcm, S.sr); return out({ pcm, rate: S.sr, where }, [pcm.buffer]); }
    throw new Error('tanınmayan istek');
  } catch (x) { postMessage({ id: q.id, ok: false, why: String(x && x.message || x) }); }
}); };
