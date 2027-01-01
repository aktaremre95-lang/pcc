// Speech to text on this device (Whisper, WebGPU, else WebAssembly). A module worker, so the page never waits for it. The sound arrives as numbers, is turned into text and forgotten:
// nothing is stored, nothing is sent. The only things it ever fetches are the library and the model, once, each from one pinned version or from the linked service of this computer that keeps the same files, and against its SHA-256.
// The library is not in our repository: it comes unchanged from its publisher's npm package and runs only when the checksum is the one written here.
// in: {id, op:'state'|'get'|'load'|'say'|'drop', ...}  out: {id, ok, ...} and {op:'progress', got, all}
import { pull } from './indir.mjs';
const HERE = new URL('./', self.location.href).href, HUB = 'https://huggingface.co/';
export const MODELS = {
  iyi: { repo: 'onnx-community/whisper-large-v3-turbo', rev: '360ebcde2559d60bb474678be3c1de9ef347d01a', dtype: { encoder_model: 'q4f16', decoder_model_merged: 'q4f16' }, small: ['config.json', 'generation_config.json', 'preprocessor_config.json', 'tokenizer.json', 'tokenizer_config.json'],
    sums: { 'config.json': '35cd83669f75bc2867f3b3a4461850392d5e308cd6ea951c3700539883c28df1', 'generation_config.json': '16f95291d2f47c944d3c2b19390bba7965666555c1ea2a0bdc850d1fab45612f', 'preprocessor_config.json': '7ccc62c6f2765af1f3b46c00c9b5894426835a05021c8b9c01eecb6dfb542711', 'tokenizer.json': '6d8cbd7cd0d8d5815e478dac67b85a26bbe77c1f5e0c6d76d1ce2abc0e5f21ca', 'tokenizer_config.json': '844b642c73a91359722f47b35705f7174686df33d252695d8572cf9ac03a6389' },
    big: { 'onnx/encoder_model_q4f16.onnx': [369974078, 'aafd3383f1aa372db0825a885730ebbbae7e34871ec0460428663c69641a63d0'], 'onnx/decoder_model_merged_q4f16.onnx': [193505017, '45981cdd958a4c8e1447839850d2e6e27e30974ccbe31b4a1e5ebe9ad8965a5f'] } },
  hafif: { repo: 'onnx-community/whisper-small', rev: '36050c46d777d46dc4b5f43f6d90574fc38f8732', dtype: { encoder_model: 'q4', decoder_model_merged: 'q4' }, small: ['config.json', 'generation_config.json', 'preprocessor_config.json', 'tokenizer.json', 'tokenizer_config.json'],
    big: { 'onnx/encoder_model_q4.onnx': [66182104, '9f088ad0fe15ba2cf094c9fb22ac7fe1111fc9ef317c1e4d1f6a3bca38a931ba'], 'onnx/decoder_model_merged_q4.onnx': [233149327, '795c61b344576719c2b249cc9911c78b4cc552c8c6a5407be21a3380a0791b13'] } }
};
const LIB = ['https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js', [587917, '8b5a3171f8876bab2b1820a7d65eb87628e3d30bb5ea85b9dd398e76eb34decb']];
const store = () => caches.open('pcc-ses-1'), addr = (m, f) => `${HUB}${m.repo}/resolve/${m.rev}/${f}`;
// The library reads only what has been checked and stored; a file that is not there is never fetched behind the owner's back.
const find = k => { k = String(k); const m = Object.values(MODELS).find(x => k.includes(x.repo + '/')); return m ? addr(m, k.split(m.repo + '/').pop().replace(/^resolve\/[^/]+\//, '')) : k; };
/** The library out of the store, checked once more before it runs. Without the owner's download there is none, and nothing is fetched here. */
let kit = null;
async function lib() {
  if (kit) return kit; const r = await (await store()).match(LIB[0]); if (!r) throw new Error('model yok'); const b = await r.arrayBuffer(); if ([...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join('') !== LIB[1][1]) { await (await store()).delete(LIB[0]); throw new Error('kitaplık doğrulanamadı; konuşma modelini yeniden indir'); }
  const u = URL.createObjectURL(new Blob([b], { type: 'text/javascript' })); let m; try { m = await import(u); } finally { URL.revokeObjectURL(u); } const env = m.env;
  env.allowLocalModels = false; env.useBrowserCache = false; env.useCustomCache = true; env.customCache = { match: async k => (await store()).match(find(k)), put: async () => { } }; env.fetch = async () => new Response(null, { status: 404 });
  env.backends.onnx.wasm.wasmPaths = { mjs: HERE + 'ort-wasm-simd-threaded.asyncify.mjs', wasm: HERE + 'ort-wasm-simd-threaded.asyncify.wasm' }; kit = m; return m;
}
let run = null, name = '', where = '';
async function have(m) { const c = await store(); if (!await c.match(LIB[0])) return false; for (const f of [...m.small, ...Object.keys(m.big)]) if (!await c.match(addr(m, f))) return false; return true; }
const hex = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join('');
async function get(m, from, key) {
  const at = f => from ? { at: from + f, headers: { 'x-jarvis': key } } : {};
  const c = await store(), all = Object.values(m.big).reduce((s, x) => s + x[0], 0); let got = 0; const tell = () => postMessage({ op: 'progress', got, all }); tell();
  if (!await c.match(LIB[0])) { const buf = await pull(c, LIB[0], LIB[1], () => { }, at('transformers.min.js')); await c.put(LIB[0], new Response(buf, { headers: { 'Content-Type': 'text/javascript' } })); }
  for (const f of [...m.small, ...Object.keys(m.big)]) {
    const u = addr(m, f), big = m.big[f]; if (await c.match(u)) { if (big) { got += big[0]; tell(); } continue; }
    if (!big) { const o = at(f), r = await fetch(o.at || u, { credentials: 'omit', referrerPolicy: 'no-referrer', headers: o.headers || {}, signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error('indirilemedi: ' + f); const b = await r.arrayBuffer(); if (m.sums && await hex(b) !== m.sums[f]) throw new Error('dosya doğrulanamadı: ' + f); await c.put(u, new Response(b, { headers: { 'Content-Type': 'application/json' } })); continue; }
    let last = 0; const buf = await pull(c, u, big, n => { got += n; if (n < 0 || Date.now() - last > 250) { last = Date.now(); tell(); } }, at(f));
    await c.put(u, new Response(buf, { headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(buf.length) } })); tell();
  }
  if (self.navigator.storage && navigator.storage.persisted) return navigator.storage.persisted(); return false;
}
async function gpu() { try { const a = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }); return !!a && a.features.has('shader-f16'); } catch (e) { return false; } }
async function load(k, device) {
  if (run && name === k) return where; const m = MODELS[k]; if (!await have(m)) throw new Error('model yok'); if (run) await run.dispose(); run = null; const { pipeline } = await lib();
  where = device || (await gpu() ? 'webgpu' : 'wasm'); run = await pipeline('automatic-speech-recognition', m.repo, { revision: m.rev, device: where, dtype: m.dtype }); name = k;
  await run(new Float32Array(16000), { language: 'turkish', task: 'transcribe', max_new_tokens: 2 }); return where;   // the shaders are built now, not at the first sentence
}
/** Names and terms the owner uses, handed over the way Whisper takes earlier text: it then writes them as they are spelled, English ones inside a Turkish sentence too. null = this could not be done, the plain way is used. */
let mark = null;
async function hinted(pcm, lang, hint) {
  try {
    const T = run.tokenizer, M = run.model, one = t => { const x = T.encode(t, { add_special_tokens: false }); if (x.length !== 1) throw new Error('isaret'); return x[0]; };
    if (!mark) mark = { prev: one('<|startofprev|>'), sot: one('<|startoftranscript|>'), tr: one('<|tr|>'), en: one('<|en|>'), say: one('<|transcribe|>'), no: one('<|notimestamps|>') };
    const words = T.encode(' ' + String(hint).trim(), { add_special_tokens: false }).slice(-200), init = [mark.prev, ...words, mark.sot, mark[lang], mark.say, mark.no], { input_features } = await run.processor(pcm);
    const o = await M.generate({ inputs: input_features, decoder_input_ids: init, max_new_tokens: Math.min(440 - init.length, 24 + Math.ceil(pcm.length / 16000 * 9)) }), ids = (o.sequences || o)[0].tolist().map(Number); o.dispose && o.dispose(); return T.decode(ids.slice(init.length), { skip_special_tokens: true }).trim();
  } catch (e) { if (self.SES_SOYLE) console.log('ipucu', e && e.message); return null; }
}
const low = t => String(t || '').toLocaleLowerCase('tr').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Out of near silence a hinted model may recite the hint, or fall into a loop: such a text is thrown away and the sound is read once more without help. */
function echo(text, hint) { if (!hint) return false; const t = low(text), w = t.split(' '), n = {}; if (w.length > 2 && low(hint).includes(t)) return true; const H = new Set(low(hint).split(' ')); if (w.length > 2 && w.every(x => H.has(x))) return true; w.forEach(x => { n[x] = (n[x] || 0) + 1; }); return w.length > 12 && Math.max(...Object.values(n)) > w.length * 0.4; }
let chain = Promise.resolve();
self.onmessage = e => { chain = chain.then(async () => {
  const q = e.data, t = performance.now(), out = x => postMessage({ id: q.id, ok: true, ms: Math.round(performance.now() - t), ...x });
  try {
    const k = q.model || 'iyi';
    if (q.op === 'state') return out({ have: await have(MODELS[k]), loaded: name === k && !!run, where, bytes: Object.values(MODELS[k].big).reduce((s, x) => s + x[0], 0) });
    if (q.op === 'get') return out({ kept: await get(MODELS[k], k === 'iyi' ? q.from : '', q.key) });
    if (q.op === 'load') return out({ where: await load(k, q.device) });
    if (q.op === 'drop') { if (run) await run.dispose(); run = null; name = ''; return out({}); }
    if (q.op === 'say') { await load(k, q.device); const l = q.lang === 'en' ? 'en' : 'tr', plain = async () => String((await run(q.pcm, { language: l === 'en' ? 'english' : 'turkish', task: 'transcribe', chunk_length_s: q.pcm.length > 29 * 16000 ? 30 : 0 })).text || '').trim(); let text = q.hint && q.pcm.length <= 29 * 16000 ? await hinted(q.pcm, l, q.hint) : null; if (text == null || echo(text, q.hint)) text = await plain(); return out({ text, where }); }
    throw new Error('taninmayan istek');
  } catch (x) { postMessage({ id: q.id, ok: false, why: String(x && x.message || x) }); }
}); };
