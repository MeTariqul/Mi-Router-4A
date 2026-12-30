/* Demo router. Loaded only for ?mock and left out of the firmware image. Answers the same ubus calls as a real one. */
"use strict";
Api.mock = (() => {
  const S = (type, v) => ({ ".type": type, ...v });
  const cfg = {
    network: { vlan1: S("switch_vlan", { vlan: "1", ports: "0 2 6t" }), vlan2: S("switch_vlan", { vlan: "2", ports: "4 6t" }), lan: S("interface", { device: "br-lan", proto: "static", ipaddr: "192.168.1.1", netmask: "255.255.255.0" }), wan: S("interface", { device: "eth0.2", proto: "dhcp" }), wan6: S("interface", { device: "eth0.2", proto: "dhcpv6" }), hotspot: S("interface", { device: "br-hotspot", proto: "static", ipaddr: "10.10.10.1", netmask: "255.255.255.0" }) },
    wireless: {
      radio0: S("wifi-device", { type: "mac80211", band: "2g", channel: "6", htmode: "HT20", country: "BD" }), radio1: S("wifi-device", { type: "mac80211", band: "5g", channel: "36", htmode: "VHT80", country: "BD" }),
      default_radio0: S("wifi-iface", { device: "radio0", network: "lan", mode: "ap", ssid: "Maple House", encryption: "psk2", key: "demo-password" }), default_radio1: S("wifi-iface", { device: "radio1", network: "lan", mode: "ap", ssid: "Maple House 5G", encryption: "sae-mixed", key: "demo-password" }),
      r4hs_radio0: S("wifi-iface", { device: "radio0", network: "hotspot", mode: "ap", ssid: "WiFi Zone", encryption: "none", isolate: "1" }),
      r4hs_radio1: S("wifi-iface", { device: "radio1", network: "hotspot", mode: "ap", ssid: "WiFi Zone", encryption: "none", isolate: "1" })
    },
    dhcp: { cfg01: S("dnsmasq", { domain: "lan" }), lan: S("dhcp", { interface: "lan", start: "100", limit: "150", leasetime: "12h" }), cfg03: S("host", { name: "office-printer", mac: "A4:5D:36:10:22:7C", ip: "192.168.1.20" }) },
    firewall: { def: S("defaults", { syn_flood: "1" }), cfg01: S("zone", { name: "lan", network: ["lan"], input: "ACCEPT" }), cfg02: S("zone", { name: "wan", network: ["wan", "wan6"], input: "REJECT" }), cfg10: S("redirect", { name: "Game server", src: "wan", dest: "lan", src_dport: "25565", dest_ip: "192.168.1.42", dest_port: "25565", proto: ["tcp"], target: "DNAT" }) },
    sqm: { eth1: S("queue", { enabled: "0", interface: "eth0.2", download: "85000", upload: "10000" }) },
    system: { cfg01: S("system", { hostname: "OpenWrt", zonename: "Asia/Dhaka", timezone: "<+06>-6" }), ntp: S("timeserver", { server: ["0.openwrt.pool.ntp.org", "1.openwrt.pool.ntp.org"] }) },
    dropbear: { cfg01: S("dropbear", { PasswordAuth: "on", RootPasswordAuth: "on", Port: "22" }) },
    r4ac_ui: { appearance: S("r4ac_ui", { theme: "auto", accent: "blue", density: "comfortable", router_name: "R4AC Router" }) },
    hotspot: { main: S("hotspot", { enabled: "1", api_base: "https://hotzonewifi-webapp.vercel.app", api_key: "demo-sync-key", interface: "br-lan", sync_interval: "30", status_interval: "2", wifi_passwords: "0", wifi_iface: "r4hs_radio0 r4hs_radio1" }), qos: S("hotspot", { enabled: "1", default_download: "10240", default_upload: "2048" }) },
    nodogsplash: { cfg01: S("nodogsplash", { enabled: "1", gatewayname: "HotZone", gatewayport: "2050", checkinterval: "30", binauth: "/etc/nodogsplash/binauth.sh" }) }
  };
  const files = { "/etc/crontabs/root": "", "/etc/dropbear/authorized_keys": "" };
  const boot = Date.now() - 187400e3; let rx = 48.2e9, tx = 6.1e9, last = Date.now(), n = 100;
  const D = [["Ayla-Pixel", "3C:28:6D:5A:10:01", 101, "phy1-ap0", -48, 9.8e9], ["living-room-tv", "70:2A:D5:88:41:02", 102, "phy1-ap0", -61, 21.4e9], ["thinkpad-x1", "F8:34:41:C2:77:03", 103, "phy1-ap0", -54, 7.2e9], ["Galaxy-Tab", "9E:14:60:B3:0A:04", 104, "phy0-ap0", -72, 1.1e9], ["doorbell-cam", "2C:AA:8E:19:5F:05", 105, "phy0-ap0", -79, 3.3e9], ["desktop", "D8:BB:C1:47:E2:06", 42, null, 0, 0], ["office-printer", "A4:5D:36:10:22:7C", 20, null, 0, 0]];
  const wave = (a, b) => a * (.55 + .45 * Math.sin(Date.now() / 9000)) + b * Math.random();
  const iface = r => cfg.wireless[r];
  const up = r => iface(r).disabled !== "1";
  const link = () => cfg.wireless.r4ac_repeater;
  function call(o, m, p) {
    const k = o + "." + m, now = Date.now();
    switch (k) {
      case "session.login": return { ubus_rpc_session: "demo" };
      case "system.board": return { hostname: cfg.system.cfg01.hostname, model: "Xiaomi Mi Router 4A (100M International Edition)", board_name: "xiaomi,mi-router-4a-100m-intl", system: "MediaTek MT7628AN ver:1 eco:2", kernel: "6.12.71", release: { distribution: "OpenWrt", version: "25.12.7", target: "ramips/mt76x8" } };
      case "system.info": return { localtime: now / 1000 | 0, uptime: (now - boot) / 1000 | 0, load: [wave(9000, 7000) | 0, 9800, 7600], memory: { total: 60e6, available: 21e6 - wave(2e6, 1e6), free: 9e6, cached: 14e6 }, root: { total: 10816, used: 1420, avail: 9396 }, swap: { total: 29e6, free: 27.5e6 } };
      case "network.interface.dump": return { interface: [...(cfg.network.wwan && link() ? [{ interface: "wwan", up: link().disabled !== "1" && link().key !== "wrong-password", "ipv4-address": [{ address: link().ssid === "Same Range" ? "192.168.1.55" : "192.168.0.23", mask: 24 }] }] : []), { interface: "lan", up: true, l3_device: "br-lan", "ipv4-address": [{ address: cfg.network.lan.ipaddr, mask: 24 }] }, { interface: "wan", up: true, uptime: 187320, proto: cfg.network.wan.proto, l3_device: "eth0.2", "ipv4-address": [{ address: "203.0.113.57", mask: 24 }], "dns-server": cfg.network.wan.dns || ["203.0.113.1"], route: [{ target: "0.0.0.0", mask: 0, nexthop: "203.0.113.1" }] }] };
      case "network.device.status": { const s = (now - last) / 1000; last = now; rx += s * wave(3.4e6, 1.5e6); tx += s * wave(4e5, 3e5); return { up: true, statistics: { rx_bytes: Math.round(rx), tx_bytes: Math.round(tx) } }; }
      case "network.wireless.status": return Object.fromEntries(["radio0", "radio1"].map((r, i) => [r, { up: up(r), disabled: !up(r), config: iface(r), interfaces: up(r) ? Object.entries(cfg.wireless).filter(([, s]) => s.device === r && s.disabled !== "1").map(([id, s], j) => ({ section: id, ifname: s.mode === "sta" ? `phy${i}-sta0` : `phy${i}-ap${j}`, config: s })) : [] }]));
      case "iwinfo.info": return p.device.startsWith("phy1") ? { channel: 36, frequency: 5180, noise: -92, txpower: 20, bitrate: 780000 } : { channel: 6, frequency: 2437, noise: -88, txpower: 20, bitrate: 144400 };
      case "iwinfo.freqlist": return { results: (p.device.startsWith("phy1") ? [36, 40, 44, 48, 52, 56, 60, 64, 149, 153, 157, 161] : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]).map(c => ({ channel: c, restricted: false })) };
      case "iwinfo.assoclist": return { results: D.filter(d => d[3] === p.device).map(d => ({ mac: d[1], signal: d[4], connected_time: 9000 + d[2] * 60, rx: { rate: d[4] > -65 ? 433300 : 72200, bytes: Math.round(d[5] / 8) }, tx: { rate: d[4] > -65 ? 650000 : 65000, bytes: d[5] } })) };
      case "iwinfo.scan": return { results: (p.device.startsWith("phy1") ? [["Nora_5G", 36, -71], ["TP-Link_5G", 40, -80], ["Flat 3B", 149, -76]] : [["Nora", 6, -58], ["TP-Link_2.4", 6, -66], ["Flat 3B", 1, -71], ["", 6, -74], ["PrinterSetup", 11, -83], ["CoffeeCorner", 8, -79], ["Same Range", 3, -80]]).map((s, i) => ({ ssid: s[0], bssid: "02:00:00:00:00:0" + i, channel: s[1], signal: s[2], encryption: { enabled: i !== 4, wpa: [2], authentication: ["psk"] } })) };
      case "luci-rpc.getDHCPLeases": return { dhcp_leases: D.map(d => ({ hostname: d[0], macaddr: d[1], ipaddr: "192.168.1." + d[2], expires: 30000 })) };
      case "luci-rpc.getHostHints": return Object.fromEntries(D.map(d => [d[1], { name: d[0], ipaddrs: ["192.168.1." + d[2]] }]));
      case "r4ac.setPassword": return { result: true };
      case "rc.list": return { dropbear: { enabled: true, running: true }, nodogsplash: { start: 95, stop: 95, enabled: true, running: true }, "hotspot-sync": { start: 99, stop: 10, enabled: false, running: false } };
      case "uci.get": if (!cfg[p.config]) throw new UbusError(4); return { values: structuredClone(cfg[p.config]) };
      case "uci.add": cfg[p.config][p.name || "cfg" + ++n] = S(p.type, p.values); return {};
      case "uci.set": Object.assign(cfg[p.config][p.section] ||= {}, p.values); return {};
      case "uci.delete": if (p.options) p.options.forEach(x => delete cfg[p.config][p.section]?.[x]); else delete cfg[p.config][p.section]; return {};
      case "file.stat": return { type: "file" };
      case "iwinfo.txpowerlist": return { results: [5, 11, 14, 17, 20].map(d => ({ dbm: d, mw: Math.round(10 ** (d / 10)) })) };
      case "file.read": return { data: files[p.path] || "" };
      case "file.write": files[p.path] = p.data; return {};
      case "file.exec": return exec(p.command, p.params || []);
      case "system.validate_firmware_image": return { valid: true, forceable: true, allow_backup: true };
      case "session.access": return { access: true };
    }
    return {};
  }
  function exec(c, a) {
    const h = a[a.length - 1], ok = stdout => ({ code: 0, stdout });
    if (c.endsWith("swconfig")) return ok("\tlink: port:0 link:up speed:100baseT full-duplex\n\tlink: port:2 link:down\n\tlink: port:4 link:up speed:100baseT full-duplex\n");
    if (c.endsWith("hotspot-passwords")) return ok(a[0] === "setup" ? "secured r4hs_radio0\nsecured r4hs_radio1\n" : "");
    if (c.endsWith("ping")) return ok(`PING ${h}: 56 data bytes\n` + [0, 1, 2, 3].map(i => `64 bytes from ${h}: seq=${i} ttl=57 time=${(9 + Math.random() * 6).toFixed(3)} ms\n`).join("") + `\n--- ${h} ping statistics ---\n4 packets transmitted, 4 packets received, 0% packet loss\nround-trip min/avg/max = 9.214/11.870/14.602 ms\n`);
    if (c.endsWith("traceroute")) return ok(`traceroute to ${h}, 12 hops max\n 1  203.0.113.1  2.104 ms\n 2  198.51.100.9  6.880 ms\n 3  ${h}  11.412 ms\n`);
    if (c.endsWith("nslookup")) return ok(`Server:  127.0.0.1\nAddress: 127.0.0.1:53\n\nName:    ${a[0]}\nAddress: 198.51.100.80\n`);
    if (c.endsWith("ip")) return ok(D.map(d => `192.168.1.${d[2]} dev br-lan lladdr ${d[1].toLowerCase()} ${d[0] === "office-printer" ? "STALE" : "REACHABLE"}`).join("\n"));
    if (c.endsWith("logread")) return ok(["daemon.notice netifd: Interface 'wan' is now up", "daemon.info dnsmasq-dhcp[1]: DHCPACK(br-lan) 192.168.1.101 3c:28:6d:5a:10:01 Ayla-Pixel", "daemon.notice hostapd: phy1-ap0: AP-STA-CONNECTED 3c:28:6d:5a:10:01", "daemon.warn odhcpd[1]: No default route present, setting ra_lifetime to 0!", "authpriv.warn dropbear[2214]: Bad password attempt for 'root' from 192.168.1.42:51812", "daemon.info hostapd: phy0-ap0: STA 9e:14:60:b3:0a:04 IEEE 802.11: associated"].map((l, i) => `Fri Dec 25 1${i}:04:2${i} 2026 ${l}`).join("\n"));
    return ok("");
  }
  return {
    async call(o, m, p) { await sleep(m === "scan" ? 900 : 25); return structuredClone(call(o, m, p)); },
    async upload(path, file, cb) { for (let i = 1; i <= 5; i++) { await sleep(120); cb(i / 5); } return { size: file.size, sha256sum: "d3".repeat(32) }; }
  };
})();
