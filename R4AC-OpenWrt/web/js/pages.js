/* One function per page returning markup, plus the form handlers (Forms) and button handlers (Acts). */
"use strict";
const Pages = {}, After = {}, Forms = {}, Acts = {}, St = { devices: [], filter: "all", query: "" };
/* The customer Wi-Fi of the HotZone hotspot. It is set up on the Hotspot page, never elsewhere. */
const hsHotspotIface = s => String(s.id).startsWith("r4hs_") || list(s.network).includes("hotspot");

/* Saves uci changes with rollback and clear feedback. */
async function saveOps(ops, done = "Saved", opts = {}) {
  busyDialog("Applying changes", opts.text || "Saving to the router…");
  try {
    await Api.apply(ops, { ...opts, onTick: s => busyText(`${opts.waiting || "Checking the router is still reachable."} Undoes itself in ${s} s if not.`) });
    closeDialog(); toast(done); return true;
  } catch (e) { closeDialog(); toast(e.message, "bad"); return false; }
}
const bad = m => { toast(m, "bad"); return false; };

/* ---------- Overview ---------- */
Pages.overview = async () => {
  const [board, wan, info, radios] = await Promise.all([Data.getBoard(), Data.wan(), Api.call("system", "info"), Data.radios()]);
  const devs = St.devices = await Data.devices(radios, wan.lanDev);
  await Data.sampleTraffic(wan.dev);
  const mem = info.memory || {}, memPct = mem.total ? 100 - (mem.available ?? mem.free) / mem.total * 100 : 0, fl = info.root || {}, flashPct = fl.total ? fl.used / fl.total * 100 : 0;
  const a = St.audit = await runAudit({ memPct, flashPct, wanUp: wan.up }), on = devs.filter(d => d.status === "online"), load = (info.load?.[0] || 0) / 65536;
  St.wanDev = wan.dev;
  const top = devs.filter(d => d.status === "online" && d.down).slice(0, 5), max = top[0]?.down || 1;
  const branch = (ic, label, n) => html`<button class="branch" data-go="devices">${icon(ic)}${label}<b class="num">${n}</b></button>`;
  return html`
  <section class="panel status">
    <div class="state"><span class="state-dot ${wan.up ? "" : "bad"}">${icon(wan.up ? "check" : "alert")}</span><div><div class="value">${wan.up ? "You’re online" : "No internet"}</div><div class="label">${wan.up ? (wan.uptime ? `Connected for ${fmtTime(wan.uptime)}` : "Connected") : html`<a href="#diagnose">Find out why</a>`}</div></div></div>
    <div><div class="label">Devices online</div><div class="value num">${on.length}</div><div class="label">${on.filter(d => d.signal != null).length} on Wi-Fi, ${on.filter(d => d.signal == null).length} wired</div></div>
    <div><div class="label">Public address</div><div class="value num" style="font-size:18px;line-height:1.6">${wan.ip || "None"}</div><div class="label">${({ dhcp: "Automatic", pppoe: "PPPoE", static: "Fixed" })[wan.proto] || wan.proto || ""}</div></div>
    <div><div class="label">Security score</div><div class="value num">${a.score}<span class="muted" style="font-size:14px;font-weight:400"> / 100</span></div><div class="label"><a href="#security">${a.findings.length ? plural(a.findings.length, "thing") + " to fix" : "Nothing to fix"}</a></div></div>
  </section>
  <div class="cols">
    ${panel("Internet traffic", "Live, measured at the router’s internet port", html`<div class="legend" id="legend"></div><div class="chart" id="traffic" style="margin-top:14px;min-height:210px"></div>
      <details style="margin-top:8px"><summary>Show as table</summary><div id="trafficTable"></div></details>`, { cls: "c8" })}
    <div class="c4 cols" style="grid-template-columns:minmax(0,1fr)">
      ${panel("Router health", "", html`<div id="meters">${meters(load, memPct, mem, fl, flashPct)}</div><div style="margin-top:16px">${kv([["Running for", fmtTime(info.uptime || 0)], ["OpenWrt", board.release?.version]])}</div>`, {})}
    </div>
    ${panel("Your network", "", html`<div class="map">
        <div class="map-node"><span class="disc">${icon("globe")}</span>Internet</div><div class="map-link ${wan.up ? "" : "down"}"></div>
        <div class="map-node router"><span class="disc">${icon("wifi")}</span>${board.hostname || "Router"}</div><div class="map-link"></div>
        <div class="map-branches">${radios.map(r => branch("wifi", r.label + (r.up ? "" : " (off)"), on.filter(d => d.link === r.label).length))}${branch("lan", "Wired", on.filter(d => d.link === "Wired").length)}</div></div>`, { cls: "c6" })}
    ${panel("Most data on Wi-Fi", "Downloaded since each device last connected", top.length ? top.map(d => html`<div class="meter"><div class="meter-top"><span>${d.label}</span><span class="muted num">${fmtBytes(d.down)}</span></div><div class="track" style="--fill:var(--series-1)"><i style="width:${Math.max(2, d.down / max * 100)}%"></i></div></div>`) : empty("devices", "No usage to show yet", "Usage appears when Wi-Fi devices connect."), { cls: "c6" })}
    ${a.findings.length ? panel("Worth your attention", "", html`<div class="list">${a.findings.slice(0, 3).map(findingRow)}</div>`, { cls: "c12" }) : ""}
  </div>`;
};
const meters = (load, memPct, mem, fl, flashPct) => html`${meter("Processor", Math.min(100, load * 100), load.toFixed(2) + " load")}${meter("Memory", memPct, `${fmtBytes(mem.total - (mem.available ?? mem.free))} of ${fmtBytes(mem.total)}`)}${meter("Storage", flashPct, `${fmtBytes(fl.used * 1024)} of ${fmtBytes(fl.total * 1024)}`)}`;
const findingRow = f => html`<div class="list-row"><span class="sev ${f.sev}">${icon("alert")}</span><div class="grow"><h3>${f.title}</h3><p>${f.text}</p></div><button class="btn sm" data-go="${f.page}">${f.action}</button></div>`;
function drawTraffic() {
  const el = $("traffic"), t = Data.traffic; if (!el) return;
  const s = [{ name: "Download", color: "var(--series-1)", data: t.rx }, { name: "Upload", color: "var(--series-2)", data: t.tx }];
  $("legend").innerHTML = html`${s.map(x => html`<div><span class="key" style="background:${x.color}"></span>${x.name}<b class="num">${x.data.length ? fmtRate(x.data.at(-1)) : "Measuring…"}</b></div>`)}<div>Since restart<b class="num">${t.last ? fmtBytes(t.last.rx + t.last.tx) : "–"}</b></div>`;
  lineChart(el, s, { fmt: fmtRate, label: "Download and upload speed over the last two minutes" });
  $("trafficTable").innerHTML = html`<table><thead><tr><th>Seconds ago</th><th>Download</th><th>Upload</th></tr></thead><tbody>${t.rx.map((v, i) => [(t.rx.length - 1 - i) * 2, v, t.tx[i]]).reverse().filter((_, i) => i % 5 === 0).map(r => html`<tr><td>${r[0]}</td><td class="num">${fmtRate(r[1])}</td><td class="num">${fmtRate(r[2])}</td></tr>`)}</tbody></table>`;
}
After.overview = () => { drawTraffic(); let n = 0; return poll(async () => {
  await Data.sampleTraffic(St.wanDev); drawTraffic();
  if (++n % 5 === 0 && $("meters")) { const i = await Api.call("system", "info"), m = i.memory, r = i.root; $("meters").innerHTML = meters(i.load[0] / 65536, 100 - (m.available ?? m.free) / m.total * 100, m, r, r.used / r.total * 100); }
}, 2000); };

/* ---------- Devices ---------- */
Pages.devices = async () => {
  const wan = await Data.wan(); St.lanDev = wan.lanDev; St.devices = Data.track(await Data.devices(null, wan.lanDev));
  return html`<section class="panel"><div class="toolbar"><div class="chips" id="devChips"></div><input type="search" id="devSearch" placeholder="Search name, IP or MAC" aria-label="Search devices" value="${St.query}"><button class="btn sm adv" data-act="devCsv">${icon("down")}Export CSV</button></div><div class="table-wrap" id="devTable"></div></section>
  <p class="small muted">“Idle” means the device was seen recently but has not answered just now. Usage counts Wi-Fi traffic since the device last connected.</p>`;
};
const devStatus = d => d.blocked ? badge("bad", "Blocked") : d.status === "online" ? badge("good", "Online") : d.status === "idle" ? badge("", "Idle") : badge("", "Offline");
function drawDevices() {
  if (!$("devTable")) return;
  const F = { all: () => true, online: d => d.status === "online", wifi: d => d.link !== "Wired", wired: d => d.link === "Wired", blocked: d => d.blocked }, q = St.query.toLowerCase();
  $("devChips").innerHTML = html`${[["all", "All"], ["online", "Online"], ["wifi", "Wi-Fi"], ["wired", "Wired"], ["blocked", "Blocked"]].map(([k, l]) => html`<button class="chip" data-act="devFilter" data-arg="${k}" aria-pressed="${St.filter === k}">${l} ${St.devices.filter(F[k]).length}</button>`)}`;
  const rows = St.devices.filter(F[St.filter]).filter(d => !q || [d.label, d.ip, d.mac].some(x => x.toLowerCase().includes(q)));
  $("devTable").innerHTML = rows.length ? html`<table><thead><tr><th>Device</th><th>Status</th><th>IP address</th><th>Connection</th><th class="hide-sm">Signal</th><th class="right hide-sm">Downloaded</th><th class="right hide-sm">Uploaded</th></tr></thead><tbody>${rows.map(d => html`<tr class="click" data-act="device" data-arg="${d.mac}"><td><div class="dev">${icon(d.icon)}<div><button data-act="device" data-arg="${d.mac}">${d.label}</button> ${d.isNew ? badge("warn", "New") : ""} ${/^.[26AE]/i.test(d.mac) ? badge("", "Private address") : ""}${d.scheduled ? html`<div class="small muted">Has a schedule</div>` : ""}</div></div></td><td>${devStatus(d)}</td><td class="num">${d.ip || "–"}${d.reserved ? html`<div class="small muted">Reserved</div>` : ""}</td><td>${d.link}${d.guest ? " guest" : ""}</td><td class="hide-sm">${d.signal != null ? signalBars(d.signal) : "–"}</td><td class="right num hide-sm">${fmtBytes(d.down)}</td><td class="right num hide-sm">${fmtBytes(d.up)}</td></tr>`)}</tbody></table>`
    : empty("devices", "No devices match", q ? "Try a different search." : "Devices appear here when they connect.");
}
After.devices = () => { drawDevices(); $("devSearch").oninput = e => { St.query = e.target.value; drawDevices(); }; return poll(async () => { if ($("dialog").open) return; St.devices = Data.track(await Data.devices(null, St.lanDev)); drawDevices(); }, 8000); };
Acts.devFilter = k => { St.filter = k; drawDevices(); };
Acts.device = async mac => {
  const d = St.devices.find(d => d.mac === mac); if (!d) return;
  const wake = d.link === "Wired" && d.status !== "online" && await hasFile("/usr/bin/etherwake");
  dialog(d.label, html`${kv([["Status", devStatus(d)], ["Address", d.ip], ["MAC", html`<span class="mono">${d.mac}</span>`], ["Connection", d.link], ...(d.firstSeen ? [["First seen by this browser", new Date(d.firstSeen).toLocaleString()]] : []), ...(d.signal != null ? [["Signal", html`${signalBars(d.signal)} <span class="muted">(${d.signal} dBm)</span>`], ["Link speed", d.rateDown ? `${Math.round(d.rateDown / 1000)} Mbit/s down, ${Math.round((d.rateUp || 0) / 1000)} up` : ""], ["Connected for", fmtTime(d.seconds || 0)]] : [])])}
    <form data-form="device" data-arg="${mac}"><div class="form-grid">${field("Name", "name", d.name, { required: true, maxlength: 32, pattern: "[A-Za-z0-9]([A-Za-z0-9\\-]*[A-Za-z0-9])?", title: "Letters, numbers and hyphens" })}${field("Reserved IP", "ip", d.reserved || "", { placeholder: d.ip || "192.168.1.50", hint: "Optional. Always gives this address." })}</div>
    <div class="actions"><button class="btn primary">Save</button><button type="button" class="btn ${d.blocked ? "" : "danger"}" data-act="${d.blocked ? "unblock" : "block"}" data-arg="${mac}">${d.blocked ? "Allow internet" : "Block internet"}</button>${wake ? html`<button type="button" class="btn" data-act="wake" data-arg="${mac}">${icon("power")}Wake up</button>` : ""}</div></form>
    ${/^.[26AE]/i.test(d.mac) ? html`<p class="note">This device uses a private MAC address that can change. A block or reserved IP stops working if it does; turn off “Private address” for this network on the device.</p>` : ""}`);
};
Acts.wake = async mac => { const r = await Api.exec("/usr/bin/etherwake", ["-i", St.lanDev || "br-lan", mac]); if (r.code) return bad("Could not send the wake signal."); toast("Wake signal sent. The computer must have Wake-on-LAN turned on."); };
Forms.device = async (v, mac) => {
  const d = St.devices.find(d => d.mac === mac), [lan] = (await Api.config("network")).filter(s => s.id === "lan");
  if (v.ip) {
    if (!isIp(v.ip) || !sameNet(v.ip, list(lan.ipaddr)[0].split("/")[0], lan.netmask || "255.255.255.0")) return bad("Use an address inside your home network.");
    if (v.ip === list(lan.ipaddr)[0].split("/")[0]) return bad("That is the router’s own address.");
    if (St.devices.some(o => o.mac !== mac && o.reserved === v.ip)) return bad("Another device already has that address reserved.");
  }
  if (await saveOps(Ops.reserve(d, v.name, v.ip), "Device saved")) reload();
};
Acts.block = async mac => { const d = St.devices.find(d => d.mac === mac); if (await saveOps(Ops.block(mac, d.label), `${d.label} is blocked. Connections already open may take a few minutes to stop.`)) reload(); };
Acts.unblock = async mac => { const d = St.devices.find(d => d.mac === mac); if (await saveOps(Ops.unblock(d.blocked), `${d.label} can use the internet again`)) reload(); };

