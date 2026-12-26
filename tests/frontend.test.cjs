const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const appPath = path.resolve(__dirname, "../app.js");
const source = fs.readFileSync(appPath, "utf8");

function browser() {
  const elements = new Map();
  const storage = new Map();
  const requests = [];
  let failure = null;
  let incident = {
    id: 7, title: "Test incident", description: "Test description",
    service_name: "API", creator_name: "Admin", assignee_name: null,
    assigned_to: null, priority: "HIGH", status: "OPEN",
    created_at: "2026-01-01T10:00:00Z", resolved_at: null
  };

  function element() {
    return {
      children: [], fields: {}, style: {}, hidden: true,
      textContent: "", error: false,
      classList: { toggle(name, value) { this[name] = value; } },
      append(...children) { this.children.push(...children); },
      replaceChildren() { this.children = []; },
      addEventListener(name, callback) { this["on" + name] = callback; },
      reset() { this.fields = {}; },
      scrollIntoView() {}
    };
  }

  function get(id) {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  }

  function response(data, status = 200) {
    return { ok: status < 400, status, json: async () => data };
  }

  async function fetch(url, options = {}) {
    const method = options.method || "GET";
    const body = options.body ? JSON.parse(options.body) : undefined;
    requests.push({ url, method, body, headers: options.headers });

    if (failure && url.startsWith(failure.prefix)) {
      const current = failure;
      failure = null;
      return response({ detail: current.message }, current.status);
    }
    if (url === "/health") return response({ phase: 2 });
    if (url === "/api/auth/login") {
      return response({ access_token: "local-test-session" });
    }
    if (url === "/api/auth/me") {
      return response({ id: 1, name: "Admin", role: "ADMIN" });
    }
    if (url === "/api/services") return response([{ id: 1, name: "API" }]);
    if (url === "/api/technicians") return response([{ id: 9, name: "Tech" }]);
    if (url === "/api/stats") {
      return response({
        total: 1, by_status: { OPEN: 1 }, resolved: 0,
        by_priority: { HIGH: 1 }, by_service: [{ name: "API", total: 1 }],
        critical_unresolved: [], mean_resolution_hours: null
      });
    }
    if (url.startsWith("/api/incidents?")) return response([{ ...incident }]);
    if (url === "/api/incidents" && method === "POST") {
      return response({ id: 8 }, 201);
    }
    if (url === "/api/incidents/7/history") return response([]);
    if (url === "/api/incidents/7" && method === "PATCH") {
      incident = { ...incident, ...body };
      return response({ ...incident });
    }
    if (url === "/api/incidents/7") return response({ ...incident });
    throw new Error("Unexpected API request: " + method + " " + url);
  }

  const context = vm.createContext({
    document: { getElementById: get, createElement: element },
    sessionStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, String(value)),
      removeItem: key => storage.delete(key)
    },
    URLSearchParams,
    FormData: class {
      constructor(form) { this.entries = Object.entries(form.fields); }
      [Symbol.iterator]() { return this.entries[Symbol.iterator](); }
    },
    fetch
  });

  vm.runInContext(source, context, { filename: appPath });

  const flush = () => new Promise(resolve => setImmediate(resolve));
  async function submit(id, fields) {
    const form = get(id);
    form.fields = fields;
    let prevented = false;
    form.onsubmit({ target: form, preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
    await flush();
  }

  async function click(id) {
    get(id).onclick();
    await flush();
  }

  return {
    get, storage, requests, flush, submit, click,
    fail(prefix, status, message) { failure = { prefix, status, message }; }
  };
}

test("login, lists, filters, pagination, create, update and logout", async () => {
  const b = browser();
  await b.flush();
  assert.equal(b.requests[0].url, "/health");

  await b.submit("login-form", { username: "admin", password: "example" });
  assert.equal(b.storage.get("cloudguard_token"), "local-test-session");
  assert.equal(b.get("workspace").hidden, false);
  assert.equal(b.get("dashboard").hidden, false);
  assert.equal(b.get("incident-rows").children.length, 1);
  assert.equal(b.requests.find(r => r.url === "/api/auth/me")
    .headers.Authorization, "Bearer local-test-session");

  await b.click("reload");
  await b.submit("filter-form", { status: "OPEN" });
  assert.ok(b.requests.some(r => r.url.includes("status=OPEN")));
  await b.click("next");
  assert.equal(b.get("page-label").textContent, "Page 2");
  await b.click("prev");
  assert.equal(b.get("page-label").textContent, "Page 1");

  await b.submit("create-form", {
    title: "New incident", description: "Test", service_id: "1",
    priority: "HIGH"
  });
  const created = b.requests.find(r => r.method === "POST" && r.url === "/api/incidents");
  assert.equal(created.body.service_id, 1);
  assert.equal(created.body.title, "New incident");

  const row = b.get("incident-rows").children[0];
  row.children[0].children[0].onclick();
  await b.flush();
  assert.equal(b.get("detail-panel").hidden, false);
  assert.match(b.get("detail-title").textContent, /Test incident/);

  await b.submit("update-form", { assigned_to: "", priority: "HIGH", status: "OPEN" });
  assert.equal(b.requests.filter(r => r.method === "PATCH").length, 0);

  await b.submit("update-form", {
    assigned_to: "9", priority: "CRITICAL", status: "IN_PROGRESS"
  });
  const updated = b.requests.find(r => r.method === "PATCH");
  assert.deepEqual(updated.body, {
    assigned_to: 9, priority: "CRITICAL", status: "IN_PROGRESS"
  });

  await b.click("close-detail");
  assert.equal(b.get("detail-panel").hidden, true);

  await b.click("logout");
  assert.equal(b.storage.has("cloudguard_token"), false);
  assert.equal(b.get("workspace").hidden, true);
  assert.equal(b.get("login-page").hidden, false);
});

test("rejected authentication and expired sessions show errors", async () => {
  const b = browser();
  await b.flush();

  b.fail("/api/auth/login", 403, "Invalid credentials");
  await b.submit("login-form", { username: "admin", password: "wrong" });
  assert.equal(b.get("notice").textContent, "Invalid credentials");
  assert.equal(b.get("notice").classList.error, true);
  assert.equal(b.storage.has("cloudguard_token"), false);

  await b.submit("login-form", { username: "admin", password: "example" });
  b.fail("/api/incidents?", 401, "Session expired");
  await b.click("reload");
  assert.equal(b.storage.has("cloudguard_token"), false);
  assert.equal(b.get("workspace").hidden, true);
  assert.equal(b.get("notice").textContent, "Session expired");
  assert.equal(b.get("notice").classList.error, true);
});
