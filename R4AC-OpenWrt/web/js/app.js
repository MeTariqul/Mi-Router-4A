/* Startup, sign-in, navigation, search and first-run setup. */
"use strict";
const NAV = [["", [["overview", "Overview", "home"], ["devices", "Devices", "devices"], ["wifi", "Wi-Fi", "wifi"], ["family", "Family", "family"]]], ["Network", [["internet", "Internet", "globe"], ["repeater", "Repeater", "wifi"], ["lan", "Home network", "lan"], ["ports", "Port forwarding", "ports"], ["performance", "Performance", "bolt"]]], ["Business", [["hotspot", "Hotspot billing", "ticket"]]], ["Care", [["security", "Security", "shield"], ["diagnose", "Diagnostics", "pulse"], ["maintenance", "Maintenance", "wrench"], ["system", "System", "gear"], ["about", "About and help", "info"]]]];
const PAGES = NAV.flatMap(g => g[1]);
const SEARCH = [["Vouchers", "hotspot"], ["Turn the hotspot on or off", "hotspot"], ["Hotspot billing and sales", "hotspot"], ["Hotspot login page", "hotspot"], ["Captive portal", "hotspot"], ["Hotspot Wi-Fi name", "hotspot"], ["Voucher Wi-Fi passwords", "hotspot"], ["Hotspot speed limit", "hotspot"], ["HotZone connection and sync key", "hotspot"], ["Repeater mode", "repeater"], ["Extend another Wi-Fi", "repeater"], ["Fast routing", "performance"], ["Smart queue (SQM)", "performance"], ["Auto-recover internet", "performance"], ["DNS cache", "performance"], ["Wi-Fi signal strength", "wifi"], ["Guest Wi-Fi", "wifi"], ["Wi-Fi password", "wifi"], ["Wi-Fi hours", "wifi"], ["Best channel", "wifi"], ["Block a website", "family"], ["Bedtime schedule", "family"], ["DNS and ad blocking", "internet"], ["PPPoE", "internet"], ["Router address", "lan"], ["Reserved addresses", "lan"], ["Backup and restore", "maintenance"], ["Update firmware", "maintenance"], ["Restart router", "maintenance"], ["Factory reset", "maintenance"], ["Router password", "system"], ["Theme and colours", "system"], ["Time zone", "system"], ["SSH keys", "system"], ["Ping and traceroute", "diagnose"], ["System log", "diagnose"], ["Speed test", "diagnose"], ["Pause the internet", "family"], ["DMZ", "ports"], ["Ping from the internet", "security"], ["SYN flood protection", "security"], ["Local names (DNS records)", "lan"], ["Connection log", "internet"], ["MAC address clone", "internet"], ["Support report", "about"], ["Privacy", "about"]];
let stopPage = null, navSeq = 0;