/* ---------- Wi-Fi ---------- */
const ENC = [["sae-mixed", "WPA2 and WPA3 (recommended)"], ["sae", "WPA3 only"], ["psk2", "WPA2 only"], ["none", "Open, no password"]];
const withCurrent = (opts, cur) => opts.some(o => (Array.isArray(o) ? o[0] : o) === cur) || !cur ? opts : [...opts, [cur, cur + " (current)"]];
Pages.wifi = async () => {
  const [cfg, radios, cron] = await Promise.all([Api.config("wireless"), Data.radios(), Data.cron().catch(() => ({}))]);
  Object.assign(St, { wireless: cfg, radios });
  const rs = cfg.filter(s => s.type === "wifi-device"), ifs = cfg.filter(s => s.type === "wifi-iface" && !s.id.startsWith("r4ac_guest_") && !hsHotspotIface(s) && (s.mode || "ap") === "ap"), g = cfg.filter(s => s.id.startsWith("r4ac_guest_")), gOn = g.some(s => s.disabled !== "1");
  const powers = Object.fromEntries(await Promise.all(radios.filter(r => r.nets.length).map(async r => [r.id, (await Api.try("iwinfo", "txpowerlist", { device: r.nets[0].ifname })).results || []])));
  if (!rs.length) return empty("wifi", "No Wi-Fi radio found", "This router reports no wireless hardware.");
  return html`<div class="cols">${rs.map(r => {
    const live = radios.find(x => x.id === r.id) || {}, w = ifs.find(s => s.device === r.id), is2 = r.band === "2g", up = live.up, power = powers[r.id] || [];
    const chans = is2 ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13] : [36, 40, 44, 48, 52, 56, 60, 64, 100, 104, 108, 112, 116, 132, 136, 140, 149, 153, 157, 161, 165];
    return !w ? "" : html`<section class="panel c6"><div class="panel-head"><div><h2>${is2 ? "2.4 GHz" : "5 GHz"}</h2><p>${is2 ? "Longer range, slower" : "Faster, shorter range"}</p></div>${up ? badge("good", `On, channel ${live.info?.channel || r.channel}`) : badge("", "Off")}<button class="icon-btn" data-act="qr" data-arg="${w.id}" aria-label="Show QR code for ${w.ssid}">${icon("qr")}</button></div><div class="panel-body">
      ${form("wifi", html`${toggle("Wi-Fi on", "on", r.disabled !== "1" && w.disabled !== "1")}
      ${field("Network name", "ssid", w.ssid, { required: true, maxlength: 32 })}${field("Security", "enc", w.encryption || "none", { options: withCurrent(ENC, w.encryption) })}
      ${field("Password", "key", w.key || "", { type: "password", required: true, minlength: 8, maxlength: 63, full: true, autocomplete: "off", show: "enc=" + withCurrent(ENC, w.encryption).map(o => o[0]).filter(x => x !== "none" && x !== "owe").join("|") })}
      ${field("Channel", "channel", r.channel || "auto", { options: withCurrent([["auto", "Automatic"], ...chans.map(String)], r.channel) })}${field("Channel width", "htmode", r.htmode, { options: withCurrent(is2 ? [["HT20", "20 MHz (most reliable)"], ["HT40", "40 MHz (faster)"]] : [["VHT20", "20 MHz"], ["VHT40", "40 MHz"], ["VHT80", "80 MHz (fastest)"]], r.htmode) })}
      ${field("Country", "country", r.country || "", { required: true, pattern: "[A-Z]{2}", maxlength: 2, placeholder: "BD", hint: "Two letters. Sets the legal channels and power." })}${field("Signal strength", "txpower", r.txpower || "", { options: withCurrent([["", "Maximum allowed"], ...power.map(x => [String(x.dbm), `${x.dbm} dBm (${x.mw} mW)`])], r.txpower), hint: "Lower it in a small home with many neighbours" })}${field("Device limit", "maxassoc", w.maxassoc || "", { type: "number", min: 1, max: 128, placeholder: "No limit" })}
      ${toggle("Keep devices apart", "isolate", w.isolate === "1", "Wi-Fi devices cannot see each other")}${toggle("Hide network name", "hidden", w.hidden === "1", "Devices must type the name. This is not extra security.")}${toggle("Stable links", "stable", w.disassoc_low_ack === "0", "Do not disconnect devices with a weak signal")}`, "Save changes", "", r.id + "|" + w.id)}</div></section>`;
  })}
    ${panel("Guest Wi-Fi", "Visitors get internet only. They cannot reach your devices or this page.", form("guest", html`${toggle("Guest network on", "on", gOn)}${field("Network name", "ssid", g[0]?.ssid || "Guest", { required: true, maxlength: 32, show: "on=true" })}${field("Password", "key", g[0]?.key || "", { type: "password", required: true, minlength: 8, maxlength: 63, autocomplete: "off", show: "on=true" })}`, "Save changes", gOn ? html`<button type="button" class="btn" data-act="qr" data-arg="${g[0].id}">${icon("qr")}Show QR code</button>` : ""), { cls: "c6" })}
    ${panel("Wi-Fi hours", "Turns all Wi-Fi off at night. Wired devices stay connected.", form("wifiHours", html`${toggle("Use a schedule", "on", !!cron.wifiOff)}${field("Turn off at", "off", cron.wifiOff?.time || "23:30", { type: "time", required: true, show: "on=true" })}${field("Turn on at", "onAt", cron.wifiOn?.time || "06:30", { type: "time", required: true, show: "on=true" })}`), { cls: "c6" })}
    ${panel("Channel check", "Scans for nearby networks and suggests the quietest channel. Wi-Fi may pause for a few seconds.", html`<div class="actions">${radios.filter(r => r.nets.length).map(r => html`<button class="btn" data-act="scan" data-arg="${r.id}">${icon("search")}Scan ${r.label}</button>`)}</div><div id="scan" style="margin-top:16px"></div>`, { cls: "c12" })}</div>`;
};
Forms.wifi = async (v, arg) => {
  const [rid, wid] = arg.split("|"), old = St.wireless.find(s => s.id === wid);
  const rep = St.wireless.find(s => s.id === "r4ac_repeater" && s.device === rid && s.disabled !== "1"), dev = St.wireless.find(s => s.id === rid);
  if (rep && (v.channel !== dev.channel || !v.on)) return bad("The repeater uses this band. Keep it on and on the same channel, or turn the repeater off first.");
  if (v.enc === "none" && old.encryption !== "none" && !await confirmDialog("Remove the Wi-Fi password?", "Anyone nearby will be able to join this network and use your connection.", { ok: "Make it open", danger: true })) return;
  const ops = [{ op: "set", config: "wireless", section: rid, values: { disabled: v.on ? "0" : "1", channel: v.channel, htmode: v.htmode, country: v.country.toUpperCase(), txpower: v.txpower } },
    { op: "set", config: "wireless", section: wid, values: { disabled: "0", ssid: v.ssid, encryption: v.enc, ...(v.key ? { key: v.key } : {}), isolate: v.isolate ? "1" : "", hidden: v.hidden ? "1" : "", maxassoc: v.maxassoc, disassoc_low_ack: v.stable ? "0" : "" } }];
  const relog = v.ssid !== old.ssid || (v.key && v.key !== old.key);
  if (await saveOps(ops, "Wi-Fi saved", { timeout: 90, waiting: relog ? "If you are on this Wi-Fi, reconnect with the new name or password now." : "Wi-Fi is restarting." })) reload();
};
Forms.guest = async v => {
  const [network, firewall] = await Promise.all([Api.config("network"), Api.config("firewall")]), lan = network.find(s => s.id === "lan");
  const ops = Ops.guest({ on: v.on, ssid: v.ssid, key: v.key, radios: St.wireless.filter(s => s.type === "wifi-device").map(s => s.id), wireless: St.wireless, network, firewall, lanIp: list(lan?.ipaddr)[0] });
  if (!ops.length) return toast("Guest Wi-Fi is already off");
  if (await saveOps(ops, v.on ? "Guest Wi-Fi is on" : "Guest Wi-Fi is off", { timeout: 90, waiting: "Wi-Fi is restarting." })) reload();
};
Forms.wifiHours = async v => {
  if (v.on && v.off === v.onAt) return bad("Choose two different times.");
  await Data.saveCron({ "wifi-off": v.on && { time: v.off }, "wifi-on": v.on && { time: v.onAt } }); toast("Wi-Fi hours saved");
};
Acts.qr = id => { const w = St.wireless.find(s => s.id === id); dialog("Join " + w.ssid, html`<p class="muted">Point a phone camera at the code to connect. It contains the Wi-Fi password.</p>${raw(qrSvg(wifiQrText(w.ssid, w.key || "", w.encryption || "none")))}`); };
Acts.scan = async (rid, btn) => {
  const r = St.radios.find(r => r.id === rid), dev = r.nets[0].ifname, out = $("scan"); btn.disabled = true;
  out.innerHTML = html`<div class="loading"><span class="spin"></span>Listening for nearby networks…</div>`;
  try {
    const [s, f] = await Promise.all([Api.call("iwinfo", "scan", { device: dev }), Api.try("iwinfo", "freqlist", { device: dev })]);
    const nets = (s.results || []).filter(n => n.channel), chans = (f.results || []).filter(c => !c.restricted && (r.band === "2g" ? c.channel < 15 : c.channel > 14)).map(c => c.channel), cur = r.info.channel;
    const { rows, best } = channelLoad(nets, chans, r.band), c = rows.find(x => x.ch === cur), b = rows.find(x => x.ch === best);
    const move = c && b && b.cost < c.cost * .7;
    out.innerHTML = html`<div class="list-row"><span class="sev ${move ? "warn" : "good"}">${icon(move ? "alert" : "check")}</span><div class="grow"><h3>${move ? `Channel ${best} looks quieter than ${cur}` : `Channel ${cur} is a good choice`}</h3><p>${plural(c?.count || 0, "nearby network")} on or overlapping your channel${move ? `, against ${b.count} on channel ${best}` : ""}.</p></div>${move ? html`<button class="btn primary" data-act="useChannel" data-arg="${rid}|${best}">Use channel ${best}</button>` : ""}</div>
      <h3 style="margin:18px 0 6px">Nearby networks on or overlapping each channel, ${r.label}</h3>${channelChart(rows, cur, move ? best : null)}
      <div class="table-wrap"><table><thead><tr><th>Network</th><th>Channel</th><th>Signal</th></tr></thead><tbody>${nets.sort((a, b) => b.signal - a.signal).map(n => html`<tr><td>${n.ssid || "Hidden network"}</td><td class="num">${n.channel}</td><td class="num">${n.signal} dBm</td></tr>`)}</tbody></table></div>`;
  } catch (e) { out.innerHTML = html`<p class="note bad">The scan failed: ${e.message}. Try again in a moment.</p>`; }
  btn.disabled = false;
};
Acts.useChannel = async arg => { const [r, ch] = arg.split("|"); if (await saveOps([{ op: "set", config: "wireless", section: r, values: { channel: ch } }], "Channel changed to " + ch, { timeout: 90, waiting: "Wi-Fi is restarting." })) reload(); };

