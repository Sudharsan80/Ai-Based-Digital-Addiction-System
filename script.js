// ============================================================
// EWS Backend Integration — REST API + Firebase dual-write
// Backend API docs: see api-client.js
// ============================================================

const EWS_API = "http://localhost:3001"; // ← change to your deployed URL

// ── Low-level fetch helpers ──────────────────────────────────
async function ewsPost(path, body) {
  try {
    const r = await fetch(EWS_API + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    return await r.json();
  } catch(e) { console.warn("[EWS]", path, e.message); return null; }
}
async function ewsGet(path) {
  try {
    const r = await fetch(EWS_API + path);
    return await r.json();
  } catch(e) { console.warn("[EWS]", path, e.message); return null; }
}

// ── Firebase helpers (kept for real-time push) ───────────────
function getUserRef(user) {
  if (typeof ref !== 'undefined' && window.db) return ref(window.db, `users/${user}`);
  return null;
}

// Write to both backend AND Firebase
function updateChildData(user, data) {
  // 1. Backend REST call
  ewsPost("/api/usage", { child: user, ...data });
  // 2. Firebase real-time (keeps live push working)
  try {
    const userRef = getUserRef(user);
    if (userRef && typeof set !== 'undefined') {
      set(userRef, { ...data, lastUpdated: Date.now() }).catch(console.error);
    }
  } catch(e) {}
}

// Listen via Firebase OR fall back to polling
function listenToChildData(childUser, callback) {
  // Try Firebase first
  try {
    const userRef = getUserRef(childUser);
    if (userRef && typeof onValue !== 'undefined') {
      onValue(userRef, (snapshot) => {
        const data = snapshot.val();
        if (data) callback(data);
      });
      return; // Firebase listener attached — done
    }
  } catch(e) {}
  // Fallback: poll backend every 5 seconds
  let lastHash = null;
  const timer = setInterval(async () => {
    const data = await ewsGet(`/api/usage/${childUser}`);
    if (!data) return;
    const hash = JSON.stringify(data);
    if (hash !== lastHash) { lastHash = hash; callback(data); }
  }, 5000);
  // Store timer so we can clear it later
  window._ewsPollers = window._ewsPollers || {};
  window._ewsPollers[childUser] = timer;
}

// ── Lock state polling (child view) ─────────────────────────
function startLockPolling(child) {
  const timer = setInterval(async () => {
    const data = await ewsGet(`/api/lock/${child}`);
    if (!data) return;
    const childLockKey = child === 'arjun' ? 'arjun' : 'meera';
    if (data.locked !== lockState[childLockKey]) {
      lockState[childLockKey] = data.locked;
      // Update child lock screen
      const lockScreen = document.getElementById('child-lock-screen');
      const normalView = document.getElementById('child-normal-view');
      if (lockScreen && normalView) {
        lockScreen.style.display = data.locked ? 'block' : 'none';
        normalView.style.display = data.locked ? 'none' : 'block';
      }
      if (data.locked) showToast('🔒 Your device has been locked by parent.', 'warning');
      else showToast('🔓 Device unlocked by parent.');
    }
  }, 3000);
  window._ewsLockPoller = timer;
}

// ── Enhanced trackUsage integrates with backend API (see api-client.js)
// TrackUsage() calls ewsPost("/api/usage") automatically via updateChildData()

// ── Parent dashboard — real-time listener ────────────────────
function setupRealtimeParentDash() {
  if (role !== 'parent') return;

  ['arjun', 'meera'].forEach(child => {
    listenToChildData(child, (data) => {
      if (data.usageTime !== undefined) {
        const hours = (data.usageTime / 60).toFixed(1);
        const tEl = document.getElementById('d-t');
        if (tEl) tEl.textContent = hours + 'h';
        const prog = document.getElementById('d-t-progress');
        if (prog) prog.style.width = Math.min((hours / 8 * 100), 100) + '%';
      }
      if (data.unlocks !== undefined) {
        const uEl = document.getElementById('d-u');
        if (uEl) uEl.textContent = data.unlocks;
        const prog = document.getElementById('d-u-progress');
        if (prog) prog.style.width = Math.min((data.unlocks / 100 * 100), 100) + '%';
      }
      if (data.riskScore !== undefined) {
        const rEl = document.getElementById('d-r');
        if (rEl) rEl.textContent = data.riskScore + '%';
        const prog = document.getElementById('d-r-progress');
        if (prog) prog.style.width = data.riskScore + '%';
        updateRiskScore(data.riskScore);
      }
      calcR();
    });
  });
}

// ── Load limits & app perms from backend on login ────────────
async function loadBackendSettings() {
  for (const child of ['arjun', 'meera']) {
    // Limits
    const lData = await ewsGet(`/api/limits/${child}`);
    if (lData && lData.hours) {
      limits[child] = lData.hours;
      const slider = document.getElementById(child + '-limit-slider');
      if (slider) slider.value = lData.hours;
    }
    // Lock state
    const lockData = await ewsGet(`/api/lock/${child}`);
    if (lockData) lockState[child] = !!lockData.locked;
    // App permissions
    const appData = await ewsGet(`/api/apps/${child}`);
    if (appData && Array.isArray(appData.apps)) {
      APP_CATS[child] = appData.apps;
    }
  }
  updateChildLimitBadge();
  saveLimits();
}

// ── Simulation controls (teen/child demo) ────────────────────
function addSimControls() {
  if (role === 'teen' || role === 'child') {
    const dash = document.getElementById('tc-dash');
    if (dash && !dash.querySelector('.sim-controls')) {
      const simDiv = document.createElement('div');
      simDiv.className = 'sim-controls';
      simDiv.innerHTML = `
        <div style="display:flex;gap:8px;margin-top:16px;flex-wrap:wrap;">
          <button onclick="simulateUsage(15)" class="action" style="padding:8px 16px;font-size:12px;">+15min Usage</button>
          <button onclick="simulateUnlock()" class="action" style="padding:8px 16px;font-size:12px;background:var(--amber);">+1 Unlock</button>
          <button onclick="simulateRiskUpdate()" class="action" style="padding:8px 16px;font-size:12px;background:var(--red);">Risk +10</button>
        </div>
      `;
      dash.appendChild(simDiv);
    }
  }
}

function simulateUsage(mins) {
  trackUsage(mins);
  showToast(`+${mins}min simulated (synced to parent)`);
}

function simulateUnlock() {
  const unlocksEl = document.getElementById('d-u');
  if (unlocksEl) {
    const current = parseInt(unlocksEl.textContent) || 0;
    unlocksEl.textContent = current + 1;
    const child = role === 'child' ? 'meera' : 'arjun';
    updateChildData(child, { unlocks: current + 1 });
  }
  showToast('Unlock simulated (live sync)');
}

function simulateRiskUpdate() {
  riskScore = Math.min(100, riskScore + 10);
  updateRiskScore(riskScore);
  showToast('Risk updated (live sync)');
}

// ── Patch doLogin to init backend ────────────────────────────
const originalDoLogin = doLogin;
doLogin = function(...args) {
  originalDoLogin(...args);
  setTimeout(async () => {
    await loadBackendSettings();
    setupRealtimeParentDash();
    addSimControls();
    // Child polls for lock state changes
    if (role === 'teen') startLockPolling('arjun');
    if (role === 'child') startLockPolling('meera');
  }, 600);
};

// Password logic (original)
      const PASSWORDS = {
        parent: "parent123",
        teen: "teen2009",
        child: "child456",
      };
      let pendingLogin = null;

      function askPassword(r, name, email, initials, bg, fg, label) {
        pendingLogin = { r, name, email, initials, bg, fg, label };
        const av = document.getElementById("pw-avatar");
        av.textContent = initials;
        av.style.background = bg;
        av.style.color = fg;
        document.getElementById("pw-title").textContent = name;
        document.getElementById("pw-input").value = "";
        document.getElementById("pw-error").style.display = "none";
        document.getElementById("pw-overlay").style.display = "flex";
        setTimeout(() => document.getElementById("pw-input").focus(), 100);
      }

      function submitPw() {
        const entered = document.getElementById("pw-input").value;
        const correct = PASSWORDS[pendingLogin.r];
        if (entered === correct) {
          const { r, name, email, initials, bg, fg, label } = pendingLogin;
          closePw();
          doLogin(r, name, email, initials, bg, fg, label);
        } else {
          const err = document.getElementById("pw-error");
          err.style.display = "block";
          const inp = document.getElementById("pw-input");
          inp.style.borderColor = "rgba(239,68,68,0.6)";
          inp.value = "";
          inp.focus();
          setTimeout(() => {
            inp.style.borderColor = "rgba(255,255,255,0.12)";
          }, 1500);
        }
      }

      function closePw() {
        document.getElementById("pw-overlay").style.display = "none";
        pendingLogin = null;
      }

      function togglePwVis() {
        const inp = document.getElementById("pw-input");
        const eye = document.getElementById("pw-eye");
        if (inp.type === "password") {
          inp.type = "text";
          eye.textContent = "🙈";
        } else {
          inp.type = "password";
          eye.textContent = "👁";
        }
      }

      let role = "parent",
        ddOpen = false,
        pieChart = null;
      const LIMITS_STORAGE_KEY = "ews_limits";
      let limits = { arjun: 4, meera: 2 };
      let usageTime = 0;
      let riskScore = 0;
      let timeline = [];
      const limitCrossNotified = { arjun: false, meera: false };
      const smartAlertState = {
        continuousUsageShown: false,
        nightUsageShown: false,
        riskTrendShown: false,
      };
      const riskScoreHistory = [];
      let toastTimer = null;

      function loadLimits() {
        const raw = localStorage.getItem(LIMITS_STORAGE_KEY);
        if (!raw) return;
        try {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object") {
            if (typeof parsed.arjun === "number") limits.arjun = parsed.arjun;
            if (typeof parsed.meera === "number") limits.meera = parsed.meera;
          }
        } catch (_) {}
      }

      function saveLimits() {
        localStorage.setItem(LIMITS_STORAGE_KEY, JSON.stringify(limits));
      }

      function updateChildLimitBadge(childOverride) {
        const badge = document.getElementById("child-daily-limit-badge");
        if (!badge) return;
        const child = childOverride || (role === "teen" ? "arjun" : "meera");
        badge.textContent = `${limits[child]} h / day`;
      }

      function loadRiskScore() {
        usageTime = Number(localStorage.getItem("usageTime")) || 0;
        riskScore = Number(localStorage.getItem("riskScore")) || 0;
        try {
          timeline = JSON.parse(localStorage.getItem("timeline")) || [];
        } catch (_) {
          timeline = [];
        }
      }

      function updateRiskScore(value) {
        const prevRiskScore = riskScore;
        const nextScore = Number(value);
        riskScore = Number.isFinite(nextScore)
          ? Math.max(0, Math.min(100, Math.round(nextScore)))
          : 0;
        localStorage.setItem("riskScore", riskScore);
        const el = document.getElementById("risk-score-value");
        if (el) el.textContent = riskScore;
        if (prevRiskScore !== riskScore) {
          riskScoreHistory.push(riskScore);
          if (riskScoreHistory.length > 4) {
            riskScoreHistory.shift();
          }
        }
        checkSmartAlerts();
      }

      function getTimelineListEl() {
        let list = document.getElementById("timeline-list");
        if (list) return list;
        const host = document.getElementById("tc-hist");
        if (!host) return null;
        const wrap = document.createElement("div");
        wrap.className = "card";
        wrap.innerHTML =
          '<div class="card-title">Activity timeline</div><div id="timeline-list"></div>';
        host.appendChild(wrap);
        return document.getElementById("timeline-list");
      }

      function renderTimeline() {
        const list = getTimelineListEl();
        if (!list) return;
        list.innerHTML = timeline
          .map(
            (item) =>
              `<div class="hr"><span style="font-weight:500;">${item.text}</span><span style="font-size:11px;color:var(--text2);">${item.time}</span></div>`,
          )
          .join("");
      }

      function addToTimeline(text) {
        const entry = { text, time: new Date().toLocaleTimeString() };
        timeline.push(entry);
        localStorage.setItem("timeline", JSON.stringify(timeline));
        const list = getTimelineListEl();
        if (list) {
          list.innerHTML += `<div class="hr"><span style="font-weight:500;">${entry.text}</span><span style="font-size:11px;color:var(--text2);">${entry.time}</span></div>`;
        }
      }

      function trackUsage(minutes) {
        const mins = Number(minutes) || 0;
        if (mins <= 0) return;
        usageTime += mins;
        localStorage.setItem("usageTime", usageTime);
        if (usageTime > limits.arjun * 60) {
          riskScore += 10;
        }
        updateRiskScore(riskScore);
        addToTimeline("Used device for " + mins + " mins");
        checkSmartAlerts();
      }

      function requestParentNotificationPermission() {
        if (
          role !== "parent" ||
          typeof window === "undefined" ||
          !("Notification" in window) ||
          Notification.permission !== "default"
        ) {
          return;
        }

        Notification.requestPermission().catch(() => {});
      }

      function sendParentNotification(title, message) {
        if (role !== "parent") return;

        if (typeof window === "undefined" || !("Notification" in window)) {
          alert(message);
          return;
        }

        if (Notification.permission === "granted") {
          const notification = new Notification(title, { body: message });
          notification.onclick = () => {
            window.focus();
            notification.close();
          };
          return;
        }

        if (Notification.permission === "denied") {
          alert(message);
          return;
        }

        console.log(`[Parent notification] ${title}: ${message}`);
      }

      function getSmartAlertNightUsage() {
        if (role === "parent") {
          const nightEntries = [
            { label: "Arjun", nightMins: ND.arjun.stats.nightMins },
            { label: "Meera", nightMins: ND.meera.stats.nightMins },
          ];
          return nightEntries.sort((a, b) => b.nightMins - a.nightMins)[0];
        }

        if (role === "teen") {
          return { label: "Arjun", nightMins: ND.arjun.stats.nightMins };
        }

        return { label: "Meera", nightMins: ND.meera.stats.nightMins };
      }

      function hasRiskTrendIncrease() {
        if (riskScoreHistory.length < 4) return false;

        return riskScoreHistory
          .slice(-4)
          .every((score, index, scores) => index === 0 || score > scores[index - 1]);
      }

      function checkSmartAlerts() {
        if (usageTime > 120) {
          if (!smartAlertState.continuousUsageShown) {
            showToast(
              `Warning: Continuous usage crossed ${usageTime} mins. Consider taking a break.`,
              "warning",
            );
            smartAlertState.continuousUsageShown = true;
          }
        } else {
          smartAlertState.continuousUsageShown = false;
        }

        const { label, nightMins } = getSmartAlertNightUsage();
        if (nightMins > 60) {
          if (!smartAlertState.nightUsageShown) {
            showToast(
              `Danger: ${label} has ${nightMins} mins of night usage. Sleep may be affected.`,
              "danger",
            );
            smartAlertState.nightUsageShown = true;
          }
        } else {
          smartAlertState.nightUsageShown = false;
        }

        if (hasRiskTrendIncrease()) {
          if (!smartAlertState.riskTrendShown) {
            showToast(
              "Danger: Risk score increased in 3 consecutive updates. Review activity trends now.",
              "danger",
            );
            smartAlertState.riskTrendShown = true;
          }
        } else {
          smartAlertState.riskTrendShown = false;
        }
      }

