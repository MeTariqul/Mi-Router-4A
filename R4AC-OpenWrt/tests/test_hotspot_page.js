// Renders the Hotspot page against the demo router, and checks that hotspot settings live only there.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const BUNDLE = ["ubus.js", "qr.js", "ui.js", "data.js", "mock.js", "pages.js"]
  .map(n => fs.readFileSync(path.join(__dirname, "..", "web", "js", n), "utf8")).join("\n;\n");

/* Runs the browser scripts in a fresh realm with just the globals they touch while rendering. */
async function render(page) {
  const store = {};
  const realm = {
    console, setTimeout, clearTimeout, structuredClone,
    sessionStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
    localStorage: { getItem: () => null, setItem() {} }
  };
  vm.createContext(realm);
  const run = `(async () => { await Api.login("demo"); return flat(await Pages.${page}()); })()`;
  return vm.runInContext(BUNDLE + "\n" + run, realm, { filename: "r4ac-bundle.js" });
}

test("every hotspot setting is on the Hotspot page", async () => {
  const out = await render("hotspot");
  for (const what of [
    "Hotspot service", "Hotspot on",                                              // the simple master switch
    "On this router", "Login page and blocking", "Link to the web app",   // service status and controls
    "HotZone web app", "Web app address", "Sync key", "Fetch new vouchers", "Send status",
    "Login page (NoDogSplash)", "Portal on", "Name on the login page", "Login page port", "Check plans",
    "Speed limit for customers", "Download", "Upload",
    "Customer Wi-Fi", "network name", "A different password for each voucher", "Signup password",
    "How customers get online"
  ]) assert.ok(out.includes(what), "the Hotspot page is missing: " + what);

  // The two services can be controlled from here, and one that is off at boot says so.
  assert.ok(out.includes('data-act="hsRun"'), "services cannot be started or stopped");
  assert.ok(out.includes('data-act="hsBoot"'), "a service that is off at boot cannot be fixed from here");
  for (const form of ["hsMaster", "hsConn", "hsPortal", "hsQos", "hsWifi", "hsPass"]) assert.ok(out.includes(`data-form="${form}"`), "missing form " + form);
  // The demo router has the login page on but the link to the web app off, so the switch says it can fix that.
  assert.ok(out.includes("link to the web app is off"), "the switch does not explain a half-running hotspot");
});

test("the customer Wi-Fi is not set up on the Wi-Fi page", async () => {
  const wifi = await render("wifi");
  assert.ok(wifi.includes("Guest Wi-Fi"), "the home Guest Wi-Fi stays where it was");
  assert.ok(!wifi.includes("WiFi Zone"), "the hotspot Wi-Fi leaked onto the Wi-Fi page");
});