/* ---------- Repeater ---------- */
Pages.repeater = async () => {
  const [wireless, network, radios, dump] = await Promise.all([Api.config("wireless"), Api.config("network"), Data.radios(), Api.call("network.interface", "dump")]);
  Object.assign(St, { wireless, network, radios });
  const link = wireless.find(s => s.id === "r4ac_repeater"), wwan = (dump.interface || []).find(i => i.interface === "wwan"), up = !!wwan?.up, paused = link?.r4ac_paused === "1";
  const band = id => radios.find(r => r.id === id)?.label || id, usable = radios.filter(r => r.nets.length);
  const status = link ? panel("Repeating " + link.ssid, "", html`${kv([["Status", paused ? badge("warn", "Paused, will try again") : up ? badge("good", "Connected") : badge("bad", "Not connected")], ["Connected on", band(link.device)], ["Address from the other router", wwan?.["ipv4-address"]?.[0]?.address]])}
      <p class="note" style="margin-top:16px">${usable.length > 1 ? "For full speed, connect your devices to the other band. A band that both receives and sends runs at about half speed." : "Receiving and sending on one band runs at about half speed."}</p>
      <div class="actions" style="margin-top:16px">${link.disabled === "1" ? html`<button class="btn primary" data-act="resumeRepeater">Try again now</button>` : ""}<button class="btn danger" data-act="stopRepeater">Turn repeater off</button></div>`, { cls: "c12" }) : "";
  return html`<div class="cols">${status}
  ${panel(link ? "Repeat a different network" : "Choose the Wi-Fi to repeat", "The router uses that Wi-Fi as its internet and shares it on its own network.", usable.length ? html`<div class="actions">${usable.map(r => html`<button class="btn" data-act="findNets" data-arg="${r.id}">${icon("search")}Search ${r.label}</button>`)}</div><div id="nets" style="margin-top:16px"></div>` : empty("wifi", "Wi-Fi is off", "Turn Wi-Fi on first, then search."), { cls: "c8" })}
  ${panel("Good to know", "", html`<div class="list">${[["Your own network stays", "Devices keep using this router’s Wi-Fi name and password."], ["Place it half-way", "Put the router where the other Wi-Fi is still strong."], ["If it cannot connect", "Nothing is saved. Your old settings come back by themselves."], ["If the other Wi-Fi goes away", "The link is paused so your own Wi-Fi keeps working, then retried."]].map(([t, x]) => html`<div class="list-row"><div class="grow"><h3>${t}</h3><p>${x}</p></div></div>`)}</div>`, { cls: "c4" })}</div>`;
};
Acts.findNets = async (rid, btn) => {
  const r = St.radios.find(r => r.id === rid), out = $("nets"); btn.disabled = true;
  out.innerHTML = html`<div class="loading"><span class="spin"></span>Searching…</div>`;
  try {
    const own = new Set(St.wireless.filter(s => s.type === "wifi-iface" && s.mode !== "sta").map(s => s.ssid));
    const found = ((await Api.call("iwinfo", "scan", { device: r.nets[0].ifname })).results || []).filter(n => n.ssid && !own.has(n.ssid) && (r.band === "2g" ? n.channel < 15 : n.channel > 14)).sort((a, b) => b.signal - a.signal);
    St.found = found.map(n => ({ ...n, radio: rid, enc: joinEncryption(n.encryption) }));
    out.innerHTML = found.length ? html`<div class="list">${St.found.map((n, i) => html`<div class="list-row"><div class="grow"><h3>${n.ssid}</h3><p>${signalBars(n.signal)} · channel ${n.channel} · ${n.enc === "none" ? "open" : n.enc ? "password" : "sign-in type not supported"}</p></div>${n.enc ? html`<button class="btn sm" data-act="joinNet" data-arg="${i}">Connect</button>` : ""}</div>`)}</div>` : empty("wifi", "No other networks found", "Move the router closer and search again.");
  } catch (e) { out.innerHTML = html`<p class="note bad">The search failed: ${e.message}. Try again in a moment.</p>`; }
  btn.disabled = false;
};
Acts.joinNet = i => {
  const n = St.found[+i];
  dialog("Connect to " + n.ssid, form("repeat", n.enc === "none" ? html`<p class="note warn full">This network is open. Others nearby can see what you send to it unless a site uses HTTPS.</p>` : field("Password of " + n.ssid, "key", "", { type: "password", required: true, minlength: 8, maxlength: 63, full: true, autocomplete: "off" }), "Connect", "", i));
};
Forms.repeat = async (v, i) => {
  const n = St.found[+i], firewall = await Api.config("firewall"), lan = St.network.find(s => s.id === "lan"), [lanIp, cidr] = String(list(lan?.ipaddr)[0] || "").split("/");
  const mask = lan?.netmask || (cidr ? [24, 16, 8, 0].map(s => (0xffffffff << (32 - cidr) >>> s) & 255).join(".") : "255.255.255.0");
  const ops = Ops.repeater({ radio: n.radio, ssid: n.ssid, bssid: "", key: v.key || "", encryption: n.enc, channel: n.channel, wireless: St.wireless, network: St.network, firewall });
  const verify = async () => {
    const w = ((await Api.call("network.interface", "dump")).interface || []).find(x => x.interface === "wwan"), a = w?.up && w["ipv4-address"]?.[0];
    if (!a) return false;
    if (lanIp && sameNet(a.address, lanIp, mask)) throw Object.assign(new Error(`Both routers use the same address range (${lanIp}). Change this router’s address on the Home network page, for example to 192.168.8.1, then connect again. Nothing was changed.`), { stop: true });
    return true;
  };
  closeDialog();
  if (await saveOps(ops, "Repeater is on", { timeout: 90, verify, waiting: "Connecting to the other Wi-Fi. If you are on this router’s Wi-Fi, rejoin it if you drop.", failed: `Could not connect to ${n.ssid}. Check the password and signal. Your previous settings were restored.` })) {
    await Data.saveCron({ repeat: true }).catch(() => toast("Auto-pause could not be set up", "bad"));
  }
  reload();
};
Acts.stopRepeater = async () => {
  if (!await confirmDialog("Turn the repeater off?", "The router stops using the other Wi-Fi. Internet then needs a cable in the internet port.", { ok: "Turn off", danger: true })) return;
  if (await saveOps(Ops.stopRepeater(await Api.config("firewall")), "Repeater is off", { timeout: 90, waiting: "Wi-Fi is restarting." })) { await Data.saveCron({ repeat: false }); reload(); }
};
Acts.resumeRepeater = async () => { if (await saveOps([{ op: "set", config: "wireless", section: "r4ac_repeater", values: { disabled: "0", r4ac_paused: "" } }], "Trying again", { timeout: 90, waiting: "Wi-Fi is restarting." })) reload(); };