function notifyLimitCross(child, usedHours) {
        const overLimit = Number(usedHours) > Number(limits[child]);
        const childName = child.charAt(0).toUpperCase() + child.slice(1);
        if (overLimit && !limitCrossNotified[child]) {
          showToast(
            `âš ï¸ ${childName} crossed daily limit (${usedHours}h / ${limits[child]}h)`,
          );
          if (role === "parent") {
            sendParentNotification(
              "Digital Addiction EWS Alert",
              `âš ï¸ ${childName} exceeded screen time limit (${usedHours}h / ${limits[child]}h)`,
            );
          }
          limitCrossNotified[child] = true;
        }
        if (!overLimit) {
          limitCrossNotified[child] = false;
        }
      }

      loadLimits();
      loadRiskScore();
      renderTimeline();

      // â”€â”€ Seeded random (date-based — same day = same values) â”€â”€
      function seededRand(seed) {
        let s = seed ^ 0x9e3779b9;
        s = Math.imul(s ^ (s >>> 16), 0x85ebca6b);
        s = Math.imul(s ^ (s >>> 13), 0xc2b2ae35);
        return ((s ^ (s >>> 16)) >>> 0) / 0xffffffff;
      }
      function makeSeed(offset = 0) {
        const d = new Date();
        return (
          d.getFullYear() * 10000 +
          (d.getMonth() + 1) * 100 +
          d.getDate() +
          offset * 9973
        );
      }

      // â”€â”€ History: 7 days, generated fresh each day â”€â”€
      function genHistory() {
        const days = [
          "Today",
          "Yesterday",
          "Monday",
          "Sunday",
          "Saturday",
          "Friday",
          "Thursday",
        ];
        const today = new Date();
        return days.map((label, i) => {
          const seed = makeSeed(i);
          const r1 = seededRand(seed);
          const r2 = seededRand(seed + 1);
          const r3 = seededRand(seed + 2);
          // teen profile: higher usage
          const h = parseFloat((2.5 + r1 * 6).toFixed(1));
          const u = Math.round(15 + r2 * 80);
          const risk = Math.round((h / 9) * 60 + (u / 95) * 30 + r3 * 15);
          const capped = Math.min(risk, 95);
          const lv = capped >= 70 ? "High" : capped >= 45 ? "Moderate" : "Low";
          // use actual weekday name for past days
          const dayDate = new Date(today);
          dayDate.setDate(today.getDate() - i);
          const dayName =
            i === 0
              ? "Today"
              : i === 1
                ? "Yesterday"
                : dayDate.toLocaleDateString("en-US", { weekday: "long" });
          return { d: dayName, h, u, r: capped, l: lv };
        });
      }
      const HD = genHistory();

      // â”€â”€ Night data generator â”€â”€
      function fmt12(h, m) {
        const ap = h >= 12 ? "PM" : "AM";
        const hh = h % 12 || 12;
        return `${hh}:${m.toString().padStart(2, "0")} ${ap}`;
      }

      function genArjunNight() {
        const seed = makeSeed(0);
        const r = (i) => seededRand(seed + i * 7);
        const APPS = [
          { name: "Instagram", color: "#a78bfa", type: "Social" },
          { name: "YouTube", color: "#f87171", type: "Video" },
          { name: "BGMI (Game)", color: "#ef4444", type: "Gaming" },
          { name: "WhatsApp", color: "#2dd4bf", type: "Chat" },
          { name: "Snapchat", color: "#fbbf24", type: "Social" },
          { name: "Netflix", color: "#f87171", type: "Video" },
        ];
        // generate 5-8 sessions between 10PMâ€“2:30AM
        const sessionCount = 5 + Math.round(r(0) * 3);
        let timeline = [];
        let curH = 22,
          curM = Math.round(r(1) * 30);
        for (let i = 0; i < sessionCount; i++) {
          const app = APPS[Math.floor(r(i + 2) * APPS.length)];
          const dur = 8 + Math.round(r(i + 10) * 45);
          timeline.push({
            time: fmt12(curH, curM),
            app: app.name,
            dur: dur + " mins",
            color: app.color,
            type: app.type,
          });
          curM += dur + Math.round(r(i + 20) * 12);
          while (curM >= 60) {
            curM -= 60;
            curH++;
          }
          if (curH >= 27) break;
        }
        const latestEntry = timeline[timeline.length - 1];
        const latestH = parseInt(latestEntry.time);
        const nightMins = timeline.reduce((a, t) => a + parseInt(t.dur), 0);
        const sessions = timeline.length;
        const latestTime = latestEntry.time;
        // heatmap 7 days
        const dayNames = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
        const heatmap = dayNames.map((day, di) => {
          const ds = makeSeed(di + 1);
          const h = Array.from({ length: 24 }, (_, hr) => {
            const v = seededRand(ds + hr * 3);
            // night hours 22-24, 0-3 â†’ higher chance
            const isNight = hr >= 22 || hr < 3;
            if (isNight)
              return v < 0.3
                ? 0
                : v < 0.55
                  ? 1
                  : v < 0.75
                    ? 2
                    : v < 0.9
                      ? 3
                      : 4;
            if (hr >= 8 && hr <= 20)
              return v < 0.6 ? 0 : v < 0.8 ? 1 : v < 0.95 ? 2 : 3;
            return 0;
          });
          return { day, h };
        });
        // app breakdown
        const appTotals = { Gaming: 0, Social: 0, Video: 0, Chat: 0 };
        timeline.forEach((t) => {
          if (appTotals[t.type] !== undefined)
            appTotals[t.type] += parseInt(t.dur);
        });
        const labels = Object.keys(appTotals).filter((k) => appTotals[k] > 0);
        const data = labels.map((k) => appTotals[k]);
        const colorMap = {
          Gaming: "#ef4444",
          Social: "#a78bfa",
          Video: "#f87171",
          Chat: "#2dd4bf",
        };
        const colors = labels.map((k) => colorMap[k]);
        const alertType = nightMins > 60 ? "ad" : nightMins > 30 ? "aw" : "ao";
        const alertMsg =
          nightMins > 60
            ? `Arjun used phone until ${latestTime} — ${nightMins} mins of night activity detected.`
            : nightMins > 30
              ? `Arjun had ${nightMins} mins of late-night usage. Monitor closely.`
              : `Arjun had only ${nightMins} mins of night activity — acceptable range.`;
        return {
          stats: { nightMins, sessions, latestTime },
          alert: { type: alertType, msg: alertMsg },
          timeline,
          heatmap,
          apps: { labels, data, colors },
        };
      }

      function genMeeraNight() {
        const seed = makeSeed(5);
        const r = (i) => seededRand(seed + i * 11);
        const nightMins = r(0) < 0.4 ? 0 : Math.round(5 + r(1) * 20);
        const sessions = nightMins === 0 ? 0 : 1;
        const latestTime =
          nightMins > 0 ? fmt12(22, Math.round(r(2) * 30)) : "—";
        const timeline =
          nightMins > 0
            ? [
                {
                  time: fmt12(22, Math.round(r(3) * 20)),
                  app: "YouTube Kids",
                  dur: nightMins + " mins",
                  color: "#f87171",
                  type: "Video",
                },
              ]
            : [];
        const dayNames = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
        const heatmap = dayNames.map((day, di) => {
          const ds = makeSeed(di + 10);
          const h = Array.from({ length: 24 }, (_, hr) => {
            const v = seededRand(ds + hr * 5);
            return hr >= 20 && hr < 22 ? (v < 0.2 ? 1 : 0) : 0;
          });
          return { day, h };
        });
        const alertType = nightMins > 15 ? "aw" : "ao";
        const alertMsg =
          nightMins === 0
            ? "Meera had no night activity — great sleep hygiene!"
            : nightMins > 15
              ? `Meera had ${nightMins} mins of night usage. Consider an earlier bedtime.`
              : `Meera had only ${nightMins} mins of night activity — healthy range.`;
        return {
          stats: { nightMins, sessions, latestTime },
          alert: { type: alertType, msg: alertMsg },
          timeline,
          heatmap,
          apps: {
            labels: nightMins > 0 ? ["Video"] : [],
            data: nightMins > 0 ? [nightMins] : [],
            colors: ["#f87171"],
          },
        };
      }

      const ND = { arjun: genArjunNight(), meera: genMeeraNight() };

      function calculateSleepScore(nightMins) {
        const safeNightMins = Math.max(0, Number(nightMins) || 0);
        const rawScore = 100 - safeNightMins * 1.5;
        const score = Math.max(0, Math.min(100, Math.round(rawScore)));

        if (score >= 80) {
          return { score, category: "Excellent" };
        }
        if (score >= 50) {
          return { score, category: "Moderate" };
        }
        return { score, category: "Poor" };
      }

      function getSleepCategoryStyles(category) {
        if (category === "Excellent") {
          return {
            background: "rgba(16,185,129,0.12)",
            color: "var(--green)",
            border: "1px solid rgba(16,185,129,0.2)",
          };
        }
        if (category === "Moderate") {
          return {
            background: "rgba(245,158,11,0.12)",
            color: "var(--amber)",
            border: "1px solid rgba(245,158,11,0.2)",
          };
        }
        return {
          background: "rgba(239,68,68,0.12)",
          color: "var(--red2)",
          border: "1px solid rgba(239,68,68,0.2)",
        };
      }

      function predictRisk(usageTime, unlocks, nightMins) {
        const usageHours = Math.max(0, Number(usageTime) || 0) / 60;
        const safeUnlocks = Math.max(0, Number(unlocks) || 0);
        const safeNightMins = Math.max(0, Number(nightMins) || 0);

        const usageScore = Math.min(100, (usageHours / 5) * 100);
        const unlockScore = Math.min(100, (safeUnlocks / 70) * 100);
        const nightScore = Math.min(100, (safeNightMins / 60) * 100);

        const predictedRiskScore = Math.max(
          0,
          Math.min(
            100,
            Math.round(
              usageScore * 0.4 + unlockScore * 0.3 + nightScore * 0.3,
            ),
          ),
        );

        let riskLevel = "Low";
        if (predictedRiskScore >= 70) {
          riskLevel = "High";
        } else if (predictedRiskScore >= 40) {
          riskLevel = "Moderate";
        }

        return { predictedRiskScore, riskLevel };
      }

      function getRiskLevelStyles(level) {
        if (level === "High") {
          return {
            background: "rgba(239,68,68,0.12)",
            color: "var(--red2)",
            border: "1px solid rgba(239,68,68,0.2)",
          };
        }
        if (level === "Moderate") {
          return {
            background: "rgba(245,158,11,0.12)",
            color: "var(--amber)",
            border: "1px solid rgba(245,158,11,0.2)",
          };
        }
        return {
          background: "rgba(16,185,129,0.12)",
          color: "var(--green)",
          border: "1px solid rgba(16,185,129,0.2)",
        };
      }

      function getDashboardNightUsage() {
        if (role === "parent") {
          return Math.round(
            (ND.arjun.stats.nightMins + ND.meera.stats.nightMins) / 2,
          );
        }
        return role === "teen" ? ND.arjun.stats.nightMins : ND.meera.stats.nightMins;
      }

      function updateDashboardSleepScore() {
        const sleepScoreEl = document.getElementById("d-sleep-score");
        const sleepCategoryEl = document.getElementById("d-sleep-category");
        if (!sleepScoreEl || !sleepCategoryEl) return;

        const nightMins = getDashboardNightUsage();
        const { score, category } = calculateSleepScore(nightMins);
        const styles = getSleepCategoryStyles(category);

        sleepScoreEl.textContent = score;
        sleepCategoryEl.textContent = category;
        sleepCategoryEl.style.background = styles.background;
        sleepCategoryEl.style.color = styles.color;
        sleepCategoryEl.style.border = styles.border;
      }

      function updateDashboardPrediction(usageMinutes, unlocks) {
        const scoreEl = document.getElementById("d-predict-score");
        const levelEl = document.getElementById("d-predict-level");
        if (!scoreEl || !levelEl) return;

        const nightMins = getDashboardNightUsage();
        const { predictedRiskScore, riskLevel } = predictRisk(
          usageMinutes,
          unlocks,
          nightMins,
        );
        const styles = getRiskLevelStyles(riskLevel);

        scoreEl.textContent = `${predictedRiskScore}%`;
        levelEl.textContent = riskLevel;
        levelEl.style.background = styles.background;
        levelEl.style.color = styles.color;
        levelEl.style.border = styles.border;
      }

      function show(id) {
        document
          .querySelectorAll(".pg")
          .forEach((p) => p.classList.remove("on"));
        document.getElementById(id).classList.add("on");
      }
      function toggleDD() {
        ddOpen = !ddOpen;
        document.getElementById("dd-menu").classList.toggle("open", ddOpen);
        document.getElementById("chev").classList.toggle("open", ddOpen);
      }
      document.addEventListener("click", (e) => {
        const p = document.getElementById("user-pill"),
          m = document.getElementById("dd-menu");
        if (p && m && !p.contains(e.target) && !m.contains(e.target)) {
          ddOpen = false;
          m.classList.remove("open");
          document.getElementById("chev")?.classList.remove("open");
        }
      });
      function switchAcc() {
        ddOpen = false;
        document.getElementById("dd-menu").classList.remove("open");
        show("pg-popup");
        setTimeout(initGLogin, 50);
      }
      function logout() {
        ddOpen = false;
        document.getElementById("dd-menu").classList.remove("open");
        swTab("dash", document.querySelector(".tab"));
        show("pg-login");
      }
      function doLogin(r, name, email, initials, bg, fg, label) {
        role = r;
        document.getElementById("ck-email").textContent = email;
        show("pg-checking");
        setTimeout(() => {
          const av = document.getElementById("uav");
          av.textContent = initials;
          av.style.background = bg;
          av.style.color = fg;
          document.getElementById("uname").textContent = name.split(" ")[0];
          document.getElementById("dd-name").textContent = name;
          document.getElementById("dd-email").textContent = email;
          const rb = document.getElementById("rbadge");
          rb.textContent = label;
          rb.style.background = bg;
          rb.style.color = fg;
          rb.style.border = `1px solid ${fg}55`;
          setupDash();
          buildHist();
          renderTimeline();
          seedRiskSliders();
          calcR();
          initLimitsPanel();
          document.getElementById("lim-p").style.display =
            r === "parent" ? "block" : "none";
          document.getElementById("lim-c").style.display =
            r !== "parent" ? "block" : "none";
          document.getElementById("parent-kids").style.display =
            r === "parent" ? "block" : "none";
          document.getElementById("night-tab").style.display =
            r === "parent" ? "" : "none";
          renderNight("arjun");
          show("pg-app");
          requestParentNotificationPermission();
        }, 1400);
      }
      function setupDash() {
        const today = HD[0];
        let t, u, r, lv, c, alertHtml;
        if (role === "parent") {
          // parent sees average of all children (use today's generated data scaled down)
          const avgH = (today.h * 0.8).toFixed(1);
          const avgU = Math.round(today.u * 0.85);
          r = Math.round(today.r * 0.85);
          lv = r >= 70 ? "High" : r >= 45 ? "Moderate" : "Low";
          c =
            r >= 70 ? "var(--red)" : r >= 45 ? "var(--amber)" : "var(--green)";
          t = avgH + "h avg";
          u = "" + avgU;
          const arjunH = today.h.toFixed(1);
          const meeraH = (today.h * 0.4).toFixed(1);
          notifyLimitCross("arjun", arjunH);
          notifyLimitCross("meera", meeraH);
          alertHtml =
            today.r >= 70
              ? `<div class="ab ad">Arjun exceeded limit today — ${arjunH}h recorded. Check night monitor.</div>`
              : today.r >= 45
                ? `<div class="ab aw">Arjun at ${arjunH}h today — approaching daily limit.</div>`
                : `<div class="ab ao">Both children within healthy limits today.</div>`;
        } else if (role === "teen") {
          t = today.h + "h";
          u = "" + today.u;
          r = today.r;
          notifyLimitCross("arjun", today.h);
          lv = r >= 70 ? "High" : r >= 45 ? "Moderate" : "Low";
          c =
            r >= 70 ? "var(--red)" : r >= 45 ? "var(--amber)" : "var(--green)";
          alertHtml =
            r >= 70
              ? `<div class="ab ad">Screen time is high today (${today.h}h). Take a break!</div>`
              : r >= 45
                ? `<div class="ab aw">Screen time is ${today.h}h — ${r}% of daily limit.</div>`
                : `<div class="ab ao">Usage is within healthy limits today. Keep it up!</div>`;
        } else {
          const ch = parseFloat((today.h * 0.4).toFixed(1));
          const cu = Math.round(today.u * 0.35);
          r = Math.round(today.r * 0.4);
          notifyLimitCross("meera", ch);
          lv = r >= 70 ? "High" : r >= 45 ? "Moderate" : "Low";
          c =
            r >= 70 ? "var(--red)" : r >= 45 ? "var(--amber)" : "var(--green)";
          t = ch + "h";
          u = "" + cu;
          alertHtml = `<div class="ab ao">Usage is within healthy limits today.</div>`;
        }
        document.getElementById("d-t").textContent = t;
        document.getElementById("d-u").textContent = u;
        document.getElementById("d-r").textContent = r + "%";
        document.getElementById("d-rl").textContent = lv;
        document.getElementById("d-rl").style.color = c;
        const f = document.getElementById("d-rf");
        f.style.width = r + "%";
        f.style.background = c;
        document.getElementById("dash-alert").innerHTML = alertHtml;
        updateDashboardSleepScore();
        updateDashboardPrediction(parseFloat(t) * 60 || 0, Number(u) || 0);
      }
      function buildHist() {
        const lc = {
          High: "rgba(239,68,68,0.12)|#f87171|rgba(239,68,68,0.2)",
          Moderate: "rgba(245,158,11,0.12)|#fbbf24|rgba(245,158,11,0.2)",
          Low: "rgba(16,185,129,0.12)|#34d399|rgba(16,185,129,0.2)",
        };
        document.getElementById("hist-list").innerHTML = HD.map((d) => {
          const [bg, fg, bd] = (lc[d.l] || lc.Low).split("|");
          return `<div class="hr"><span style="font-weight:500;">${d.d}</span><span style="color:var(--text2);font-size:12px;">${d.h}h · ${d.u} unlocks</span><span class="badge" style="background:${bg};color:${fg};border:1px solid ${bd};">${d.l}</span></div>`;
        }).join("");
      }
      function hC(v) {
        return v === 0
          ? "#f1f5f9"
          : v === 1
            ? "rgba(245,158,11,0.25)"
            : v === 2
              ? "rgba(245,158,11,0.5)"
              : v === 3
                ? "rgba(220,38,38,0.4)"
                : "rgba(220,38,38,0.75)";
      }
      function renderNight(child) {
        if (pieChart) {
          pieChart.destroy();
          pieChart = null;
        }
        const d = ND[child];
        const tl = d.timeline
          .map(
            (t) =>
              `<div class="tl-row"><span class="tl-time">${t.time}</span><div class="tl-dot" style="background:${t.color};box-shadow:0 0 6px ${t.color}55;"></div><div><div class="tl-app">${t.app}</div><div class="tl-dur">${t.dur} · <span class="badge" style="background:${t.color}22;color:${t.color};border:1px solid ${t.color}44;font-size:9px;">${t.type}</span></div></div></div>`,
          )
          .join("");
        const hm = d.heatmap
          .map(
            (row) =>
              `<div class="heat-row"><span style="font-size:10px;color:var(--text2);min-width:32px;font-family:'Plus Jakarta Sans',sans-serif;">${row.day}</span><div class="heat-bars">${row.h
                .map((v, i) => {
                  const n = i >= 22 || i < 6;
                  return `<div class="hb" style="background:${n && v > 0 ? hC(v) : n ? "rgba(37,99,235,0.05)" : hC(v)};${n ? "outline:1px solid rgba(37,99,235,0.1);outline-offset:-1px;" : ""}"></div>`;
                })
                .join("")}</div></div>`,
          )
          .join("");
        document.getElementById("night-content").innerHTML = `
    <div class="ctabs"><div class="ctab ${child === "arjun" ? "on" : ""}" onclick="renderNight('arjun')"><div class="cn">Arjun</div><div class="cs">Teen · 15 yrs</div></div><div class="ctab ${child === "meera" ? "on" : ""}" onclick="renderNight('meera')"><div class="cn">Meera</div><div class="cs">Child · 9 yrs</div></div></div>
    <div class="ab ${d.alert.type}">${d.alert.msg}</div>
    <div class="sg"><div class="sc"><div class="sv">${d.stats.nightMins}m</div><div class="sl">Night usage</div></div><div class="sc"><div class="sv">${d.stats.sessions}</div><div class="sl">Sessions</div></div><div class="sc"><div class="sv" style="font-size:14px;">${d.stats.latestTime}</div><div class="sl">Latest</div></div></div>
    <div class="card"><div class="card-title">Last night — app timeline</div>${tl}</div>
    <div class="card"><div class="card-title">7-day activity heatmap</div>
      <div style="display:flex;gap:3px;padding-left:36px;margin-bottom:5px;">${["12 AM", "6 AM", "12 PM", "6 PM", "12 AM"].map((t) => `<span style="font-size:9px;color:var(--text3);flex:1;text-align:center;">${t}</span>`).join("")}</div>
      ${hm}
      <div style="display:flex;align-items:center;gap:5px;margin-top:8px;font-size:10px;color:var(--text3);"><span>Less</span>${["#f1f5f9", "rgba(245,158,11,0.25)", "rgba(245,158,11,0.5)", "rgba(220,38,38,0.4)", "rgba(220,38,38,0.75)"].map((c) => `<div style="width:10px;height:10px;border-radius:2px;background:${c};border:1px solid #e2e5ea;"></div>`).join("")}<span>More</span></div>
    </div>
    <div class="card"><div class="card-title">Night usage by app</div>
      <div id="pie-lg" style="display:flex;flex-wrap:wrap;gap:10px;margin-bottom:12px;font-size:11px;color:var(--text2);"></div>
      <div style="position:relative;width:100%;height:170px;"><canvas id="pie-c" role="img" aria-label="Night app usage ${child}">${d.apps.labels.join(", ")}</canvas></div>
    </div>`;
        const lg = document.getElementById("pie-lg");
        d.apps.labels.forEach((l, i) => {
          lg.innerHTML += `<span style="display:flex;align-items:center;gap:4px;"><span style="width:8px;height:8px;border-radius:2px;background:${d.apps.colors[i]};display:inline-block;"></span>${l} — ${d.apps.data[i]}m</span>`;
        });
        setTimeout(() => {
          const ctx = document.getElementById("pie-c");
          if (ctx)
            pieChart = new Chart(ctx, {
              type: "doughnut",
              data: {
                labels: d.apps.labels,
                datasets: [
                  {
                    data: d.apps.data,
                    backgroundColor: d.apps.colors,
                    borderWidth: 3,
                    borderColor: "#ffffff",
                  },
                ],
              },
              options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                cutout: "65%",
              },
            });
        }, 50);
      }
      // ---- PARENT CONTROLS ----
      const APP_CATS = {
        arjun: [
          {
            id: "social",
            icon: "📸",
            name: "Social Media",
            sub: "Instagram, Snapchat, TikTok",
            color: "rgba(167,139,250,0.15)",
            allowed: true,
          },
          {
            id: "gaming",
            icon: "🎮",
            name: "Gaming",
            sub: "BGMI, Ludo King, etc.",
            color: "rgba(239,68,68,0.1)",
            allowed: true,
          },
          {
            id: "video",
            icon: "▶️",
            name: "Video Streaming",
            sub: "YouTube, Netflix, etc.",
            color: "rgba(248,113,113,0.1)",
            allowed: true,
          },
          {
            id: "chat",
            icon: "💬",
            name: "Chat & Messaging",
            sub: "WhatsApp, Telegram",
            color: "rgba(45,212,191,0.1)",
            allowed: true,
          },
        ],
        meera: [
          {
            id: "social",
            icon: "📸",
            name: "Social Media",
            sub: "Instagram, TikTok",
            color: "rgba(167,139,250,0.15)",
            allowed: false,
          },
          {
            id: "gaming",
            icon: "🎮",
            name: "Gaming",
            sub: "Educational games only",
            color: "rgba(239,68,68,0.1)",
            allowed: true,
          },
          {
            id: "video",
            icon: "▶️",
            name: "Video (Kids)",
            sub: "YouTube Kids only",
            color: "rgba(248,113,113,0.1)",
            allowed: true,
          },
          {
            id: "chat",
            icon: "💬",
            name: "Chat & Messaging",
            sub: "WhatsApp, Telegram",
            color: "rgba(45,212,191,0.1)",
            allowed: false,
          },
        ],
      };
      const lockState = { arjun: false, meera: false };

      function buildAppControls(child) {
        const cats = APP_CATS[child];
        document.getElementById("app-controls-" + child).innerHTML = cats
          .map(
            (c) => `
    <div class="app-ctrl-row">
      <div class="app-ctrl-info">
        <div class="app-ctrl-icon" style="background:${c.color};">${c.icon}</div>
        <div><div class="app-ctrl-name">${c.name}</div><div class="app-ctrl-sub">${c.sub}</div></div>
      </div>
      <label class="toggle-sw">
        <input type="checkbox" id="app-${child}-${c.id}" ${c.allowed ? "checked" : ""} onchange="updateChildAppView()">
        <span class="toggle-knob"></span>
      </label>
    </div>`,
          )
          .join("");
      }

      function buildChildAppStatus() {
        // show for teen/child login — reflect arjun's settings
        const cats = APP_CATS[role === "teen" ? "arjun" : "meera"];
        document.getElementById("child-app-status").innerHTML = cats
          .map(
            (c) => `
    <div class="app-ctrl-row">
      <div class="app-ctrl-info">
        <div class="app-ctrl-icon" style="background:${c.color};">${c.icon}</div>
        <div><div class="app-ctrl-name">${c.name}</div></div>
      </div>
      <span class="badge" style="background:${c.allowed ? "rgba(16,185,129,0.1)" : "rgba(220,38,38,0.1)"};color:${c.allowed ? "var(--green)" : "var(--red2)"};border:1px solid ${c.allowed ? "rgba(16,185,129,0.2)" : "rgba(220,38,38,0.2)"};">${c.allowed ? "Allowed" : "Blocked"}</span>
    </div>`,
          )
          .join("");
      }

      function onBlockedAppOpen() {
        updateRiskScore(riskScore + 20);
        addToTimeline("Tried to open blocked app");
      }

      function updateChildAppView() {
        ["arjun", "meera"].forEach((child) => {
          APP_CATS[child].forEach((cat) => {
            const cb = document.getElementById(`app-${child}-${cat.id}`);
            if (cb) cat.allowed = cb.checked;
          });
        });
        if (role !== "parent") {
          buildChildAppStatus();
          const activeChild = role === "teen" ? "arjun" : "meera";
          const hasBlocked = APP_CATS[activeChild].some((cat) => !cat.allowed);
          if (hasBlocked) onBlockedAppOpen();
        }
      }

      function lpSwitch(child) {
        ["arjun", "meera"].forEach((c) => {
          document.getElementById("lp-" + c).style.display =
            c === child ? "block" : "none";
          document
            .getElementById("lp-tab-" + c)
            .classList.toggle("on", c === child);
        });
      }

      function updateLimitDisplay(child) {
        const v = document.getElementById(child + "-limit-slider").value;
        document.getElementById(child + "-limit-val").textContent = v + " h";
      }

      function toggleNightUI(child) {
        const on = document.getElementById("night-toggle-" + child).checked;
        document.getElementById("night-time-" + child).style.display = on
          ? "block"
          : "none";
      }

      function toggleLock(child) {
        lockState[child] = !lockState[child];
        const btn = document.getElementById("lock-btn-" + child);
        const banner = document.getElementById("lock-banner-" + child);
        // Persist to backend so child polls and reacts in real-time
        ewsPost("/api/lock", { child, locked: lockState[child] });
        if (lockState[child]) {
          btn.textContent =
            "ðŸ”“ Unlock " +
            child.charAt(0).toUpperCase() +
            child.slice(1) +
            "'s device";
          btn.style.background = "var(--green)";
          btn.style.boxShadow = "0 2px 10px rgba(5,150,105,0.3)";
          banner.style.display = "flex";
          showToast(
            "ðŸ”’ " +
              child.charAt(0).toUpperCase() +
              child.slice(1) +
              "'s device locked!",
          );
        } else {
          btn.textContent =
            "ðŸ”’ Lock " +
            child.charAt(0).toUpperCase() +
            child.slice(1) +
            "'s device now";
          btn.style.background = "var(--red)";
          btn.style.boxShadow = "0 2px 10px rgba(220,38,38,0.3)";
          banner.style.display = "none";
          showToast(
            "ðŸ”“ " +
              child.charAt(0).toUpperCase() +
              child.slice(1) +
              "'s device unlocked.",
          );
        }
        // update child view
        if (
          (role === "teen" && child === "arjun") ||
          (role === "child" && child === "meera")
        ) {
          document.getElementById("child-lock-screen").style.display =
            lockState[child] ? "block" : "none";
          document.getElementById("child-normal-view").style.display =
            lockState[child] ? "none" : "block";
        }
      }

      function saveLimitAlert(name) {
        const child = name.toLowerCase();
        const slider = document.getElementById(child + "-limit-slider");
        if (!slider || limits[child] === undefined) return;
        limits[child] = Number(slider.value);
        saveLimits();
        updateChildLimitBadge(child);
        // Persist to backend
        ewsPost("/api/limits", { child, hours: limits[child] });
        showToast("✅ " + name + "'s daily limit saved!");
      }
      function saveNightAlert(name) {
        const child = name.toLowerCase();
        const enabled = document.getElementById("night-toggle-" + child)?.checked ?? true;
        const from = parseInt(document.getElementById("night-from-" + child)?.value) || 21;
        const to   = parseInt(document.getElementById("night-to-"   + child)?.value) || 6;
        // Persist to backend
        ewsPost("/api/night", { child, enabled, from, to });
        showToast("🌙 Night block updated for " + name + "!");
      }
      function saveBreakAlert(name) {
        const child = name.toLowerCase();
        const minutes = parseInt(document.getElementById("break-" + child)?.value) || 30;
        // Persist to backend
        ewsPost("/api/break", { child, minutes });
        showToast("🔔 Break reminder saved for " + name + "!");
      }

      function showToast(msg, type = "default") {
        const t = document.getElementById("toast");
        if (!t) return;
        if (toastTimer) clearTimeout(toastTimer);
        t.textContent = msg;
        t.classList.remove("warning", "danger");
        if (type === "warning" || type === "danger") {
          t.classList.add(type);
        }
        t.classList.add("show");
        toastTimer = setTimeout(() => {
          t.classList.remove("show", "warning", "danger");
        }, 2500);
      }

      function initLimitsPanel() {
        buildAppControls("arjun");
        buildAppControls("meera");
        ["arjun", "meera"].forEach((child) => {
          const slider = document.getElementById(child + "-limit-slider");
          if (!slider) return;
          slider.value = limits[child];
          updateLimitDisplay(child);
        });
        if (role !== "parent") {
          buildChildAppStatus();
          updateChildLimitBadge();
        }
      }
      // ---- END PARENT CONTROLS ----

      // ---- GOOGLE LOGIN FLOW ----
      const G_ACCOUNTS = {
        "priya.murugan@gmail.com": {
          role: "parent",
          name: "Priya Murugan",
          initials: "PM",
          bg: "rgba(96,165,250,0.2)",
          fg: "#60a5fa",
          label: "Parent",
          password: "parent123",
          avBg: "#e8f0fe",
          avFg: "#1a73e8",
        },
        "arjun.m2009@gmail.com": {
          role: "teen",
          name: "Arjun Murugan",
          initials: "AM",
          bg: "rgba(167,139,250,0.2)",
          fg: "#a78bfa",
          label: "Teen",
          password: "teen2009",
          avBg: "#f3e8ff",
          avFg: "#7c3aed",
        },
        "meera.murugan@gmail.com": {
          role: "child",
          name: "Meera Murugan",
          initials: "MM",
          bg: "rgba(45,212,191,0.2)",
          fg: "#2dd4bf",
          label: "Child",
          password: "child456",
          avBg: "#d1fae5",
          avFg: "#059669",
        },
      };
      let gCurrentAccount = null;

      // Float label effect
      function setupFloatLabel(inputId, labelId) {
        const inp = document.getElementById(inputId);
        const lbl = document.getElementById(labelId);
        if (!inp || !lbl) return;
        const update = () => {
          if (inp.value.length > 0) {
            lbl.style.top = "6px";
            lbl.style.fontSize = "11px";
            lbl.style.transform = "none";
          } else {
            lbl.style.top = "50%";
            lbl.style.fontSize = "16px";
            lbl.style.transform = "translateY(-50%)";
          }
        };
        inp.addEventListener("input", update);
        inp.addEventListener("focus", () => {
          lbl.style.top = "6px";
          lbl.style.fontSize = "11px";
          lbl.style.transform = "none";
        });
        inp.addEventListener("blur", update);
      }

      function initGLogin() {
        // reset to account picker step
        document.getElementById("g-step-email").style.display = "block";
        document.getElementById("g-step-pw").style.display = "none";
      }

      function pickAccount(email) {
        const err = document.getElementById("g-email-err");
        gCurrentAccount = G_ACCOUNTS[email];
        if (!gCurrentAccount) return;
        // fill password step
        document.getElementById("g-acc-av").textContent =
          gCurrentAccount.initials;
        document.getElementById("g-acc-av").style.background =
          gCurrentAccount.avBg;
        document.getElementById("g-acc-av").style.color = gCurrentAccount.avFg;
        document.getElementById("g-acc-name").textContent =
          gCurrentAccount.name;
        document.getElementById("g-welcome-email").textContent = email;
        document.getElementById("g-pw-input").value = "";
        document.getElementById("g-pw-err").style.display = "none";
        const pwLbl = document.getElementById("g-pw-label");
        pwLbl.style.top = "50%";
        pwLbl.style.fontSize = "16px";
        pwLbl.style.transform = "translateY(-50%)";
        // switch steps
        document.getElementById("g-step-email").style.display = "none";
        document.getElementById("g-step-pw").style.display = "block";
        setTimeout(() => {
          document.getElementById("g-pw-input").focus();
          setupFloatLabel("g-pw-input", "g-pw-label");
        }, 100);
      }

      function gPwBack() {
        document.getElementById("g-step-pw").style.display = "none";
        document.getElementById("g-step-email").style.display = "block";
      }

      function gPwNext() {
        const pw = document.getElementById("g-pw-input").value;
        if (!gCurrentAccount || pw !== gCurrentAccount.password) {
          document.getElementById("g-pw-err").style.display = "block";
          document.getElementById("g-pw-input").style.borderColor = "#d93025";
          document.getElementById("g-pw-input").style.borderWidth = "2px";
          return;
        }
        document.getElementById("g-pw-err").style.display = "none";
        const a = gCurrentAccount;
        const email = document.getElementById("g-welcome-email").textContent;
        doLogin(a.role, a.name, email, a.initials, a.bg, a.fg, a.label);
      }

      function toggleGPwVis() {
        const inp = document.getElementById("g-pw-input");
        const eye = document.getElementById("g-pw-eye");
        if (inp.type === "password") {
          inp.type = "text";
          eye.textContent = "ðŸ™ˆ";
        } else {
          inp.type = "password";
          eye.textContent = "ðŸ‘";
        }
      }
      // ---- END GOOGLE LOGIN FLOW ----

      function seedRiskSliders() {
        const today = HD[0];
        const seed = makeSeed(0);
        const lateNight = Math.round(seededRand(seed + 50) * 50);
        const social = Math.round(seededRand(seed + 51) * 60 + 10);
        const gaming = Math.round(seededRand(seed + 52) * 40 + 5);
        document.getElementById("r1").value = Math.min(today.h, 12);
        document.getElementById("r2").value = Math.min(today.u, 150);
        document.getElementById("r3").value = lateNight;
        document.getElementById("r4").value = social;
        document.getElementById("r5").value = gaming;
      }
      function calcR() {
        const s = +document.getElementById("r1").value,
          u = +document.getElementById("r2").value,
          n = +document.getElementById("r3").value,
          so = +document.getElementById("r4").value,
          g = +document.getElementById("r5").value;
        ["r1", "r2", "r3", "r4", "r5"].forEach((id, i) => {
          document.getElementById("v" + (i + 1)).textContent = [s, u, n, so, g][
            i
          ];
        });
        const targetUsageMinutes = Math.round(s * 60);
        if (targetUsageMinutes > usageTime) {
          trackUsage(targetUsageMinutes - usageTime);
        } else {
          updateRiskScore(riskScore);
        }
        let age = "Adult",
          conf = 70;
        if (s >= 7 && g >= 40 && n >= 30) {
          age = "Child/Teen";
          conf = 91;
        } else if (n >= 35 && so + g >= 60) {
          age = "Teen";
          conf = 84;
        }
        const lv = riskScore >= 70 ? "High" : riskScore >= 45 ? "Moderate" : "Low";
        const [abg, afg, abc] =
          riskScore >= 70
            ? ["rgba(239,68,68,0.1)", "#f87171", "rgba(239,68,68,0.2)"]
            : riskScore >= 45
              ? ["rgba(245,158,11,0.1)", "#fbbf24", "rgba(245,158,11,0.2)"]
              : ["rgba(16,185,129,0.1)", "#34d399", "rgba(16,185,129,0.2)"];
        const bc =
          riskScore >= 70
            ? "var(--red)"
            : riskScore >= 45
              ? "var(--amber)"
              : "var(--green)";
        const tip =
          riskScore >= 70
            ? "High risk — set strict daily limits and enable night block immediately."
            : riskScore >= 45
              ? "Moderate risk — reduce late-night usage and set daily screen limits."
              : "Healthy usage! Keep monitoring weekly.";
        document.getElementById("risk-out").innerHTML =
          `<div class="sg" style="grid-template-columns:1fr 1fr;margin-bottom:12px;"><div class="sc"><div class="sv"><span id="risk-score-value">${riskScore}</span>%</div><div class="sl">Risk score</div></div><div class="sc"><span class="badge" style="background:${abg};color:${afg};border:1px solid ${abc};font-size:13px;">${lv}</span><div class="sl" style="margin-top:5px;">Level</div></div></div><div style="display:flex;align-items:center;gap:8px;margin-bottom:12px;"><span style="font-size:12px;color:var(--text2);">Auto-detected:</span><span class="badge" style="background:rgba(108,99,255,0.12);color:var(--accent2);border:1px solid rgba(108,99,255,0.25);">${age}</span><span style="font-size:10px;color:var(--text3);">${conf}% confident</span></div><div class="rb"><div class="rf" style="width:${riskScore}%;background:${bc};"></div></div><div class="ab ${riskScore >= 70 ? "ad" : riskScore >= 45 ? "aw" : "ao"}" style="margin-top:12px;">${tip}</div>`;
        document.getElementById("risk-score-value").textContent = riskScore;
      }
      // NEW UI INTERACTIONS
      function initIcons() {
        if (typeof lucide !== 'undefined') {
          lucide.createIcons({
            attrs: { class: 'lucide w-5 h-5' }
          });
        }
      }

      let sidebarOpen = false;

      function toggleSidebar() {
        const sidebar = document.getElementById('sidebar');
        sidebar.classList.toggle('open');
        sidebarOpen = !sidebarOpen;
      }

      function toggleNotifs() {
        const dropdown = document.getElementById('notif-dropdown');
        dropdown.classList.toggle('open');
      }

      // Enhanced swTab for sidebar
      function swTab(id, el) {
        document
          .querySelectorAll(".tc")
          .forEach((t) => t.classList.remove("on"));
        document
          .querySelectorAll(".tab, .sidebar-item")
          .forEach((t) => t.classList.remove("on", "active"));
        document.getElementById("tc-" + id).classList.add("on");
        
        // Update sidebar active
        document.querySelectorAll('.sidebar-item[data-tab="' + id + '"]')
          .forEach(item => item.classList.add('active'));
        
        if (el) {
          if (el.classList.contains('tab')) el.classList.add("on");
          else el.classList.add("active");
        }
        
        // Close mobile sidebar and notifs
        if (window.innerWidth <= 1024) {
          document.getElementById('sidebar').classList.remove('open');
        }
        document.getElementById('notif-dropdown').classList.remove('open');
      }

      // Init on DOM ready
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function() {
          initIcons();
        });
      } else {
        initIcons();
      }

      // Smart Notification Navigation
      function handleNotifClick(item) {
        if (role !== 'parent') return; // Parent only
        
        const tab = item.dataset.tab;
        const scrollTarget = item.dataset.scroll;
        const dropdown = document.getElementById('notif-dropdown');
        
        // Close dropdown
        dropdown.classList.remove('open');
        
        // Switch tab
        swTab(tab);
        
        // Scroll to target (delay for tab transition)
        setTimeout(() => {
          if (scrollTarget) {
            const targetEl = document.getElementById(scrollTarget);
            if (targetEl) {
              targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
              
              // Highlight
              targetEl.classList.add('notif-highlight');
              setTimeout(() => {
                targetEl.classList.remove('notif-highlight');
              }, 2000);
            }
          }
        }, 300);
      }

      // Close dropdowns on outside click
      document.addEventListener('click', function(e) {
        const notifBell = document.getElementById('notif-bell');
        const notifDrop = document.getElementById('notif-dropdown');
        if (notifBell && notifDrop && !notifBell.contains(e.target) && !notifDrop.contains(e.target)) {
          notifDrop.classList.remove('open');
        }
      });

      calcR();


