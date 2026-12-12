const path = require("path");

const BACKEND_DIR = path.resolve(__dirname, "..");

module.exports = {
  PORT: Number(process.env.PORT) || 3000,
  BACKEND_DIR,
  FRONTEND_DIR: path.resolve(process.env.FRONTEND_DIR || path.join(BACKEND_DIR, "..", "frontend")),
  DB_FILE: process.env.DB_FILE ? path.resolve(process.env.DB_FILE) : path.join(BACKEND_DIR, "data.json"),
  SEED_FILE: path.join(BACKEND_DIR, "seed.json"),
  SKILLS: ["mason", "painter", "electric", "plumber", "carpenter", "helper", "driver", "cook", "cleaner", "farm"],
  AREAS: ["north", "station", "old", "river", "indus", "green"],
  WHEN: ["today", "tmrw", "week"],
  ROLES: ["worker", "finder"],
  JOB_STATUSES: ["open", "filled"],
  SESSION_TTL_MS: 30 * 24 * 60 * 60 * 1000,
  MAX_BODY_BYTES: 100_000,
  RATE_LIMIT_WINDOW_MS: 60 * 1000,
  RATE_LIMIT_MAX_ATTEMPTS: 25
};