/* Repeats fn while the page is visible; never overlaps itself. */
function poll(fn, ms) {
  let live = true, t, fails = 0;
  const lost = on => { if (!on) fails = 0; if (on !== !!$("lost")) { if (on) $("banner").insertAdjacentHTML("beforeend", html`<div class="banner" id="lost" role="alert">${icon("alert")}Lost contact with the router. Retrying…</div>`); else $("lost").remove(); } };
  const tick = async () => { if (!live) return; if (!document.hidden && Api.sid) await Promise.resolve().then(fn).then(() => lost(false), () => lost(++fails > 2)); if (live) t = setTimeout(tick, ms); };
  t = setTimeout(tick, ms); return () => { live = false; clearTimeout(t); };
}
const pageId = () => { const h = location.hash.slice(1); return Pages[h] ? h : "overview"; };
async function show(focus = false) {
  const id = pageId(), [, title] = PAGES.find(p => p[0] === id), seq = ++navSeq;
  if (stopPage) stopPage(); stopPage = null; document.body.classList.remove("menu-open");
  $("pageTitle").textContent = title; document.title = `${title} – ${St.ui?.router_name || "R4AC Router"}`;
  document.querySelectorAll(".nav-item").forEach(a => a.dataset.go === id ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  const c = $("content"); if (c.dataset.page !== id) { c.innerHTML = html`<div class="loading"><span class="spin"></span>Loading…</div>`; window.scrollTo(0, 0); }
  try {
    const out = await Pages[id](); if (seq !== navSeq) return;      // the user has already moved on
    c.innerHTML = flat(out); c.dataset.page = id; syncShow(c); if (After[id]) stopPage = After[id]() || null; drawCount();
  } catch (e) {
    if (seq !== navSeq || !Api.sid) return; c.dataset.page = "";
    c.innerHTML = html`<section class="panel">${empty("alert", "This page could not load", e.message)}<div class="actions" style="justify-content:center;padding-bottom:24px"><button class="btn primary" data-act="retry">Try again</button></div></section>`;
  }
  if (focus) $("pageTitle").focus();
}
const reload = () => show(); Acts.retry = reload;
const go = id => { if (pageId() === id && location.hash) show(true); else location.hash = id; };
function drawCount() { const n = St.audit?.findings.length, el = document.querySelector('[data-go="security"].nav-item'); if (el) { el.querySelector(".count")?.remove(); if (n) el.insertAdjacentHTML("beforeend", html`<span class="badge warn count" aria-label="${plural(n, "issue")}">${n}</span>`); } }

function applyLook() {
  const u = St.ui || {}, r = document.documentElement, dark = u.theme === "dark" || (u.theme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  r.dataset.theme = dark ? "dark" : "light"; r.dataset.accent = u.accent || "blue"; r.dataset.density = u.density || "comfortable"; $("brandName").textContent = u.router_name || "R4AC Router";
}
async function loadLook() { const s = (await Api.configOr("r4ac_ui")).find(s => s.id === "appearance"); if (s) St.ui = { theme: s.theme, accent: s.accent, density: s.density, router_name: s.router_name }; applyLook(); }
Acts.theme = () => { St.ui = { ...St.ui, theme: document.documentElement.dataset.theme === "dark" ? "light" : "dark" }; applyLook(); localStorage.setItem("r4ac_ui", JSON.stringify(St.ui)); Api.stage([{ op: "set", config: "r4ac_ui", section: "appearance", values: { theme: St.ui.theme } }]).then(() => Api.call("uci", "commit", { config: "r4ac_ui" })).catch(() => {}); };
function drawBanner() { $("banner").innerHTML = html`${Api.mock ? html`<div class="banner info">${icon("info")}Demo mode. The data is simulated and no router is connected.</div>` : ""}${Api.noPassword ? html`<div class="banner">${icon("alert")}This router has no password. Anyone on your network can change it.<button class="btn sm" data-act="setup">Set up now</button></div>` : ""}`; }

/* ---------- Sign-in ---------- */
function showLogin(msg = "") {
  if (stopPage) stopPage(); stopPage = null; navSeq++; closeDialog(); $("app").hidden = true; const l = $("login"); l.hidden = false;
  l.innerHTML = html`<form class="panel" data-form="login"><span class="brand-mark">${icon("wifi")}</span><div><h1>${St.ui?.router_name || "R4AC Router"}</h1><p class="muted">Sign in with your router password.</p></div>${field("Password", "password", "", { type: "password", autocomplete: "current-password" })}<div id="loginErr" class="note bad" role="alert" ${msg ? "" : "hidden"}>${msg}</div><button class="btn primary">Sign in</button><p class="small muted">Forgotten it? With the router on, hold the reset button for about 10 seconds. This erases every setting.</p><p class="small muted">By <a href="https://github.com/MeTariqul" target="_blank" rel="noopener">MeTariqul</a></p></form>`;
  l.querySelector("input").focus();
}
Forms.login = async v => { try { await Api.login(v.password); } catch (e) { const x = $("loginErr"); x.hidden = false; x.textContent = e.throttled ? e.message : e.code === 6 ? "That password is not right." : "Could not reach the router: " + e.message; return; } enter(); };
Acts.logout = async () => { await Api.logout(); showLogin(); };
async function enter() {
  $("login").hidden = true; $("app").hidden = false; drawBanner(); await loadLook(); show();
  Data.getBoard().then(b => { $("sideFoot").innerHTML = html`${b.model}<br>OpenWrt ${b.release?.version || ""}<br>By <a href="https://github.com/MeTariqul" target="_blank" rel="noopener">MeTariqul</a>`; }).catch(() => {});
  if (Api.noPassword && !localStorage.getItem("r4ac_setup")) Acts.setup();
}

/* ---------- First-run setup ---------- */
Acts.setup = async () => {
  const w = await Api.configOr("wireless"), i = w.find(s => s.type === "wifi-iface" && s.device && s.mode !== "sta"), tz = St.tz = ZONES, wan = (await Api.configOr("network")).find(s => s.id === "wan"), mine = Intl.DateTimeFormat().resolvedOptions().timeZone, zones = Object.keys(tz).sort(); St.wireless = w;
  dialog("Set up your router", html`<p class="muted">Three things make a new router safe and ready. You can change them later.</p><form data-form="setup"><div class="form-grid">${field("New router password", "admin", "", { type: "password", required: true, minlength: 8, full: true, autocomplete: "new-password", hint: "For this page. At least 8 characters." })}
    ${wan ? html`${field("Internet connection", "wanProto", "keep", { full: true, options: [["keep", `Keep current (${({ dhcp: "Automatic", pppoe: "PPPoE", static: "Fixed address" })[wan.proto] || wan.proto})`], ["dhcp", "Automatic (DHCP)"], ["pppoe", "PPPoE, username and password"], ["static", "Fixed address"]] })}${field("Provider username", "username", wan.username || "", { required: true, autocomplete: "off", show: "wanProto=pppoe" })}${field("Provider password", "password", "", { type: "password", required: true, autocomplete: "off", show: "wanProto=pppoe" })}${field("IP address", "ipaddr", "", { required: true, show: "wanProto=static" })}${field("Netmask", "netmask", "255.255.255.0", { required: true, show: "wanProto=static" })}${field("Gateway", "gateway", "", { required: true, show: "wanProto=static" })}${field("DNS server", "wanDns", "1.1.1.1", { required: true, show: "wanProto=static" })}` : ""}
    ${i ? html`${field("Wi-Fi name", "ssid", i.ssid === "OpenWrt" ? "" : i.ssid || "", { required: true, maxlength: 32 })}${field("Wi-Fi password", "key", "", { type: "password", required: true, minlength: 10, maxlength: 63, autocomplete: "off", hint: "At least 10 characters" })}${field("Country", "country", w.find(s => s.type === "wifi-device")?.country || "", { required: true, pattern: "[A-Za-z]{2}", maxlength: 2, placeholder: "BD", hint: "Two letters" })}` : ""}${zones.length ? field("Time zone", "zone", tz[mine] ? mine : "UTC", { options: zones }) : ""}</div><div class="actions"><button class="btn primary">Finish setup</button><button type="button" class="btn" data-act="skipSetup">Later</button></div></form>`);
};
Acts.skipSetup = () => { localStorage.setItem("r4ac_setup", "skipped"); closeDialog(); };
Forms.setup = async v => {
  if (v.key && v.key === v.admin) return bad("Use a different password for Wi-Fi and for the router."); const ops = [];
  if (v.ssid) { for (const s of St.wireless) if (s.type === "wifi-device") ops.push({ op: "set", config: "wireless", section: s.id, values: { disabled: "0", country: v.country.toUpperCase() } }); else if (s.type === "wifi-iface" && (s.mode || "ap") === "ap" && !s.id.startsWith("r4ac_guest_") && !s.id.startsWith("r4hs_")) ops.push({ op: "set", config: "wireless", section: s.id, values: { disabled: "0", ssid: v.ssid, encryption: "sae-mixed", key: v.key } }); }
  const sys = (await Api.config("system")).find(s => s.type === "system"); if (v.zone && sys) ops.push({ op: "set", config: "system", section: sys.id, values: { zonename: v.zone, timezone: St.tz[v.zone]?.tzstring || "UTC0" } });
  if (v.wanProto === "static" && !([v.ipaddr, v.netmask, v.gateway, v.wanDns].every(isIp) && sameNet(v.ipaddr, v.gateway, v.netmask))) return bad("Check the fixed address. The gateway must be in the same network.");
  if (v.wanProto && v.wanProto !== "keep") {
    const own = { dhcp: [], pppoe: ["username", "password"], static: ["ipaddr", "netmask", "gateway"] }, values = { proto: v.wanProto };
    for (const k of Object.values(own).flat()) values[k] = own[v.wanProto].includes(k) ? v[k] : "";
    if (v.wanProto === "static") Object.assign(values, { dns: [v.wanDns], peerdns: "0" });
    ops.push({ op: "set", config: "network", section: "wan", values });
  }
  await setPassword(v.admin); localStorage.setItem("r4ac_setup", "done");
  if (!await saveOps(ops, "Your router is ready", { timeout: 90, waiting: "If you use Wi-Fi, join the new network now." })) return reload();
  reload();
  busyDialog("Testing the internet", "This takes a few seconds…");
  const p = pingStats((await Api.exec("/bin/ping", ["-c", "4", "-W", "2", "1.1.1.1"]).catch(() => ({}))).stdout || "");
  dialog("Setup finished", html`${kv([["Internet", p.loss < 100 ? badge("good", "Working") : badge("bad", "Not reachable yet")], ["Wi-Fi name", v.ssid || "Unchanged"]])}${p.loss === 100 ? html`<p class="note">Open Diagnostics to find where the connection stops.</p>` : ""}${v.ssid ? html`<p class="muted">Point a phone camera at the code to join your Wi-Fi.</p>${raw(qrSvg(wifiQrText(v.ssid, v.key, "sae-mixed")))}` : ""}`);
};

/* ---------- Search ---------- */
Acts.palette = () => {
  const items = [...PAGES.map(([id, t, ic]) => ({ t, ic, sub: "Page", run: () => go(id) })), ...SEARCH.map(([t, id]) => ({ t, ic: PAGES.find(p => p[0] === id)[2], sub: PAGES.find(p => p[0] === id)[1], run: () => go(id) })), ...St.devices.map(d => ({ t: d.label, x: d.ip + d.mac, ic: d.icon, sub: d.ip, run: () => Acts.device(d.mac) }))]; let sel = 0, hits = [];
  const d = dialog("", html`<input type="search" placeholder="Search settings and devices" aria-label="Search settings and devices"><div class="pal-list" role="listbox"></div>`, { cls: "palette" }), inp = d.querySelector("input"), box = d.querySelector(".pal-list");
  const pick = i => { const h = hits[i]; if (h) { closeDialog(); h.run(); } };
  const draw = () => { const q = inp.value.toLowerCase(); hits = items.filter(i => (i.t + (i.x || "")).toLowerCase().includes(q)).slice(0, 12); sel = Math.max(0, Math.min(sel, hits.length - 1)); box.innerHTML = hits.length ? html`${hits.map((h, i) => html`<button type="button" role="option" aria-selected="${i === sel}" data-i="${i}">${icon(h.ic)}${h.t}<small>${h.sub}</small></button>`)}` : html`<p class="empty">Nothing found</p>`; };
  inp.oninput = () => { sel = 0; draw(); }; inp.onkeydown = e => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); sel += e.key === "ArrowDown" ? 1 : -1; draw(); } else if (e.key === "Enter") { e.preventDefault(); pick(sel); } }; box.onclick = e => { const b = e.target.closest("button"); if (b) pick(+b.dataset.i); }; draw(); inp.focus();
};
const applyMode = () => { const adv = localStorage.getItem("r4ac_advanced") === "1", b = $("modeBtn"); document.body.classList.toggle("advanced", adv); b.textContent = adv ? "Advanced" : "Basic"; b.setAttribute("aria-pressed", adv); };
Acts.mode = () => { localStorage.setItem("r4ac_advanced", localStorage.getItem("r4ac_advanced") === "1" ? "0" : "1"); applyMode(); };
Acts.menu = () => document.body.classList.toggle("menu-open");
Acts.close = () => closeDialog(false);
Acts.reveal = (_, b) => { const i = b.previousElementSibling; i.type = i.type === "password" ? "text" : "password"; };
Forms.confirm = () => closeDialog(true);

