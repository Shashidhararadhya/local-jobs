const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createApp } = require("../server");

async function startTestServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "local-jobs-test-"));
  const dbFile = path.join(tmpDir, "data.json");
  const { server } = createApp({ dbFile });

  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  async function api(pathname, options = {}) {
    const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    const res = await fetch(`${baseUrl}${pathname}`, {
      method: options.method || "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
    return { status: res.status, ok: res.ok, body: json, headers: res.headers };
  }

  function close() {
    return new Promise(resolve => {
      server.close(() => {
        fs.rmSync(tmpDir, { recursive: true, force: true });
        resolve();
      });
    });
  }

  return { baseUrl, api, close };
}

test("GET /api/health and /api/data return seed records", async () => {
  const ctx = await startTestServer();
  try {
    const health = await ctx.api("/api/health");
    assert.equal(health.status, 200);
    assert.equal(health.body.ok, true);
    assert.ok(health.body.counts.jobs >= 12);
    assert.ok(health.body.counts.workers >= 3);

    const data = await ctx.api("/api/data");
    assert.equal(data.status, 200);
    assert.ok(Array.isArray(data.body.jobs));
    assert.ok(Array.isArray(data.body.workers));
    assert.ok(data.body.jobs[0].id);
    assert.equal(data.body.jobs[0].status, "open");
  } finally {
    await ctx.close();
  }
});

test("Auth lifecycle: signup, role check, signin, me, signout", async () => {
  const ctx = await startTestServer();
  try {
    const badSignup = await ctx.api("/api/signup", {
      method: "POST",
      body: { name: "Test", phone: "123", password: "secret", role: "worker", skills: ["mason"] }
    });
    assert.equal(badSignup.status, 400);

    const signup = await ctx.api("/api/signup", {
      method: "POST",
      body: {
        name: "Suresh Kumar",
        phone: "+91 98765 43210",
        password: "password123",
        role: "worker",
        skills: ["mason", "painter"]
      }
    });
    assert.equal(signup.status, 201);
    assert.ok(signup.body.token);
    assert.equal(signup.body.user.phone, "9876543210");
    assert.equal(signup.body.user.role, "worker");

    const wrongRole = await ctx.api("/api/signin", {
      method: "POST",
      body: { phone: "9876543210", password: "password123", role: "finder" }
    });
    assert.equal(wrongRole.status, 403);
    assert.equal(wrongRole.body.error, "role");

    const signin = await ctx.api("/api/signin", {
      method: "POST",
      body: { phone: "9876543210", password: "password123", role: "worker" }
    });
    assert.equal(signin.status, 200);
    assert.ok(signin.body.token);

    const me = await ctx.api("/api/me", { token: signin.body.token });
    assert.equal(me.status, 200);
    assert.equal(me.body.user.name, "Suresh Kumar");

    const signout = await ctx.api("/api/signout", { method: "POST", token: signin.body.token });
    assert.equal(signout.status, 200);

    const meAfter = await ctx.api("/api/me", { token: signin.body.token });
    assert.equal(meAfter.status, 401);
  } finally {
    await ctx.close();
  }
});

test("Worker profile upserts instead of duplicating and supports availability toggle", async () => {
  const ctx = await startTestServer();
  try {
    const signup = await ctx.api("/api/signup", {
      method: "POST",
      body: { name: "Lakshmi", phone: "9876500001", password: "password1", role: "worker", skills: ["cook"] }
    });
    const token = signup.body.token;

    const first = await ctx.api("/api/workers", {
      method: "POST",
      token,
      body: { name: "Lakshmi", phone: "9876500001", sk: ["cook"], a: "green", min: 600, bio: "Home & party cooking" }
    });
    assert.equal(first.status, 201);
    assert.equal(first.body.created, true);

    const second = await ctx.api("/api/workers", {
      method: "POST",
      token,
      body: { name: "Lakshmi Devi", phone: "9876500001", sk: ["cook", "cleaner"], a: "north", min: 700, bio: "8 yrs exp" }
    });
    assert.equal(second.status, 200);
    assert.equal(second.body.created, false);
    assert.equal(second.body.worker.id, first.body.worker.id);
    assert.equal(second.body.worker.name, "Lakshmi Devi");

    const toggle = await ctx.api("/api/workers/me", {
      method: "PATCH",
      token,
      body: { available: false }
    });
    assert.equal(toggle.status, 200);
    assert.equal(toggle.body.worker.available, false);

    const data = await ctx.api("/api/data");
    const matches = data.body.workers.filter(w => w.phone === "9876500001");
    assert.equal(matches.length, 1);
    assert.equal(matches[0].available, false);
  } finally {
    await ctx.close();
  }
});

test("Job CRUD enforces ownership and hides filled jobs from public feed", async () => {
  const ctx = await startTestServer();
  try {
    const finderA = await ctx.api("/api/signup", {
      method: "POST",
      body: { name: "Finder A", phone: "9876500002", password: "password1", role: "finder" }
    });
    const finderB = await ctx.api("/api/signup", {
      method: "POST",
      body: { name: "Finder B", phone: "9876500003", password: "password1", role: "finder" }
    });

    const created = await ctx.api("/api/jobs", {
      method: "POST",
      token: finderA.body.token,
      body: { s: "electric", a: "station", w: 1100, d: 1, n: "Finder A", p: "9876500002", w2: "tmrw", note: "Wiring repair" }
    });
    assert.equal(created.status, 201);
    const jobId = created.body.job.id;

    const forbidden = await ctx.api(`/api/jobs/${jobId}`, {
      method: "PATCH",
      token: finderB.body.token,
      body: { status: "filled" }
    });
    assert.equal(forbidden.status, 403);

    const filled = await ctx.api(`/api/jobs/${jobId}`, {
      method: "PATCH",
      token: finderA.body.token,
      body: { status: "filled" }
    });
    assert.equal(filled.status, 200);
    assert.equal(filled.body.job.status, "filled");

    const pub = await ctx.api("/api/data");
    assert.equal(pub.body.jobs.some(j => j.id === jobId), false);

    const me = await ctx.api("/api/me", { token: finderA.body.token });
    assert.equal(me.body.jobs.some(j => j.id === jobId && j.status === "filled"), true);

    const del = await ctx.api(`/api/jobs/${jobId}`, {
      method: "DELETE",
      token: finderA.body.token
    });
    assert.equal(del.status, 200);
  } finally {
    await ctx.close();
  }
});

test("Static file server prevents path traversal and sets security headers", async () => {
  const ctx = await startTestServer();
  try {
    const home = await fetch(`${ctx.baseUrl}/`);
    assert.equal(home.status, 200);
    assert.equal(home.headers.get("x-content-type-options"), "nosniff");
    assert.equal(home.headers.get("x-frame-options"), "DENY");

    const traversal = await fetch(`${ctx.baseUrl}/../backend/server.js`);
    assert.ok(traversal.status === 403 || traversal.status === 404);
  } finally {
    await ctx.close();
  }
});