/* ---------- Family ---------- */
const SITE_PACKS = { "Social media": ["facebook.com", "instagram.com", "tiktok.com", "snapchat.com", "x.com"], Video: ["youtube.com", "googlevideo.com", "netflix.com", "twitch.tv"], Games: ["roblox.com", "steampowered.com", "epicgames.com", "minecraft.net"] };
Pages.family = async () => {
  const [fw, dhcp] = await Promise.all([Api.config("firewall"), Api.config("dhcp")]); St.devices = await Data.devices(); St.dns = dhcp.find(s => s.type === "dnsmasq"); St.sched = Ops.parseSchedules(fw);
  const nm = m => St.devices.find(d => d.mac === m.toUpperCase())?.label || m;
  return html`<div class="cols">${panel("Internet schedules", "Turn the internet off for chosen devices, for example at bedtime.", St.sched.length ? html`<div class="list">${St.sched.map(s => html`<div class="list-row"><div class="grow"><h3>${s.name}</h3><p>Off ${s.from} to ${s.to}, ${s.days.length === 7 ? "every day" : s.days.join(", ")}. ${s.macs.map(nm).join(", ")}</p></div><button class="btn sm" data-act="schedule" data-arg="${s.id}">Edit</button><button class="btn sm danger" data-act="delSchedule" data-arg="${s.id}">Delete</button></div>`)}</div>` : empty("family", "No schedules yet", "Add one to switch off the internet at set times."), { cls: "c6", tools: html`<button class="btn sm" data-act="schedule">${icon("plus")}Add schedule</button>` })}
  ${panel("Blocked websites", "Applies to every device, including subdomains.", html`<form data-form="sites">${field("One website per line", "sites", Ops.blockedSites(St.dns).join("\n"), { type: "textarea", placeholder: "example.com" })}<div class="chips" style="margin-top:12px">${Object.keys(SITE_PACKS).map(k => html`<button type="button" class="chip" data-act="pack" data-arg="${k}">Add ${k.toLowerCase()}</button>`)}</div><div class="actions"><button class="btn primary">Save list</button></div></form><p class="note" style="margin-top:16px">Works by refusing to look up the name. A VPN or a browser’s own “secure DNS” setting gets around it.</p>`, { cls: "c6" })}
  ${panel("Safer DNS for everyone", "Filter adult sites or adverts for the whole home without using router memory.", html`<a class="btn" href="#internet">Choose a DNS service</a>`, { cls: "c12" })}</div>`;
};
Acts.schedule = id => {
  const s = St.sched.find(s => s.id === id) || { id: "", name: "Bedtime", macs: [], from: "21:30", to: "07:00", days: DAYS };
  dialog(id ? "Edit schedule" : "Add schedule", html`<form data-form="schedule" data-arg="${s.id}"><div class="form-grid">${field("Name", "name", s.name, { required: true, maxlength: 40, full: true })}${field("Internet off at", "from", s.from, { type: "time", required: true })}${field("Back on at", "to", s.to, { type: "time", required: true })}
    <div class="field full"><span class="lbl">Starting on</span><div class="days">${DAYS.map(d => html`<label><input type="checkbox" name="days[]" value="${d}" ${s.days.includes(d) ? "checked" : ""}><span>${d}</span></label>`)}</div></div>
    <div class="field full"><span class="lbl">Devices</span><div class="days">${St.devices.map(d => html`<label><input type="checkbox" name="macs[]" value="${d.mac}" ${s.macs.some(m => m.toUpperCase() === d.mac) ? "checked" : ""}><span>${d.label}</span></label>`)}</div></div></div><div class="actions"><button class="btn primary">Save schedule</button></div></form><p class="note">Uses the router’s time zone. Downloads already running may continue for a while.</p>`);
};
Forms.schedule = async (v, id) => {
  if (!v.macs?.length) return bad("Choose at least one device."); if (!v.days?.length) return bad("Choose at least one day."); if (v.from === v.to) return bad("The two times must differ.");
  if (await saveOps(Ops.schedule({ ...v, id: id || Date.now().toString(36) }), "Schedule saved")) reload();
};
Acts.delSchedule = async id => { if (await confirmDialog("Delete this schedule?", "The devices will have internet at all times.", { ok: "Delete", danger: true }) && await saveOps(["a", "b"].map(k => ({ op: "delete", config: "firewall", section: `r4ac_sched_${id}_${k}` })), "Schedule deleted")) reload(); };
Acts.pack = (k, btn) => { const t = btn.closest("form").elements.sites; t.value = [...new Set([...t.value.split("\n").map(s => s.trim()).filter(Boolean), ...SITE_PACKS[k]])].join("\n"); };
Forms.sites = async v => {
  const d = [...new Set(v.sites.split(/[\s,]+/).filter(Boolean).map(s => s.toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "")))], wrong = d.find(s => !isDomain(s));
  if (wrong) return bad(`“${wrong}” is not a website name.`); if (!St.dns) return bad("The router’s DNS service was not found.");
  if (await saveOps(Ops.sites(St.dns, d), d.length ? plural(d.length, "website") + " blocked" : "No websites are blocked")) reload();
};

/* ---------- Hotspot ---------- */
/* The hotspot is the HotZone system: this router runs the login page, the web app sells the plans.
   Every hotspot setting lives on this page and nowhere else. */
