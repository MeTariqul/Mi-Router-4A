/* Reads router state, and builds the uci changes for each feature. No rendering here. */
"use strict";
const list = v => v == null || v === "" ? [] : Array.isArray(v) ? v : String(v).split(/\s+/);
const macId = m => m.replace(/:/g, "").toLowerCase();
const isMac = m => /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/i.test(m);
const isIp = s => /^(\d{1,3}\.){3}\d{1,3}$/.test(s) && s.split(".").every(n => +n < 256);
const ipNum = s => s.split(".").reduce((a, n) => a * 256 + +n, 0);
const sameNet = (a, b, mask) => (ipNum(a) & ipNum(mask)) === (ipNum(b) & ipNum(mask));
const isDomain = s => /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/i.test(s);
const isPort = s => /^\d+(-\d+)?$/.test(s) && s.split("-").every(p => +p > 0 && +p < 65536) && (!s.includes("-") || +s.split("-")[0] < +s.split("-")[1]);
const isHost = s => isIp(s) || isDomain(s) || /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/i.test(s) || /^[0-9a-f:]+:[0-9a-f:.]*$/i.test(s);

const Data = {
  board: null, traffic: { rx: [], tx: [], last: null }, wifiSeen: new Set(JSON.parse(globalThis.localStorage?.getItem("r4ac_wifi_macs") || "[]")),

  async getBoard() { return this.board ||= await Api.call("system", "board"); },
  async wan() {
    const all = (await Api.call("network.interface", "dump")).interface || [];
    const isDefault = i => (i.route || []).some(r => r.target === "0.0.0.0" && r.mask === 0);
    const w = all.find(i => i.up && isDefault(i)) || all.find(i => i.interface === "wan") || {};
    const lan = all.find(i => i.interface === "lan") || {};
    return {
      up: !!w.up && isDefault(w), dev: w.l3_device || w.device, proto: w.proto, uptime: w.uptime, name: w.interface, ip: w["ipv4-address"]?.[0]?.address,
      gateway: (w.route || []).find(r => r.target === "0.0.0.0")?.nexthop, dns: w["dns-server"] || [], lanDev: lan.l3_device || "br-lan", lanIp: lan["ipv4-address"]?.[0]?.address
    };
  },
  async sampleTraffic(dev) {
    if (!dev) return;
    const s = (await Api.try("network.device", "status", { name: dev })).statistics, t = this.traffic, now = Date.now();
    if (!s) return;
    if (t.last && t.last.dev === dev && now - t.last.at < 10000) {
      const dt = (now - t.last.at) / 1000;
      if (dt < .5) return;
      // counters restart after a reboot, so never show a negative rate
      for (const k of ["rx", "tx"]) { t[k].push(Math.max(0, (s[k + "_bytes"] - t.last[k]) / dt)); if (t[k].length > 60) t[k].shift(); }
    } else { t.rx = []; t.tx = []; }
    t.last = { dev, at: now, rx: s.rx_bytes, tx: s.tx_bytes };
  },
  async radios() {
    const st = await Api.try("network.wireless", "status"), out = [];
    for (const [id, r] of Object.entries(st)) {
      const nets = (r.interfaces || []).filter(i => i.ifname && i.config?.mode !== "sta");
      const info = nets[0] ? await Api.try("iwinfo", "info", { device: nets[0].ifname }) : {};
      const band = r.config?.band || ((info.frequency || 0) > 4000 ? "5g" : "2g");
      out.push({ id, up: r.up && !r.disabled, band, label: { "2g": "2.4 GHz", "5g": "5 GHz", "6g": "6 GHz" }[band] || band, info, nets: nets.map(i => ({ ifname: i.ifname, ssid: i.config?.ssid, section: i.section, guest: list(i.config?.network).includes("guest") })) });
    }
    return out;
  },
  /* Merges Wi-Fi clients, DHCP leases, name hints and the ARP table into one list. */
  async devices(radios, lanDev = "br-lan") {
    radios ||= await this.radios();
    const [leases, hints, neigh, dhcp, fw] = await Promise.all([Api.try("luci-rpc", "getDHCPLeases"), Api.try("luci-rpc", "getHostHints"), Api.exec("/sbin/ip", ["-4", "neigh", "show"]).catch(() => ({})), Api.configOr("dhcp"), Api.configOr("firewall")]);
    const map = new Map(), get = mac => { mac = mac.toUpperCase(); if (!map.has(mac)) map.set(mac, { mac, name: "", ip: "", status: "offline", link: "Wired" }); return map.get(mac); };
    for (const l of leases.dhcp_leases || []) if (l.macaddr) Object.assign(get(l.macaddr), { name: l.hostname || "", ip: l.ipaddr });
    for (const line of (neigh.stdout || "").split("\n")) {
      const m = line.match(/^(\S+) dev (\S+) lladdr (\S+).*? ([A-Z]+)$/);
      if (!m || !(m[2] === lanDev || m[2] === "br-guest")) continue;
      const d = get(m[3]); d.ip ||= m[1];
      d.status = /REACHABLE|DELAY|PROBE|PERMANENT/.test(m[4]) ? "online" : m[4] === "STALE" ? "idle" : d.status;
    }
    for (const d of map.values()) if (this.wifiSeen.has(d.mac)) { d.status = "offline"; d.link = "Wi-Fi"; }
    for (const r of radios) for (const n of r.nets) {
      for (const a of (await Api.try("iwinfo", "assoclist", { device: n.ifname })).results || []) {
        const mac = a.mac.toUpperCase(); this.wifiSeen.add(mac);
        Object.assign(get(mac), { status: "online", link: r.label, guest: n.guest, signal: a.signal, seconds: a.connected_time, down: a.tx?.bytes, up: a.rx?.bytes, rateDown: a.tx?.rate, rateUp: a.rx?.rate });
      }
    }
    localStorage.setItem("r4ac_wifi_macs", JSON.stringify([...this.wifiSeen].slice(-200)));
    for (const [mac, h] of Object.entries(hints)) { const d = map.get(mac.toUpperCase()); if (d) { d.name ||= h.name || ""; d.ip ||= h.ipaddrs?.[0] || ""; } }
    for (const h of dhcp.filter(s => s.type === "host")) for (const mac of list(h.mac)) { const d = get(mac); d.host = h.id; d.reserved = h.ip || ""; if (h.name) d.name = h.name; }
    for (const s of fw) if (/^r4ac_block_/.test(s.id) && s.enabled !== "0") for (const mac of list(s.src_mac)) get(mac).blocked = s.id;
    for (const s of fw) if (/^r4ac_sched_.*_a$/.test(s.id)) for (const mac of list(s.src_mac)) if (map.has(mac.toUpperCase())) get(mac).scheduled = true;
    const rank = { online: 0, idle: 1, offline: 2 };
    return [...map.values()].map(d => ({ ...d, label: d.name || d.ip || d.mac, icon: deviceIcon(d.name) })).sort((a, b) => rank[a.status] - rank[b.status] || (b.down || 0) - (a.down || 0) || a.label.localeCompare(b.label));
  },
  /* Wired ports and their link speed. Older switches report through swconfig, newer ones as network devices. */
  async ports() {
    const sw = parseSwconfig((await Api.exec("/sbin/swconfig", ["dev", "switch0", "show"]).catch(() => ({}))).stdout);
    if (sw.length) {
      const [net, wan] = await Promise.all([Api.configOr("network"), this.wan()]), vlan = String(wan.dev || "").split(".")[1];
      const members = v => list(v?.ports).filter(p => !p.endsWith("t")).map(Number), vlans = net.filter(s => s.type === "switch_vlan");
      const wanPorts = members(vlans.find(v => v.vlan === vlan)), lanPorts = vlans.filter(v => v.vlan !== vlan).flatMap(members);
      const info = p => { const s = sw.find(x => x.port === p) || {}; return { link: !!s.link, speed: s.link ? s.speed : 0 }; };
      return [...wanPorts.map(p => ({ role: "Internet", ...info(p) })), ...lanPorts.sort((a, b) => a - b).map((p, i) => ({ role: "LAN " + (i + 1), ...info(p) }))];
    }
    const devs = await Api.try("network.device", "status");
    return Object.entries(devs).filter(([n]) => /^(wan|lan\d)$/.test(n))
      .map(([n, d]) => ({ role: n === "wan" ? "Internet" : "LAN " + n.slice(3), link: !!d.carrier, speed: d.carrier ? parseInt(d.speed) || 0 : 0 })).sort((a, b) => a.role.localeCompare(b.role));
  },
  /* Remembers when each device was first seen. The first visit counts everything as already known. */
  track(devices) {
    let known = null; try { known = JSON.parse(localStorage.getItem("r4ac_known")); } catch { /* start again */ }
    const first = !known; known ||= {};
    for (const d of devices) known[d.mac] ||= { at: Date.now(), fresh: !first };
    localStorage.setItem("r4ac_known", JSON.stringify(Object.fromEntries(Object.entries(known).slice(-300))));
    for (const d of devices) { d.firstSeen = known[d.mac].at; d.isNew = known[d.mac].fresh && Date.now() - d.firstSeen < 86400000; }
    return devices;
  },
  seenAll() { try { const k = JSON.parse(localStorage.getItem("r4ac_known")) || {}; for (const v of Object.values(k)) v.fresh = false; localStorage.setItem("r4ac_known", JSON.stringify(k)); } catch { localStorage.removeItem("r4ac_known"); } },
  async cron() { return parseCron(await Api.read("/etc/crontabs/root")); },
  async saveCron(update) {
    const next = buildCron(await Api.read("/etc/crontabs/root"), update);
    await Api.write("/etc/crontabs/root", next);
    await Api.call("rc", "init", { name: "cron", action: "restart" });
  }
};

