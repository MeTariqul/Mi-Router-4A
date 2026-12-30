/* Panels added from SPEC.md. Each one extends an existing page, so the page's own code stays as it was. */
"use strict";
const extend = (id, more, after) => {
  const page = Pages[id], then = After[id];
  Pages[id] = async () => html`${await page()}<div class="cols">${await more()}</div>`;
  if (after) After[id] = () => { const stop = then?.(); after(); return stop; };
};
const paused = fw => fw.some(s => s.id === "r4ac_pause" && s.enabled !== "0");
const pingOnce = async (count = "4") => pingStats((await Api.exec("/bin/ping", ["-c", count, "-W", "2", "1.1.1.1"]).catch(() => ({}))).stdout || "");
const readLog = async () => (await Api.exec("/sbin/logread", ["-l", "400"]).catch(() => ({}))).stdout || "";
const pausePanel = (on, cls) => panel("Pause the internet", "Stops internet for every device. This page and your home network keep working.", html`${on ? html`<p class="note">The internet is paused now.</p>` : ""}<div class="actions"><button class="btn ${on ? "primary" : "danger"}" data-act="pause" data-arg="${on ? "" : "1"}">${on ? "Resume the internet" : "Pause the internet"}</button></div>`, { cls });
Acts.pause = async on => {
  if (on && !await confirmDialog("Pause the internet for everyone?", "It stays off until you resume it. Downloads already running may continue for a while.", { ok: "Pause", danger: true })) return;
  if (await saveOps(Ops.pause(!!on), on ? "The internet is paused" : "The internet is back")) reload();
};

/* ---------- Overview ---------- */
extend("overview", async () => {
  const [fw, wireless, ports] = await Promise.all([Api.configOr("firewall"), Api.configOr("wireless"), Data.ports().catch(() => [])]);
  const fresh = Data.track(St.devices).filter(d => d.isNew), guest = wireless.filter(s => s.id.startsWith("r4ac_guest_")), gOn = guest.some(s => s.disabled !== "1"), isPaused = paused(fw);
  St.guest = guest;
  return html`${isPaused ? panel("The internet is paused", "No device can reach the internet.", html`<button class="btn primary" data-act="pause" data-arg="">Resume the internet</button>`, { cls: "c12" }) : ""}
  ${fresh.length ? panel(plural(fresh.length, "new device"), "Joined in the last day. If you do not know one, block it and change the Wi-Fi password.", html`<div class="list">${fresh.slice(0, 5).map(d => html`<div class="list-row"><div class="grow"><h3>${d.label}</h3><p>${d.ip} · ${d.link}</p></div><button class="btn sm" data-act="device" data-arg="${d.mac}">Look</button></div>`)}</div><div class="actions" style="margin-top:12px"><button class="btn sm" data-act="seenAll">I know these</button></div>`, { cls: "c12" }) : ""}
  ${panel("Quick actions", "", html`<div class="actions"><button class="btn" data-act="pause" data-arg="${isPaused ? "" : "1"}">${isPaused ? "Resume internet" : "Pause internet"}</button>${guest.length ? html`<button class="btn" data-act="guestToggle" data-arg="${gOn ? "" : "1"}">Turn guest Wi-Fi ${gOn ? "off" : "on"}</button>` : html`<a class="btn" href="#wifi">Set up guest Wi-Fi</a>`}<a class="btn" href="#diagnose">Speed test</a><button class="btn" data-act="reboot">${icon("power")}Restart</button></div>`, { cls: "c6" })}
  ${panel("Connection quality", "Measured from the router to 1.1.1.1.", html`<div id="quality"><div class="loading"><span class="spin"></span>Measuring…</div></div>`, { cls: "c6" })}
  ${ports.length ? panel("Cable ports", "", html`<div class="ports">${ports.map(p => html`<div class="port ${p.link ? "up" : ""}"><b>${p.role}</b><span class="small muted">${p.link ? (p.speed ? p.speed + " Mbit/s" : "Connected") : "Empty"}</span></div>`)}</div>`, { cls: "c12" }) : ""}`;
}, async () => {
  const [p, w] = await Promise.all([pingOnce(), Data.wan()]);
  if ($("quality")) $("quality").innerHTML = html`${kv([["Delay", p.avg != null ? Math.round(p.avg) + " ms" : "No reply"], ["Packets lost", p.loss + "%"], ["Router address", w.lanIp], ["Internet-side address", w.ip]])}`;
});
Acts.seenAll = () => { Data.seenAll(); reload(); };
Acts.guestToggle = async on => { if (await saveOps(St.guest.map(s => ({ op: "set", config: "wireless", section: s.id, values: { disabled: on ? "0" : "1" } })), on ? "Guest Wi-Fi is on" : "Guest Wi-Fi is off", { timeout: 90, waiting: "Wi-Fi is restarting." })) reload(); };

