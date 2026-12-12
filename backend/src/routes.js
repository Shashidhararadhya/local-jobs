const crypto = require("crypto");
const {
  SKILLS,
  AREAS,
  WHEN,
  JOB_STATUSES,
  MAX_BODY_BYTES,
  RATE_LIMIT_WINDOW_MS,
  RATE_LIMIT_MAX_ATTEMPTS
} = require("./config");
const {
  normalizePhone,
  isValidPhone,
  cleanText,
  hashPassword,
  verifyPassword,
  RateLimiter
} = require("./auth");

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin"
};

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS"
};

function sendJson(res, status, payload) {
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    ...CORS_HEADERS,
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    let size = 0;
    req.on("data", chunk => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        const err = new Error("Payload too large");
        err.code = "TOO_LARGE";
        req.destroy();
        reject(err);
        return;
      }
      raw += chunk;
    });
    req.on("end", () => {
      if (!raw.trim()) return resolve({});
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          const err = new Error("Invalid JSON object");
          err.code = "BAD_JSON";
          return reject(err);
        }
        resolve(parsed);
      } catch {
        const err = new Error("Malformed JSON");
        err.code = "BAD_JSON";
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

function getBearerToken(req) {
  const header = req.headers.authorization || "";
  const match = /^Bearer\s+([a-f0-9]+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

function clientKey(req) {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.trim()) return fwd.split(",")[0].trim();
  return req.socket?.remoteAddress || "local";
}

function createApiHandler(store, options = {}) {
  const startTime = Date.now();
  const limiter = new RateLimiter(
    options.rateLimitWindowMs ?? RATE_LIMIT_WINDOW_MS,
    options.rateLimitMaxAttempts ?? RATE_LIMIT_MAX_ATTEMPTS
  );

  function requireAuth(req, res) {
    const token = getBearerToken(req);
    if (!token) {
      sendJson(res, 401, { error: "auth" });
      return null;
    }
    const sess = store.getSession(token);
    if (!sess) {
      sendJson(res, 401, { error: "auth" });
      return null;
    }
    return sess;
  }

  return async function handleApi(req, res, pathname) {
    if (req.method === "OPTIONS") {
      res.writeHead(204, { ...SECURITY_HEADERS, ...CORS_HEADERS });
      res.end();
      return;
    }

    try {
      if (req.method === "GET" && pathname === "/api/health") {
        const pub = store.getPublicData();
        return sendJson(res, 200, {
          ok: true,
          uptimeSec: Math.floor((Date.now() - startTime) / 1000),
          counts: { jobs: pub.jobs.length, workers: pub.workers.length }
        });
      }

      if (req.method === "GET" && pathname === "/api/data") {
        return sendJson(res, 200, store.getPublicData());
      }

      if (req.method === "GET" && pathname === "/api/me") {
        const sess = requireAuth(req, res);
        if (!sess) return;
        return sendJson(res, 200, store.getMyDashboard(sess.phone));
      }

      if (req.method === "POST" && pathname === "/api/signup") {
        if (!limiter.allow(`signup:${clientKey(req)}`)) {
          return sendJson(res, 429, { error: "rate" });
        }
        const body = await readJsonBody(req);
        const name = cleanText(body.name, 60);
        const phone = normalizePhone(body.phone);
        const password = String(body.password || "");
        const role = body.role === "finder" ? "finder" : "worker";
        const skills = Array.isArray(body.skills)
          ? [...new Set(body.skills.filter(s => SKILLS.includes(s)))]
          : [];

        if (!name || !isValidPhone(body.phone)) return sendJson(res, 400, { error: "fill" });
        if (password.length < 6) return sendJson(res, 400, { error: "pw" });
        if (role === "worker" && !skills.length) return sendJson(res, 400, { error: "skill" });
        if (store.getUser(phone)) return sendJson(res, 409, { error: "exists" });

        const salt = crypto.randomBytes(16).toString("hex");
        const hash = await hashPassword(password, salt);
        const user = store.createUser({
          name,
          phone,
          role,
          skills: role === "worker" ? skills : [],
          salt,
          hash
        });
        const token = store.createSession(phone);
        return sendJson(res, 201, { token, user: store.publicUser(user) });
      }

      if (req.method === "POST" && pathname === "/api/signin") {
        if (!limiter.allow(`signin:${clientKey(req)}`)) {
          return sendJson(res, 429, { error: "rate" });
        }
        const body = await readJsonBody(req);
        const phone = normalizePhone(body.phone);
        const password = String(body.password || "");
        if (!isValidPhone(body.phone) || !password) return sendJson(res, 400, { error: "fill" });

        const user = store.getUser(phone);
        if (!user || !(await verifyPassword(password, user.salt, user.hash))) {
          return sendJson(res, 401, { error: "bad" });
        }
        if (body.role && body.role !== (user.role || "worker")) {
          return sendJson(res, 403, { error: "role", expectedRole: user.role || "worker" });
        }

        const token = store.createSession(phone);
        return sendJson(res, 200, { token, user: store.publicUser(user) });
      }

      if (req.method === "POST" && pathname === "/api/signout") {
        const token = getBearerToken(req);
        if (token) store.deleteSession(token);
        return sendJson(res, 200, { ok: true });
      }

      if (req.method === "POST" && pathname === "/api/jobs") {
        const sess = requireAuth(req, res);
        if (!sess) return;
        const body = await readJsonBody(req);
        const s = body.s;
        const a = body.a;
        const w = Math.round(Number(body.w));
        const d = Number(body.d);
        const w2 = body.w2 || "today";
        const n = cleanText(body.n, 60) || sess.user.name;
        const p = normalizePhone(body.p) || sess.phone;
        const note = cleanText(body.note, 140);

        if (
          !SKILLS.includes(s) ||
          !AREAS.includes(a) ||
          !Number.isFinite(w) ||
          w < 100 ||
          w > 100_000 ||
          !Number.isInteger(d) ||
          d < 0 ||
          d > 3 ||
          !WHEN.includes(w2) ||
          !isValidPhone(p)
        ) {
          return sendJson(res, 400, { error: "fill" });
        }

        const job = store.createJob(sess.phone, { s, a, w, d, n, p, w2, note });
        return sendJson(res, 201, { job });
      }

      const jobMatch = /^\/api\/jobs\/([a-zA-Z0-9_-]+)$/.exec(pathname);
      if (jobMatch && req.method === "PATCH") {
        const sess = requireAuth(req, res);
        if (!sess) return;
        const body = await readJsonBody(req);
        const patch = {};

        if (body.status !== undefined) {
          if (!JOB_STATUSES.includes(body.status)) return sendJson(res, 400, { error: "fill" });
          patch.status = body.status;
        }
        if (body.w !== undefined) {
          const wage = Math.round(Number(body.w));
          if (!Number.isFinite(wage) || wage < 100 || wage > 100_000) return sendJson(res, 400, { error: "fill" });
          patch.w = wage;
        }
        if (body.a !== undefined) {
          if (!AREAS.includes(body.a)) return sendJson(res, 400, { error: "fill" });
          patch.a = body.a;
        }
        if (body.w2 !== undefined) {
          if (!WHEN.includes(body.w2)) return sendJson(res, 400, { error: "fill" });
          patch.w2 = body.w2;
        }
        if (body.d !== undefined) {
          const dur = Number(body.d);
          if (!Number.isInteger(dur) || dur < 0 || dur > 3) return sendJson(res, 400, { error: "fill" });
          patch.d = dur;
        }
        if (body.note !== undefined) {
          patch.note = cleanText(body.note, 140);
        }

        const result = store.updateJob(jobMatch[1], sess.phone, patch);
        if (result.error) return sendJson(res, result.status, { error: result.error });
        return sendJson(res, 200, { job: result.job });
      }

      if (jobMatch && req.method === "DELETE") {
        const sess = requireAuth(req, res);
        if (!sess) return;
        const result = store.deleteJob(jobMatch[1], sess.phone);
        if (result.error) return sendJson(res, result.status, { error: result.error });
        return sendJson(res, 200, { ok: true });
      }

      if (req.method === "POST" && pathname === "/api/workers") {
        const sess = requireAuth(req, res);
        if (!sess) return;
        const body = await readJsonBody(req);
        const sk = Array.isArray(body.sk)
          ? [...new Set(body.sk.filter(x => SKILLS.includes(x)))]
          : [];
        const name = cleanText(body.name, 60) || sess.user.name;
        const phone = normalizePhone(body.phone) || sess.phone;
        const a = AREAS.includes(body.a) ? body.a : "north";
        const min = Math.round(Number(body.min) || 500);
        const bio = cleanText(body.bio, 140);
        const available = body.available !== false;

        if (!sk.length || !isValidPhone(phone) || min < 100 || min > 100_000) {
          return sendJson(res, 400, { error: "fill" });
        }

        const result = store.upsertWorker(sess.phone, { name, phone, sk, a, min, bio, available });
        return sendJson(res, result.created ? 201 : 200, { worker: result.worker, created: result.created });
      }

      if (req.method === "PATCH" && pathname === "/api/workers/me") {
        const sess = requireAuth(req, res);
        if (!sess) return;
        const body = await readJsonBody(req);
        if (typeof body.available !== "boolean") return sendJson(res, 400, { error: "fill" });
        const worker = store.updateWorkerAvailability(sess.phone, body.available);
        if (!worker) return sendJson(res, 404, { error: "notfound" });
        return sendJson(res, 200, { worker });
      }

      return sendJson(res, 404, { error: "notfound" });
    } catch (err) {
      if (err && err.code === "TOO_LARGE") return sendJson(res, 413, { error: "toolarge" });
      if (err && err.code === "BAD_JSON") return sendJson(res, 400, { error: "badjson" });
      console.error("[API error]", err);
      return sendJson(res, 500, { error: "server" });
    }
  };
}

module.exports = { createApiHandler, SECURITY_HEADERS };