function deviceIcon(name = "") {
  const n = name.toLowerCase();
  return /phone|pixel|galaxy|redmi|android|oneplus|oppo|vivo|tab|ipad/.test(n) ? "phone" : /tv|roku|chromecast|firestick/.test(n) ? "tv" : /print|epson|canon|brother/.test(n) ? "printer" : /cam|bell/.test(n) ? "camera" : /laptop|book|thinkpad|desktop|pc|win/.test(n) ? "laptop" : "devices";
}

/* ---- Security check: a pure function of configuration, so it can be tested ---- */
const RISKY_PORTS = { 21: "FTP", 22: "SSH", 23: "Telnet", 80: "a web login", 139: "file sharing", 443: "a web login", 445: "file sharing", 3389: "Remote Desktop", 5900: "VNC" };
/* The customer Wi-Fi of the HotZone hotspot: nobody gets online until the login page has allowed them,
   so it is judged on the Hotspot page of this interface and not in the home Wi-Fi check. */
const hotspotIface = s => String(s.id).startsWith("r4hs_") || list(s.network).includes("hotspot");
function audit({ noPassword, wireless = [], firewall = [], dropbear = [], memPct = 0, flashPct = 0, wanUp = true }) {
  const f = [], add = (sev, title, text, page, action) => f.push({ sev, title, text, page, action });
  if (noPassword) add("bad", "The router has no password", "Anyone on your network can open this page and change everything.", "system", "Set a password");
  const off = new Set(wireless.filter(s => s.type === "wifi-device" && s.disabled === "1").map(s => s.id));
  for (const s of wireless.filter(s => s.type === "wifi-iface" && s.disabled !== "1" && !off.has(s.device) && (s.mode || "ap") === "ap" && !hotspotIface(s))) {
    const e = s.encryption || "none", key = s.key || "", nm = `“${s.ssid || "Hidden network"}”`;
    if (e === "none") add("bad", `${nm} has no Wi-Fi password`, "Anyone nearby can join and use your connection.", "wifi", "Secure Wi-Fi");
    else if (e === "owe") continue;
    else if (/^wep/.test(e)) add("bad", `${nm} uses WEP`, "WEP can be broken in minutes. Use WPA2 or WPA3.", "wifi", "Change security");
    else if (/^psk($|\+)|psk-mixed|tkip/.test(e)) add("warn", `${nm} still allows old WPA`, "Use WPA2 or WPA3 unless a very old device needs it.", "wifi", "Change security");
    if (e !== "none" && !/^(owe|wpa|wep)/.test(e) && (key.length < 10 || /^(\d+|password.*|admin.*|12345.*|qwerty.*)$/i.test(key))) add("warn", `${nm} has a weak password`, "Use at least 10 characters that are not only digits or a common word.", "wifi", "Change password");
    if (s.wps_pushbutton === "1") add("warn", `${nm} has WPS turned on`, "WPS makes it easier for strangers to join.", "wifi", "Review Wi-Fi");
  }
  if (firewall.some(s => s.id === "r4ac_dmz" && s.enabled !== "0")) add("warn", "One device is fully open to the internet", "The DMZ sends every unknown connection to it. Use single port rules instead if you can.", "ports", "Review DMZ");
  for (const z of firewall.filter(s => s.type === "zone" && s.name === "wan")) if (z.input === "ACCEPT") add("bad", "The firewall is open to the internet", "The internet side accepts incoming connections to the router.", "ports", "Review rules");
  for (const r of firewall.filter(s => s.enabled !== "0")) {
    const port = list(r.type === "redirect" ? r.src_dport : r.dest_port).join(" "), hit = Object.keys(RISKY_PORTS).find(p => port.split(/[ ,]/).some(q => { const [a, b = a] = q.split("-"); return q && +p >= +a && +p <= +b; }));
    if (hit && r.src === "wan" && (r.type === "redirect" || (r.type === "rule" && r.target === "ACCEPT"))) add("warn", `${RISKY_PORTS[hit][0].toUpperCase() + RISKY_PORTS[hit].slice(1)} is reachable from the internet`, `“${r.name || "Unnamed rule"}” opens port ${port}. Remove it if you do not use it.`, "ports", "Review rule");
  }
  if (dropbear.some(d => d.type === "dropbear" && d.enable !== "0" && (d.PasswordAuth === undefined || /^(on|1)$/.test(d.PasswordAuth))) && noPassword) add("warn", "SSH accepts logins without a password", "Setting a router password fixes this as well.", "system", "Set a password");
  if (memPct > 90) add("warn", "Memory is almost full", "Restarting can help. Remove add-ons you do not need.", "maintenance", "Restart");
  if (flashPct > 90) add("warn", "Storage is almost full", "Settings may fail to save. Remove add-ons you do not need.", "maintenance", "Review");
  if (!wanUp) add("bad", "No internet connection", "Run the connection check to find where it stops.", "diagnose", "Diagnose");
  const w = { bad: 25, warn: 10 };
  f.sort((a, b) => w[b.sev] - w[a.sev]);
  return { findings: f, score: Math.max(0, 100 - f.reduce((n, x) => n + w[x.sev], 0)) };
}
async function runAudit(extra = {}) {
  const [wireless, firewall, dropbear] = await Promise.all(["wireless", "firewall", "dropbear"].map(c => Api.configOr(c)));
  return audit({ noPassword: Api.noPassword, wireless, firewall, dropbear, ...extra });
}