/* ---------- Devices ---------- */
Acts.devCsv = () => download("devices.csv", csv([["Name", "IP", "MAC", "Connection", "Status", "Downloaded bytes", "Uploaded bytes"], ...St.devices.map(d => [d.label, d.ip, d.mac, d.link, d.status, d.down ?? "", d.up ?? ""])]), "text/csv");

/* ---------- Family ---------- */
extend("family", async () => pausePanel(paused(await Api.configOr("firewall")), "c12"));

/* ---------- Internet ---------- */
const cgnatNote = w => w.up && isPrivateIp(w.ip) ? html`<p class="note">Your internet-side address (${w.ip}) is private. Another router or your provider sits in front of this one, so port forwarding and DMZ will not be reachable from outside until it forwards to this router too.</p>` : "";
const wanDevice = (net, dev) => net.find(s => s.type === "device" && s.name === dev);
extend("internet", async () => {
  if (!St.wan) return "";
  const [w, net, log] = await Promise.all([Data.wan(), Api.config("network"), readLog()]), d = wanDevice(net, w.dev), why = St.wan.proto === "pppoe" && !w.up ? pppoeReason(log) : "";
  St.wanDevice = d; St.wanDevName = w.dev;
  const lines = log.split("\n").filter(l => l && logMatch(l, "internet")).slice(-30).reverse();
  return html`${why || cgnatNote(w) ? panel("Connection notes", "", html`${why ? html`<p class="note bad">${why}</p>` : ""}${cgnatNote(w)}`, { cls: "c12" }) : ""}
  ${panel("Connect and disconnect", "Devices keep their Wi-Fi; only the internet port is affected.", html`<div class="actions"><button class="btn" data-act="wanLink" data-arg="restart">Reconnect</button>${w.up ? html`<button class="btn danger" data-act="wanLink" data-arg="down">Disconnect</button>` : html`<button class="btn primary" data-act="wanLink" data-arg="up">Connect</button>`}</div>`, { cls: "c5" })}
  ${panel("Cloned MAC address", "Only if your provider allows one particular device.", form("mac", field("MAC address of the internet port", "mac", d?.macaddr || "", { placeholder: "Factory address", pattern: "([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}", title: "Six pairs, such as 3C:28:6D:5A:10:01", full: true, hint: "Leave empty to go back to the router’s own address." })), { cls: "c7 adv" })}
  ${panel("Connection log", "Newest first.", html`<pre tabindex="0">${lines.length ? lines.join("\n") : "No internet messages yet."}</pre>`, { cls: "c12" })}`;
});
Acts.wanLink = async action => {
  if (action !== "up" && !await confirmDialog(action === "down" ? "Disconnect the internet?" : "Reconnect the internet?", action === "down" ? "It stays off until you press Connect or restart the router." : "Everyone loses internet for a few seconds.", { ok: action === "down" ? "Disconnect" : "Reconnect" })) return;
  if (action !== "up") await Api.call("network.interface.wan", "down");
  if (action !== "down") await Api.call("network.interface.wan", "up");
  toast(action === "down" ? "Disconnected" : "Connecting…"); await sleep(2000); reload();
};
Forms.mac = async v => {
  const d = St.wanDevice, mac = v.mac.toUpperCase();
  if (mac && (!isMac(mac) || parseInt(mac.slice(0, 2), 16) & 1)) return bad("That is not a usable MAC address.");
  if (!St.wanDevName) return bad("The internet port was not found.");
  if (!mac && !d) return toast("Already using the router’s own address");
  /* r4ac_orig keeps the address the port had before, so clearing the box can put it back */
  const ops = d ? [{ op: "set", config: "network", section: d.id, values: mac ? { macaddr: mac, r4ac_orig: d.r4ac_orig ?? (d.macaddr || "none") } : { macaddr: d.r4ac_orig === "none" ? "" : d.r4ac_orig ?? "", r4ac_orig: "" } }]
    : [{ op: "add", config: "network", type: "device", name: "r4ac_wan_mac", values: { name: St.wanDevName, macaddr: mac, r4ac_orig: "none" } }];
  if (await saveOps(ops, "MAC address saved", { timeout: 60 })) reload();
};

