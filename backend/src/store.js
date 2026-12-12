const fs = require("fs");
const path = require("path");
const { SKILLS, AREAS, WHEN, SESSION_TTL_MS } = require("./config");
const { cleanText, createId, createToken, normalizePhone } = require("./auth");

class DataStore {
  constructor({ dbFile, seedFile }) {
    this.dbFile = dbFile;
    this.seedFile = seedFile;
    this.db = this.load();
  }

  load() {
    let raw;
    if (fs.existsSync(this.dbFile)) {
      raw = JSON.parse(fs.readFileSync(this.dbFile, "utf8"));
    } else {
      raw = JSON.parse(fs.readFileSync(this.seedFile, "utf8"));
    }

    const now = Date.now();
    const normalized = {
      users: raw.users && typeof raw.users === "object" ? raw.users : {},
      sessions: {},
      jobs: Array.isArray(raw.jobs) ? raw.jobs.map((j, i) => this.normalizeJob(j, i)) : [],
      workers: Array.isArray(raw.workers) ? raw.workers.map((w, i) => this.normalizeWorker(w, i)) : []
    };

    if (raw.sessions && typeof raw.sessions === "object") {
      for (const [token, entry] of Object.entries(raw.sessions)) {
        if (typeof entry === "string") {
          if (normalized.users[entry]) {
            normalized.sessions[token] = { phone: entry, expiresAt: now + SESSION_TTL_MS };
          }
        } else if (entry && entry.phone && normalized.users[entry.phone] && (!entry.expiresAt || entry.expiresAt > now)) {
          normalized.sessions[token] = { phone: entry.phone, expiresAt: entry.expiresAt || now + SESSION_TTL_MS };
        }
      }
    }

    this.db = normalized;
    if (!fs.existsSync(this.dbFile)) {
      this.save();
    }
    return this.db;
  }

  normalizeJob(j, index = 0) {
    return {
      id: j.id || `seed_job_${index + 1}`,
      s: SKILLS.includes(j.s) ? j.s : "helper",
      a: AREAS.includes(j.a) ? j.a : "north",
      w: Math.max(100, Math.round(Number(j.w) || 500)),
      d: Math.min(3, Math.max(0, Math.round(Number(j.d) || 0))),
      n: cleanText(j.n, 60) || "Employer",
      p: normalizePhone(j.p) || String(j.p || "").replace(/\D/g, "").slice(-10),
      w2: WHEN.includes(j.w2) ? j.w2 : "today",
      note: cleanText(j.note, 140),
      status: j.status === "filled" ? "filled" : "open",
      ownerPhone: j.ownerPhone || null,
      createdAt: j.createdAt || new Date(Date.now() - index * 3600_000).toISOString()
    };
  }

  normalizeWorker(w, index = 0) {
    const sk = Array.isArray(w.sk) ? w.sk.filter(s => SKILLS.includes(s)) : [];
    return {
      id: w.id || `seed_worker_${index + 1}`,
      name: cleanText(w.name, 60) || "Worker",
      phone: normalizePhone(w.phone) || String(w.phone || "").replace(/\D/g, "").slice(-10),
      sk,
      a: AREAS.includes(w.a) ? w.a : "north",
      min: Math.max(100, Math.round(Number(w.min) || 500)),
      bio: cleanText(w.bio, 140),
      available: w.available !== false,
      ownerPhone: w.ownerPhone || null,
      updatedAt: w.updatedAt || new Date(Date.now() - index * 3600_000).toISOString()
    };
  }

  save() {
    const dir = path.dirname(this.dbFile);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const json = JSON.stringify(this.db, null, 2);
    const tmpFile = `${this.dbFile}.tmp`;
    try {
      fs.writeFileSync(tmpFile, json, "utf8");
      fs.renameSync(tmpFile, this.dbFile);
    } catch {
      fs.writeFileSync(this.dbFile, json, "utf8");
    }
  }

  publicUser(u) {
    return {
      name: u.name,
      phone: u.phone,
      skills: u.skills || [],
      role: u.role === "finder" ? "finder" : "worker"
    };
  }

  publicJob(j) {
    return {
      id: j.id,
      s: j.s,
      a: j.a,
      w: j.w,
      d: j.d,
      n: j.n,
      p: j.p,
      w2: j.w2,
      note: j.note || "",
      status: j.status || "open",
      createdAt: j.createdAt
    };
  }

  publicWorker(w) {
    return {
      id: w.id,
      name: w.name,
      phone: w.phone,
      sk: w.sk,
      a: w.a,
      min: w.min,
      bio: w.bio || "",
      available: w.available !== false,
      updatedAt: w.updatedAt
    };
  }

  getPublicData() {
    return {
      jobs: this.db.jobs.filter(j => j.status !== "filled").map(j => this.publicJob(j)),
      workers: this.db.workers.map(w => this.publicWorker(w))
    };
  }