/* ---- Channel advice ---- */
function channelLoad(scan, channels, band) {
  const reach = band === "2g" ? 4 : 0;           // 2.4 GHz networks spread over neighbouring channels
  const rows = channels.map(ch => { const near = scan.filter(s => Math.abs(s.channel - ch) <= reach); return { ch, count: near.length, strongest: near.length ? Math.max(...near.map(s => s.signal)) : 0, cost: near.reduce((a, s) => a + Math.max(1, s.signal + 95) * (1 - Math.abs(s.channel - ch) / (reach + 1)), 0) }; });
  const usable = rows.filter(r => band === "2g" ? [1, 6, 11].includes(r.ch) : r.ch < 52 || r.ch > 144);   // skip DFS channels, which can drop out for radar
  return { rows, best: (usable.length ? usable : rows).slice().sort((a, b) => a.cost - b.cost)[0]?.ch };
}

function joinEncryption(e) {
  if (!e?.enabled) return "none";
  const auth = e.authentication || [];
  if (auth.includes("psk")) return (e.wpa || [2]).includes(2) ? "psk2" : "psk";
  return auth.includes("sae") ? "sae" : null;
}

/* ---- Change builders ---- */
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const Ops = {
  block: (mac, name) => [{ op: "add", config: "firewall", type: "rule", name: "r4ac_block_" + macId(mac), values: { name: "Blocked: " + name.replace(/[^\w .-]/g, ""), src: "*", dest: "wan", src_mac: [mac], proto: ["all"], target: "REJECT" } }],
  pause: on => on ? [{ op: "delete", config: "firewall", section: "r4ac_pause" }, { op: "add", config: "firewall", type: "rule", name: "r4ac_pause", values: { name: "Internet paused", src: "*", dest: "wan", proto: ["all"], target: "REJECT" } }] : [{ op: "delete", config: "firewall", section: "r4ac_pause" }],
  /* The DMZ rule must stay after every single port forward, so it is always removed and added again at the end. */
  dmz: ip => [{ op: "delete", config: "firewall", section: "r4ac_dmz" }, ...(ip ? [{ op: "add", config: "firewall", type: "redirect", name: "r4ac_dmz", values: { name: "DMZ host", src: "wan", dest: "lan", dest_ip: ip, proto: ["tcp", "udp"], target: "DNAT" } }] : [])],
  protect({ fw, syn, invalid, ping }) {
    const ops = [], d = fw.find(s => s.type === "defaults"), rule = fw.find(s => s.type === "rule" && s.name === "Allow-Ping");
    if (d) ops.push({ op: "set", config: "firewall", section: d.id, values: { ["synflood_protect" in d ? "synflood_protect" : "syn_flood"]: syn ? "1" : "0", drop_invalid: invalid ? "1" : "0" } });
    if (rule) ops.push({ op: "set", config: "firewall", section: rule.id, values: { enabled: ping ? "1" : "0" } });
    else if (ping) ops.push({ op: "add", config: "firewall", type: "rule", name: "r4ac_ping", values: { name: "Allow-Ping", src: "wan", proto: ["icmp"], icmp_type: ["echo-request"], family: "ipv4", target: "ACCEPT" } });
    return ops;
  },
  unblock: id => [{ op: "delete", config: "firewall", section: id }],
  /* A bedtime that crosses midnight becomes two rules, the second shifted to the next day. */
  schedule({ id, name, macs, from, to, days }) {
    const base = { src: "*", dest: "wan", src_mac: macs, proto: ["all"], target: "REJECT" }, nm = "Schedule: " + name.replace(/[^\w .-]/g, "");
    const rule = (k, start, stop, d) => ({ op: "add", config: "firewall", type: "rule", name: `r4ac_sched_${id}_${k}`, values: { ...base, name: nm, start_time: start, stop_time: stop, weekdays: d } });
    const drop = ["a", "b"].map(k => ({ op: "delete", config: "firewall", section: `r4ac_sched_${id}_${k}` }));
    if (from < to) return [...drop, rule("a", from + ":00", to + ":00", days)];
    const next = days.map(d => DAYS[(DAYS.indexOf(d) + 1) % 7]);
    return [...drop, rule("a", from + ":00", "23:59:59", days), ...(to === "00:00" ? [] : [rule("b", "00:00:00", to + ":00", next)])];
  },
  parseSchedules(fw) {
    return fw.filter(s => /^r4ac_sched_\w+_a$/.test(s.id)).map(a => {
      const id = a.id.slice(11, -2), b = fw.find(s => s.id === `r4ac_sched_${id}_b`);
      return { id, name: (a.name || "").replace(/^Schedule: /, ""), macs: list(a.src_mac), from: (a.start_time || "").slice(0, 5), to: b ? b.stop_time.slice(0, 5) : a.stop_time === "23:59:59" ? "00:00" : (a.stop_time || "").slice(0, 5), days: list(a.weekdays) };
    });
  },
  reserve: (d, name, ip) => d.host ? [{ op: "set", config: "dhcp", section: d.host, values: { name, ip } }] : [{ op: "add", config: "dhcp", type: "host", name: "r4ac_host_" + macId(d.mac), values: { name, mac: d.mac, ip } }],
  forward: v => ({ name: v.name, src: "wan", dest: "lan", src_dport: v.ext, dest_ip: v.ip, dest_port: v.int, proto: v.proto.split(" "), target: "DNAT" }),
  /* Software flow offloading bypasses the smart queue, so turning one on turns the other off. */
  speed({ offload, sqm, fw, queue, down, up, wanDev }) {
    const ops = [], defaults = fw.find(s => s.type === "defaults");
    if (defaults) ops.push({ op: "set", config: "firewall", section: defaults.id, values: { flow_offloading: offload && !sqm ? "1" : "0" } });
    if (queue) ops.push({ op: "set", config: "sqm", section: queue.id, values: sqm ? { enabled: "1", interface: wanDev, download: String(Math.round(down * 1000)), upload: String(Math.round(up * 1000)), qdisc: "cake", script: "piece_of_cake.qos" } : { enabled: "0" } });
    return ops;
  },
  /* Repeater: the router joins another Wi-Fi as its internet source and keeps its own network. */
  repeater({ radio, ssid, bssid, key, encryption, channel, wireless, network, firewall }) {
    const has = (cfg, id) => cfg.some(s => s.id === id), zone = firewall.find(s => s.type === "zone" && s.name === "wan");
    if (!zone) throw new Error("The firewall has no internet zone.");
    const ops = [{ op: "delete", config: "wireless", section: "r4ac_repeater" },
      { op: "add", config: "wireless", type: "wifi-iface", name: "r4ac_repeater", values: { device: radio, mode: "sta", network: "wwan", ssid, bssid, encryption, key } },
      { op: "set", config: "wireless", section: radio, values: { channel: String(channel), disabled: "0" } }];
    // metric 20 keeps a network cable in the internet port as the preferred route
    const values = { proto: "dhcp", metric: "20" };
    ops.push(has(network, "wwan") ? { op: "set", config: "network", section: "wwan", values } : { op: "add", config: "network", type: "interface", name: "wwan", values });
    ops.push({ op: "set", config: "firewall", section: zone.id, values: { network: [...new Set([...list(zone.network), "wwan"])] } });
    return ops;
  },
  stopRepeater(firewall) {
    const zone = firewall.find(s => s.type === "zone" && s.name === "wan");
    return [{ op: "delete", config: "wireless", section: "r4ac_repeater" }, { op: "delete", config: "network", section: "wwan" },
      ...(zone ? [{ op: "set", config: "firewall", section: zone.id, values: { network: list(zone.network).filter(n => n !== "wwan") } }] : [])];
  },
  blockedSites: dns => list(dns?.address).filter(a => /^\/[^/]+\/$/.test(a)).map(a => a.slice(1, -1)),
  sites: (dns, domains) => [{ op: "set", config: "dhcp", section: dns.id, values: { address: [...list(dns.address).filter(a => !/^\/[^/]+\/$/.test(a)), ...domains.map(d => `/${d}/`)] } }],
  guest({ on, ssid, key, radios, wireless, network, firewall, lanIp }) {
    const has = (cfg, id) => cfg.some(s => s.id === id), ops = [];
    const put = (config, type, name, values, cfg) => ops.push(has(cfg, name) ? { op: "set", config, section: name, values } : { op: "add", config, type, name, values });
    if (on) {
      const net = String(lanIp).startsWith("192.168.3.") ? "192.168.4.1" : "192.168.3.1";
      put("network", "device", "r4ac_guest_dev", { type: "bridge", name: "br-guest", bridge_empty: "1" }, network);
      put("network", "interface", "guest", { device: "br-guest", proto: "static", ipaddr: net, netmask: "255.255.255.0" }, network);
      ops.push({ op: "delete", config: "dhcp", section: "guest" }, { op: "add", config: "dhcp", type: "dhcp", name: "guest", values: { interface: "guest", start: "100", limit: "100", leasetime: "2h" } });
      put("firewall", "zone", "r4ac_guest_zone", { name: "guest", network: ["guest"], input: "REJECT", output: "ACCEPT", forward: "REJECT" }, firewall);
      put("firewall", "forwarding", "r4ac_guest_fwd", { src: "guest", dest: "wan" }, firewall);
      put("firewall", "rule", "r4ac_guest_dhcp", { name: "Guest DHCP", src: "guest", proto: ["udp"], dest_port: "67", target: "ACCEPT" }, firewall);
      put("firewall", "rule", "r4ac_guest_dns", { name: "Guest DNS", src: "guest", proto: ["tcp", "udp"], dest_port: "53", target: "ACCEPT" }, firewall);
    }
    for (const r of radios) {
      const id = "r4ac_guest_" + r;
      if (on) put("wireless", "wifi-iface", id, { device: r, mode: "ap", network: "guest", ssid, encryption: "psk2", key, isolate: "1", disabled: "0" }, wireless);
      else if (has(wireless, id)) ops.push({ op: "set", config: "wireless", section: id, values: { disabled: "1" } });
    }
    return ops;
  }
};