/* ---------- Home network ---------- */
extend("lan", async () => {
  const [leases, dhcp, w] = await Promise.all([Api.try("luci-rpc", "getDHCPLeases"), Api.config("dhcp"), Data.wan()]), names = dhcp.filter(s => s.type === "domain"), list_ = leases.dhcp_leases || [];
  const mask = St.cidr ? prefixMask(St.cidr) : St.lan.netmask || "255.255.255.0", dump = (await Api.try("network.interface", "dump")).interface || [], wanCidr = dump.find(i => i.interface === w.name)?.["ipv4-address"]?.[0]?.mask;
  const clash = w.ip && subnetClash(St.lanIp, mask, w.ip, prefixMask(wanCidr ?? 24));
  St.names = names;
  return html`${clash ? panel("Address clash", "", html`<p class="note bad">The internet side uses ${w.ip}, the same range as your home network. Change the router address above, for example to ${St.lanIp.startsWith("192.168.8.") ? "192.168.9.1" : "192.168.8.1"}.</p>`, { cls: "c12" }) : ""}
  ${panel("Current leases", "Addresses the router has handed out.", list_.length ? html`<div class="table-wrap"><table><thead><tr><th>Name</th><th>Address</th><th>MAC</th><th class="right">Time left</th></tr></thead><tbody>${list_.map(l => html`<tr><td>${l.hostname || "–"}</td><td class="num">${l.ipaddr}</td><td class="mono">${l.macaddr}</td><td class="right num">${l.expires > 0 ? fmtTime(l.expires) : "–"}</td></tr>`)}</tbody></table></div>` : empty("lan", "No leases", "Devices appear after they ask for an address."), { cls: "c12" })}
  ${panel("Local names", "Give an address a name that works inside your home, such as nas.lan.", html`${names.length ? html`<div class="list">${names.map(n => html`<div class="list-row"><div class="grow"><h3>${n.name}</h3><p>${n.ip}</p></div><button class="btn sm danger" data-act="delName" data-arg="${n.id}">Remove</button></div>`)}</div>` : ""}${form("localName", html`${field("Name", "name", "", { required: true, maxlength: 253, placeholder: "nas.lan" })}${field("Address", "ip", "", { required: true, placeholder: "192.168.1.20" })}`, "Add name")}`, { cls: "c12 adv" })}`;
});
Forms.localName = async v => {
  const name = v.name.toLowerCase();
  if (!isHost(name) || isIp(name) || name.includes(":")) return bad("Use letters, numbers, hyphens and dots.");
  if (!isIp(v.ip)) return bad("Give an IPv4 address.");
  if (St.names.some(n => n.name === name)) return bad("That name already exists. Remove it first.");
  if (await saveOps([{ op: "add", config: "dhcp", type: "domain", values: { name, ip: v.ip } }], "Name added")) reload();
};
Acts.delName = async id => { if (await saveOps([{ op: "delete", config: "dhcp", section: id }], "Name removed")) reload(); };

/* ---------- Port forwarding ---------- */
extend("ports", async () => {
  const [devs, w] = await Promise.all([Data.devices().catch(() => []), Data.wan()]), cur = St.dmz?.dest_ip || "";
  return html`${cgnatNote(w) ? panel("Before you open ports", "", cgnatNote(w), { cls: "c12" }) : ""}
  ${panel("DMZ", "Sends every connection from the internet that no rule above claims to one device. That device gets no protection from this router.", form("dmz", field("Device", "ip", cur, { options: withCurrent([["", "Off"], ...devs.filter(d => d.ip).map(d => [d.ip, `${d.label} (${d.ip})`])], cur), full: true })), { cls: "c12 adv" })}`;
});
Forms.dmz = async v => {
  if (v.ip && !isIp(v.ip)) return bad("Choose a device.");
  if (v.ip && !await confirmDialog("Open this device to the whole internet?", "Anyone can try to reach every service on it. Use a single port rule if you can.", { ok: "Open it", danger: true })) return;
  if (await saveOps(Ops.dmz(v.ip), v.ip ? "DMZ is on" : "DMZ is off")) reload();
};

/* ---------- Security ---------- */
extend("security", async () => {
  const fw = St.fw = await Api.config("firewall"), d = fw.find(s => s.type === "defaults") || {}, ping = fw.find(s => s.type === "rule" && s.name === "Allow-Ping");
  return panel("Firewall protection", "Unasked connections from the internet are always refused unless a rule allows them.", form("protect", html`${toggle("SYN flood protection", "syn", (d.synflood_protect ?? d.syn_flood) === "1", "Limits half-open connections")}${toggle("Drop invalid packets", "invalid", d.drop_invalid === "1", "Turn off if a VPN or game stops working")}${toggle("Answer pings from the internet", "ping", !!ping && ping.enabled !== "0", "Off makes the router a little harder to find")}`), { cls: "c12 adv" });
});
Forms.protect = async v => { if (await saveOps(Ops.protect({ fw: St.fw, ...v }), "Firewall settings saved")) reload(); };

