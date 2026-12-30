/* Minimal QR encoder: byte mode, error level M, versions 1-10. Runs locally; nothing leaves the browser. */
"use strict";
function qrMatrix(text) {
  const ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26], BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
  const TOTAL = [0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346];
  const ALIGN = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
  const bytes = new TextEncoder().encode(text);
  let v = 1;
  const cap = v => TOTAL[v] - ECC[v] * BLOCKS[v];
  while (v <= 10 && 4 + (v < 10 ? 8 : 16) + bytes.length * 8 > cap(v) * 8) v++;
  if (v > 10) throw new Error("Text too long for a QR code");

  const bits = [], put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push(val >>> i & 1); };
  put(4, 4); put(bytes.length, v < 10 ? 8 : 16); bytes.forEach(b => put(b, 8));
  put(0, Math.min(4, cap(v) * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  for (let p = 0xEC; data.length < cap(v); p ^= 0xEC ^ 0x11) data.push(p);

  const mul = (a, b) => { let r = 0; for (let i = 7; i >= 0; i--) { r = r << 1 ^ (r >>> 7) * 0x11D; r ^= (b >>> i & 1) * a; } return r; };
  const n = ECC[v]; let gen = Array(n).fill(0); gen[n - 1] = 1;
  for (let i = 0, root = 1; i < n; i++, root = mul(root, 2))
    for (let j = 0; j < n; j++) { gen[j] = mul(gen[j], root); if (j + 1 < n) gen[j] ^= gen[j + 1]; }
  const rs = d => { const r = Array(n).fill(0); for (const b of d) { const f = b ^ r.shift(); r.push(0); gen.forEach((g, i) => r[i] ^= mul(g, f)); } return r; };

  const nb = BLOCKS[v], shortN = nb - TOTAL[v] % nb, shortLen = Math.floor(TOTAL[v] / nb) - n, blocks = [];
  for (let i = 0, k = 0; i < nb; i++) { const d = data.slice(k, k += shortLen + (i < shortN ? 0 : 1)); blocks.push([d, rs(d)]); }
  const out = [];
  for (let i = 0; i <= shortLen; i++) blocks.forEach(b => i < b[0].length && out.push(b[0][i]));
  for (let i = 0; i < n; i++) blocks.forEach(b => out.push(b[1][i]));

  const size = v * 4 + 17, M = Array.from({ length: size }, () => Array(size).fill(false)), F = M.map(r => r.slice());
  const set = (x, y, d) => { if (x >= 0 && y >= 0 && x < size && y < size) { M[y][x] = !!d; F[y][x] = true; } };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]])
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)); set(cx + dx, cy + dy, d !== 2 && d !== 4); }
  const A = ALIGN[v], L = A.length - 1;
  A.forEach((x, i) => A.forEach((y, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === L) || (i === L && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  const format = mask => {                              // level M = 00
    let r = mask; for (let i = 0; i < 10; i++) r = r << 1 ^ (r >>> 9) * 0x537;
    const b = (mask << 10 | r) ^ 0x5412, g = i => b >>> i & 1;
    for (let i = 0; i <= 5; i++) set(8, i, g(i));
    set(8, 7, g(6)); set(8, 8, g(7)); set(7, 8, g(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, g(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, g(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, g(i));
    set(8, size - 8, 1);
  };
  format(0);
  if (v >= 7) {
    let r = v; for (let i = 0; i < 12; i++) r = r << 1 ^ (r >>> 11) * 0x1F25;
    const b = v << 12 | r;
    for (let i = 0; i < 18; i++) { const a = size - 11 + i % 3, c = Math.floor(i / 3); set(a, c, b >>> i & 1); set(c, a, b >>> i & 1); }
  }
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = (right + 1 & 2) === 0 ? size - 1 - vert : vert;
      if (!F[y][x] && i < out.length * 8) { M[y][x] = !!(out[i >>> 3] >>> 7 - (i & 7) & 1); i++; }
    }
  }
  // Mask 0 is always valid; scanners read it fine for short Wi-Fi strings.
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!F[y][x] && (x + y) % 2 === 0) M[y][x] = !M[y][x];
  return M;
}
function qrSvg(text) {
  const m = qrMatrix(text), n = m.length + 8;
  let d = ""; m.forEach((r, y) => r.forEach((c, x) => { if (c) d += `M${x + 4} ${y + 4}h1v1h-1z`; }));
  return `<svg class="qr" viewBox="0 0 ${n} ${n}" role="img" aria-label="Wi-Fi QR code" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n}v${n}H0z"/><path fill="#000" d="${d}"/></svg>`;
}
const wifiQrText = (ssid, key, enc) => {
  const e = s => String(s).replace(/([\\;,:"])/g, "\\$1");
  return enc === "none" ? `WIFI:T:nopass;S:${e(ssid)};;` : `WIFI:T:WPA;S:${e(ssid)};P:${e(key)};;`;
};
