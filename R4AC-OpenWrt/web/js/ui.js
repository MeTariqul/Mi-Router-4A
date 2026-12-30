/* Rendering helpers. The html`` tag escapes every value, so device names can never inject markup. */
"use strict";
const $ = id => document.getElementById(id);
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const raw = s => new Raw(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const flat = v => v == null || v === false ? "" : Array.isArray(v) ? v.map(flat).join("") : v instanceof Raw ? v.s : esc(v);
const html = (s, ...v) => raw(s.reduce((a, p, i) => a + p + (i < v.length ? flat(v[i]) : ""), ""));

const ICONS = {
  home: "M3 11l9-7 9 7M5 9.500V20h14V9.500M10 20v-6h4v6", devices: "M3 5h13v9H3zM1 18h12M17 10h5v10h-5z", wifi: "M2 9a15 15 0 0 1 20 0M5.5 12.500a10 10 0 0 1 13 0M9 16a5 5 0 0 1 6 0M12 19.500v.01",
  globe: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18", lan: "M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4", shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  family: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2.5 20a5.5 5.5 0 0 1 11 0M17 12.500a2.2 2.2 0 1 0 0-4.5 2.2 2.2 0 0 0 0 4.500zM16 15.500a4.5 4.5 0 0 1 5.5 4.5", ports: "M4 8h13M13 4l4 4-4 4M20 16H7M11 12l-4 4 4 4", pulse: "M2 12h5l3-8 4 16 3-8h5",
  wrench: "M14.5 6a4.5 4.5 0 0 0-6 6L3 17.5 6.5 21 12 15.500a4.5 4.5 0 0 0 6-6l-3 3-3-3z", gear: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2", search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5",
  moon: "M20 14A8.5 8.5 0 0 1 10 4a8.5 8.5 0 1 0 10 10z", out: "M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10", menu: "M4 6h16M4 12h16M4 18h16", close: "M5 5l14 14M19 5L5 19", check: "M5 12.500l4.5 4.500L19 7", alert: "M12 4l9 16H3zM12 10v4M12 17v.01", info: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5M12 8v.01",
  phone: "M7 3h10v18H7zM11 18h2", laptop: "M5 5h14v10H5zM2 19h20", tv: "M3 5h18v11H3zM8 20h8", printer: "M7 9V3h10v6M5 9h14v8h-3M8 17H5V9M8 14h8v7H8z", camera: "M3 7h12v10H3zM15 11l6-3v8l-6-3", eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z", qr: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM18 14h2M14 18v2", plus: "M12 5v14M5 12h14", refresh: "M20 11a8 8 0 0 0-14-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14 4l2-2M20 20v-5h-5", bolt: "M13 2L4 14h7l-1 8 9-12h-7z", down: "M12 4v11M7 11l5 5 5-5M4 20h16", power: "M12 3v9M6.5 7a8 8 0 1 0 11 0"
};
const icon = n => raw(`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n] || ICONS.info}"/></svg>`);

/* Formatting */
const fmtBytes = b => { if (b == null) return "–"; let i = 0; while (b >= 1000 && i < 4) { b /= 1000; i++; } return (i && b < 100 ? b.toFixed(1) : Math.round(b)) + " " + ["B", "KB", "MB", "GB", "TB"][i]; };
const fmtRate = b => { b *= 8; if (b < 1000) return Math.round(b) + " bit/s"; const m = b >= 1e6; b /= m ? 1e6 : 1e3; return (b < 100 ? b.toFixed(1) : Math.round(b)) + (m ? " Mbit/s" : " kbit/s"); };
const fmtTime = s => { const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min`; };
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

/* Building blocks */
const badge = (kind, text) => html`<span class="badge ${kind}">${kind === "good" ? icon("check") : kind === "warn" || kind === "bad" ? icon("alert") : ""}${text}</span>`;
const panel = (title, sub, body, { cls = "", tools = "", flush = false } = {}) => html`<section class="panel ${cls}"><div class="panel-head"><div><h2>${title}</h2>${sub ? html`<p>${sub}</p>` : ""}</div>${tools}</div>${flush ? body : html`<div class="panel-body">${body}</div>`}</section>`;
const kv = rows => html`<dl class="kv">${rows.map(([k, v]) => html`<dt>${k}</dt><dd>${v === "" || v == null ? "–" : v}</dd>`)}</dl>`;
const empty = (ic, title, text) => html`<div class="empty">${icon(ic)}<h3>${title}</h3><p class="small">${text}</p></div>`;
const meter = (label, pct, detail) => { const c = pct >= 90 ? "var(--bad)" : pct >= 75 ? "#c98500" : "var(--series-1)"; return html`<div class="meter"><div class="meter-top"><span>${label}</span><span class="muted num">${detail}</span></div><div class="track" role="img" aria-label="${label} ${Math.round(pct)} percent" style="--fill:${c}"><i style="width:${Math.max(1, Math.min(100, pct))}%"></i></div></div>`; };
const signalBars = dbm => { const n = dbm >= -55 ? 4 : dbm >= -65 ? 3 : dbm >= -75 ? 2 : 1; return html`<span class="signal" aria-hidden="true">${[1, 2, 3, 4].map(i => html`<i class="${i <= n ? "on" : ""}"></i>`)}</span>${["", "Weak", "Fair", "Good", "Excellent"][n]}`; };

let fid = 0;
const field = (label, name, value = "", o = {}) => {
  const id = "f" + ++fid, attrs = raw(["type", "min", "max", "minlength", "maxlength", "pattern", "placeholder", "title", "autocomplete", "inputmode"].filter(k => o[k] != null).map(k => `${k}="${esc(o[k])}"`).join(" ") + (o.required ? " required" : "") + (o.disabled ? " disabled" : ""));
  const ctl = o.options ? html`<select id="${id}" name="${name}" ${attrs}>${o.options.map(x => { const [v, t] = Array.isArray(x) ? x : [x, x]; return html`<option value="${v}" ${String(v) === String(value) ? "selected" : ""}>${t}</option>`; })}</select>`
    : o.type === "textarea" ? html`<textarea id="${id}" name="${name}" ${attrs}>${value}</textarea>`
    : o.type === "password" ? html`<div class="pw"><input id="${id}" name="${name}" value="${value}" ${attrs}><button type="button" class="icon-btn" data-act="reveal" aria-label="Show or hide password">${icon("eye")}</button></div>`
    : html`<input id="${id}" name="${name}" value="${value}" ${attrs}>`;
  return html`<div class="field ${o.full ? "full" : ""}" ${o.show ? raw(`data-show="${esc(o.show)}"`) : ""}><label for="${id}">${label}</label>${ctl}${o.hint ? html`<span class="hint">${o.hint}</span>` : ""}</div>`;
};
const toggle = (label, name, on, hint, full = true) => html`<div class="field ${full ? "full" : ""}"><label class="switch"><span>${label}${hint ? html`<span>${hint}</span>` : ""}</span><input type="checkbox" role="switch" name="${name}" ${on ? "checked" : ""}></label></div>`;
const form = (name, body, submit = "Save changes", extra = "", data = "") => html`<form data-form="${name}" data-arg="${data}"><div class="form-grid">${body}</div><div class="actions"><button class="btn primary">${submit}</button>${extra}</div></form>`;
/* data-show="field=value|value" shows a field only for certain choices. */
function syncShow(root) {
  root.querySelectorAll("[data-show]").forEach(el => {
    const [n, vals] = el.dataset.show.split("="), f = el.closest("form"), c = f && f.elements[n];
    if (!c) return;
    const on = vals.split("|").includes(c.type === "checkbox" ? String(c.checked) : c.value);
    el.hidden = !on; el.querySelectorAll("input,select,textarea").forEach(i => { i.disabled = !on; });
  });
}

function toast(text, kind = "good") {
  const t = document.createElement("div"); t.className = "toast " + kind;
  t.innerHTML = html`${icon(kind === "bad" ? "alert" : "check")}<span>${text}</span>`;
  $("toasts").append(t); setTimeout(() => t.remove(), kind === "bad" ? 9000 : 4500);
}
let dlgDone = null;
function dialog(title, body, { locked = false, cls = "" } = {}) {
  const d = $("dialog"); d.className = cls; d.dataset.locked = locked ? "1" : "";
  d.innerHTML = cls === "palette" ? flat(body) : html`<div class="dlg-head"><h2>${title}</h2>${locked ? "" : html`<button class="icon-btn" data-act="close" aria-label="Close">${icon("close")}</button>`}</div><div class="dlg-body">${body}</div>`;
  if (!d.open) d.showModal(); syncShow(d); return d;
}
function closeDialog(v) { const f = dlgDone; dlgDone = null; if ($("dialog").open) $("dialog").close(); if (f) f(v); }
/* Asks before anything disruptive. With `type`, the word must be typed exactly. */
function confirmDialog(title, text, { ok = "Continue", danger = false, type = "" } = {}) {
  dialog(title, html`<p>${text}</p><form data-form="confirm" data-arg="${type}">${type ? field(`Type ${type} to confirm`, "word", "", { required: true, autocomplete: "off", pattern: type, title: `Type ${type}` }) : ""}<div class="actions"><button class="btn primary ${danger ? "danger" : ""}">${ok}</button><button type="button" class="btn" data-act="close">Cancel</button></div></form>`);
  return new Promise(r => { dlgDone = r; });
}
const busyDialog = (title, text) => dialog(title, html`<div class="loading" style="padding:8px 0;justify-content:flex-start"><span class="spin"></span><span id="busyText">${text}</span></div>`, { locked: true });
const busyText = t => { if ($("busyText")) $("busyText").textContent = t; };

/* Line chart: two series on one axis, crosshair and tooltip, plus a table for screen readers. */
function lineChart(el, series, { height = 210, fmt = String, label = "", step = 2 } = {}) {
  const W = Math.max(280, el.clientWidth || 600), H = height, P = { l: 78, r: 10, t: 10, b: 24 }, n = 60;
  const peak = Math.max(...series.flatMap(s => s.data), 1), bits = peak * 8, mag = 10 ** Math.floor(Math.log10(bits));
  const top = ([1, 2, 4, 5, 10].find(k => k * mag >= bits) * mag) / 8;
  const x = i => P.l + i / (n - 1) * (W - P.l - P.r), y = v => H - P.b - v / top * (H - P.t - P.b);
  const off = n - series[0].data.length, pts = s => s.data.map((v, i) => `${x(i + off).toFixed(1)},${y(v).toFixed(1)}`);
  el.innerHTML = html`<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${label}">
    ${[0, .5, 1].map(f => html`<line class="grid" x1="${P.l}" x2="${W - P.r}" y1="${y(top * f)}" y2="${y(top * f)}"/><text x="${P.l - 8}" y="${y(top * f) + 4}" text-anchor="end">${fmt(top * f)}</text>`)}
    <text x="${P.l}" y="${H - 6}">${(n - 1) * step >= 60 ? Math.round((n - 1) * step / 60) + " min ago" : ""}</text><text x="${W - P.r}" y="${H - 6}" text-anchor="end">now</text>
    ${series.map(s => { const p = pts(s); return p.length < 2 ? "" : html`<path d="M${x(off)},${y(0)}L${p.join("L")}L${x(n - 1)},${y(0)}Z" fill="${s.color}" opacity=".1"/><path d="M${p.join("L")}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`; })}
    <g class="cross" visibility="hidden"><line y1="${P.t}" y2="${H - P.b}" stroke="var(--line-strong)"/>${series.map(s => html`<circle r="4" fill="${s.color}" stroke="var(--surface)" stroke-width="2"/>`)}</g></svg><div class="tip" hidden></div>`;
  const cross = el.querySelector(".cross"), tip = el.querySelector(".tip");
  const show = cx => {
    const r = el.getBoundingClientRect(), i = Math.max(off, Math.min(n - 1, Math.round(((cx - r.left) * W / r.width - P.l) / (W - P.l - P.r) * (n - 1)))), k = i - off;
    if (series[0].data[k] == null) return;
    cross.setAttribute("visibility", "visible"); cross.querySelector("line").setAttribute("x1", x(i)); cross.querySelector("line").setAttribute("x2", x(i));
    cross.querySelectorAll("circle").forEach((c, j) => { c.setAttribute("cx", x(i)); c.setAttribute("cy", y(series[j].data[k])); });
    tip.hidden = false; tip.innerHTML = html`<div class="muted small">${(n - 1 - i) * step ? (n - 1 - i) * step + " s ago" : "now"}</div>${series.map(s => html`<div><span class="key" style="background:${s.color}"></span>${s.name} <b class="num">${fmt(s.data[k])}</b></div>`)}`;
    const px = x(i) * r.width / W; tip.style.left = (px > r.width / 2 ? px - tip.offsetWidth - 12 : px + 12) + "px";
  };
  el.onpointermove = e => { el.hoverX = e.clientX; show(e.clientX); };
  el.onpointerleave = () => { el.hoverX = null; cross.setAttribute("visibility", "hidden"); tip.hidden = true; };
  if (el.hoverX != null && series[0].data.length) show(el.hoverX);
}
/* Channel occupancy: columns = nearby networks overlapping each channel. */
function channelChart(rows, current, best) {
  const W = 640, H = 190, top = Math.max(4, ...rows.map(r => r.count)), bw = (W - 40) / rows.length, w = Math.min(24, bw - 2), y = v => 160 - v / top * 130;
  return html`<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Networks overlapping each channel">
    ${[0, Math.ceil(top / 2), top].map(v => html`<line class="grid" x1="32" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="24" y="${y(v) + 4}" text-anchor="end">${v}</text>`)}
    ${rows.map((r, i) => { const cx = 38 + i * bw + bw / 2, h = 160 - y(r.count), x = cx - w / 2, q = Math.min(4, h); return html`<g><title>Channel ${r.ch}: ${plural(r.count, "network")}${r.strongest ? `, strongest ${r.strongest} dBm` : ""}</title><rect x="${cx - bw / 2}" y="20" width="${bw}" height="160" fill="transparent"/>${h ? html`<path d="M${x} 160v${-(h - q)}q0 ${-q} ${q} ${-q}h${w - 2 * q}q${q} 0 ${q} ${q}v${h - q}z" fill="var(--series-1)"/>` : ""}
      ${r.ch === current || r.ch === best ? html`<text x="${cx}" y="${y(r.count) - 7}" text-anchor="middle" style="font-weight:650;fill:var(--text)">${r.ch === current ? "You" : "Best"}</text>` : ""}<text x="${cx}" y="178" text-anchor="middle">${r.ch}</text></g>`; })}</svg></div>`;
}
