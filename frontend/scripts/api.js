(function (global) {
  "use strict";

  const API_BASE = global.LJ_API_BASE || "";
  const TOKEN_KEY = "ks_token";
  const LANG_KEY = "lj_lang";
  const SAVED_KEY = "lj_saved_jobs";

  const store = {
    get(key) {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    set(key, val) {
      try {
        localStorage.setItem(key, val);
      } catch {
        // Ignore storage quota / private mode failures
      }
    },
    del(key) {
      try {
        localStorage.removeItem(key);
      } catch {
        // Ignore
      }
    }
  };

  let authToken = store.get(TOKEN_KEY) || null;

  async function request(path, options = {}) {
    const headers = { "Content-Type": "application/json" };
    if (authToken) headers.Authorization = "Bearer " + authToken;

    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 12000) : null;

    try {
      const res = await fetch(API_BASE + path, {
        method: options.method || "GET",
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller ? controller.signal : undefined
      });
      const body = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, body };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function setToken(token) {
    authToken = token || null;
    if (authToken) store.set(TOKEN_KEY, authToken);
    else store.del(TOKEN_KEY);
  }

  function getSavedJobIds() {
    try {
      const raw = store.get(SAVED_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function setSavedJobIds(ids) {
    store.set(SAVED_KEY, JSON.stringify(ids));
  }

  global.LJ_API = {
    store,
    LANG_KEY,
    getToken: () => authToken,
    setToken,
    getSavedJobIds,
    setSavedJobIds,
    getData: () => request("/api/data"),
    getMe: () => request("/api/me"),
    signup: payload => request("/api/signup", { method: "POST", body: payload }),
    signin: payload => request("/api/signin", { method: "POST", body: payload }),
    signout: () => request("/api/signout", { method: "POST" }),
    createJob: payload => request("/api/jobs", { method: "POST", body: payload }),
    updateJob: (id, payload) => request(`/api/jobs/${encodeURIComponent(id)}`, { method: "PATCH", body: payload }),
    deleteJob: id => request(`/api/jobs/${encodeURIComponent(id)}`, { method: "DELETE" }),
    saveWorker: payload => request("/api/workers", { method: "POST", body: payload }),
    setAvailability: available => request("/api/workers/me", { method: "PATCH", body: { available } })
  };
})(window);