const HOTZONE = "https://hotzonewifi-webapp.vercel.app";
const HS_SERVICES = [
  ["nodogsplash", "Login page and blocking", "Shows the plan page and keeps customers offline until a plan has been paid for."],
  ["hotspot-sync", "Link to the web app", "Sends connected devices to the web app and pulls vouchers, admin commands and Wi-Fi passwords. It also connects subscribers by themselves."]
];
Pages.hotspot = async () => {
  const [rc, cfgs, nds, wireless, network] = await Promise.all([
    Api.try("rc", "list"), Api.configOr("hotspot"), Api.configOr("nodogsplash"), Api.configOr("wireless"), Api.configOr("network")]);
  const main = cfgs.find(s => s.id === "main"), qos = cfgs.find(s => s.id === "qos"), portal = nds[0];
  const ifaces = wireless.filter(s => s.type === "wifi-iface" && hsHotspotIface(s));
  const lanIp = list(network.find(s => s.id === "lan")?.ipaddr)[0] || "192.168.1.1";
  const hsNet = network.find(s => s.id === "hotspot");
  St.hs = { rc, main, qos, portal, wireless, ifaces };
  const band = s => wireless.find(x => x.id === s.device)?.band === "5g" ? "5 GHz" : "2.4 GHz";
  const svc = n => !rc[n] ? badge("", "Not installed") : rc[n].running ? badge("good", "Running") : badge("warn", "Stopped");
  /* One switch for the whole hotspot: the customer Wi-Fi, the login page and the link to the web app together. */
  const masterOn = !!(rc.nodogsplash && (rc.nodogsplash.enabled || rc.nodogsplash.running));
  const syncGap = masterOn && !(rc["hotspot-sync"] && rc["hotspot-sync"].running);
  const masterPanel = panel("Hotspot service", "One switch for the whole hotspot, for when you just want it on or off.",
    html`${form("hsMaster", toggle("Hotspot on", "on", masterOn,
      masterOn ? "Customers can join the customer Wi-Fi, see the login page and buy a plan." : "The customer Wi-Fi is not broadcasting and nobody gets online through the hotspot."),
      masterOn ? "Turn off" : "Turn on")}
    ${syncGap ? html`<p class="note">The link to the web app is off. Saving this switch as <strong>on</strong> starts it too.</p>` : ""}`, { cls: "c12" });
  const row = ([id, title, why]) => html`<div class="list-row"><div class="grow"><h3>${title}</h3><p>${why}</p></div>${svc(id)}${rc[id] ? html`<div class="actions">${rc[id].running
    ? html`<button class="btn sm" data-act="hsRun" data-arg="${id}|stop">Stop</button><button class="btn sm" data-act="hsRun" data-arg="${id}|restart">Restart</button>`
    : html`<button class="btn sm primary" data-act="hsRun" data-arg="${id}|start">Start</button>`}${rc[id].enabled ? "" : html`<button class="btn sm" data-act="hsBoot" data-arg="${id}">Start at boot</button>`}</div>` : ""}</div>`;
  return html`<div class="cols">
  ${masterPanel}
  ${panel("On this router", "Both must be running before customers can buy and connect.", html`<div class="list">${HS_SERVICES.map(row)}</div>`, { cls: "c12" })}
  ${panel("HotZone web app", "Where customers buy plans. This router talks to it with the sync key.", html`<div class="actions"><a class="btn primary" href="${HOTZONE}/admin" target="_blank" rel="noopener">Open admin</a><a class="btn" href="${HOTZONE}/account" target="_blank" rel="noopener">Customer plan check</a></div><div style="margin-top:20px">${main ? form("hsConn", html`
    ${field("Web app address", "api_base", main.api_base || HOTZONE, { required: true, full: true, hint: "The plan page and the admin live here." })}
    ${field("Sync key", "api_key", main.api_key || "", { type: "password", full: true, autocomplete: "off", hint: "SYNC_API_KEY from the web app. The router needs it to lock a voucher to one device." })}
    ${field("Fetch new vouchers every", "sync_interval", main.sync_interval || "30", { type: "number", min: 5, max: 3600, required: true, hint: "Seconds" })}
    ${field("Send status every", "status_interval", main.status_interval || "2", { type: "number", min: 1, max: 300, required: true, hint: "Seconds. How often the admin page refreshes." })}`) : empty("alert", "HotZone is not installed", "Run the HotZone install on this router. Its settings will appear here.")}</div>`, { cls: "c6" })}
  ${panel("Login page (NoDogSplash)", "Sends customers to the plan page until they have paid.", portal ? html`${form("hsPortal", html`
    ${toggle("Portal on", "on", !!(rc.nodogsplash?.running || rc.nodogsplash?.enabled), "Off gives everyone free internet.")}
    ${field("Name on the login page", "gatewayname", portal.gatewayname || "HotZone", { required: true, maxlength: 32 })}
    ${field("Login page port", "gatewayport", portal.gatewayport || "2050", { type: "number", min: 1, max: 65535, required: true, hint: "Customers are sent here." })}
    ${field("Check plans every", "checkinterval", portal.checkinterval || "30", { type: "number", min: 5, max: 3600, required: true, hint: "Seconds. How quickly an ended plan is cut off." })}`)}
    <p class="note">${portal.binauth ? "Voucher codes are checked by " + portal.binauth + "." : "Codes are not checked yet: binauth must point at /etc/nodogsplash/binauth.sh."}</p>` : empty("alert", "NoDogSplash is not installed", "Run the HotZone install on this router."), { cls: "c6" })}
  ${panel("Speed limit for customers", "Applies to every customer while their plan is running.", qos ? form("hsQos", html`
    ${toggle("Limit speeds", "on", qos.enabled !== "0", "Off lets customers use the whole line.")}
    ${field("Download", "down", qos.default_download || "10240", { type: "number", min: 64, max: 1000000, required: true, show: "on=true", hint: "kbit/s. 10240 is 10 Mbit/s." })}
    ${field("Upload", "up", qos.default_upload || "2048", { type: "number", min: 64, max: 1000000, required: true, show: "on=true", hint: "kbit/s. 2048 is 2 Mbit/s." })}`) : empty("info", "No speed limits", "The HotZone install creates these settings."), { cls: "c6" })}
  ${panel("Customer Wi-Fi", "The network customers join to buy a plan. Your own Wi-Fi stays on the Wi-Fi page.", ifaces.length ? html`
    <form data-form="hsWifi"><div class="form-grid">${ifaces.map((s, i) => html`${field(band(s) + " network name", "ssid" + i, s.ssid || "", { required: true, maxlength: 32 })}${toggle("On", "on" + i, s.disabled !== "1", "", false)}`)}</div><div class="actions"><button class="btn primary">Save Wi-Fi names</button></div></form>
    <div style="margin-top:22px">${form("hsPass", html`
      ${toggle("A different password for each voucher", "on", main?.wifi_passwords === "1", "New customers join with a signup password; a voucher holder types their own code.")}
      ${field("Signup password", "pass", "", { type: "password", required: true, minlength: 8, maxlength: 63, autocomplete: "off", show: "on=true", hint: "8 to 63 characters." })}`, "Save")}</div>` : empty("wifi", "No customer Wi-Fi", "Run the HotZone install on this router to create it."), { cls: "c6" })}
  ${panel("How customers get online", "", kv([
    ["Plan page", `http://${lanIp}:${portal?.gatewayport || "2050"}`],
    ["Customer network", hsNet ? `${hsNet.ipaddr} on ${hsNet.device}` : ""],
    ["Customer Wi-Fi", ifaces.map(s => s.ssid).filter(Boolean).join(", ")],
    ["Customer Wi-Fi security", ifaces.some(s => s.encryption && s.encryption !== "none") ? "WPA2, one password per voucher" : "Open — the login page decides who gets online"],
    ["Before paying", portal?.binauth ? "Only the plan page, DNS and the web app" : "Nothing is being checked yet"],
    ["Your own Wi-Fi", html`<a href="#wifi">Change it on the Wi-Fi page</a>`]
  ]), { cls: "c12" })}</div>`;
};

Acts.hsRun = async arg => {
  const [name, action] = String(arg).split("|");
  busyDialog("Working", action === "stop" ? "Stopping…" : action === "start" ? "Starting…" : "Restarting…");
  try {
    await Api.call("rc", "init", { name, action }); closeDialog();
    toast(`${name === "nodogsplash" ? "Login page" : "Link to the web app"} is ${action === "stop" ? "stopped" : action === "start" ? "running" : "restarted"}.`);
  } catch (e) { closeDialog(); toast(e.message, "bad"); }
  reload();
};
Acts.hsBoot = async name => {
  busyDialog("Working", "Setting it to start every time the router starts…");
  try {
    await Api.call("rc", "init", { name, action: "enable" });
    if (!St.hs?.rc?.[name]?.running) await Api.call("rc", "init", { name, action: "start" });
    closeDialog(); toast("It will start every time the router starts.");
  } catch (e) { closeDialog(); toast(e.message, "bad"); }
  reload();
};
Forms.hsConn = async v => {
  if (!St.hs.main) return bad("HotZone is not installed on this router.");
  if (!/^https:\/\//.test(v.api_base || "")) return bad("The web app address must start with https://. The sync key is sent to it, so it cannot travel in clear text.");
  if (!v.api_key) return bad("The sync key cannot be empty.");
  const ops = [{ op: "set", config: "hotspot", section: St.hs.main.id, values: {
    api_base: String(v.api_base).replace(/\/+$/, ""), api_key: v.api_key,
    sync_interval: String(v.sync_interval), status_interval: String(v.status_interval) } }];
  if (await saveOps(ops, "Connection saved", { text: "Saving to the router…" })) reload();
};
Forms.hsPortal = async v => {
  if (!St.hs.portal) return bad("The login page is not installed on this router.");
  const ops = [{ op: "set", config: "nodogsplash", section: St.hs.portal.id, values: {
    gatewayname: v.gatewayname, gatewayport: String(v.gatewayport), checkinterval: String(v.checkinterval) } }];
  if (!await saveOps(ops, "Login page settings saved")) return;
  const st = St.hs.rc.nodogsplash, want = !!v.on;
  if (st && ((!!st.running) !== want || (want && !st.enabled))) {
    busyDialog("Changing the login page", want ? "Turning the portal on…" : "Turning the portal off…");
    try {
      await Api.call("rc", "init", { name: "nodogsplash", action: want ? "enable" : "disable" });
      await Api.call("rc", "init", { name: "nodogsplash", action: want ? "restart" : "stop" });
      closeDialog(); toast(want ? "The login page is on." : "The portal is off. Everyone gets free internet.");
    } catch (e) { closeDialog(); toast(e.message, "bad"); }
  }
  reload();
};
Forms.hsQos = async v => {
  if (!St.hs.qos) return bad("Speed limits are not set up on this router.");
  const values = { enabled: v.on ? "1" : "0" };
  if (v.on) {
    if (!(+v.down >= 64 && +v.up >= 64)) return bad("Give speeds of at least 64 kbit/s.");
    values.default_download = String(v.down); values.default_upload = String(v.up);
  }
  if (await saveOps([{ op: "set", config: "hotspot", section: St.hs.qos.id, values }], "Speed limits saved")) reload();
};
Forms.hsWifi = async v => {
  const ifs = St.hs.ifaces;
  if (!ifs.length) return bad("There is no customer Wi-Fi on this router.");
  const ops = ifs.map((s, i) => ({ op: "set", config: "wireless", section: s.id, values: { ssid: v["ssid" + i] || s.ssid, disabled: v["on" + i] ? "0" : "1" } }));
  if (await saveOps(ops, "Customer Wi-Fi saved", { timeout: 90, waiting: "Wi-Fi is restarting." })) reload();
};
Forms.hsPass = async v => {
  const hs = St.hs;
  if (!hs.main) return bad("HotZone is not installed on this router.");
  if (v.on && !(v.pass && v.pass.length >= 8)) return bad("Give a signup password of 8 to 63 characters.");
  const ids = hs.ifaces.map(s => s.id).join(" ");
  if (v.on && !ids) return bad("There is no customer Wi-Fi to secure.");
  if (!await saveOps([{ op: "set", config: "hotspot", section: hs.main.id, values: { wifi_passwords: v.on ? "1" : "0", ...(ids ? { wifi_iface: ids } : {}) } }], "Saved")) return;
  busyDialog("Changing the customer Wi-Fi", v.on ? "Turning on per-voucher passwords…" : "Opening the network again…");
  try {
    const r = await Api.exec("/usr/bin/hotspot-passwords", v.on ? ["setup", v.pass] : ["off"], 60000);
    closeDialog();
    const out = String(r.stdout || r.stderr || "").trim();
    toast(r.code ? (out || "The router refused the change.") : (v.on ? "A voucher code now works as the Wi-Fi password." : "The customer Wi-Fi is open again."), r.code ? "bad" : "good");
  } catch (e) { closeDialog(); toast(e.message, "bad"); }
  reload();
};

/* The simple switch: one action turns the whole hotspot on or off, for a user who does not want the details. */
Forms.hsMaster = async v => {
  const hs = St.hs, on = !!v.on;
  if (!hs.rc.nodogsplash && !hs.rc["hotspot-sync"]) return bad("The hotspot is not installed on this router.");
  const wifiOps = hs.ifaces.map(s => ({ op: "set", config: "wireless", section: s.id, values: { disabled: on ? "0" : "1" } }));
  const services = async () => {
    busyDialog(on ? "Turning the hotspot on" : "Turning the hotspot off",
      on ? "Starting the login page and the link to the web app…" : "Stopping the login page and the link to the web app…");
    try {
      for (const n of ["nodogsplash", "hotspot-sync"]) {
        await Api.call("rc", "init", { name: n, action: on ? "enable" : "disable" });
        await Api.call("rc", "init", { name: n, action: on ? "start" : "stop" });
      }
      closeDialog(); return true;
    } catch (e) { closeDialog(); toast(e.message, "bad"); return false; }
  };
  if (on) {
    /* start the services first, so the login page is ready before anyone can join */
    if (!await services()) return;
    if (wifiOps.length && !await saveOps(wifiOps, "The customer Wi-Fi is on.", { timeout: 90, waiting: "Wi-Fi is restarting." })) return;
    toast("The hotspot is on: customers can join, see the login page and buy a plan.", "good");
  } else {
    /* close the customer Wi-Fi first, so nobody is left online without the login page */
    if (wifiOps.length && !await saveOps(wifiOps, "The customer Wi-Fi has stopped broadcasting.", { timeout: 90, waiting: "Wi-Fi is restarting." })) return;
    if (!await services()) return;
    toast("The hotspot is off: the customer Wi-Fi is not broadcasting and nobody gets online through it.", "good");
  }
  reload();
};

/* ---------- Internet ---------- */
const DNS = { auto: ["From your provider", []], cloudflare: ["Cloudflare, fast", ["1.1.1.1", "1.0.0.1"]], quad9: ["Quad9, blocks malware", ["9.9.9.9", "149.112.112.112"]], google: ["Google", ["8.8.8.8", "8.8.4.4"]], family: ["Cloudflare Family, blocks malware and adult sites", ["1.1.1.3", "1.0.0.3"]], adguard: ["AdGuard, blocks adverts and trackers", ["94.140.14.14", "94.140.15.15"]] };
Pages.internet = async () => {
  const [cfg, w] = await Promise.all([Api.config("network"), Data.wan()]), c = St.wan = cfg.find(s => s.id === "wan"); St.wan6 = cfg.find(s => s.id === "wan6");
  if (!c) return empty("globe", "No internet port is set up", "This router has no “wan” interface. It may be working as an access point.");
  const dns = list(c.dns), preset = c.peerdns !== "0" && !dns.length ? "auto" : Object.keys(DNS).find(k => k !== "auto" && DNS[k][1].join() === dns.join()) || "custom";
  return html`<div class="cols">${panel("Connection", "", html`${kv([["Status", w.up ? badge("good", "Connected") : badge("bad", "Not connected")], ["Public address", w.ip], ["Gateway", w.gateway], ["DNS in use", w.dns.join(", ")], ["Connected for", w.uptime ? fmtTime(w.uptime) : ""], ["Port", w.dev]])}<div class="actions" style="margin-top:16px"><a class="btn" href="#diagnose">Check connection</a></div>`, { cls: "c5" })}
  ${panel("Settings", "Your provider tells you which type to use. Most use Automatic.", form("internet", html`${field("Connection type", "proto", c.proto, { options: withCurrent([["dhcp", "Automatic (DHCP)"], ["pppoe", "PPPoE, username and password"], ["static", "Fixed address"]], c.proto), full: true })}
    ${field("Username", "username", c.username || "", { required: true, autocomplete: "off", show: "proto=pppoe" })}${field("Password", "password", c.password || "", { type: "password", required: true, autocomplete: "off", show: "proto=pppoe" })}
    ${field("IP address", "ipaddr", list(c.ipaddr)[0] || "", { required: true, show: "proto=static" })}${field("Netmask", "netmask", c.netmask || "255.255.255.0", { required: true, show: "proto=static" })}${field("Gateway", "gateway", c.gateway || "", { required: true, show: "proto=static" })}
    ${field("DNS service", "dns", preset, { options: [...Object.entries(DNS).map(([k, x]) => [k, x[0]]), ["custom", "Custom"]], full: true, hint: "Looks up website names. Some services also filter." })}${field("DNS servers", "custom", dns.join(", "), { required: true, show: "dns=custom", full: true, hint: "Separate with commas" })}
    ${field("MTU", "mtu", c.mtu || "", { type: "number", min: 576, max: 1500, placeholder: "Automatic", hint: "Leave empty unless your provider gave a value." })}${St.wan6 ? toggle("IPv6", "ipv6", St.wan6.disabled !== "1", "", false) : ""}`), { cls: "c7" })}</div>`;
};
Forms.internet = async v => {
  const dns = v.dns === "auto" ? [] : v.dns === "custom" ? v.custom.split(/[\s,]+/).filter(Boolean) : DNS[v.dns][1];
  if (v.dns === "custom" && !dns.every(d => isIp(d) || /^[0-9a-f:]+$/i.test(d))) return bad("DNS servers must be IP addresses.");
  if (v.proto === "static") { if (![v.ipaddr, v.netmask, v.gateway].every(isIp)) return bad("Check the IP address, netmask and gateway."); if (!sameNet(v.ipaddr, v.gateway, v.netmask)) return bad("The gateway must be in the same network as the IP address."); }
  if (v.proto === "static" && !dns.length) return bad("A fixed address needs a DNS service. Choose one that is not “From your provider”.");
  const own = { dhcp: [], pppoe: ["username", "password"], static: ["ipaddr", "netmask", "gateway"] }, values = { proto: v.proto, dns, peerdns: dns.length ? "0" : "", mtu: v.mtu };
  if (own[v.proto]) for (const k of Object.values(own).flat()) values[k] = own[v.proto].includes(k) ? v[k] : "";
  const ops = [{ op: "set", config: "network", section: "wan", values }];
  if (St.wan6) ops.push({ op: "set", config: "network", section: "wan6", values: { disabled: v.ipv6 ? "" : "1", dns: dns.length ? [] : St.wan6.dns, peerdns: dns.length ? "0" : "" } });
  if (await saveOps(ops, "Internet settings saved")) reload();
};

/* ---------- LAN ---------- */
Pages.lan = async () => {
  const [net, dhcp] = await Promise.all([Api.config("network"), Api.config("dhcp")]), l = St.lan = net.find(s => s.id === "lan") || {}, d = dhcp.find(s => s.id === "lan") || {}, hosts = dhcp.filter(s => s.type === "host" && s.ip); St.dhcpLan = d;
  const [ip, cidr] = String(list(l.ipaddr)[0] || "").split("/"); St.lanIp = ip; St.cidr = cidr;
  return html`<div class="cols">${panel("Router address", "The address you type to open this page.", form("lanIp", html`${field("IP address", "ip", ip, { required: true })}${field("Netmask", "mask", l.netmask || (cidr ? "/" + cidr : "255.255.255.0"), { required: true, disabled: !!cidr })}`, "Change address"), { cls: "c6" })}
  ${panel("Addresses for devices (DHCP)", "The router gives each device an address from this range.", form("dhcp", html`${toggle("Give out addresses", "on", d.ignore !== "1")}${field("First address ends in", "start", d.start || 100, { type: "number", min: 2, max: 254, required: true, show: "on=true" })}${field("Number of addresses", "limit", d.limit || 150, { type: "number", min: 1, max: 253, required: true, show: "on=true" })}${field("Keep each address for", "lease", d.leasetime || "12h", { options: withCurrent([["1h", "1 hour"], ["12h", "12 hours"], ["24h", "1 day"], ["7d", "7 days"]], d.leasetime), show: "on=true" })}`), { cls: "c6" })}
  ${panel("Reserved addresses", "These devices always get the same address. Add one from the Devices page.", hosts.length ? html`<div class="table-wrap"><table><thead><tr><th>Name</th><th>Address</th><th>MAC</th><th></th></tr></thead><tbody>${hosts.map(h => html`<tr><td>${h.name || "–"}</td><td class="num">${h.ip}</td><td class="mono">${list(h.mac).join(" ")}</td><td class="right"><button class="btn sm danger" data-act="delHost" data-arg="${h.id}">Remove</button></td></tr>`)}</tbody></table></div>` : empty("lan", "No reserved addresses", "Useful for printers, cameras and game servers."), { cls: "c12", flush: hosts.length > 0 })}</div>`;
};
Forms.dhcp = async v => {
  if (v.on && +v.start + +v.limit > 255) return bad("The range runs past .254. Lower the first address or the number of addresses.");
  if (!v.on && !await confirmDialog("Stop giving out addresses?", "New devices will not be able to connect unless another router on this network gives out addresses.", { ok: "Turn off", danger: true })) return;
  if (await saveOps([{ op: "set", config: "dhcp", section: "lan", values: { ignore: v.on ? "" : "1", ...(v.on ? { start: v.start, limit: v.limit, leasetime: v.lease } : {}) } }], "Address settings saved")) reload();
};
Forms.lanIp = async v => {
  const mask = v.mask || St.lan.netmask;
  if (!isIp(v.ip) || (!St.cidr && !isIp(mask))) return bad("Check the IP address and netmask."); if (!/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(v.ip)) return bad("Use a private address, such as 192.168.1.1."); if (/\.(0|255)$/.test(v.ip)) return bad("The address cannot end in 0 or 255.");
  if (v.ip === St.lanIp && (St.cidr || mask === St.lan.netmask)) return toast("Nothing changed");
  if (!await confirmDialog("Change the router’s address?", `This page will move to http://${v.ip}. Every device must reconnect. This change cannot undo itself, so write the new address down.`, { ok: "Change address", danger: true })) return;
  busyDialog("Changing address", `Moving to http://${v.ip}…`);
  try { await Api.applyNow([{ op: "set", config: "network", section: "lan", values: { ipaddr: St.cidr ? v.ip + "/" + St.cidr : v.ip, ...(St.cidr ? {} : { netmask: mask }) } }]); }
  catch (e) { closeDialog(); return bad(e.message); }
  dialog("The router is moving", html`<p>Disconnect and reconnect to the network, then open:</p><p><a href="http://${v.ip}/">http://${v.ip}/</a></p>`);
};
Acts.delHost = async id => { if (await saveOps([{ op: "delete", config: "dhcp", section: id }], "Reservation removed")) reload(); };

