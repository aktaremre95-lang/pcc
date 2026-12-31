// One large file of a speech model: fetched once, kept in pieces while it arrives, checked against its SHA-256 before anybody may read it.
// A line that goes silent is dropped after 25 s and taken up again where it stopped; so is a download the owner interrupted by closing PCC (at most one piece is fetched twice).
const PIECE = 16 * 1048576, QUIET = 25000, TRIES = 8, hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
/** c: the opened store; u: address, also the name the pieces are kept under; o.at: another place of the same bytes (the service of this computer) with its o.headers; [size, sum]; tell(n): bytes added (negative when some have to be fetched again). Returns the checked bytes; the pieces are gone then. */
export async function pull(c, u, [size, sum], tell, o = {}) {
  const piece = o.piece || PIECE, quiet = o.quiet || QUIET, wait = o.wait || 1500, key = i => u + '?parca=' + piece + '-' + i, last = Math.ceil(size / piece), buf = new Uint8Array(size), sweep = async () => { for (let i = 0; i < last; i++) await c.delete(key(i)); };
  let at = 0, kept = 0; for (; kept < last; kept++) { const r = await c.match(key(kept)); if (!r) break; const b = new Uint8Array(await r.arrayBuffer()); if (b.length !== Math.min(piece, size - at)) break; buf.set(b, at); at += b.length; } if (at) tell(at);
  const keep = async all => { while (kept < last && (at >= (kept + 1) * piece || (all && at === size))) { const b = buf.slice(kept * piece, Math.min(size, (kept + 1) * piece)); try { await c.put(key(kept), new Response(b)); } catch (e) { return; /* no room for the pieces: the file still arrives in memory */ } kept++; } };
  let empty = 0, why = ''; while (at < size) {
    const from = at, ac = new AbortController(); let t = 0; const alive = () => { clearTimeout(t); t = setTimeout(() => ac.abort(), quiet); };
    try {
      alive(); const r = await fetch(o.at || u, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: ac.signal, headers: { ...o.headers, ...(at ? { Range: 'bytes=' + at + '-' } : {}) } }); if (!r.ok) throw new Error('sunucu ' + r.status);
      if (at && r.status !== 206) { tell(-at); at = 0; }   // the server began again at the start: so do we
      const rd = r.body.getReader(); for (;;) { const { done, value } = await rd.read(); if (done) break; alive(); if (at + value.length > size) { ac.abort(); throw new Error('dosya beklenenden büyük'); } buf.set(value, at); at += value.length; tell(value.length); await keep(); }
      if (at < size) throw new Error('bağlantı yarıda kesildi');
    } catch (e) { why = ac.signal.aborted && !/büyük/.test(e.message) ? 'bağlantı yanıt vermiyor' : String(e && e.message || e); } finally { clearTimeout(t); }
    if (at < size) { empty = at > from ? 0 : empty + 1; if (empty >= TRIES || /büyük|sunucu 4/.test(why)) { if (/büyük/.test(why)) await sweep(); throw new Error(why); } await new Promise(r => setTimeout(r, Math.min(wait * (empty + 1), 15000))); }
  }
  if (hex(await crypto.subtle.digest('SHA-256', buf)) !== sum) { await sweep(); throw new Error('dosya doğrulanamadı'); }
  await sweep(); return buf;
}
