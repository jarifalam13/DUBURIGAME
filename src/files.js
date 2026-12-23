// The game's own files. In the single-file build an imported file is its bytes or
// a data: URL, in docs/ it is the address of a file next to the page: these
// helpers take either.

export async function bytes(src) {
  if (src instanceof Uint8Array) return src;
  if (src.startsWith('data:')) {
    const b = src.slice(src.indexOf(',') + 1); if (Uint8Array.fromBase64) return Uint8Array.fromBase64(b);
    const t = atob(b), o = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) o[i] = t.charCodeAt(i); return o;
  }
  const r = await fetch(src); if (!r.ok) throw new Error(`${src}: ${r.status}`);
  return src.endsWith('.txt') ? bytes(await r.text()) : new Uint8Array(await r.arrayBuffer()); // .txt: a data: URL kept in a file, for hosts that serve no .gz
}
/** A decoded <img>, safe to draw from and to send to the graphics card. */
export async function image(src, type = 'image/webp') {
  const i = new Image(), u = src.startsWith('data:') ? src : URL.createObjectURL(new Blob([await bytes(src)], { type }));
  i.src = u; await i.decode(); if (u !== src) URL.revokeObjectURL(u);
  return i;
}