/* ---------- Port forwarding ---------- */
Pages.ports = async () => {
  const fw = await Api.config("firewall"), r = St.fwd = fw.filter(s => s.type === "redirect" && (s.target || "DNAT") === "DNAT" && s.id !== "r4ac_dmz");
  St.dmz = fw.find(s => s.id === "r4ac_dmz");
  return html`${panel("Port forwarding", "Lets people on the internet reach one device in your home. Only open what you need.", r.length ? html`<div class="table-wrap"><table><thead><tr><th>Name</th><th>From the internet</th><th>To device</th><th>Type</th><th>Status</th><th></th></tr></thead><tbody>${r.map(s => html`<tr><td>${s.name || "Unnamed"}</td><td class="num">Port ${list(s.src_dport).join(" ") || "any"}</td><td class="num">${s.dest_ip || "–"}${s.dest_port ? ":" + s.dest_port : ""}</td><td>${list(s.proto || "tcp udp").join(" + ").toUpperCase()}</td><td>${s.enabled === "0" ? badge("", "Paused") : badge("good", "Active")}</td><td class="right"><div class="actions" style="justify-content:flex-end;flex-wrap:nowrap"><button class="btn sm" data-act="toggleFwd" data-arg="${s.id}">${s.enabled === "0" ? "Resume" : "Pause"}</button><button class="btn sm" data-act="fwd" data-arg="${s.id}">Edit</button><button class="btn sm danger" data-act="delFwd" data-arg="${s.id}">Delete</button></div></td></tr>`)}</tbody></table></div>` : empty("ports", "No ports are open", "That is the safest setting. Add a rule to run a server or some games."), { flush: r.length > 0, tools: html`<button class="btn sm" data-act="fwd">${icon("plus")}Add rule</button>` })}<p class="note">If a rule does not work, your provider may share one public address between customers (CGNAT). Compare the public address on the Overview page with the one a “what is my IP” website shows.</p>`;
};
Acts.fwd = async id => {
  const s = St.fwd.find(s => s.id === id) || {}, devs = await Data.devices().catch(() => []); St.devices = devs;
  dialog(id ? "Edit rule" : "Add rule", form("fwd", html`${field("Name", "name", s.name || "", { required: true, maxlength: 40, placeholder: "Game server", full: true })}${field("Device", "ip", s.dest_ip || "", { required: true, options: withCurrent([["", "Choose a device"], ...devs.filter(d => d.ip).map(d => [d.ip, `${d.label} (${d.ip})`])], s.dest_ip) })}${field("Type", "proto", list(s.proto || "tcp udp").join(" "), { options: withCurrent([["tcp udp", "TCP and UDP"], ["tcp", "TCP"], ["udp", "UDP"]], list(s.proto || "tcp udp").join(" ")) })}${field("Port from the internet", "ext", list(s.src_dport).join(" "), { required: true, placeholder: "25565", hint: "One port, or a range such as 5000-5010" })}${field("Port on the device", "int", s.dest_port || "", { placeholder: "Same port" })}`, "Save rule", "", id || ""));
};
Forms.fwd = async (v, id) => {
  v.int ||= v.ext; if (!isPort(v.ext) || !isPort(v.int)) return bad("Ports must be between 1 and 65535."); if (!isIp(v.ip)) return bad("Choose a device.");
  const size = p => p.includes("-") ? p.split("-")[1] - p.split("-")[0] : 0; if (size(v.ext) !== size(v.int)) return bad("Both port ranges must be the same size.");
  const clash = St.fwd.find(s => s.id !== id && s.enabled !== "0" && list(s.src_dport).includes(v.ext) && list(s.proto || "tcp udp").some(p => v.proto.includes(p))); if (clash) return bad(`Port ${v.ext} is already used by “${clash.name}”.`);
  const d = St.devices.find(d => d.ip === v.ip), risky = RISKY_PORTS[v.int];
  if (risky && !await confirmDialog(`Open ${risky} to the internet?`, "Attackers scan for this port constantly. A VPN is much safer.", { ok: "Open anyway", danger: true })) return;
  if (await saveOps([id ? { op: "set", config: "firewall", section: id, values: Ops.forward(v) } : { op: "add", config: "firewall", type: "redirect", values: Ops.forward(v) }, ...(!id && St.dmz ? Ops.dmz(St.dmz.dest_ip) : [])], "Rule saved" + (d && !d.reserved ? ". Reserve this device’s IP so the rule keeps working." : ""))) reload();
};
Acts.toggleFwd = async id => { const s = St.fwd.find(s => s.id === id); if (await saveOps([{ op: "set", config: "firewall", section: id, values: { enabled: s.enabled === "0" ? "1" : "0" } }], s.enabled === "0" ? "Rule resumed" : "Rule paused")) reload(); };
Acts.delFwd = async id => { if (await confirmDialog("Delete this rule?", "The port will be closed.", { ok: "Delete", danger: true }) && await saveOps([{ op: "delete", config: "firewall", section: id }], "Rule deleted")) reload(); };

