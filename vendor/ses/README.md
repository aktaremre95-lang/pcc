# Speech to text on this device
Push-to-talk text for JARVIS, made in a worker of the page. The sound never leaves the device and is not stored.
- transformers.js: @huggingface/transformers 4.3.2 (Apache-2.0), `dist/transformers.min.js` of the npm package. NOT in this repository: `ses-worker.mjs` takes it unchanged from cdn.jsdelivr.net, once, with the model and after the owner's click, checks its SHA-256 (8b5a3171f8876bab…, before every start again) and keeps it in the browser store `pcc-ses-1`.
- `ort-wasm-simd-threaded.asyncify.mjs`, `.wasm`: onnxruntime-web 1.31.0-dev.20260914-8d85527a0 (MIT), the version that package names, from cdn.jsdelivr.net, checked against its published SHA-256. sha256 0966b6105cd93674…, 49871f5a44095197…
- `ses-worker.mjs`: ours. Model: onnx-community/whisper-large-v3-turbo @360ebcde (MIT), q4f16, 563 MB. NOT in this repository: fetched from huggingface.co once, after the owner's click, each large file checked against its SHA-256, kept in the browser store `pcc-ses-1`.
- `ses.js`: the page side, a copy of `desktop/ses/ses.js`. Test: `node desktop/tests/ses.js`.

# Text to speech on this device
- `ort.webgpu.bundle.min.mjs`: same onnxruntime-web version (MIT), `dist/` of the npm package, unchanged; it shares the two `.asyncify` files above.
- `oku-worker.mjs`: ours, after the MIT sample code of Supertone. Model: Supertone/supertonic-3 @3cadd1ee (OpenRAIL-M), 400 MB, five male voices, Turkish and English. NOT in this repository: fetched from huggingface.co once, after the owner's click, every file checked against its SHA-256, kept in `pcc-ses-1`.

- `indir.mjs`: ours, used by both workers: a silent line is dropped after 25 s and taken up where it stopped. Test: `node tests/test_voice_download.js`.
