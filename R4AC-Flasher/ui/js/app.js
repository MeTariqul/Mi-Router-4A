/* R4AC Flasher interface. All work is done by the Python API (window.pywebview.api). */
"use strict";
let api, S = {}, page = "home", connectHost = "";
const Pages = {}, Forms = {}, Acts = {};
const PAGES = [["home", "Home", "home"], ["install", "Install and upgrade", "down"], ["router", "Router status", "pulse"], ["backups", "Backups", "shield"], ["tools", "Tools", "wrench"], ["recovery", "Recovery", "refresh"], ["logs", "Activity log", "devices"], ["settings", "Settings", "gear"]];

/* ---------- shared ---------- */
async function refresh() {
  S = await api.get_state();
  document.documentElement.dataset.theme = S.theme;
  $("connBadge").innerHTML = S.connected ? badge("good", S.host) : badge("", "Not connected");
  $("banner").innerHTML = S.demo ? html`<div class="banner info">${icon("info")}Demo mode. Everything is simulated and no router is touched.<button class="btn sm" data-act="demoOff">Use a real router</button></div>` : "";
  $("sideFoot").innerHTML = html`Version ${S.version}<br>For Mi Router 4A 100M only`;
  drawProgress();
}
function drawProgress() {
  const p = $("progress"); p.hidden = !S.busy;
  if (S.busy) { const pct = S.progress?.percent; p.innerHTML = html`<div class="meter-top"><span><b>${S.busy}</b>${S.progress && S.progress.label !== S.busy ? " · " + S.progress.label : ""}</span><span class="num">${pct == null ? "" : pct + "%"}</span></div><div class="track"><i class="${pct == null ? "wait" : ""}" style="width:${pct ?? 30}%"></i></div>`; }
}
/* Runs a long API call, showing its progress and stopping double clicks. */
async function work(promise) {
  let live = true;
  const watch = async () => { while (live) { await new Promise(r => setTimeout(r, 350)); if (!live) break; S = await api.get_state(); drawProgress(); } };
  document.querySelectorAll("#content button").forEach(b => { b.disabled = true; });
  watch();
  let r;
  try { r = await promise; } catch (e) { r = { ok: false, error: String(e) }; }
  live = false; await refresh(); await show();
  if (!r.ok) toast(r.error, "bad");
  return r;
}
let seq = 0;
async function show(focus) {
  const mine = ++seq, [, title] = PAGES.find(p => p[0] === page);
  $("pageTitle").textContent = title; document.body.classList.remove("menu-open");
  document.querySelectorAll(".nav-item").forEach(b => b.dataset.go === page ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
  const out = await Pages[page](); if (mine !== seq) return;
  $("content").innerHTML = flat(out); syncShow($("content")); if (focus) { window.scrollTo(0, 0); $("pageTitle").focus(); }
}
const go = id => { page = id; show(true); };
const needConnection = what => panel(what, "", html`${empty("lan", "No router connected", "Connect to a router first.")}<div class="actions" style="justify-content:center"><button class="btn primary" data-go="install">Connect a router</button></div>`);

/* ---------- the four things that must be true before flashing ---------- */
const checks = () => [["Router connected and supported", S.connected && S.identity?.supported], ["Exact model confirmed", S.variant_confirmed], ["Firmware downloaded and verified", S.checksum_ok], ["Backup copied and verified", S.backup_verified]];
const currentStep = () => { const c = checks().findIndex(x => !x[1]); return c < 0 ? 4 : c; };

Pages.home = () => {
  const c = checks(), n = currentStep(), next = ["Connect your router", "Confirm your exact model", "Download the firmware", "Back up the router", "Ready to install"][n], mode = S.firmware_type === "openwrt" ? "upgrade" : "install";
  return html`
  <section class="panel status">
    <div class="state"><span class="state-dot">${icon(S.flashed ? "check" : "down")}</span><div><div class="value">${S.flashed ? "Router is restarting" : next}</div><div class="label">${S.flashed ? "Wait 3 minutes. Do not unplug it." : `${c.filter(x => x[1]).length} of 4 safety checks passed`}</div></div></div>
    <div><div class="label">Router</div><div class="value" style="font-size:16px">${S.connected ? S.identity.model : "Not connected"}</div></div>
    <div><div class="label">Runs now</div><div class="value">${S.connected ? ({ openwrt: "OpenWrt", stock: "Xiaomi stock" })[S.firmware_type] || "Unknown" : "–"}</div><div class="label">${S.connected ? S.identity.version : ""}</div></div>
    <div><div class="label">Firmware ready</div><div class="value">${S.checksum_ok ? S.release : "–"}</div><div class="label">${S.checksum_ok ? "Checksum matches" : "Not downloaded"}</div></div>
  </section>
  <div class="cols">
    ${panel("Safety checks", "All four must pass. There is no way to skip them.", html`<div class="list">${c.map(([t, ok]) => html`<div class="list-row"><span class="sev ${ok ? "good" : ""}">${icon(ok ? "check" : "info")}</span><div class="grow"><h3>${t}</h3></div>${ok ? badge("good", "Passed") : badge("", "Waiting")}</div>`)}</div><div class="actions" style="margin-top:18px"><button class="btn primary" data-go="install">${n === 0 ? "Start" : "Continue"} ${mode}</button></div>`, { cls: "c7" })}
    ${panel("Before you begin", "", html`<div class="list">${[["Use a cable", "Connect this PC to a LAN port on the router. Never flash over Wi-Fi."], ["Keep the power on", "Losing power while flashing can permanently damage the router."], ["Check the label", "Only the 4A 100M Edition is supported. The Gigabit edition looks similar and is refused."], ["Set the PC address", "Stock router: 192.168.31.100. OpenWrt router: 192.168.1.10."]].map(([t, d]) => html`<div class="list-row"><div class="grow"><h3>${t}</h3><p>${d}</p></div></div>`)}</div>`, { cls: "c5" })}
  </div>`;
};

Pages.install = () => {
  const n = currentStep(), upg = S.firmware_type === "openwrt", word = upg ? "UPGRADE" : "FLASH";
  const step = (i, title, body) => { const done = i < 4 && checks()[i][1], now = i === n; return html`<div class="step ${done ? "done" : now ? "now" : i > n ? "locked" : ""}"><span class="step-num">${done ? icon("check") : i + 1}</span><div><h3>${title}</h3>${i <= n || done ? html`<div class="step-body">${body()}</div>` : ""}</div></div>`; };
  return html`${S.flashed ? html`<div class="note warn"><b>The router is restarting.</b> Wait about 3 minutes and do not unplug it. Then set the PC to get its address automatically and open http://192.168.1.1. After a first install Wi-Fi is off and there is no password, so set one at once.</div>` : ""}
  <section class="panel">
    ${step(0, "Connect to the router", () => S.connected ? html`${kv([["Model", S.identity.model], ["Processor", S.identity.soc], ["Firmware", `${S.firmware_type} ${S.identity.version}`], ["Address", S.host]])}${S.identity.supported ? "" : html`<p class="note bad"><b>Not supported.</b> ${S.identity.reason}</p>`}<div class="actions"><button class="btn sm" data-act="disconnect">Disconnect</button></div>`
      : html`<div class="actions"><button class="btn" data-act="scan">${icon("search")}Find my router</button></div><div id="scanOut"></div>
      <form data-form="connect"><div class="form-grid">${field("Router address", "host", connectHost || "192.168.31.1", { required: true, hint: "Stock: 192.168.31.1. OpenWrt: 192.168.1.1." })}${field("Root password", "password", "", { type: "password", hint: "Leave empty on a new OpenWrt router" })}</div><div class="actions"><button class="btn primary">Connect</button></div></form>
      <details><summary>How do I get root access on a stock router?</summary><p class="small muted" style="margin-top:8px">Xiaomi firmware has SSH turned off. The OpenWrt wiki describes OpenWRTInvasion, which works only on some stock versions. Check your version there before trying.</p></details>`)}
    ${step(1, "Confirm the exact model", () => html`<p class="muted small">Check the label under the router and the OpenWrt wiki. The wrong choice can stop the router from starting.</p>
      <form data-form="variant"><div class="form-grid">${field("Model", "variant", S.variant || "", { required: true, full: true, options: [["", "Choose…"], ...Object.entries(S.variants).map(([k, t]) => [k, `${t} (${k})`])], hint: S.identity?.variant ? "The router reports this model itself." : "Stock firmware does not reliably report this." })}</div><div class="actions"><button class="btn ${S.variant_confirmed ? "" : "primary"}">${S.variant_confirmed ? "Change" : "This is my router"}</button></div></form>`)}
    ${step(2, "Download the firmware", () => html`${S.checksum_ok ? kv([["OpenWrt version", S.release], ["File", S.last_firmware], ["SHA-256", html`<span class="mono">${S.sha256}</span>`]]) : html`<p class="muted small">Gets the latest stable OpenWrt from downloads.openwrt.org and compares its checksum. Needs internet, so if this PC has only the router cable, connect to Wi-Fi too.</p>`}<p class="note">This is standard OpenWrt. It does not include the R4AC web interface; add that afterwards with deploy.py, or build your own image with build.sh.</p><div class="actions"><button class="btn ${S.checksum_ok ? "" : "primary"}" data-act="download">${S.checksum_ok ? "Download again" : "Download and verify"}</button></div>`)}
    ${step(3, "Back up the router", () => html`<p class="muted small">Copies every part of the flash memory, including the Wi-Fi calibration data that cannot be recreated, and checks each copy against the router.</p>${S.backup_verified ? html`<p class="mono">${S.backup_dir}</p>` : ""}<div class="actions"><button class="btn ${S.backup_verified ? "" : "primary"}" data-act="backup">${S.backup_verified ? "Back up again" : "Back up now"}</button></div>`)}
    ${step(4, upg ? "Upgrade OpenWrt" : "Install OpenWrt", () => html`<p class="note warn">${upg ? "Installs the downloaded version and keeps your settings. If it is older than the current one, settings may not work." : "Replaces the Xiaomi firmware. All router settings are lost."} Takes about 3 minutes. Do not unplug the router or close this window.</p>
      <form data-form="flash"><div class="form-grid">${field(`Type ${word} to confirm`, "word", "", { required: true, pattern: word, title: `Type ${word}`, full: true, autocomplete: "off" })}</div><div class="actions"><button class="btn primary danger">${upg ? "Upgrade now" : "Install now"}</button></div></form>`)}
  </section>`;
};
Acts.scan = async () => {
  const out = $("scanOut"); out.innerHTML = html`<div class="loading" style="padding:4px;justify-content:flex-start"><span class="spin"></span>Looking for the router…</div>`;
  const r = await api.scan(), found = Object.entries(r.probes).filter(([, p]) => p.ping || p.ssh_22);
  out.innerHTML = html`${found.length ? html`<div class="list">${found.map(([ip, p]) => html`<div class="list-row"><div class="grow"><h3>${ip}</h3><p>${p.label === "stock" ? "Xiaomi stock address" : "OpenWrt address"}. ${p.ssh_22 ? "Ready for SSH." : "SSH is off."}</p></div>${p.ssh_22 ? badge("good", "Found") : badge("warn", "No SSH")}<button class="btn sm" data-act="useHost" data-arg="${ip}">Use</button></div>`)}</div>` : html`<p class="note warn">No router answered. Check the cable and the PC’s IP address.</p>`}<p class="small muted">This PC: ${r.adapters.map(a => a.ip).join(", ") || "no network address found"}</p>`;
};
Acts.useHost = ip => { connectHost = ip; document.querySelector('[data-form="connect"] [name=host]').value = ip; };
Forms.connect = v => { connectHost = v.host; return work(api.connect(v.host, v.password)); };
Forms.variant = v => work(api.confirm_variant(v.variant));
Acts.download = () => work(api.download_firmware());
Acts.backup = async () => { const r = await work(api.backup_partitions()); if (r.ok) toast(`Backup verified: ${r.partitions.length} partitions`); };
Acts.disconnect = () => work(api.disconnect());
Forms.flash = v => work(S.firmware_type === "openwrt" ? api.upgrade(v.word) : api.first_install(v.word));

/* ---------- Router status ---------- */
Pages.router = async () => {
  if (!S.connected) return needConnection("Router status");
  const r = await api.get_dashboard(); if (!r.ok) return panel("Router status", "", html`<p class="note bad">${r.error}</p>`);
  const s = r.stats, ram = s.ram?.total ? s.ram : null, disk = s.storage?.total ? s.storage : null, load = Array.isArray(s.load) ? +s.load[0] : null;
  return html`<div class="cols">${panel("Health", "", html`${load != null ? meter("Processor", load * 100 / (+s.cpu_cores || 1), load.toFixed(2) + " load") : ""}${ram ? meter("Memory", ram.used / ram.total * 100, `${fmtBytes(ram.used * 1024)} of ${fmtBytes(ram.total * 1024)}`) : ""}${disk ? meter("Storage", parseFloat(disk.use), `${fmtBytes(disk.used * 1024)} of ${fmtBytes(disk.total * 1024)}`) : ""}`, { cls: "c6", tools: html`<button class="btn sm" data-act="retry">${icon("refresh")}Refresh</button>` })}
  ${panel("System", "", kv([["Model", S.identity.model], ["Processor", S.identity.soc], ["Firmware", `${S.firmware_type} ${S.identity.version}`], ["Uptime", s.uptime]]), { cls: "c6" })}
  ${panel("Devices with an address", "From the router’s DHCP list", r.leases.length ? html`<div class="table-wrap"><table><thead><tr><th>Name</th><th>IP address</th><th>MAC</th></tr></thead><tbody>${r.leases.map(l => html`<tr><td>${l.hostname === "*" ? "Unnamed" : l.hostname}</td><td class="num">${l.ip}</td><td class="mono">${l.mac}</td></tr>`)}</tbody></table></div>` : empty("devices", "No devices listed", ""), { cls: "c12", flush: r.leases.length > 0 })}</div>`;
};
Acts.retry = () => show();

/* ---------- Backups ---------- */
Pages.backups = async () => {
  const list = await api.list_backups();
  return html`${panel("Backups on this PC", "Keep a copy somewhere safe. The Wi-Fi calibration data in them exists nowhere else.", list.length ? html`<div class="table-wrap"><table><thead><tr><th>Taken</th><th>Files</th><th>Size</th><th></th></tr></thead><tbody>${list.map(b => html`<tr><td>${b.name.replace(/^(demo_)?(\d{4})(\d\d)(\d\d)_(\d\d)(\d\d)\d\d$/, "$2-$3-$4 $5:$6")} ${b.name.startsWith("demo_") ? badge("", "Demo") : ""}</td><td class="num">${b.files}</td><td class="num">${fmtBytes(b.size)}</td><td class="right"><div class="actions" style="justify-content:flex-end">${b.checksums ? html`<button class="btn sm" data-act="verify" data-arg="${b.name}">Check files</button>` : ""}<button class="btn sm" data-act="folder" data-arg="${b.name}">Open folder</button></div></td></tr>`)}</tbody></table></div>` : empty("shield", "No backups yet", "Your first backup is made during installation."), { flush: list.length > 0 })}
  ${S.connected && S.firmware_type === "openwrt" ? panel("Settings only", "Saves the OpenWrt configuration, so you can restore it from the router’s web page.", html`<button class="btn" data-act="settingsBackup">Back up settings</button>`) : ""}`;
};
Acts.verify = async name => { const r = await api.verify_backup(name); dialog(r.ok ? "All files are intact" : "This backup is damaged", html`<pre>${(r.messages || [r.error]).join("\n")}</pre>`); };
Acts.folder = async name => { const r = await api.open_folder(name); if (!r.ok) toast(r.error, "bad"); };
Acts.settingsBackup = async () => { const r = await work(api.backup_settings()); if (r.ok) toast("Saved to " + r.result.path); };

/* ---------- Tools ---------- */
Pages.tools = () => !S.connected ? needConnection("Tools") : html`${panel("Network tests", "Run from the router.", html`<form data-form="tool"><div class="form-grid">${field("Address", "host", "openwrt.org", { required: true })}${field("Test", "tool", "ping", { options: [["ping", "Ping"], ["trace", "Traceroute"], ["dns", "DNS lookup"]] })}</div><div class="actions"><button class="btn primary">Run test</button></div></form><pre id="toolOut" hidden style="margin-top:14px"></pre>`)}
  ${panel("SSH command", "For experts. Commands run as root with no safety checks, so a mistake here can break the router.", S.expert_shell ? html`<form data-form="term">${field("Command", "cmd", "", { required: true, placeholder: "cat /proc/mtd", autocomplete: "off" })}<div class="actions"><button class="btn">Run command</button><button type="button" class="btn sm" data-act="expertOff">Turn off</button></div></form><pre id="termOut" hidden style="margin-top:14px"></pre>` : html`<p class="muted">The box is off. Anything typed here runs as root on the router, so it only opens when you ask for it.</p><div class="actions"><button class="btn" data-act="expertOn">Turn on the SSH command box</button></div>`)}`;
const output = (id, text) => { const o = $(id); o.hidden = false; o.textContent = text; };
Forms.tool = async v => { output("toolOut", "Running…"); const r = await api.run_tool(v.tool, v.host); output("toolOut", r.ok ? r.output : r.error); };
Forms.term = async v => { output("termOut", "Running…"); const r = await api.ssh_exec(v.cmd); output("termOut", r.ok ? `${r.stdout}${r.stderr}\n[exit code ${r.rc}]` : r.error); };
Acts.expertOn = async () => { const r = await api.set_expert_shell(true); if (!r.ok) return toast(r.error, "bad"); await refresh(); await show(); };
Acts.expertOff = async () => { await api.set_expert_shell(false); await refresh(); await show(); };

/* ---------- Recovery, logs, settings ---------- */
Pages.recovery = () => {
  const guide = (title, sub, steps) => panel(title, sub, html`<ol style="margin:0;padding-left:20px;display:grid;gap:8px">${steps.map(s => html`<li>${s}</li>`)}</ol>`, { cls: "c6" });
  return html`<div class="cols">${guide("OpenWrt failsafe mode", "OpenWrt still starts, but you are locked out.", ["Unplug the router.", "Plug it in and press reset repeatedly, or hold it, until the light blinks fast.", "Set this PC to 192.168.1.10, netmask 255.255.255.0.", "Connect with SSH to 192.168.1.1.", "Run: mount_root, then firstboot, then reboot."])}
  ${guide("Xiaomi repair tool", "The router does not start at all.", ["Download the stock firmware for your exact model from Xiaomi.", "Set this PC to 192.168.31.100, netmask 255.255.255.0.", "Open the MiWiFi Repair Tool and choose the file.", "Unplug the router, hold reset, plug it in, and release when the light blinks orange.", "Wait for the tool to finish and the router to restart."])}
  ${panel("Light signals", "Check the OpenWrt wiki, as these differ between versions.", kv([["Orange, blinking", "Recovery mode"], ["Blue, steady", "Running normally"], ["Fast blinking", "Starting, or failsafe mode"]]), { cls: "c12" })}</div>`;
};
Pages.logs = async () => { const l = await api.get_logs(); return panel("This session", "Passwords are never logged.", l.length ? html`<pre>${l.map(x => `${x.ts}  ${x.msg}`).join("\n")}</pre>` : empty("devices", "Nothing yet", "Actions appear here."), { tools: html`<button class="btn sm" data-act="retry">Refresh</button><button class="btn sm" data-act="clearLogs">Clear</button>` }); };
Acts.clearLogs = async () => { await api.clear_logs(); show(); };
Pages.settings = () => html`<div class="cols">${panel("Settings", "", form("settings", html`${field("Theme", "theme", S.theme, { options: [["light", "Light"], ["dark", "Dark"]], full: true })}${toggle("Demo mode", "demo", S.demo, "Try every step with a simulated router")}`, "Save"), { cls: "c6" })}
  ${panel("About", "", html`<p class="muted">Installs and upgrades OpenWrt on the Xiaomi Mi Router 4A 100M Edition. It never writes to the bootloader or calibration partitions while installing, and it has no force option.</p><p class="muted" style="margin-top:12px">Not affiliated with Xiaomi or the OpenWrt project. Flashing can void your warranty.</p>`, { cls: "c6" })}</div>`;
Forms.settings = async v => { await api.set_theme(v.theme); if (v.demo !== S.demo) { const r = await api.set_demo(v.demo); if (!r.ok) return toast(r.error, "bad"); } await refresh(); await show(); toast("Saved"); };
Acts.demoOff = async () => { const r = await api.set_demo(false); if (!r.ok) return toast(r.error, "bad"); await refresh(); show(); };
Acts.theme = async () => { await api.set_theme(S.theme === "dark" ? "light" : "dark"); await refresh(); };
Acts.menu = () => document.body.classList.toggle("menu-open");
Acts.close = () => closeDialog();
Acts.reveal = (_, b) => { const i = b.previousElementSibling; i.type = i.type === "password" ? "text" : "password"; };

/* ---------- events and start ---------- */
document.addEventListener("click", e => {
  const g = e.target.closest("[data-go]"); if (g) return go(g.dataset.go);
  const a = e.target.closest("[data-act]"); if (a && Acts[a.dataset.act]) Acts[a.dataset.act](a.dataset.arg, a);
});
document.addEventListener("submit", async e => {
  const f = e.target; if (!Forms[f.dataset.form]) return; e.preventDefault();
  const v = {}; for (const el of f.elements) if (el.name) v[el.name] = el.type === "checkbox" ? el.checked : el.type === "password" ? el.value : el.value.trim();
  await Forms[f.dataset.form](v);
});
let started = false;
async function start() {
  if (started || !window.pywebview?.api?.get_state) return; started = true; api = window.pywebview.api;
  $("brandMark").innerHTML = icon("wifi"); $("menuBtn").innerHTML = icon("menu"); $("themeBtn").innerHTML = icon("moon");
  $("nav").innerHTML = html`${PAGES.map(([id, t, ic]) => html`<button class="nav-item" data-go="${id}">${icon(ic)}${t}</button>`)}`;
  await refresh(); show();
}
window.addEventListener("pywebviewready", start);
start();