/* ---------- Events ---------- */
const guard = async p => { try { await p; } catch (e) { if (Api.sid) toast(e.message, "bad"); } };
document.addEventListener("click", e => {
  const g = e.target.closest("[data-go]"); if (g) return go(g.dataset.go);
  const a = e.target.closest("[data-act]"); if (a && Acts[a.dataset.act]) guard(Acts[a.dataset.act](a.dataset.arg, a));
});
document.addEventListener("submit", async e => {
  const f = e.target; if (!Forms[f.dataset.form]) return; e.preventDefault(); if (f.dataset.busy) return;
  const v = {}; for (const el of f.elements) { if (!el.name || el.disabled) continue; if (el.name.endsWith("[]")) { const k = el.name.slice(0, -2); v[k] ||= []; if (el.checked) v[k].push(el.value); } else if (el.type === "checkbox") v[el.name] = el.checked; else if (el.type === "radio") { if (el.checked) v[el.name] = el.value; } else if (el.type === "file") v[el.name] = el.files[0]; else v[el.name] = el.type === "password" || el.type === "textarea" ? el.value : el.value.trim(); }
  const b = f.querySelector("button:not([type=button])"); f.dataset.busy = "1"; if (b) b.disabled = true; await guard(Forms[f.dataset.form](v, f.dataset.arg)); delete f.dataset.busy; if (b) b.disabled = false;
});
document.addEventListener("change", e => { const f = e.target.closest("form"); if (f) syncShow(f); });
document.addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && Api.sid) { e.preventDefault(); if (!$("dialog").open) Acts.palette(); } if (e.key === "Escape") document.body.classList.remove("menu-open"); });
window.addEventListener("hashchange", () => Api.sid && show(true));
window.addEventListener("resize", () => { if ($("traffic")) drawTraffic(); });

