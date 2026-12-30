// The real network path of ubus.js, against faked router replies.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

function client(reply) {
  const store = {}, calls = [];
  const sessionStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
  const fetch = async (url, o) => { const [sid, obj, method, args] = JSON.parse(o.body).params; calls.push({ sid, obj, method, args }); return { ok: true, json: async () => reply(obj, method, args, sid) }; };
  const src = fs.readFileSync(path.join(__dirname, "../web/js/ubus.js"), "utf8");
  const api = new Function("sessionStorage", "fetch", src + "; return { Api, UbusError };")(sessionStorage, fetch);
  return { ...api, calls };
}
const ok = data => ({ result: [0, data] });

test("a wrong password is an error, not a silent success", async () => {
  const { Api } = client(() => ({ result: [6] }));
  await assert.rejects(Api.login("nope"), e => e.code === 6);
  assert.strictEqual(Api.sid, null);
});
test("wrong passwords are throttled, and the password probe is not", async () => {
  const { Api } = client(() => ({ result: [6] }));
  await assert.rejects(Api.login("", { probe: true }), e => e.code === 6);   // does this router have a password yet?
  await assert.rejects(Api.login("nope"), e => e.code === 6);                // first real try still goes through
  await assert.rejects(Api.login("nope"), e => e.throttled === true);        // now it waits
  assert.ok(Api._lockedUntil > Date.now());
});
test("an expired session signs the user out", async () => {
  const { Api } = client(() => ({ error: { code: -32002, message: "Access denied" } }));
  let expired = false; Api.sid = "old"; Api.onExpired = () => { expired = true; };
  await assert.rejects(Api.call("system", "info"));
  assert.ok(expired);
});
test("section type is kept when a section also has an option called type", async () => {
  const { Api } = client(() => ok({ values: { radio0: { ".type": "wifi-device", type: "mac80211" } } }));
  assert.strictEqual((await Api.config("wireless"))[0].type, "wifi-device");
});
test("a failed change is reverted", async () => {
  const { Api, calls } = client((obj, method) => method === "set" ? { result: [2] } : ok({}));
  await assert.rejects(Api.apply([{ op: "set", config: "network", section: "lan", values: { a: "1" } }]));
  assert.ok(calls.some(c => c.method === "revert"));
  assert.ok(!calls.some(c => c.method === "apply"));
});
test("apply uses rollback and then confirms", async () => {
  const { Api, calls } = client(() => ok({}));
  Api.sid = "s"; Api.mock = null;
  global.sleep = async () => {};
  await Api.apply([{ op: "set", config: "system", section: "s", values: { a: "1" } }]);
  assert.deepStrictEqual(calls.map(c => c.method), ["set", "apply", "confirm"]);
  assert.strictEqual(calls[1].args.rollback, true);
});
test("a link that never works is not confirmed, so the router rolls back", async () => {
  const { Api, calls } = client(() => ok({}));
  Api.sid = "s"; global.sleep = () => new Promise(r => setTimeout(r, 100));
  await assert.rejects(Api.apply([{ op: "set", config: "wireless", section: "x", values: { a: "1" } }], { timeout: 1, verify: async () => false, failed: "no link" }), /no link/);
  assert.ok(!calls.some(c => c.method === "confirm"));
});
test("a clash found while checking rolls back at once", async () => {
  const { Api, calls } = client(() => ok({}));
  Api.sid = "s"; global.sleep = async () => {};
  const verify = async () => { throw Object.assign(new Error("same range"), { stop: true }); };
  await assert.rejects(Api.apply([{ op: "set", config: "wireless", section: "x", values: { a: "1" } }], { verify }), /same range/);
  assert.deepStrictEqual(calls.map(c => c.method), ["set", "apply", "rollback"]);
});