  getUser(phone) {
    return this.db.users[phone] || null;
  }

  createUser({ name, phone, role, skills, salt, hash }) {
    this.db.users[phone] = { name, phone, role, skills, salt, hash };
    this.save();
    return this.db.users[phone];
  }

  createSession(phone) {
    const now = Date.now();
    for (const [tok, sess] of Object.entries(this.db.sessions)) {
      if (sess.expiresAt && sess.expiresAt <= now) delete this.db.sessions[tok];
    }
    const token = createToken();
    this.db.sessions[token] = { phone, expiresAt: now + SESSION_TTL_MS };
    this.save();
    return token;
  }

  getSession(token) {
    const entry = this.db.sessions[token];
    if (!entry) return null;
    if (entry.expiresAt && entry.expiresAt <= Date.now()) {
      delete this.db.sessions[token];
      this.save();
      return null;
    }
    const user = this.db.users[entry.phone];
    if (!user) return null;
    return { token, phone: entry.phone, user };
  }

  deleteSession(token) {
    if (this.db.sessions[token]) {
      delete this.db.sessions[token];
      this.save();
    }
  }

  getMyDashboard(phone) {
    const user = this.getUser(phone);
    if (!user) return null;
    const worker = this.db.workers.find(w => w.ownerPhone === phone || w.phone === phone);
    const myJobs = this.db.jobs.filter(j => j.ownerPhone === phone).map(j => this.publicJob(j));
    return {
      user: this.publicUser(user),
      workerProfile: worker ? this.publicWorker(worker) : null,
      jobs: myJobs
    };
  }

  createJob(ownerPhone, data) {
    const job = {
      id: createId("job"),
      s: data.s,
      a: data.a,
      w: data.w,
      d: data.d,
      n: data.n,
      p: data.p,
      w2: data.w2,
      note: data.note || "",
      status: "open",
      ownerPhone,
      createdAt: new Date().toISOString()
    };
    this.db.jobs.unshift(job);
    this.save();
    return this.publicJob(job);
  }

  findJob(id) {
    return this.db.jobs.find(j => j.id === id) || null;
  }

  updateJob(id, ownerPhone, patch) {
    const job = this.findJob(id);
    if (!job) return { error: "notfound", status: 404 };
    if (job.ownerPhone !== ownerPhone) return { error: "forbidden", status: 403 };
    if (patch.status) job.status = patch.status;
    if (patch.w !== undefined) job.w = patch.w;
    if (patch.a !== undefined) job.a = patch.a;
    if (patch.w2 !== undefined) job.w2 = patch.w2;
    if (patch.d !== undefined) job.d = patch.d;
    if (patch.note !== undefined) job.note = patch.note;
    this.save();
    return { job: this.publicJob(job) };
  }

  deleteJob(id, ownerPhone) {
    const idx = this.db.jobs.findIndex(j => j.id === id);
    if (idx === -1) return { error: "notfound", status: 404 };
    if (this.db.jobs[idx].ownerPhone !== ownerPhone) return { error: "forbidden", status: 403 };
    this.db.jobs.splice(idx, 1);
    this.save();
    return { ok: true };
  }

  upsertWorker(ownerPhone, data) {
    const existing = this.db.workers.find(w => w.ownerPhone === ownerPhone || (!w.ownerPhone && w.phone === ownerPhone));
    if (existing) {
      existing.name = data.name;
      existing.phone = data.phone;
      existing.sk = data.sk;
      existing.a = data.a;
      existing.min = data.min;
      existing.bio = data.bio;
      existing.available = data.available;
      existing.ownerPhone = ownerPhone;
      existing.updatedAt = new Date().toISOString();
      if (this.db.users[ownerPhone]) {
        this.db.users[ownerPhone].skills = data.sk.slice();
      }
      this.save();
      return { worker: this.publicWorker(existing), created: false };
    }

    const worker = {
      id: createId("wrk"),
      name: data.name,
      phone: data.phone,
      sk: data.sk,
      a: data.a,
      min: data.min,
      bio: data.bio || "",
      available: data.available !== false,
      ownerPhone,
      updatedAt: new Date().toISOString()
    };
    this.db.workers.unshift(worker);
    if (this.db.users[ownerPhone]) {
      this.db.users[ownerPhone].skills = data.sk.slice();
    }
    this.save();
    return { worker: this.publicWorker(worker), created: true };
  }

  updateWorkerAvailability(ownerPhone, available) {
    const existing = this.db.workers.find(w => w.ownerPhone === ownerPhone || (!w.ownerPhone && w.phone === ownerPhone));
    if (!existing) return null;
    existing.available = Boolean(available);
    existing.ownerPhone = ownerPhone;
    existing.updatedAt = new Date().toISOString();
    this.save();
    return this.publicWorker(existing);
  }
}

module.exports = { DataStore };