/* ---------- Performance and stability ---------- */
const hasFile = path => Api.call("file", "stat", { path }).then(() => true, () => false);
async function loadTuning() {
  const [fw, dhcp, wireless, sqm, cron, watchdog] = await Promise.all([Api.config("firewall"), Api.config("dhcp"), Api.configOr("wireless"), Api.configOr("sqm"), Data.cron().catch(() => ({})), hasFile("/usr/sbin/r4ac-watchdog")]);
  return St.tune = { fw, wireless, cron, watchdog, defaults: fw.find(s => s.type === "defaults") || {}, dns: dhcp.find(s => s.type === "dnsmasq"), queue: sqm.find(s => s.type === "queue") };
}
Pages.performance = async () => {
  const [t, info] = await Promise.all([loadTuning(), Api.call("system", "info")]), q = t.queue, sqmOn = q?.enabled === "1", off = t.defaults.flow_offloading === "1", sw = info.swap || {};
  const ap = t.wireless.filter(s => s.type === "wifi-iface" && (s.mode || "ap") === "ap");
  const items = [["Fast routing", off && !sqmOn, sqmOn ? "Not used while the smart queue is on" : "Lowers processor load on busy lines"], ["Internet auto-recovery", !!t.cron.watch, "Restarts the internet port after an outage"], ["Stable Wi-Fi links", ap.length > 0 && ap.every(s => s.disassoc_low_ack === "0"), "Stops weak devices being disconnected"], ["Larger name cache", +t.dns?.cachesize >= 1000, "Fewer repeated website lookups"]];
  return html`<div class="cols">
  ${panel("Recommended for a stable network", "Applies the four settings below in one step. Each can be changed back.", html`<div class="list">${items.map(([n, on, why]) => html`<div class="list-row"><span class="sev ${on ? "good" : ""}">${icon(on ? "check" : "info")}</span><div class="grow"><h3>${n}</h3><p>${why}</p></div>${on ? badge("good", "On") : badge("", "Off")}</div>`)}</div><div class="actions" style="margin-top:18px"><button class="btn primary" data-act="recommended">Apply recommended</button></div>`, { cls: "c12" })}
  ${panel("Speed", "Choose fast routing for top speed, or the smart queue for smooth calls and games while others download.", form("speed", html`${toggle("Fast routing", "offload", off, "Software flow offloading")}
    ${q ? html`${toggle("Smart queue (SQM)", "sqm", sqmOn, "Turns fast routing off. The processor limits top speed.")}${field("Download speed (Mbit/s)", "down", q.download ? q.download / 1000 : "", { type: "number", min: 1, max: 1000, required: true, show: "sqm=true", hint: "About 90% of your tested speed" })}${field("Upload speed (Mbit/s)", "up", q.upload ? q.upload / 1000 : "", { type: "number", min: 1, max: 1000, required: true, show: "sqm=true" })}` : html`<p class="note full">The smart queue is not installed. Build the image with SQM=1 in modules.conf.</p>`}`), { cls: "c6" })}
  ${panel("Internet auto-recovery", "Checks three public servers every 2 minutes.", t.watchdog ? form("watch", html`${toggle("Restart the internet port when it stops", "on", !!t.cron.watch, "After about 6 minutes without a reply")}${toggle("Restart the router if that does not help", "reboot", t.cron.watch?.reboot, "After about 20 minutes, at most once an hour. It will also restart during a long provider outage.")}`) : html`<p class="note">The watchdog script is not on this router. Add it with deploy.py or a new image.</p>`, { cls: "c6" })}
  ${panel("Name lookups (DNS)", "A larger cache answers repeat visits faster and uses a little more memory.", t.dns ? form("cache", field("Names to remember", "size", t.dns.cachesize || "150", { options: withCurrent([["150", "150 (standard)"], ["1000", "1,000 (recommended)"], ["3000", "3,000"]], t.dns.cachesize) })) : empty("globe", "DNS service not found", ""), { cls: "c6" })}
  ${panel("Memory", "", sw.total ? meter("Compressed swap", (sw.total - sw.free) / sw.total * 100, `${fmtBytes(sw.total - sw.free)} of ${fmtBytes(sw.total)}`) : html`<p class="note">No compressed swap. This router’s OpenWrt kernel does not support swap.</p>`, { cls: "c6" })}</div>`;
};
async function setWatch(watch) { await Data.saveCron({ watch }); }
Forms.watch = async v => { await setWatch(v.on && { reboot: v.reboot }); toast(v.on ? "Auto-recovery is on" : "Auto-recovery is off"); reload(); };
Forms.cache = async v => { if (await saveOps([{ op: "set", config: "dhcp", section: St.tune.dns.id, values: { cachesize: v.size } }], "Cache size saved")) reload(); };
Forms.speed = async v => {
  const t = St.tune, sqm = !!(t.queue && v.sqm);
  if (sqm && !(+v.down > 0 && +v.up > 0)) return bad("Enter your download and upload speed.");
  const w = await Data.wan(); if (sqm && !w.dev) return bad("The internet port was not found.");
  if (!await saveOps(Ops.speed({ offload: v.offload, sqm, fw: t.fw, queue: t.queue, down: +v.down, up: +v.up, wanDev: w.dev }), "Speed settings saved")) return;
  if (sqm) for (const action of ["enable", "restart"]) await Api.call("rc", "init", { name: "sqm", action });
  reload();
};
Acts.recommended = async () => {
  if (!await confirmDialog("Apply the recommended settings?", "Wi-Fi restarts, so devices disconnect for a few seconds.", { ok: "Apply" })) return;
  const t = await loadTuning(), ops = [];
  if (t.queue?.enabled !== "1" && t.defaults.id) ops.push({ op: "set", config: "firewall", section: t.defaults.id, values: { flow_offloading: "1" } });
  for (const s of t.wireless) if (s.type === "wifi-iface" && (s.mode || "ap") === "ap") ops.push({ op: "set", config: "wireless", section: s.id, values: { disassoc_low_ack: "0" } });
  if (t.dns) ops.push({ op: "set", config: "dhcp", section: t.dns.id, values: { cachesize: "1000" } });
  if (!await saveOps(ops, "Recommended settings applied", { timeout: 90, waiting: "Wi-Fi is restarting." })) return;
  if (t.watchdog && !t.cron.watch) await setWatch({ reboot: false });
  reload();
};

/* ---------- Security ---------- */
Pages.security = async () => {
  const [info, w] = await Promise.all([Api.call("system", "info"), Data.wan()]), m = info.memory, r = info.root || {};
  const a = St.audit = await runAudit({ wanUp: w.up, memPct: 100 - (m.available ?? m.free) / m.total * 100, flashPct: r.total ? r.used / r.total * 100 : 0 }), c = a.score >= 90 ? "var(--good)" : a.score >= 60 ? "#c98500" : "var(--bad)", len = 251.3;
  return html`${panel("Security check", "", html`<div class="score"><svg viewBox="0 0 92 92" role="img" aria-label="Score ${a.score} out of 100"><circle cx="46" cy="46" r="40" fill="none" stroke="var(--line)" stroke-width="8"/><circle cx="46" cy="46" r="40" fill="none" stroke="${c}" stroke-width="8" stroke-linecap="round" stroke-dasharray="${a.score / 100 * len} ${len}" transform="rotate(-90 46 46)"/><text x="46" y="55" text-anchor="middle">${a.score}</text></svg><div><h2>${a.score >= 90 ? "Well protected" : a.score >= 60 ? "Some things need attention" : "Your network is at risk"}</h2><p class="muted small">Starts at 100. Serious problems take off 25, smaller ones 10.</p></div></div>`)}
  ${panel(a.findings.length ? "What to fix" : "Nothing to fix", "", a.findings.length ? html`<div class="list">${a.findings.map(findingRow)}</div>` : empty("shield", "All checks passed", "Come back after you change settings."))}
  ${panel("What is checked", "", html`<p class="muted">Router password, Wi-Fi security, password strength and WPS, firewall, ports open to the internet, SSH, free memory and storage, and the internet connection. It does not scan your devices for viruses, and it does not check for OpenWrt updates: compare your version on the Maintenance page with <a href="https://openwrt.org/releases/start" target="_blank" rel="noopener">openwrt.org</a>.</p>`)}`;
};

/* ---------- Diagnostics ---------- */
Pages.diagnose = async () => html`<div class="cols">${panel("Check my connection", "Tests each step from the router to the internet and says where it stops.", html`<button class="btn primary" data-act="diagnose">${icon("pulse")}Start check</button><div class="list" id="steps" style="margin-top:16px"></div>`, { cls: "c6" })}
  ${panel("Test one address", "Runs on the router, not on this computer.", html`<form data-form="tool"><div class="form-grid">${field("Address", "host", "openwrt.org", { required: true })}${field("Test", "tool", "ping", { options: [["ping", "Ping, is it reachable?"], ["trace", "Traceroute, which path?"], ["dns", "DNS, what is its IP?"]] })}</div><div class="actions"><button class="btn primary">Run test</button></div></form><div id="toolOut" style="margin-top:16px"></div>`, { cls: "c6" })}
  ${panel("System log", "The router’s latest messages. Cleared when it restarts.", html`<input type="search" id="logSearch" placeholder="Filter, for example dhcp or error" aria-label="Filter log"><div class="actions" style="margin-top:10px"><select id="logTopic" aria-label="Topic">${[["all", "All topics"], ["internet", "Internet"], ["wifi", "Wi-Fi"], ["security", "Security"], ["system", "System"]].map(([v, t]) => html`<option value="${v}">${t}</option>`)}</select><select id="logLevel" aria-label="Severity"><option value="all">All messages</option><option value="problems">Warnings and errors</option></select></div><pre id="log" style="margin-top:12px" tabindex="0">Loading…</pre>`, { cls: "c12", tools: html`<button class="btn sm" data-act="loadLog">${icon("refresh")}Refresh</button><button class="btn sm" data-act="saveLog">${icon("down")}Download</button>` })}</div>`;
After.diagnose = () => { Acts.loadLog(); $("logSearch").oninput = drawLog; $("logTopic").onchange = drawLog; $("logLevel").onchange = drawLog; };
const drawLog = () => { if (!$("log")) return; const q = $("logSearch").value.toLowerCase(), topic = $("logTopic").value, bad = $("logLevel").value === "problems", l = (St.log || "").split("\n").filter(x => x && x.toLowerCase().includes(q) && logMatch(x, topic, bad)).reverse(); $("log").textContent = l.length ? l.join("\n") : "No messages match."; };
Acts.loadLog = async () => { try { St.log = (await Api.exec("/sbin/logread", ["-l", "400"])).stdout || ""; drawLog(); } catch (e) { if ($("log")) $("log").textContent = "Could not read the log: " + e.message; } };
const download = (name, text, type = "text/plain") => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
Acts.saveLog = () => download("router-log.txt", St.log || "");
Acts.diagnose = async (_, btn) => {
  btn.disabled = true; const steps = [], draw = () => { if ($("steps")) $("steps").innerHTML = html`${steps.map(([n, r]) => html`<div class="list-row">${!r ? html`<span class="spin"></span>` : html`<span class="sev ${r.soft ? "" : r.ok ? "good" : "bad"}">${icon(r.soft ? "info" : r.ok ? "check" : "alert")}</span>`}<div class="grow"><h3>${n}</h3><p>${r ? r.text : "Checking…"}</p>${r && !r.ok ? html`<p><b>What to do:</b> ${r.fix}</p>` : ""}</div></div>`)}`; };
  const ok = await diagnose((n, r) => { const s = steps.find(s => s[0] === n); s ? s[1] = r : steps.push([n, r]); draw(); }).catch(e => bad(e.message));
  if (ok) toast("Your connection is working"); btn.disabled = false;
};
Forms.tool = async v => {
  if (!isHost(v.host)) return bad("Enter a website name or IP address."); const o = $("toolOut");
  o.innerHTML = html`<div class="loading"><span class="spin"></span>Running…</div>`;
  const [c, a] = { ping: ["/bin/ping", ["-c", "4", "-W", "2", v.host]], trace: ["/usr/bin/traceroute", ["-m", "12", "-q", "1", "-w", "2", v.host]], dns: ["/usr/bin/nslookup", [v.host]] }[v.tool];
  try { const r = await Api.exec(c, a, 45000), out = (r.stdout || "") + (r.stderr || ""), p = pingStats(out); o.innerHTML = html`${v.tool === "ping" ? html`<p style="margin-bottom:10px">${p.loss === 100 ? badge("bad", "No reply") : p.loss ? badge("warn", p.loss + "% lost") : badge("good", "Reachable")} ${p.avg ? `Average ${p.avg} ms` : ""}</p>` : ""}<pre>${out || "No output"}</pre>`; } catch (e) { o.innerHTML = html`<p class="note bad">${e.message}</p>`; }
};