(async function init() {
  try { St.ui = JSON.parse(localStorage.getItem("r4ac_ui")) || {}; } catch { St.ui = {}; } applyLook(); applyMode(); matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyLook);
  $("brandMark").innerHTML = icon("wifi"); $("menuBtn").innerHTML = icon("menu"); $("themeBtn").innerHTML = icon("moon"); $("logoutBtn").innerHTML = icon("out"); $("searchBtn").innerHTML = html`${icon("search")}<span>Search</span><kbd>Ctrl K</kbd>`; $("searchBtn").setAttribute("aria-label", "Search settings and devices");
  $("nav").innerHTML = html`${NAV.map(([g, items]) => html`${g ? html`<div class="nav-group">${g}</div>` : ""}${items.map(([id, t, ic]) => html`<button class="nav-item" data-go="${id}">${icon(ic)}${t}</button>`)}`)}`;
  $("dialog").addEventListener("cancel", e => { e.preventDefault(); if (!$("dialog").dataset.locked) closeDialog(false); }); $("dialog").addEventListener("click", e => { if (e.target === $("dialog") && !$("dialog").dataset.locked) closeDialog(false); });
  Api.onExpired = () => showLogin("You were signed out. Sign in again to continue.");
  if (new URLSearchParams(location.search).has("mock")) { await new Promise(r => { const s = document.createElement("script"); s.src = "js/mock.js"; s.onload = s.onerror = r; document.head.append(s); }); if (Api.mock) { await Api.login("demo"); return enter(); } }
  if (Api.sid && await Api.raw(Api.sid, "session", "access", { scope: "ubus", object: "session", function: "access" }).then(r => r.access !== false, () => false)) return enter();
  Api.clear(); try { await Api.login("", { probe: true }); enter(); } catch { showLogin(); }     // a new router has no password yet
})();