/* ---------- Diagnostics: speed test ---------- */
const SPEED_URL = "https://speed.cloudflare.com/__down?bytes=10000000";
extend("diagnose", async () => panel("Speed test", "Downloads 10 MB from Cloudflare to the router, and measures how much slower replies get meanwhile. It uses your data allowance.", html`<button class="btn primary" data-act="speedTest">${icon("bolt")}Start test</button><div id="speedOut" style="margin-top:16px"></div>`, { cls: "c12" }));
Acts.speedTest = async (_, btn) => {
  const out = $("speedOut"); btn.disabled = true;
  out.innerHTML = html`<div class="loading"><span class="spin"></span>Measuring, about 15 seconds…</div>`;
  try {
    const idle = await pingOnce(), start = Date.now();
    let seconds = 0;
    const [r, busy] = await Promise.all([
      Api.exec("/bin/uclient-fetch", ["-q", "-O", "/dev/null", SPEED_URL], 45000).then(x => { seconds = (Date.now() - start) / 1000; return x; }),
      pingOnce("5")]);
    if (r.code) throw new Error("The download did not finish. Check your connection.");
    const mbit = 80 / Math.max(seconds, .1), extra = idle.avg != null && busy.avg != null ? Math.max(0, busy.avg - idle.avg) : null;
    if (!out.isConnected) return;
    out.innerHTML = html`${kv([["Download", `about ${mbit.toFixed(1)} Mbit/s`], ["Delay when quiet", idle.avg != null ? Math.round(idle.avg) + " ms" : "–"], ["Delay while downloading", busy.avg != null ? Math.round(busy.avg) + " ms" : "–"], ["Bufferbloat grade", extra == null ? "–" : bloatGrade(extra)]])}
      <p class="note" style="margin-top:12px">${seconds < 4 ? "The test was very short, so treat the grade as a rough guide. " : ""}The router’s processor can limit this figure on fast lines.${extra != null && extra >= 60 ? html` Turn on the <a href="#performance">smart queue</a> and set it to about ${Math.floor(mbit * .9)} Mbit/s.` : ""}</p>`;
  } catch (e) { out.innerHTML = html`<p class="note bad">${e.message}</p>`; }
  finally { btn.disabled = false; }
};

/* ---------- About ---------- */
Pages.about = async () => {
  const [b, info] = await Promise.all([Data.getBoard(), Api.call("system", "info")]);
  return html`<div class="cols">${panel("This router", "", kv([["Model", b.model], ["OpenWrt", b.release?.version], ["Kernel", b.kernel], ["Running for", fmtTime(info.uptime || 0)]]), { cls: "c6" })}
  ${panel("Get help", "", html`<p class="muted">The report lists your settings and recent log for whoever is helping you. Passwords and keys are removed and device addresses are shortened. Read it before you send it: it still shows network and device names.</p><div class="actions" style="margin-top:14px"><button class="btn primary" data-act="report">${icon("down")}Download support report</button><a class="btn" href="#diagnose">Check my connection</a></div>`, { cls: "c6" })}
  ${panel("What leaves your network", "This page has no tracking and loads nothing from the internet. The router itself contacts:", html`<div class="list">${[["Your DNS service", "Every website name your devices look up."], ["Time servers", "To set the clock."], ["1.1.1.1, 8.8.8.8 and 9.9.9.9", "Pings, for connection checks and internet auto-recovery."], ["speed.cloudflare.com", "Only when you start a speed test."], ["The HotZone web app", "Only if the hotspot is installed: it receives the addresses of connected devices and the voucher codes used."]].map(([t, x]) => html`<div class="list-row"><div class="grow"><h3>${t}</h3><p>${x}</p></div></div>`)}</div>`, { cls: "c12" })}
  ${panel("Credits", "", html`<p>R4AC router interface and firmware by <a href="https://github.com/MeTariqul" target="_blank" rel="noopener">github.com/MeTariqul</a>.</p>`, { cls: "c12" })}
  ${panel("Licences", "", html`<p class="muted">Runs on OpenWrt, which is mainly licensed under GPL-2.0. Source code: <a href="https://openwrt.org/" target="_blank" rel="noopener">openwrt.org</a>. This interface is not made or endorsed by Xiaomi or OpenWrt.</p>`, { cls: "c12" })}</div>`;
};
Acts.report = async () => {
  const names = ["network", "wireless", "dhcp", "firewall", "system", "sqm"], [b, log, ...sets] = await Promise.all([Data.getBoard(), readLog(), ...names.map(n => Api.configOr(n))]);
  download("router-support-report.txt", supportReport({ info: { model: b.model, openwrt: b.release?.version, kernel: b.kernel }, configs: Object.fromEntries(names.map((n, i) => [n, sets[i]])), log }));
};