/* ---- Cron: only touches lines this interface created ---- */
const CRON_TAG = "#r4ac-";
function parseCron(text) {
  const get = k => { const l = text.split("\n").find(l => l.endsWith(CRON_TAG + k)); if (!l) return null; const [m, h, , , d] = l.split(/\s+/); return { time: h.padStart(2, "0") + ":" + m.padStart(2, "0"), day: d }; };
  const w = text.split("\n").find(l => l.endsWith(CRON_TAG + "watch"));
  return { reboot: get("reboot"), wifiOff: get("wifi-off"), wifiOn: get("wifi-on"), watch: w ? { reboot: / reboot #/.test(w) } : null, repeat: text.includes(CRON_TAG + "repeat") };
}
function buildCron(text, update) {
  const lines = text.split("\n").filter(l => l.trim() && !Object.keys(update).some(k => l.endsWith(CRON_TAG + k)));
  // The router has no clock battery. Touching a file first stops it from rebooting in a loop at the scheduled minute.
  const cmd = { reboot: "sleep 70 && touch /etc/banner && reboot", "wifi-off": "/sbin/wifi down", "wifi-on": "/sbin/wifi up" };
  for (const [k, v] of Object.entries(update)) if (v && k === "repeat") lines.push(`*/2 * * * * sh /usr/sbin/r4ac-repeater ${CRON_TAG}repeat`);
    else if (v && k === "watch") lines.push(`*/2 * * * * sh /usr/sbin/r4ac-watchdog${v.reboot ? " reboot" : ""} ${CRON_TAG}watch`);
    else if (v) { const [h, m] = v.time.split(":"); lines.push(`${+m} ${+h} * * ${v.day || "*"} ${cmd[k]} ${CRON_TAG}${k}`); }
  return lines.length ? lines.join("\n") + "\n" : "";
}

/* ---- Addresses, logs and reports ---- */
/* "link: port:0 link:up speed:100baseT full-duplex" */
const parseSwconfig = out => [...String(out || "").matchAll(/link: port:(\d+) link:(up|down)(?: speed:(\d+))?/g)].map(m => ({ port: +m[1], link: m[2] === "up", speed: +m[3] || 0 }));
const isPrivateIp = ip => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|169\.254\.)/.test(ip || "");
const prefixMask = n => [24, 16, 8, 0].map(s => (0xffffffff << (32 - n) >>> s) & 255).join(".");
/* Two networks clash when either one contains the other's address. */
const subnetClash = (a, maskA, b, maskB) => isIp(a) && isIp(b) && (sameNet(a, b, maskA) || sameNet(a, b, maskB));
const LOG_TOPICS = { all: /./, internet: /netifd|pppd|udhcpc|odhcp|'wan6?'|r4ac-watchdog|r4ac-repeater/i, wifi: /hostapd|wpa_supplicant|netifd.*radio|mt76/i, security: /dropbear|authpriv|firewall|rpcd|failed|bad password|denied/i, system: /kernel|procd|cron|system|uci/i };
const logMatch = (line, topic = "all", problems = false) => (LOG_TOPICS[topic] || /./).test(line) && (!problems || /\.(warn|err|crit|alert|emerg)\b|error|fail/i.test(line));
/* The newest PPPoE failure in plain words, or "" when the latest attempt worked. */
function pppoeReason(log) {
  for (const l of String(log).split("\n").reverse()) {
    if (!/pppd/.test(l)) continue;
    if (/authentication failed|CHAP.*fail|PAP.*fail|peer refused/i.test(l)) return "Your provider refused the username or password. Check both on this page.";
    if (/timeout waiting for PADO|Unable to complete PPPoE/i.test(l)) return "The provider’s server did not answer. Check the cable to the modem and that the modem is in bridge mode.";
    if (/local +IP address|authentication succeeded/i.test(l)) return "";
  }
  return "";
}
/* Extra delay while the line is busy, graded. */
const bloatGrade = ms => ms < 30 ? "A" : ms < 60 ? "B" : ms < 200 ? "C" : "D";
/* A leading = + - @ would be run as a formula by a spreadsheet. */
const csv = rows => rows.map(r => r.map(v => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; }).join(",")).join("\r\n") + "\r\n";
const SECRET_NAME = /key|pass|secret|token|psk|user|auth/i;
/* Removes passwords and keys from settings, and from any log line that repeats them. */
function supportReport({ info, configs, log }) {
  const secrets = new Set();
  const clean = Object.fromEntries(Object.entries(configs).map(([name, sections]) => [name, sections.map(s => Object.fromEntries(Object.entries(s).map(([k, v]) => {
    if (!SECRET_NAME.test(k)) return [k, v];
    for (const x of [v].flat()) if (String(x).length >= 4) secrets.add(String(x));
    return [k, "(removed)"];
  })))]));
  let text = String(log || "").split("\n").filter(l => !/hotspot|nodogsplash|ndsctl|voucher/i.test(l)).join("\n");
  for (const s of secrets) text = text.split(s).join("(removed)");
  text = text.replace(/\b((?:[0-9a-f]{2}:){3})(?:[0-9a-f]{2}:){2}[0-9a-f]{2}\b/gi, "$1xx:xx:xx");
  return JSON.stringify({ ...info, settings: clean }, null, 2) + "\n\n--- system log ---\n" + text + "\n";
}

