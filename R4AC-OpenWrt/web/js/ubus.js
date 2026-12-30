/* ubus JSON-RPC client. Every call checks the ubus status code, so failures surface as errors. */
"use strict";
const NO_SESSION = "00000000000000000000000000000000";
const UBUS_STATUS = ["OK", "Invalid command", "Invalid argument", "Method not found", "Not found", "No data",
  "Permission denied", "Timed out", "Not supported", "Unknown error", "Connection failed"];

class UbusError extends Error {
  constructor(code, what) {
    super((UBUS_STATUS[code] || "Error " + code) + (what ? " (" + what + ")" : ""));
    this.code = code;
  }
}

const Api = {
  sid: sessionStorage.getItem("r4ac_sid"),
  noPassword: sessionStorage.getItem("r4ac_nopass") === "1",
  mock: null,            // set by mock.js in demo mode
  onExpired: () => {},
  nextId: 1,

  async raw(sid, obj, method, params, timeout = 35000) {
    if (this.mock) return this.mock.call(obj, method, params);
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeout);
    try {
      const r = await fetch("/ubus", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: ctl.signal,
        body: JSON.stringify({ jsonrpc: "2.0", id: this.nextId++, method: "call", params: [sid, obj, method, params] })
      });
      if (!r.ok) throw new Error("Router returned HTTP " + r.status);
      const j = await r.json();
      if (j.error) throw new UbusError(j.error.code === -32002 ? 6 : 9, obj + "." + method);
      const [code, data] = j.result || [9];
      if (code) throw new UbusError(code, obj + "." + method);
      return data || {};
    } finally { clearTimeout(t); }
  },

  async call(obj, method, params = {}, timeout) {
    try {
      return await this.raw(this.sid || NO_SESSION, obj, method, params, timeout);
    } catch (e) {
      // "Permission denied" means either a missing right or an expired session: find out which.
      if (e.code === 6 && !this.mock) {
        const alive = await this.raw(this.sid || NO_SESSION, "session", "access",
          { scope: "ubus", object: "session", function: "access" }).then(r => r.access, () => false);
        if (!alive) { this.clear(); this.onExpired(); }
      }
      throw e;
    }
  },
  /* For optional data: returns the fallback instead of throwing. */
  try(obj, method, params, fallback = {}) { return this.call(obj, method, params).catch(() => fallback); },

  /* Throttle for wrong passwords: waiting grows with each failure, so guessing through
     this page is slow. A probe (does this router have a password yet?) never counts. */
  _fails: 0,
  _lockedUntil: 0,
  async login(password, opts = {}) {
    const probe = !!opts.probe;
    const now = Date.now();
    if (!probe && now < this._lockedUntil) {
      const wait = Math.ceil((this._lockedUntil - now) / 1000);
      const e = new Error("Too many wrong passwords. Try again in " + wait + " second" + (wait === 1 ? "" : "s") + ".");
      e.throttled = true;
      throw e;
    }
    try {
      const r = await this.raw(NO_SESSION, "session", "login", { username: "root", password, timeout: 900 });
      if (!r.ubus_rpc_session) throw new UbusError(6);
      this._fails = 0;
      this._lockedUntil = 0;
      this.sid = r.ubus_rpc_session;
      this.noPassword = password === "";
      sessionStorage.setItem("r4ac_sid", this.sid);
      sessionStorage.setItem("r4ac_nopass", this.noPassword ? "1" : "0");
    } catch (e) {
      // Only a refusal counts: a dropped connection must not lock anyone out.
      if (!probe && e instanceof UbusError && e.code === 6) {
        this._fails += 1;
        this._lockedUntil = Date.now() + Math.min(30000, 500 * 2 ** Math.min(this._fails, 6));
      }
      throw e;
    }
  },
  clear() { this.sid = null; sessionStorage.removeItem("r4ac_sid"); sessionStorage.removeItem("r4ac_nopass"); },
  async logout() { await this.raw(this.sid || NO_SESSION, "session", "destroy", {}).catch(() => {}); this.clear(); },

  /* ---- UCI ---- */
  async config(name) {
    const r = await this.call("uci", "get", { config: name });
    return Object.entries(r.values || {}).map(([id, s]) => ({ ...s, id, type: s[".type"] }));
  },
  configOr(name) { return this.config(name).catch(() => []); },

  async stage(ops) {
    for (const o of ops) {
      if (o.op === "delete") {
        await this.call("uci", "delete", { config: o.config, section: o.section, ...(o.options ? { options: o.options } : {}) })
          .catch(e => { if (e.code !== 4) throw e; });
        continue;
      }
      const values = {}, empty = [];
      for (const [k, v] of Object.entries(o.values || {})) {
        if (v === "" || v == null || (Array.isArray(v) && !v.length)) empty.push(k); else values[k] = v;
      }
      if (o.op === "add") {
        await this.call("uci", "add", { config: o.config, type: o.type, ...(o.name ? { name: o.name } : {}), values });
      } else {
        if (Object.keys(values).length) await this.call("uci", "set", { config: o.config, section: o.section, values });
        for (const k of empty) await this.call("uci", "delete", { config: o.config, section: o.section, options: [k] })
          .catch(e => { if (e.code !== 4) throw e; });
      }
    }
  },
  async revert(ops) {
    for (const c of new Set(ops.map(o => o.config))) await this.call("uci", "revert", { config: c }).catch(() => {});
  },
  /* Apply with rollback: the router undoes everything unless this browser can still reach it. */
  async apply(ops, { timeout = 30, onTick = () => {}, verify = null, failed = "" } = {}) {
    try { await this.stage(ops); } catch (e) { await this.revert(ops); throw e; }
    try { await this.call("uci", "apply", { rollback: true, timeout }); }
    catch (e) {
      if (e.code === 5) return;                       // nothing changed
      if (e instanceof UbusError) { await this.revert(ops); throw e; }
      // the network dropped during apply: carry on and try to confirm
    }
    const end = Date.now() + timeout * 1000;
    await sleep(this.mock ? 500 : 4000);
    while (Date.now() < end) {
      onTick(Math.ceil((end - Date.now()) / 1000));
      if (verify) {
        let ready = false;
        try { ready = await verify(); }
        catch (e) {
          if (e.stop) { await this.raw(this.sid, "uci", "rollback", {}, 5000).catch(() => {}); throw e; }
        }
        if (!ready) { await sleep(this.mock ? 50 : 2000); continue; }
      }
      try { await this.raw(this.sid, "uci", "confirm", {}, 3000); return; }
      catch (e) { if (e.code === 5) break; }
      await sleep(1000);
    }
    throw new Error(failed || "The router could not be reached after the change, so it restored the previous settings.");
  },
  /* For a change of the router's own address, where rollback could never be confirmed. */
  async applyNow(ops) {
    try { await this.stage(ops); } catch (e) { await this.revert(ops); throw e; }
    await this.raw(this.sid, "uci", "apply", { rollback: false }, 5000).catch(e => { if (e instanceof UbusError && e.code !== 5) throw e; });
  },

  /* ---- Files and commands ---- */
  exec(command, params = [], timeout) { return this.call("file", "exec", { command, params }, timeout); },
  async read(path) {
    try { return (await this.call("file", "read", { path })).data || ""; }
    catch (e) { if (e.code === 4 || e.code === 5) return ""; throw e; }
  },
  write(path, data, mode = 384) { return this.call("file", "write", { path, data, mode }); },
  async upload(path, file, onProgress) {
    if (this.mock) return this.mock.upload(path, file, onProgress);
    const fd = new FormData();
    fd.append("sessionid", this.sid); fd.append("filename", path); fd.append("filedata", file);
    return new Promise((res, rej) => {
      const x = new XMLHttpRequest();
      x.open("POST", "/cgi-bin/cgi-upload");
      x.upload.onprogress = e => e.lengthComputable && onProgress(e.loaded / e.total);
      x.onerror = () => rej(new Error("Upload failed: connection lost"));
      x.onload = () => {
        let j; try { j = JSON.parse(x.responseText); } catch { return rej(new Error("Upload failed: HTTP " + x.status)); }
        j.failure ? rej(new Error("Upload failed: " + (j.failure[1] || "router refused the file"))) : res(j);
      };
      x.send(fd);
    });
  }
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