/* ---------- Maintenance ---------- */
Pages.maintenance = async () => {
  const [b, cron] = await Promise.all([Data.getBoard(), Data.cron().catch(() => ({}))]);
  return html`<div class="cols">${panel("Backup", "Saves all settings, including Wi-Fi passwords. Keep the file private.", html`<div class="actions"><button class="btn primary" data-act="backup">${icon("down")}Download backup</button></div><form data-form="restore" style="margin-top:20px">${field("Restore from a backup file", "file", "", { type: "file", required: true })}<div class="actions"><button class="btn">Restore</button></div></form>`, { cls: "c6" })}
  ${panel("Firmware", "Installs a new OpenWrt version.", html`${kv([["Model", b.model], ["Version", `${b.release?.distribution || ""} ${b.release?.version || ""}`], ["Build target", b.release?.target], ["Board name", b.board_name]])}<form data-form="firmware" style="margin-top:16px"><div class="form-grid">${field("Firmware file (sysupgrade.bin)", "file", "", { type: "file", required: true, full: true })}${field("Expected SHA-256", "sha", "", { full: true, required: true, pattern: "\\s*[0-9a-fA-F]{64}\\s*", title: "64 letters and numbers", hint: "Copy it from the OpenWrt download page. The file is refused if it does not match." })}${toggle("Keep my settings", "keep", true)}</div><div class="actions"><button class="btn primary">Upload and check</button></div></form>`, { cls: "c6" })}
  ${panel("Scheduled restart", "A weekly restart can help if the router slows down over time.", form("cronReboot", html`${toggle("Restart on a schedule", "on", !!cron.reboot)}${field("Day", "day", cron.reboot?.day || "*", { options: [["*", "Every day"], ...["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((d, i) => [i, d])], show: "on=true" })}${field("Time", "time", cron.reboot?.time || "04:30", { type: "time", required: true, show: "on=true" })}`), { cls: "c6" })}
  ${panel("Restart and reset", "", html`<div class="list"><div class="list-row"><div class="grow"><h3>Restart</h3><p>Takes about a minute. Everyone is disconnected.</p></div><button class="btn" data-act="reboot">${icon("power")}Restart</button></div><div class="list-row"><div class="grow"><h3>Factory reset</h3><p>Erases every setting and add-on.</p></div><button class="btn danger" data-act="reset">Reset</button></div></div>`, { cls: "c6" })}</div>`;
};
Acts.backup = () => {
  if (Api.mock) return toast("The demo router has no backup to download", "bad");
  const f = document.createElement("form"); f.method = "post"; f.action = "/cgi-bin/cgi-backup"; f.innerHTML = html`<input type="hidden" name="sessionid" value="${Api.sid}">`; document.body.append(f); f.submit(); f.remove(); toast("Backup requested. Check your downloads.");
};
/* Waits for the router to go away and come back. */
async function waitForReboot(title, text, minutes = 4) {
  busyDialog(title, text); if (Api.mock) { await sleep(1500); closeDialog(); return toast("Demo: the router would restart now"); }
  await sleep(20000); const end = Date.now() + minutes * 60000;
  while (Date.now() < end) { try { await fetch("/?" + Date.now(), { cache: "no-store", signal: AbortSignal.timeout(3000) }); location.reload(); return; } catch { await sleep(3000); } }
  dialog("The router has not come back", html`<p>Wait another minute, then check its lights and that you are connected to its Wi-Fi or cable. If its address changed, try <a href="http://192.168.1.1">http://192.168.1.1</a>.</p>`);
}
const fire = (...a) => { Api.exec(...a).catch(() => {}); };   // these commands end the connection, so no reply is expected
Acts.reboot = async () => { if (!await confirmDialog("Restart the router?", "Everyone loses internet for about a minute.", { ok: "Restart" })) return; try { await Api.call("system", "reboot", {}, 5000); } catch (e) { if (e instanceof UbusError) return bad(e.message); } waitForReboot("Restarting", "This page reloads when the router is back."); };
Acts.reset = async () => { if (await confirmDialog("Erase everything?", "All settings are deleted and cannot be recovered without a backup. On most builds Wi-Fi is off afterwards, so you need a cable.", { ok: "Erase and restart", danger: true, type: "RESET" })) { fire("/sbin/firstboot", ["-r", "-y"]); waitForReboot("Resetting", "This takes a few minutes. Do not unplug the router."); } };
Forms.cronReboot = async v => { await Data.saveCron({ reboot: v.on && { time: v.time, day: v.day } }); toast(v.on ? "Restart scheduled" : "Scheduled restart is off"); };
Forms.restore = async v => {
  if (!v.file?.size) return bad("Choose a backup file."); if (!await confirmDialog("Restore this backup?", "Current settings are replaced and the router restarts. Only use a backup from this same model.", { ok: "Restore", danger: true })) return;
  busyDialog("Restoring", "Uploading…");
  try {
    await Api.upload("/tmp/backup.tar.gz", v.file, p => busyText(`Uploading… ${Math.round(p * 100)}%`)); const t = await Api.exec("/bin/tar", ["-tzf", "/tmp/backup.tar.gz"]);
    if (t.code !== 0 || (!Api.mock && !/etc\/config\//.test(t.stdout || ""))) throw new Error("This file is not an OpenWrt backup. Nothing was changed.");
    const r = await Api.exec("/sbin/sysupgrade", ["--restore-backup", "/tmp/backup.tar.gz"]); if (r.code !== 0) throw new Error("Restore failed: " + (r.stderr || "unknown error"));
  } catch (e) { closeDialog(); return bad(e.message); }
  Api.call("system", "reboot", {}, 5000).catch(() => {}); waitForReboot("Restarting", "Settings restored. This page reloads when the router is back.");
};
Forms.firmware = async v => {
  const F = "/tmp/firmware.bin"; if (!v.file?.size) return bad("Choose a firmware file."); if (v.file.size > 16 * 1048576) return bad("This file is larger than the router’s 16 MB storage.");
  busyDialog("Checking firmware", "Uploading…");
  try {
    const u = await Api.upload(F, v.file, p => busyText(`Uploading… ${Math.round(p * 100)}%`)); busyText("Checking that the file is complete and made for this router…");
    const drop = async m => { await Api.call("file", "remove", { path: F }).catch(() => {}); throw new Error(m + " Nothing was installed."); };
    if (!Api.mock && (u.sha256sum || "").toLowerCase() !== v.sha.trim().toLowerCase()) await drop("The checksum does not match.");
    const ok = await Api.call("system", "validate_firmware_image", { path: F }), t = await Api.exec("/sbin/sysupgrade", ["--test", F]);
    if (!ok.valid || t.code !== 0) await drop("This firmware is not made for this router. " + (t.stderr || "").trim());
    if (v.keep && ok.allow_backup === false) await drop("This firmware cannot keep your settings. Turn off “Keep my settings” to use it.");
  } catch (e) { closeDialog(); return bad(e.message); }
  closeDialog();
  if (!await confirmDialog("Install this firmware?", `The file passed every check. Installing takes about 3 minutes. Do not unplug the router, or it may stop working. ${v.keep ? "Your settings are kept." : "All settings will be erased."}`, { ok: "Install", danger: true, type: "UPGRADE" })) { Api.call("file", "remove", { path: F }).catch(() => {}); return; }
  fire("/sbin/sysupgrade", [...(v.keep ? [] : ["-n"]), F]); waitForReboot("Installing firmware", "Do not unplug the router. This page reloads when it is ready.", 8);
};

/* ---------- System ---------- */
Pages.system = async () => {
  const [sys, db, rc, keys] = await Promise.all([Api.config("system"), Api.configOr("dropbear"), Api.try("rc", "list", { name: "dropbear" }), Api.read("/etc/dropbear/authorized_keys").catch(() => "")]);
  const s = St.sys = sys.find(x => x.type === "system"), t = sys.find(x => x.type === "timeserver"); const tz = St.tz = ZONES; St.db = db.find(d => d.type === "dropbear"); St.ui ||= {}; const pwOn = !St.db || St.db.PasswordAuth === undefined || /^(on|1)$/.test(St.db.PasswordAuth), zones = Object.keys(tz).sort();
  return html`<div class="cols">${panel("Router password", "Protects this page and SSH.", html`<form data-form="password"><div class="form-grid">${field("New password", "p1", "", { type: "password", required: true, minlength: 8, autocomplete: "new-password", hint: "At least 8 characters. Do not reuse the Wi-Fi password." })}${field("Repeat password", "p2", "", { type: "password", required: true, autocomplete: "new-password" })}</div><div class="actions"><button class="btn primary">Change password</button></div></form>`, { cls: "c6" })}
  ${panel("Appearance", "", form("look", html`${field("Name shown here", "router_name", St.ui.router_name || "R4AC Router", { required: true, maxlength: 28 })}${field("Theme", "theme", St.ui.theme || "auto", { options: [["auto", "Follow this device"], ["light", "Light"], ["dark", "Dark"]] })}<div class="field"><span class="lbl">Accent colour</span><div class="swatches">${Object.entries({ blue: "#1d5fd6", teal: "#0b7069", green: "#15773a", orange: "#b84a0c", red: "#b92a2f", purple: "#6b45cf" }).map(([k, c]) => html`<label title="${k}"><input type="radio" name="accent" value="${k}" aria-label="${k}" ${(St.ui.accent || "blue") === k ? "checked" : ""}><span style="background:${c}"></span></label>`)}</div></div>${field("Spacing", "density", St.ui.density || "comfortable", { options: [["comfortable", "Comfortable"], ["compact", "Compact"]] })}`), { cls: "c6" })}
  ${panel("Name and time", "Schedules and logs use this time zone.", form("system", html`${field("Router name on the network", "hostname", s?.hostname || "", { required: true, maxlength: 63, pattern: "[A-Za-z0-9]([A-Za-z0-9\\-]*[A-Za-z0-9])?", title: "Letters, numbers and hyphens" })}${zones.length ? field("Time zone", "zone", s?.zonename || "UTC", { options: withCurrent(zones, s?.zonename) }) : ""}${field("Time servers", "ntp", list(t?.server).join(", "), { full: true, hint: "Separate with commas" })}`), { cls: "c6" })}
  ${panel("SSH access", "Remote command line for advanced users.", form("ssh", html`${toggle("SSH on", "on", rc.dropbear?.enabled !== false)}${toggle("Allow password sign-in", "pw", pwOn, "Turn off to accept keys only")}${field("Allowed keys", "keys", keys, { type: "textarea", full: true, placeholder: "ssh-ed25519 AAAA… name", hint: "One public key per line" })}`), { cls: "c6" })}</div>`;
};
async function setPassword(p) {
  const r = await Api.call("r4ac", "setPassword", { password: p }); if (r.result === false) throw new Error("The router refused this password.");
  await Api.login(p); drawBanner();
}
Forms.password = async v => { if (v.p1 !== v.p2) return bad("The two passwords do not match."); await setPassword(v.p1); toast("Password changed"); reload(); };
Forms.look = async v => { St.ui = v; applyLook(); localStorage.setItem("r4ac_ui", JSON.stringify(v)); await Api.stage([{ op: "set", config: "r4ac_ui", section: "appearance", values: v }]); await Api.call("uci", "commit", { config: "r4ac_ui" }); toast("Appearance saved"); };
Forms.system = async v => {
  const t = St.tz[v.zone]?.tzstring, ntp = v.ntp.split(/[\s,]+/).filter(Boolean); if (!ntp.every(isHost)) return bad("Check the time servers.");
  if (await saveOps([{ op: "set", config: "system", section: St.sys.id, values: { hostname: v.hostname, ...(v.zone ? { zonename: v.zone, ...(t ? { timezone: t } : {}) } : {}) } }, { op: "set", config: "system", section: "ntp", values: { server: ntp } }], "Name and time saved")) { Data.board = null; reload(); }
};
Forms.ssh = async v => {
  const keys = v.keys.split("\n").map(s => s.trim()).filter(Boolean); if (!keys.every(k => /^(ssh-(ed25519|rsa)|ecdsa-sha2-\S+|sk-\S+) [A-Za-z0-9+/=]+/.test(k))) return bad("One of the keys is not a valid public key."); if (v.on && !v.pw && !keys.length) return bad("Add a key first, or you will not be able to sign in over SSH.");
  await Api.write("/etc/dropbear/authorized_keys", keys.length ? keys.join("\n") + "\n" : ""); const a = v.pw ? "on" : "off";
  if (St.db && !await saveOps([{ op: "set", config: "dropbear", section: St.db.id, values: { PasswordAuth: a, RootPasswordAuth: a } }], "SSH settings saved")) return;
  for (const action of v.on ? ["enable", "restart"] : ["disable", "stop"]) await Api.call("rc", "init", { name: "dropbear", action });
};
