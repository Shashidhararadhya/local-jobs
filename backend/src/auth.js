const crypto = require("crypto");

function normalizePhone(value) {
  const digits = String(value || "").replace(/\D/g, "");
  if (digits.length === 10) return digits;
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  return "";
}

function isValidPhone(value) {
  return /^\d{10}$/.test(normalizePhone(value));
}

function cleanText(value, maxLen = 60) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, maxLen);
}

function hashPassword(password, salt) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(String(password), salt, 32, (err, derivedKey) => {
      if (err) return reject(err);
      resolve(derivedKey.toString("hex"));
    });
  });
}

async function verifyPassword(password, salt, expectedHex) {
  if (!salt || !expectedHex) return false;
  const actualHex = await hashPassword(password, salt);
  const actualBuf = Buffer.from(actualHex, "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function createToken() {
  return crypto.randomBytes(32).toString("hex");
}

function createId(prefix) {
  return `${prefix}_${crypto.randomBytes(6).toString("hex")}`;
}

class RateLimiter {
  constructor(windowMs, maxAttempts) {
    this.windowMs = windowMs;
    this.maxAttempts = maxAttempts;
    this.hits = new Map();
  }

  allow(key) {
    const now = Date.now();
    const cutoff = now - this.windowMs;
    const list = (this.hits.get(key) || []).filter(ts => ts > cutoff);
    if (list.length >= this.maxAttempts) {
      this.hits.set(key, list);
      return false;
    }
    list.push(now);
    this.hits.set(key, list);

    if (this.hits.size > 1000) {
      for (const [k, timestamps] of this.hits.entries()) {
        if (!timestamps.some(ts => ts > cutoff)) this.hits.delete(k);
      }
    }
    return true;
  }
}

module.exports = {
  normalizePhone,
  isValidPhone,
  cleanText,
  hashPassword,
  verifyPassword,
  createToken,
  createId,
  RateLimiter
};
