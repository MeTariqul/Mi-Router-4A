// Run: node --test tests/*.js
const test = require("node:test");
const assert = require("node:assert");
const d = require("../web/js/data.js");

const wifi = (o = {}) => ({ id: "w", type: "wifi-iface", device: "radio0", ssid: "Home", encryption: "sae-mixed", key: "long-random-key", ...o });

test("secure setup scores 100", () => {
  assert.strictEqual(d.audit({ noPassword: false, wireless: [wifi()] }).score, 100);
});
test("open Wi-Fi, no router password and exposed SSH are reported, worst first", () => {
  const r = d.audit({ noPassword: true, wireless: [wifi({ encryption: "none" })], firewall: [{ type: "redirect", src: "wan", src_dport: "20-30", name: "x" }] });
  assert.deepStrictEqual(r.findings.map(f => f.sev), ["bad", "bad", "warn"]);
  assert.strictEqual(r.score, 40);
});
test("disabled networks and rules are ignored", () => {
  const r = d.audit({ noPassword: false, wireless: [wifi({ encryption: "none", disabled: "1" })], firewall: [{ type: "redirect", src: "wan", src_dport: "22", enabled: "0" }] });
  assert.strictEqual(r.findings.length, 0);
});
test("bedtime across midnight becomes two rules on shifted days", () => {
  const rules = d.Ops.schedule({ id: "a1", name: "Bed", macs: ["AA:BB:CC:DD:EE:FF"], from: "21:00", to: "07:00", days: ["Sat"] }).filter(o => o.op === "add");
  assert.deepStrictEqual(rules.map(r => [r.values.start_time, r.values.stop_time, r.values.weekdays]), [["21:00:00", "23:59:59", ["Sat"]], ["00:00:00", "07:00:00", ["Sun"]]]);
  const fw = rules.map(r => ({ id: r.name, ...r.values }));
  assert.deepStrictEqual([d.Ops.parseSchedules(fw)[0].from, d.Ops.parseSchedules(fw)[0].to], ["21:00", "07:00"]);
});
test("cron editing keeps the user's own lines", () => {
  const before = "0 1 * * * /root/mine.sh\n";
  const on = d.buildCron(before, { reboot: { time: "04:05", day: "1" } });
  assert.match(on, /^0 1 \* \* \* \/root\/mine\.sh\n5 4 \* \* 1 sleep 70 && touch \/etc\/banner && reboot #r4ac-reboot\n$/);
  assert.deepStrictEqual(d.parseCron(on).reboot, { time: "04:05", day: "1" });
  assert.strictEqual(d.buildCron(on, { reboot: false }), before);
});
test("input checks reject bad values", () => {
  assert.ok(d.isPort("80") && d.isPort("5000-5010") && !d.isPort("0") && !d.isPort("70000") && !d.isPort("9-1"));
  assert.ok(d.isIp("192.168.1.1") && !d.isIp("300.1.1.1"));
  assert.ok(d.isDomain("example.com") && !d.isDomain("bad/path.com"));
  assert.ok(!d.isHost("a; reboot") && !d.isHost("-f") && !d.isHost("$(id)"));
});
test("channel advice avoids the busy channel", () => {
  const scan = [{ channel: 6, signal: -50 }, { channel: 6, signal: -60 }, { channel: 1, signal: -85 }];
  assert.strictEqual(d.channelLoad(scan, [1, 6, 11], "2g").best, 11);
});
test("guest network is isolated from the home network", () => {
  const ops = d.Ops.guest({ on: true, ssid: "G", key: "12345678x", radios: ["radio0"], wireless: [], network: [], firewall: [], lanIp: "192.168.1.1" });
  const zone = ops.find(o => o.name === "r4ac_guest_zone").values;
  assert.deepStrictEqual([zone.input, zone.forward], ["REJECT", "REJECT"]);
  assert.strictEqual(ops.find(o => o.name === "r4ac_guest_radio0").values.isolate, "1");
  assert.ok(!ops.some(o => o.values?.src === "guest" && o.values?.dest === "lan"));
});
test("watchdog cron line round-trips and can be removed", () => {
  const on = d.buildCron("", { watch: { reboot: true } });
  assert.strictEqual(on, "*/2 * * * * sh /usr/sbin/r4ac-watchdog reboot #r4ac-watch\n");
  assert.deepStrictEqual(d.parseCron(on).watch, { reboot: true });
  assert.strictEqual(d.buildCron(on, { watch: false }), "");
});
test("smart queue and fast routing are never both on", () => {
  const ops = d.Ops.speed({ offload: true, sqm: true, fw: [{ id: "def", type: "defaults" }], queue: { id: "eth1" }, down: 45, up: 9, wanDev: "eth0.2" });
  assert.strictEqual(ops[0].values.flow_offloading, "0");
  assert.deepStrictEqual([ops[1].values.enabled, ops[1].values.download, ops[1].values.interface], ["1", "45000", "eth0.2"]);
});
test("repeater joins the other Wi-Fi as an internet source and can be removed", () => {
  const firewall = [{ id: "z", type: "zone", name: "wan", network: ["wan", "wan6"] }];
  const ops = d.Ops.repeater({ radio: "radio0", ssid: "Up", key: "secret123", encryption: "psk2", channel: 11, wireless: [], network: [], firewall });
  assert.strictEqual(ops.find(o => o.name === "r4ac_repeater").values.mode, "sta");
  assert.strictEqual(ops.find(o => o.section === "radio0").values.channel, "11");
  assert.deepStrictEqual(ops.find(o => o.config === "firewall").values.network, ["wan", "wan6", "wwan"]);
  const off = d.Ops.stopRepeater([{ ...firewall[0], network: ["wan", "wwan"] }]);
  assert.deepStrictEqual(off.find(o => o.config === "firewall").values.network, ["wan"]);
});
test("only sign-in types the router supports are offered", () => {
  assert.strictEqual(d.joinEncryption({ enabled: false }), "none");
  assert.strictEqual(d.joinEncryption({ enabled: true, wpa: [2, 3], authentication: ["psk", "sae"] }), "psk2");
  assert.strictEqual(d.joinEncryption({ enabled: true, wpa: [3], authentication: ["sae"] }), "sae");
  assert.strictEqual(d.joinEncryption({ enabled: true, wpa: [2], authentication: ["802.1x"] }), null);
});
test("the customer Wi-Fi is judged on the Hotspot page, not in the home Wi-Fi check", () => {
  const hotspot = { id: "r4hs_radio0", type: "wifi-iface", device: "radio0", ssid: "WiFi Zone", encryption: "none", network: "hotspot" };
  const byNetwork = { id: "cfg99", type: "wifi-iface", device: "radio1", ssid: "Zone", encryption: "none", network: ["hotspot"] };
  assert.strictEqual(d.audit({ noPassword: false, wireless: [wifi(), hotspot, byNetwork] }).score, 100);
  assert.strictEqual(d.audit({ noPassword: false, wireless: [hotspot, byNetwork] }).findings.length, 0);
  // the home Wi-Fi is still checked
  assert.strictEqual(d.audit({ noPassword: false, wireless: [wifi({ encryption: "none" })] }).findings.length, 1);
});
test("private and provider-shared addresses are recognised", () => {
  for (const ip of ["192.168.0.102", "10.1.2.3", "100.72.0.9", "172.20.0.1"]) assert.ok(d.isPrivateIp(ip), ip);
  for (const ip of ["203.0.113.5", "100.200.0.1", "172.32.0.1", ""]) assert.ok(!d.isPrivateIp(ip), ip);
});
test("an internet side in the home range is reported as a clash", () => {
  assert.ok(d.subnetClash("192.168.1.1", "255.255.255.0", "192.168.1.55", "255.255.255.0"));
  assert.ok(d.subnetClash("192.168.1.1", "255.255.255.0", "192.168.0.9", d.prefixMask(16)));
  assert.ok(!d.subnetClash("192.168.1.1", "255.255.255.0", "192.168.0.102", "255.255.255.0"));
});
test("the newest PPPoE result decides the message", () => {
  assert.match(d.pppoeReason("pppd[1]: CHAP authentication failed"), /username or password/);
  assert.match(d.pppoeReason("pppd[1]: Timeout waiting for PADO packets"), /did not answer/);
  assert.strictEqual(d.pppoeReason("pppd[1]: CHAP authentication failed\npppd[2]: local  IP address 10.0.0.2"), "");
});
test("device names cannot become spreadsheet formulas", () => {
  assert.strictEqual(d.csv([['=HYPERLINK("x")', "a,b"]]), '"\'=HYPERLINK(""x"")","a,b"\r\n');
});
test("the support report holds no passwords, keys or voucher lines", () => {
  const out = d.supportReport({ info: {}, configs: { wireless: [{ ssid: "Home", key: "wifisecret99" }], network: [{ username: "isp-me", password: "isp-secret" }] },
    log: "daemon: joined with wifisecret99\nhotspot: voucher ABC-123\nhostapd: 3c:28:6d:5a:10:01 associated" });
  for (const secret of ["wifisecret99", "isp-secret", "isp-me", "ABC-123", "5a:10:01"]) assert.ok(!out.includes(secret), secret);
  assert.ok(out.includes("Home") && out.includes("3c:28:6d:xx:xx:xx"));
});
test("DMZ, pause and firewall protection build the expected rules", () => {
  assert.strictEqual(d.Ops.dmz("").length, 1);
  assert.strictEqual(d.Ops.dmz("192.168.1.9")[1].values.dest_ip, "192.168.1.9");
  assert.ok(d.audit({ noPassword: false, firewall: [{ id: "r4ac_dmz", type: "redirect", src: "wan" }] }).findings.some(f => /fully open/.test(f.title)));
  const off = d.Ops.protect({ fw: [{ id: "def", type: "defaults", syn_flood: "1" }, { id: "c1", type: "rule", name: "Allow-Ping" }], syn: true, invalid: false, ping: false });
  assert.deepStrictEqual([off[0].values.syn_flood, off[1].values.enabled], ["1", "0"]);
});
test("log filters by topic and severity", () => {
  assert.ok(d.logMatch("daemon.warn dnsmasq: failed", "all", true));
  assert.ok(!d.logMatch("daemon.info hostapd: associated", "wifi", true));
  assert.ok(d.logMatch("authpriv.warn dropbear: Bad password attempt", "security"));
});
test("switch port lines from swconfig are read", () => {
  assert.deepStrictEqual(d.parseSwconfig("\tlink: port:0 link:up speed:100baseT full-duplex \n\tlink: port:1 link:down\n"), [{ port: 0, link: true, speed: 100 }, { port: 1, link: false, speed: 0 }]);
});