/* ---- Step-by-step connection check ---- */
const pingStats = out => { const loss = out.match(/([\d.]+)% packet loss/), avg = out.match(/= [\d.]+\/([\d.]+)\//); return { loss: loss ? +loss[1] : 100, avg: avg ? +avg[1] : null }; };
async function diagnose(onStep) {
  const ping = async h => pingStats((await Api.exec("/bin/ping", ["-c", "4", "-W", "2", h]).catch(() => ({}))).stdout || "");
  const run = async (name, fn) => { onStep(name, null); const r = await fn(); onStep(name, r); return r.ok; };
  let w;
  const port = (await Data.ports().catch(() => [])).find(p => p.role === "Internet");
  if (port && !port.link) await run("Internet cable", async () => (await Data.wan()).up ? { ok: true, soft: true, text: "No cable in the internet port. The internet is coming from another source, such as the repeater." } : { ok: false, text: "Nothing is connected to the internet port.", fix: "Plug the cable from your modem into the internet port and make sure the modem is on." });
  if (!await run("Internet port", async () => { w = await Data.wan(); return w.up ? { ok: true, text: `Connected with address ${w.ip || "unknown"}` } : { ok: false, text: "The router has no internet address.", fix: "Check the cable between your modem and the router's internet port, then restart the modem. If you use PPPoE, check the username and password on the Internet page." }; })) return;
  if (w.gateway) await run("Your provider's gateway", async () => { const p = await ping(w.gateway); return p.loss < 100 ? { ok: true, text: `Answers in ${p.avg} ms` } : { ok: true, soft: true, text: "Does not answer pings. Some providers block them, so this alone is not a fault." }; });
  const net = await run("The internet", async () => { const p = await ping("1.1.1.1"); return p.loss === 100 ? { ok: false, text: "No reply from the internet.", fix: "Your router is connected but the provider is not passing traffic. Restart the modem, then call your provider." } : { ok: p.loss < 25, text: `${p.avg} ms, ${p.loss}% lost`, fix: "Packets are being lost. If this continues, report the loss figure to your provider." }; });
  const dns = await run("Website names (DNS)", async () => { const r = await Api.exec("/usr/bin/nslookup", ["openwrt.org"]).catch(() => ({ code: 1 })); return r.code === 0 ? { ok: true, text: "Names are being found" } : { ok: false, text: "Website names cannot be found.", fix: "Choose a different DNS service on the Internet page." }; });
  return net && dns;
}
if (typeof module !== "undefined") module.exports = { joinEncryption, audit, channelLoad, Ops, parseCron, buildCron, pingStats, isIp, isPort, isDomain, isHost, sameNet, isPrivateIp, prefixMask, subnetClash, logMatch, pppoeReason, bloatGrade, csv, supportReport, parseSwconfig };
