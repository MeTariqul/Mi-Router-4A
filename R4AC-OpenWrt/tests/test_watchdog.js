// Runs the watchdog shell script with fake ping, ifup, reboot and uptime.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const sh = process.platform === "win32" ? "bash" : "sh";
const posix = p => p.replace(/\\/g, "/");

function run({ online, runs, uptime = 7200, args = "" }) {
  const dir = posix(fs.mkdtempSync(path.join(os.tmpdir(), "wd-")));
  fs.writeFileSync(dir + "/uptime", uptime + ".00 0.00\n");
  const script = fs.readFileSync(path.join(__dirname, "../overlay/usr/sbin/r4ac-watchdog"), "utf8")
    .replace(/\r/g, "").replace("/tmp/r4ac-watchdog", dir + "/state").replace("/proc/uptime", dir + "/uptime");
  fs.writeFileSync(dir + "/wd.sh", script);
  const harness = `ping() { return ${online ? 0 : 1}; }; ifup() { echo "ifup $1"; }; reboot() { echo reboot; }; logger() { :; }
i=0; while [ $i -lt ${runs} ]; do (set -- ${args}; . "${dir}/wd.sh"); i=$((i+1)); done`;
  const r = spawnSync(sh, ["-c", harness], { encoding: "utf8" });
  assert.strictEqual(r.stderr, "");
  return r.stdout.split("\n").filter(Boolean);
}

test("does nothing while the internet works", () => assert.deepStrictEqual(run({ online: true, runs: 12, args: "reboot" }), []));
test("restarts the port on the 3rd and 8th failure", () => assert.deepStrictEqual(run({ online: false, runs: 9 }), ["ifup wan", "ifup wwan", "ifup wan", "ifup wwan"]));
test("reboots only when allowed", () => assert.ok(!run({ online: false, runs: 12 }).includes("reboot")));
test("reboots after ten failures when allowed", () => assert.ok(run({ online: false, runs: 10, args: "reboot" }).includes("reboot")));
test("never reboots within an hour of starting", () => assert.ok(!run({ online: false, runs: 15, uptime: 600, args: "reboot" }).includes("reboot")));

function repeater({ up, runs, paused = false, wifiOn = true }) {
  const dir = posix(fs.mkdtempSync(path.join(os.tmpdir(), "rp-")));
  const script = fs.readFileSync(path.join(__dirname, "../overlay/usr/sbin/r4ac-repeater"), "utf8").replace(/\r/g, "").replace("/tmp/r4ac-repeater", dir + "/state");
  fs.writeFileSync(dir + "/rp.sh", script);
  if (paused) fs.writeFileSync(dir + "/paused", "1");
  const harness = `uci() { case "$*" in
  "-q get wireless.r4ac_repeater.device") echo radio0;;
  "-q get wireless.r4ac_repeater.r4ac_paused") [ -f ${dir}/paused ] && echo 1;;
  "-q get wireless.r4ac_repeater.disabled") [ -f ${dir}/paused ] && echo 1;;
  "set wireless.r4ac_repeater.r4ac_paused=1") touch ${dir}/paused; echo pause;;
  "set wireless.r4ac_repeater.disabled=0") rm -f ${dir}/paused; echo resume;;
  esac; }
ubus() { :; }; jsonfilter() { case "$2" in '@.up') echo ${up};; *) echo ${wifiOn};; esac; }; ifstatus() { :; }; wifi() { :; }; logger() { :; }
i=0; while [ $i -lt ${runs} ]; do (. "${dir}/rp.sh"); i=$((i+1)); done`;
  const r = spawnSync(sh, ["-c", harness], { encoding: "utf8" });
  assert.strictEqual(r.stderr, "");
  return r.stdout.split("\n").filter(Boolean);
}
test("repeater link is left alone while it works", () => assert.deepStrictEqual(repeater({ up: true, runs: 8 }), []));
test("repeater link is paused on the third failure", () => assert.deepStrictEqual(repeater({ up: false, runs: 3 }), ["pause"]));
test("paused repeater link is retried after ten checks", () => assert.deepStrictEqual(repeater({ up: false, runs: 10, paused: true }), ["resume"]));
test("nothing happens while Wi-Fi is switched off", () => assert.deepStrictEqual(repeater({ up: false, runs: 8, wifiOn: false }), []));
