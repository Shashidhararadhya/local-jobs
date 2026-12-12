(function (global) {
  "use strict";

  const I18N = global.LJ_I18N;
  const API = global.LJ_API;

  const $ = id => document.getElementById(id);
  const esc = s =>
    String(s == null ? "" : s).replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[c]);

  function normalizePhoneInput(v) {
    const d = String(v || "").replace(/\D/g, "");
    if (d.length === 10) return d;
    if (d.length === 11 && d.startsWith("0")) return d.slice(1);
    if (d.length === 12 && d.startsWith("91")) return d.slice(2);
    return "";
  }

  const state = {
    lang: API.store.get(API.LANG_KEY) || "en",
    jobs: [],
    workers: [],
    myJobs: [],
    myProfile: null,
    user: null,
    savedIds: new Set(API.getSavedJobIds()),
    filters: {
      search: "",
      skills: [],
      when: "",
      area: "",
      minWage: 0,
      sort: "best",
      savedOnly: false
    },
    workerFilters: {
      search: "",
      skill: "",
      area: "",
      sort: "match",
      availOnly: false
    },
    regSkills: [],
    authMode: "in",
    authRole: "worker",
    authSkills: [],
    pendingTab: null,
    activeTab: "home"
  };

  if (!I18N.STRINGS[state.lang]) state.lang = "en";

  const t = (key, vars) => I18N.t(state.lang, key, vars);
  const skName = id => I18N.skillName(id, state.lang);
  const skIcon = id => I18N.skillIcon(id);
  const arName = id => I18N.areaName(id, state.lang);
  const whName = id => I18N.whenName(id, state.lang);

  let toastTimer = null;
  function showToast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 2400);
  }

  function formatRelTime(iso) {
    if (!iso) return "";
    const diffMs = Date.now() - new Date(iso).getTime();
    if (!Number.isFinite(diffMs) || diffMs < 0) return t("justNow");
    const hrs = Math.floor(diffMs / 3600000);
    if (hrs < 1) return t("justNow");
    if (hrs < 24) return t("hrsAgo", { n: hrs });
    const days = Math.floor(hrs / 24);
    return t("daysAgo", { n: days });
  }

  function renderChips(containerId, items, selected, multi, labelFn) {
    const el = $(containerId);
    if (!el) return;
    el.innerHTML = items
      .map(item => {
        const pressed = multi ? selected.includes(item.id) : selected === item.id;
        return `<button type="button" class="chip" data-v="${esc(item.id)}" aria-pressed="${pressed}">${labelFn(item)}</button>`;
      })
      .join("");
  }

  function setOptions(selectEl, options, selectedVal) {
    if (!selectEl) return;
    selectEl.innerHTML = options.map(o => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join("");
    if (selectedVal !== undefined && options.some(o => String(o.value) === String(selectedVal))) {
      selectEl.value = String(selectedVal);
    }
  }

  function applyStaticTranslations() {
    document.documentElement.lang = state.lang;
    $("lang").value = state.lang;

    const textMap = {
      skipLink: "skip",
      h1: "h1",
      hp: "hp",
      "t-urgent": "urgentTitle",
      homeSeeAll: "seeAllJobs",
      "tn-home": "tHome",
      "tn-find": "tFind",
      "tn-worker": "tWorker",
      "tn-hire": "tHire",
      "n-home": "tHome",
      "n-find": "tFind",
      "n-worker": "tWorker",
      "n-hire": "tHire",
      "t-find": "tfind",
      "p-find": "pfind",
      clearFilters: "clearFilters",
      "l-skill": "lskill",
      "l-area": "larea",
      "l-minwage": "lminWage",
      "opt-anywage": "anyWage",
      "l-sort": "lsort",
      "opt-sbest": "sortBest",
      "opt-spay": "sortPay",
      "opt-snew": "sortNew",
      "l-when": "lwhen",
      "l-savedOnly": "savedOnly",
      "t-reg": "treg",
      "p-reg": "preg",
      "l-availTitle": "availTitle",
      "l-name": "lname",
      "l-phone": "lphone",
      "l-myskill": "lmy",
      "l-area2": "larea",
      "l-min": "lmin",
      "l-bio": "lbio",
      wsave: "save",
      "t-hire": "tjob",
      "p-hire": "phire",
      "l-jt": "ljt",
      "l-ja": "lja",
      "l-jw": "ljw",
      "l-jd": "ljd",
      "l-jwhen": "ljwhen",
      "l-jn": "ljn",
      "l-jp": "ljp",
      "l-jnote": "ljnote",
      jsave: "post",
      "t-myjobs": "myJobsTitle",
      "t-ready": "tready",
      wfl: "wsk",
      wfa: "larea",
      wfs: "wSort",
      "opt-wmatch": "wSortMatch",
      "opt-wpay": "wSortPay",
      "l-availOnly": "availOnly"
    };

    for (const [id, key] of Object.entries(textMap)) {
      const el = $(id);
      if (el) el.textContent = t(key);
    }

    $("jobSearch").placeholder = t("searchJobs");
    $("workerSearch").placeholder = t("searchWorkers");
    $("wbio").placeholder = t("bioPh");
    $("jnote").placeholder = t("jnotePh");

    const areaOptions = [{ value: "", label: t("all") }].concat(
      I18N.AREAS.map(a => ({ value: a.id, label: arName(a.id) }))
    );
    const areaOnly = I18N.AREAS.map(a => ({ value: a.id, label: arName(a.id) }));
    const skillOptions = I18N.SKILLS.map(s => ({ value: s.id, label: `${s.icon} ${skName(s.id)}` }));
    const dayOptions = t("days").map((d, idx) => ({ value: String(idx), label: d }));
    const whenOptions = I18N.WHEN.map(w => ({ value: w.id, label: whName(w.id) }));

    setOptions($("area"), areaOptions, state.filters.area);
    setOptions($("warea"), areaOnly, $("warea").value || "north");
    setOptions($("ja"), areaOnly, $("ja").value || "north");
    setOptions($("jt"), skillOptions, $("jt").value || "mason");
    setOptions($("jd"), dayOptions, $("jd").value || "0");
    setOptions($("jwhen"), whenOptions, $("jwhen").value || "today");

    setOptions(
      $("wf"),
      [{ value: "", label: t("wAll") }].concat(skillOptions),
      state.workerFilters.skill
    );
    setOptions($("waf"), areaOptions, state.workerFilters.area);

    renderChips(
      "skillChips",
      I18N.SKILLS,
      state.filters.skills,
      true,
      s => `${s.icon} ${skName(s.id)}`
    );
    renderChips(
      "regSkills",
      I18N.SKILLS,
      state.regSkills,
      true,
      s => `${s.icon} ${skName(s.id)}`
    );
    renderChips(
      "whenChips",
      [{ id: "" }].concat(I18N.WHEN),
      state.filters.when,
      false,
      w => (w.id === "" ? t("free") : whName(w.id))
    );

    renderStats();
    renderUrgentHome();
    renderJobs();
    renderWorkers();
    renderMyJobs();
    refreshAuthUi();
  }

  function renderStats() {
    const availWorkers = state.workers.filter(w => w.available !== false).length;
    $("stats").innerHTML =
      `<span class="stat-pill">📋 ${state.jobs.length} ${esc(t("jobs"))}</span>` +
      `<span class="stat-pill">👷 ${availWorkers} ${esc(t("wk"))}</span>` +
      `<span class="stat-pill">📍 ${esc(t("areasCount"))}</span>`;
  }

  function jobCardHtml(job, isBest) {
    const tel = String(job.p || "").replace(/\D/g, "");
    const isSaved = state.savedIds.has(job.id);
    const waText = encodeURIComponent(
      t("waJobMsg", {
        name: job.n,
        skill: skName(job.s),
        area: arName(job.a)
      })
    );
    const rel = formatRelTime(job.createdAt);

    return (
      `<article class="job${isBest ? " hot" : ""}">` +
      `<div>` +
      `<div class="job-top">` +
      `<h3><span>${skIcon(job.s)}</span><span>${esc(skName(job.s))}</span></h3>` +
      `<div class="wage">₹${esc(job.w)} <small>${esc(t("day"))}</small></div>` +
      `</div>` +
      `<p class="meta">${esc(job.n)} · ${esc(arName(job.a))} · ${esc(t("days")[job.d] || "")}${rel ? " · " + esc(rel) : ""}</p>` +
      (job.note ? `<p class="job-note">${esc(job.note)}</p>` : "") +
      `<div class="tags-row" style="margin-top:8px">` +
      (isBest ? `<span class="tag m">${esc(t("best"))}</span>` : "") +
      `<span class="tag">${esc(whName(job.w2))}</span>` +
      `</div>` +
      `</div>` +
      `<div class="actions">` +
      `<a class="btn sm" href="tel:${esc(tel)}">📞 ${esc(t("call"))}</a>` +
      `<a class="btn alt sm" href="https://wa.me/91${esc(tel)}?text=${waText}" target="_blank" rel="noopener">💬 ${esc(t("wa"))}</a>` +
      `<button type="button" class="btn alt sm" data-copy="${esc(tel)}">${esc(t("copy"))}</button>` +
      `<button type="button" class="btn alt sm${isSaved ? " saved" : ""}" data-save-job="${esc(job.id)}">${isSaved ? "★ " + esc(t("savedJob")) : "☆ " + esc(t("saveJob"))}</button>` +
      `</div>` +
      `</article>`
    );
  }

  function renderUrgentHome() {
    const urgent = state.jobs.filter(j => j.w2 === "today").slice(0, 4);
    const fallback = urgent.length ? urgent : state.jobs.slice(0, 4);
    $("urgentJobs").innerHTML = fallback.length
      ? fallback.map(j => jobCardHtml(j, j.w2 === "today")).join("")
      : `<div class="empty">${esc(t("none"))}</div>`;
  }

  function scoreJob(job) {
    const f = state.filters;
    if (f.savedOnly && !state.savedIds.has(job.id)) return -1;
    if (f.area && job.a !== f.area) return -1;
    if (f.when && job.w2 !== f.when) return -1;
    if (f.minWage && Number(job.w) < f.minWage) return -1;
    if (f.skills.length && !f.skills.includes(job.s)) return -1;

    if (f.search) {
      const q = f.search.toLowerCase();
      const hay = `${job.n} ${skName(job.s)} ${arName(job.a)} ${job.note || ""}`.toLowerCase();
      if (!hay.includes(q)) return -1;
    }

    let score = 1;
    if (f.skills.includes(job.s)) score += 3;
    if (f.area && job.a === f.area) score += 2;
    if (job.w2 === "today") score += 1;
    return score;
  }

  function renderJobs() {
    const scored = state.jobs
      .map(j => ({ j, s: scoreJob(j) }))
      .filter(x => x.s > 0);

    const sortMode = state.filters.sort;
    scored.sort((a, b) => {
      if (sortMode === "pay") return b.j.w - a.j.w;
      if (sortMode === "new") return new Date(b.j.createdAt || 0) - new Date(a.j.createdAt || 0);
      return b.s - a.s || b.j.w - a.j.w;
    });

    const hasFilters =
      state.filters.skills.length > 0 ||
      state.filters.area ||
      state.filters.when ||
      state.filters.minWage > 0 ||
      state.filters.search ||
      state.filters.savedOnly;

    $("resultsCount").textContent = hasFilters
      ? t("showingCount", { n: scored.length })
      : `${t("showingCount", { n: scored.length })} · ${t("pickHint")}`;

    $("results").innerHTML = scored.length
      ? scored.map(x => jobCardHtml(x.j, hasFilters && x.s >= 5)).join("")
      : `<div class="empty">${esc(t("none"))}</div>`;
  }

  function renderWorkers() {
    const wf = state.workerFilters;
    let list = state.workers.filter(w => {
      if (wf.availOnly && w.available === false) return false;
      if (wf.skill && !w.sk.includes(wf.skill)) return false;
      if (wf.area && w.a !== wf.area) return false;
      if (wf.search) {
        const q = wf.search.toLowerCase();
        const hay = `${w.name} ${w.bio || ""} ${arName(w.a)} ${w.sk.map(skName).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list = list.slice().sort((a, b) => {
      if (wf.sort === "pay") return a.min - b.min;
      const availDiff = (b.available !== false ? 1 : 0) - (a.available !== false ? 1 : 0);
      if (availDiff !== 0) return availDiff;
      return a.min - b.min;
    });

    $("workers").innerHTML = list.length
      ? list
          .map(w => {
            const tel = String(w.phone || "").replace(/\D/g, "");
            const isAvail = w.available !== false;
            const waText = encodeURIComponent(
              t("waWorkerMsg", {
                name: w.name,
                skill: w.sk.map(skName).join(", ")
              })
            );
            return (
              `<article class="job${isAvail ? " hot" : ""}">` +
              `<div>` +
              `<div class="job-top">` +
              `<h3>${esc(w.name)}</h3>` +
              `<div class="wage">₹${esc(w.min)} <small>${esc(t("day"))}</small></div>` +
              `</div>` +
              `<p class="meta">${esc(arName(w.a))} · ${esc(t("min"))}${esc(w.min)}</p>` +
              (w.bio ? `<p class="job-note">${esc(w.bio)}</p>` : "") +
              `<div class="tags-row" style="margin-top:8px">` +
              `<span class="tag ${isAvail ? "open" : "busy"}">${esc(t(isAvail ? "availOn" : "availOff"))}</span>` +
              w.sk.map(s => `<span class="tag${s === wf.skill ? " m" : ""}">${skIcon(s)} ${esc(skName(s))}</span>`).join("") +
              `</div>` +
              `</div>` +
              `<div class="actions">` +
              `<a class="btn sm" href="tel:${esc(tel)}">📞 ${esc(t("call"))}</a>` +
              `<a class="btn alt sm" href="https://wa.me/91${esc(tel)}?text=${waText}" target="_blank" rel="noopener">💬 ${esc(t("wa"))}</a>` +
              `<button type="button" class="btn alt sm" data-copy="${esc(tel)}">${esc(t("copy"))}</button>` +
              `</div>` +
              `</article>`
            );
          })
          .join("")
      : `<div class="empty">${esc(t("nw"))}</div>`;
  }

  function renderMyJobs() {
    const sec = $("myJobsSection");
    if (!state.user || !state.myJobs.length) {
      sec.hidden = true;
      return;
    }
    sec.hidden = false;
    $("myJobsList").innerHTML = state.myJobs
      .map(j => {
        const isFilled = j.status === "filled";
        return (
          `<article class="job${isFilled ? " filled" : ""}">` +
          `<div>` +
          `<div class="job-top">` +
          `<h3>${skIcon(j.s)} ${esc(skName(j.s))}</h3>` +
          `<div class="wage">₹${esc(j.w)} <small>${esc(t("day"))}</small></div>` +
          `</div>` +
          `<p class="meta">${esc(arName(j.a))} · ${esc(whName(j.w2))} · ${esc(t("days")[j.d] || "")}</p>` +
          (j.note ? `<p class="job-note">${esc(j.note)}</p>` : "") +
          `<div class="tags-row" style="margin-top:8px">` +
          `<span class="tag ${isFilled ? "busy" : "open"}">${esc(t(isFilled ? "statusFilled" : "statusOpen"))}</span>` +
          `</div>` +
          `</div>` +
          `<div class="actions">` +
          `<button type="button" class="btn alt sm" data-toggle-job="${esc(j.id)}" data-next-status="${isFilled ? "open" : "filled"}">${esc(t(isFilled ? "reopenJob" : "markFilled"))}</button>` +
          `<button type="button" class="btn danger sm" data-del-job="${esc(j.id)}">${esc(t("deleteJob"))}</button>` +
          `</div>` +
          `</article>`
        );
      })
      .join("");
  }

  function refreshWorkerCard() {
    const card = $("availCard");
    if (!state.user || !state.myProfile) {
      card.hidden = true;
      return;
    }
    card.hidden = false;
    const isAvail = state.myProfile.available !== false;
    $("availStatusBadge").innerHTML = `<span class="tag ${isAvail ? "open" : "busy"}">${esc(t(isAvail ? "availOn" : "availOff"))}</span>`;
    $("availToggleBtn").textContent = t(isAvail ? "availToggleOn" : "availToggleOff");
  }

  function refreshAuthUi() {
    const u = state.user;
    const acctBtn = $("acct");
    acctBtn.textContent = u ? `👤 ${u.name.split(" ")[0]}` : t("signin");
    acctBtn.dataset.go = u ? "auth" : "signin";

    ["wlock", "jlock"].forEach(id => {
      const el = $(id);
      el.hidden = !!u;
      el.innerHTML = u
        ? ""
        : `${esc(t("needLogin"))}<br><button type="button" class="btn sm" data-go="signin">${esc(t("signin"))}</button>`;
    });

    if (u) {
      if (!$("wn").value) $("wn").value = state.myProfile?.name || u.name;
      if (!$("wp").value) $("wp").value = state.myProfile?.phone || u.phone;
      if (!$("jn").value) $("jn").value = u.name;
      if (!$("jp").value) $("jp").value = u.phone;
    }

    refreshWorkerCard();
    renderAuthPanel();
  }

  function renderAuthPanel() {
    const el = $("auth");
    const u = state.user;
    if (u) {
      el.innerHTML =
        `<div class="auth-card">` +
        `<h2>${esc(t("accTitle"))}</h2>` +
        `<p class="meta">${esc(t("loggedAs"))} <b>${esc(u.name)}</b> · ${esc(u.phone)} · <span class="tag">${esc(t(u.role === "finder" ? "rFinder" : "rWorker"))}</span></p>` +
        `<div class="actions" style="margin-top:16px">` +
        `<button type="button" class="btn" data-go="find">${esc(t("cFind"))}</button>` +
        `<button type="button" class="btn alt" data-go="worker">${esc(t("goProfile"))}</button>` +
        `<button type="button" class="btn alt" data-go="hire">${esc(t("goJob"))}</button>` +
        `</div>` +
        `<button type="button" class="btn danger full" id="signoutBtn">${esc(t("out"))}</button>` +
        `</div>`;

      $("signoutBtn").onclick = async () => {
        await API.signout().catch(() => {});
        API.setToken(null);
        state.user = null;
        state.myProfile = null;
        state.myJobs = [];
        state.authMode = "in";
        location.hash = "signin";
        refreshAuthUi();
        renderMyJobs();
      };
      return;
    }

    const up = state.authMode === "up";
    el.innerHTML =
      `<div class="auth-card">` +
      `<h2>${esc(t(up ? "signup" : "signin"))}</h2>` +
      `<p class="meta">${esc(t(up ? "subUp" : "subIn"))}</p>` +
      (state.pendingTab ? `<div class="note">${esc(t("needSign"))}</div>` : "") +
      `<form id="af" novalidate>` +
      `<span class="label">${esc(t("roleLabel"))}</span>` +
      `<div class="seg">` +
      `<button type="button" class="seg-btn" data-role="worker" aria-pressed="${state.authRole === "worker"}">${esc(t("rWorker"))}</button>` +
      `<button type="button" class="seg-btn" data-role="finder" aria-pressed="${state.authRole === "finder"}">${esc(t("rFinder"))}</button>` +
      `</div>` +
      (up ? `<label class="label" for="a_name">${esc(t("name"))}</label><input id="a_name" autocomplete="name" maxlength="60">` : "") +
      (up && state.authRole === "worker"
        ? `<span class="label">${esc(t("lmy"))}</span><div class="chips" id="a_skills"></div>`
        : "") +
      `<label class="label" for="a_phone">${esc(t("phone"))}</label>` +
      `<input id="a_phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="98XXXXXXXX" maxlength="14">` +
      `<label class="label" for="a_pw">${esc(t("pw"))}</label>` +
      `<div class="pw-wrap"><input id="a_pw" type="password" autocomplete="${up ? "new-password" : "current-password"}"><button type="button" class="pw-toggle" data-pw-for="a_pw">${esc(t("showPw"))}</button></div>` +
      (up
        ? `<label class="label" for="a_pw2">${esc(t("pw2"))}</label><div class="pw-wrap"><input id="a_pw2" type="password" autocomplete="new-password"><button type="button" class="pw-toggle" data-pw-for="a_pw2">${esc(t("showPw"))}</button></div>`
        : "") +
      `<div class="err" id="aerr" role="alert"></div>` +
      `<button type="submit" class="btn full" id="authSubmitBtn">${esc(t(up ? "goUp" : "goIn"))}</button>` +
      `</form>` +
      `<button type="button" class="btn alt full" id="toggleAuthMode">${esc(t(up ? "toIn" : "toUp"))}</button>` +
      `</div>`;

    if (up && state.authRole === "worker") {
      renderChips("a_skills", I18N.SKILLS, state.authSkills, true, s => `${s.icon} ${skName(s.id)}`);
    }

    el.querySelectorAll(".seg-btn").forEach(btn => {
      btn.onclick = () => {
        state.authRole = btn.dataset.role;
        renderAuthPanel();
      };
    });

    el.querySelectorAll(".pw-toggle").forEach(btn => {
      btn.onclick = () => {
        const inp = $(btn.dataset.pwFor);
        if (!inp) return;
        const show = inp.type === "password";
        inp.type = show ? "text" : "password";
        btn.textContent = t(show ? "hidePw" : "showPw");
      };
    });

    $("toggleAuthMode").onclick = () => {
      state.authMode = up ? "in" : "up";
      renderAuthPanel();
    };

    $("af").onsubmit = async e => {
      e.preventDefault();
      const errEl = $("aerr");
      const btn = $("authSubmitBtn");
      const phone = $("a_phone").value;
      const pw = $("a_pw").value;
      errEl.textContent = "";

      if (up) {
        const name = $("a_name").value.trim();
        const pw2 = $("a_pw2").value;
        if (!name || !normalizePhoneInput(phone) || !pw) {
          errEl.textContent = t("eFill");
          return;
        }
        if (state.authRole === "worker" && !state.authSkills.length) {
          errEl.textContent = t("eSkill");
          return;
        }
        if (pw.length < 6) {
          errEl.textContent = t("ePw");
          return;
        }
        if (pw !== pw2) {
          errEl.textContent = t("eMatch");
          return;
        }
        btn.disabled = true;
        try {
          const res = await API.signup({
            name,
            phone,
            password: pw,
            role: state.authRole,
            skills: state.authRole === "worker" ? state.authSkills.slice() : []
          });
          if (!res.ok) {
            errEl.textContent = mapAuthError(res.status, res.body.error);
            return;
          }
          API.setToken(res.body.token);
          state.user = res.body.user;
          state.regSkills = (res.body.user.skills || []).slice();
          state.authSkills = [];
          await syncDashboard();
          const target = state.pendingTab || (res.body.user.role === "finder" ? "hire" : "worker");
          state.pendingTab = null;
          location.hash = target;
          showToast(t("welcome"));
          applyStaticTranslations();
        } catch {
          errEl.textContent = t("netErr");
        } finally {
          btn.disabled = false;
        }
      } else {
        if (!normalizePhoneInput(phone) || !pw) {
          errEl.textContent = t("eFill");
          return;
        }
        btn.disabled = true;
        try {
          const res = await API.signin({ phone, password: pw, role: state.authRole });
          if (!res.ok) {
            errEl.textContent = mapAuthError(res.status, res.body.error);
            return;
          }
          API.setToken(res.body.token);
          state.user = res.body.user;
          await syncDashboard();
          const target = state.pendingTab || "home";
          state.pendingTab = null;
          location.hash = target;
          applyStaticTranslations();
        } catch {
          errEl.textContent = t("netErr");
        } finally {
          btn.disabled = false;
        }
      }
    };
  }

  function mapAuthError(status, code) {
    if (status === 429 || code === "rate") return t("rateErr");
    const map = {
      fill: "eFill",
      pw: "ePw",
      skill: "eSkill",
      exists: "eExists",
      bad: "eBad",
      role: "eRole"
    };
    return t(map[code] || "netErr");
  }

  function showTab(name) {
    state.activeTab = name;
    ["home", "find", "worker", "hire", "auth"].forEach(id => {
      $(id).classList.toggle("on", id === name);
    });
    document.querySelectorAll("[data-tab]").forEach(btn => {
      if (btn.dataset.tab === name) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    });
  }

  function route() {
    let hash = location.hash.replace(/^#/, "");
    if (hash === "signin" || hash === "signup") {
      state.authMode = hash === "signup" ? "up" : "in";
      hash = "auth";
    }
    if ((hash === "worker" || hash === "hire") && !state.user) {
      state.pendingTab = hash;
      state.authRole = hash === "hire" ? "finder" : "worker";
      state.authMode = "in";
      hash = "auth";
    }
    const valid = ["home", "find", "worker", "hire", "auth"];
    showTab(valid.includes(hash) ? hash : "home");
    refreshAuthUi();
  }

  function toggleInArray(arr, val) {
    const idx = arr.indexOf(val);
    if (idx > -1) arr.splice(idx, 1);
    else arr.push(val);
  }

  async function syncDashboard() {
    if (!API.getToken()) return;
    try {
      const res = await API.getMe();
      if (!res.ok) {
        API.setToken(null);
        state.user = null;
        state.myProfile = null;
        state.myJobs = [];
        return;
      }
      state.user = res.body.user;
      state.myProfile = res.body.workerProfile || null;
      state.myJobs = res.body.jobs || [];
      if (state.myProfile) {
        state.regSkills = (state.myProfile.sk || []).slice();
        $("wn").value = state.myProfile.name || state.user.name;
        $("wp").value = state.myProfile.phone || state.user.phone;
        $("warea").value = state.myProfile.a || "north";
        $("wmin").value = state.myProfile.min || 500;
        $("wbio").value = state.myProfile.bio || "";
      } else {
        state.regSkills = (state.user.skills || []).slice();
      }
    } catch {
      // Keep offline/transient state
    }
  }

  async function loadPublicData() {
    try {
      const res = await API.getData();
      if (res.ok && res.body) {
        state.jobs = Array.isArray(res.body.jobs) ? res.body.jobs : [];
        state.workers = Array.isArray(res.body.workers) ? res.body.workers : [];
      }
    } catch {
      showToast(t("netErr"));
    }
  }

  // Event listeners
  $("lang").onchange = function () {
    state.lang = this.value;
    API.store.set(API.LANG_KEY, state.lang);
    applyStaticTranslations();
  };

  $("jobSearch").oninput = function () {
    state.filters.search = this.value.trim();
    renderJobs();
  };
  $("area").onchange = function () {
    state.filters.area = this.value;
    renderJobs();
  };
  $("minWageFilter").onchange = function () {
    state.filters.minWage = Number(this.value) || 0;
    renderJobs();
  };
  $("jobSort").onchange = function () {
    state.filters.sort = this.value;
    renderJobs();
  };
  $("savedOnly").onchange = function () {
    state.filters.savedOnly = this.checked;
    renderJobs();
  };

  $("clearFilters").onclick = () => {
    state.filters = {
      search: "",
      skills: [],
      when: "",
      area: "",
      minWage: 0,
      sort: "best",
      savedOnly: false
    };
    $("jobSearch").value = "";
    $("area").value = "";
    $("minWageFilter").value = "0";
    $("jobSort").value = "best";
    $("savedOnly").checked = false;
    applyStaticTranslations();
  };

  $("skillChips").onclick = e => {
    const btn = e.target.closest(".chip");
    if (!btn) return;
    toggleInArray(state.filters.skills, btn.dataset.v);
    renderChips("skillChips", I18N.SKILLS, state.filters.skills, true, s => `${s.icon} ${skName(s.id)}`);
    renderJobs();
  };

  $("whenChips").onclick = e => {
    const btn = e.target.closest(".chip");
    if (!btn) return;
    state.filters.when = btn.dataset.v;
    renderChips("whenChips", [{ id: "" }].concat(I18N.WHEN), state.filters.when, false, w =>
      w.id === "" ? t("free") : whName(w.id)
    );
    renderJobs();
  };

  $("regSkills").onclick = e => {
    const btn = e.target.closest(".chip");
    if (!btn) return;
    toggleInArray(state.regSkills, btn.dataset.v);
    renderChips("regSkills", I18N.SKILLS, state.regSkills, true, s => `${s.icon} ${skName(s.id)}`);
  };

  $("workerSearch").oninput = function () {
    state.workerFilters.search = this.value.trim();
    renderWorkers();
  };
  $("wf").onchange = function () {
    state.workerFilters.skill = this.value;
    renderWorkers();
  };
  $("waf").onchange = function () {
    state.workerFilters.area = this.value;
    renderWorkers();
  };
  $("wsf").onchange = function () {
    state.workerFilters.sort = this.value;
    renderWorkers();
  };
  $("availOnly").onchange = function () {
    state.workerFilters.availOnly = this.checked;
    renderWorkers();
  };

  $("availToggleBtn").onclick = async () => {
    if (!state.user || !state.myProfile) return;
    const next = state.myProfile.available === false;
    $("availToggleBtn").disabled = true;
    try {
      const res = await API.setAvailability(next);
      if (res.ok && res.body.worker) {
        state.myProfile = res.body.worker;
        await loadPublicData();
        applyStaticTranslations();
        showToast(t("availUpdated"));
      }
    } catch {
      showToast(t("netErr"));
    } finally {
      $("availToggleBtn").disabled = false;
    }
  };

  $("wsave").onclick = async () => {
    if (!state.user) {
      location.hash = "signin";
      return;
    }
    const name = $("wn").value.trim();
    const phone = $("wp").value;
    const min = Number($("wmin").value) || 500;
    const bio = $("wbio").value.trim();

    if (!name || !normalizePhoneInput(phone) || !state.regSkills.length || min < 100) {
      $("werr").textContent = t("eNeed");
      return;
    }

    $("werr").textContent = "";
    $("wsave").disabled = true;
    try {
      const res = await API.saveWorker({
        name,
        phone,
        sk: state.regSkills.slice(),
        a: $("warea").value,
        min,
        bio,
        available: state.myProfile ? state.myProfile.available !== false : true
      });
      if (!res.ok) {
        $("werr").textContent = t("eNeed");
        return;
      }
      state.myProfile = res.body.worker;
      state.filters.skills = state.regSkills.slice();
      state.filters.area = $("warea").value;
      await loadPublicData();
      $("wdone").innerHTML =
        `<div class="ok" role="status">${esc(t("saved"))}</div>` +
        `<div class="actions"><button type="button" class="btn alt" data-go="find">${esc(t("cFind"))}</button></div>`;
      applyStaticTranslations();
    } catch {
      $("werr").textContent = t("netErr");
    } finally {
      $("wsave").disabled = false;
    }
  };

  $("jsave").onclick = async () => {
    if (!state.user) {
      location.hash = "signin";
      return;
    }
    const name = $("jn").value.trim();
    const phone = $("jp").value;
    const wage = Number($("jw").value);
    const note = $("jnote").value.trim();

    if (!name || !normalizePhoneInput(phone) || !Number.isFinite(wage) || wage < 100) {
      $("jerr").textContent = t("eJob");
      return;
    }

    $("jerr").textContent = "";
    $("jsave").disabled = true;
    try {
      const res = await API.createJob({
        s: $("jt").value,
        a: $("ja").value,
        w: wage,
        d: Number($("jd").value),
        w2: $("jwhen").value || "today",
        n: name,
        p: phone,
        note
      });
      if (!res.ok) {
        $("jerr").textContent = t("eJob");
        return;
      }
      $("jnote").value = "";
      await Promise.all([loadPublicData(), syncDashboard()]);
      $("jdone").innerHTML = `<div class="ok" role="status">${esc(t("posted"))}</div>`;
      applyStaticTranslations();
    } catch {
      $("jerr").textContent = t("netErr");
    } finally {
      $("jsave").disabled = false;
    }
  };

  document.addEventListener("click", async e => {
    const navTab = e.target.closest("[data-tab]");
    if (navTab) {
      location.hash = navTab.dataset.tab;
      window.scrollTo(0, 0);
      return;
    }

    const go = e.target.closest("[data-go]");
    if (go) {
      location.hash = go.dataset.go;
      window.scrollTo(0, 0);
      return;
    }

    const authChip = e.target.closest("#a_skills .chip");
    if (authChip) {
      toggleInArray(state.authSkills, authChip.dataset.v);
      renderChips("a_skills", I18N.SKILLS, state.authSkills, true, s => `${s.icon} ${skName(s.id)}`);
      return;
    }

    const copyBtn = e.target.closest("[data-copy]");
    if (copyBtn) {
      const num = copyBtn.dataset.copy;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(num).then(() => showToast(t("copied"))).catch(() => showToast(num));
      } else {
        showToast(num);
      }
      return;
    }

    const saveBtn = e.target.closest("[data-save-job]");
    if (saveBtn) {
      const id = saveBtn.dataset.saveJob;
      if (state.savedIds.has(id)) state.savedIds.delete(id);
      else state.savedIds.add(id);
      API.setSavedJobIds([...state.savedIds]);
      renderJobs();
      renderUrgentHome();
      return;
    }

    const toggleJobBtn = e.target.closest("[data-toggle-job]");
    if (toggleJobBtn) {
      const id = toggleJobBtn.dataset.toggleJob;
      const status = toggleJobBtn.dataset.nextStatus;
      toggleJobBtn.disabled = true;
      try {
        const res = await API.updateJob(id, { status });
        if (res.ok) {
          await Promise.all([loadPublicData(), syncDashboard()]);
          applyStaticTranslations();
          showToast(t("jobUpdated"));
        }
      } catch {
        showToast(t("netErr"));
      }
      return;
    }

    const delJobBtn = e.target.closest("[data-del-job]");
    if (delJobBtn) {
      if (!global.confirm(t("confirmDelete"))) return;
      const id = delJobBtn.dataset.delJob;
      delJobBtn.disabled = true;
      try {
        const res = await API.deleteJob(id);
        if (res.ok) {
          await Promise.all([loadPublicData(), syncDashboard()]);
          applyStaticTranslations();
          showToast(t("jobDeleted"));
        }
      } catch {
        showToast(t("netErr"));
      }
    }
  });

  window.addEventListener("hashchange", route);

  async function init() {
    applyStaticTranslations();
    await Promise.all([syncDashboard(), loadPublicData()]);
    applyStaticTranslations();
    route();
  }

  init();
})(window);
