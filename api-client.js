// ============================================================
// EWS API Client — drop this into your frontend
// Replace the Firebase-only calls in script.js with these
// ============================================================

const EWS_API = "http://localhost:3001"; // change to your deployed URL

// ── Usage ────────────────────────────────────────────────────

/**
 * Report usage data for a child (call after every trackUsage event)
 * @param {string} child   "arjun" | "meera"
 * @param {object} payload { usageTime, unlocks, nightUsage, riskScore }
 */
async function apiReportUsage(child, payload) {
  try {
    const res = await fetch(`${EWS_API}/api/usage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ child, ...payload })
    });
    const data = await res.json();
    return data; // { ok, risk: { score, level } }
  } catch (e) {
    console.error("[EWS] apiReportUsage failed:", e);
  }
}

/**
 * Fetch latest usage for a child
 * @param {string} child "arjun" | "meera"
 */
async function apiGetUsage(child) {
  try {
    const res = await fetch(`${EWS_API}/api/usage/${child}`);
    return await res.json(); // { usageTime, unlocks, riskScore, nightUsage, risk }
  } catch (e) {
    console.error("[EWS] apiGetUsage failed:", e);
  }
}

// ── Limits ───────────────────────────────────────────────────

/**
 * Parent saves a daily limit for a child
 * @param {string} child "arjun" | "meera"
 * @param {number} hours
 */
async function apiSaveLimit(child, hours) {
  try {
    const res = await fetch(`${EWS_API}/api/limits`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ child, hours })
    });
    return await res.json();
  } catch (e) {
    console.error("[EWS] apiSaveLimit failed:", e);
  }
}

/**
 * Get saved limit for a child
 * @param {string} child "arjun" | "meera"
 */
async function apiGetLimit(child) {
  try {
    const res = await fetch(`${EWS_API}/api/limits/${child}`);
    return await res.json(); // { child, hours }
  } catch (e) {
    console.error("[EWS] apiGetLimit failed:", e);
  }
}

// ── Lock ─────────────────────────────────────────────────────

/**
 * Parent locks or unlocks a child's device
 * @param {string}  child  "arjun" | "meera"
 * @param {boolean} locked
 */
async function apiSetLock(child, locked) {
  try {
    const res = await fetch(`${EWS_API}/api/lock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ child, locked })
    });
    return await res.json();
  } catch (e) {
    console.error("[EWS] apiSetLock failed:", e);
  }
}

/**
 * Get lock state for a child (use in child's tab to check if locked)
 * @param {string} child "arjun" | "meera"
 */
async function apiGetLock(child) {
  try {
    const res = await fetch(`${EWS_API}/api/lock/${child}`);
    return await res.json(); // { child, locked }
  } catch (e) {
    console.error("[EWS] apiGetLock failed:", e);
  }
}

// ── App permissions ───────────────────────────────────────────

/**
 * Parent updates app permissions for a child
 * @param {string}   child "arjun" | "meera"
 * @param {Array}    apps  [{ id: "social", allowed: true }, ...]
 */
async function apiSaveApps(child, apps) {
  try {
    const res = await fetch(`${EWS_API}/api/apps`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ child, apps })
    });
    return await res.json();
  } catch (e) {
    console.error("[EWS] apiSaveApps failed:", e);
  }
}

/**
 * Get app permissions for a child
 * @param {string} child "arjun" | "meera"
 */
async function apiGetApps(child) {
  try {
    const res = await fetch(`${EWS_API}/api/apps/${child}`);
    return await res.json(); // { child, apps: [...] }
  } catch (e) {
    console.error("[EWS] apiGetApps failed:", e);
  }
}

// ── Night block ───────────────────────────────────────────────

/**
 * Parent saves night block settings
 * @param {string}  child   "arjun" | "meera"
 * @param {boolean} enabled
 * @param {number}  from    hour (e.g. 21 = 9 PM)
 * @param {number}  to      hour (e.g. 6 = 6 AM)
 */
async function apiSaveNight(child, enabled, from, to) {
  try {
    const res = await fetch(`${EWS_API}/api/night`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ child, enabled, from, to })
    });
    return await res.json();
  } catch (e) {
    console.error("[EWS] apiSaveNight failed:", e);
  }
}

/**
 * Get night block settings for a child
 * @param {string} child "arjun" | "meera"
 */
async function apiGetNight(child) {
  try {
    const res = await fetch(`${EWS_API}/api/night/${child}`);
    return await res.json(); // { child, enabled, from, to }
  } catch (e) {
    console.error("[EWS] apiGetNight failed:", e);
  }
}

// ── Break reminder ────────────────────────────────────────────

/**
 * Parent saves break reminder interval
 * @param {string} child   "arjun" | "meera"
 * @param {number} minutes
 */
async function apiSaveBreak(child, minutes) {
  try {
    const res = await fetch(`${EWS_API}/api/break`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ child, minutes })
    });
    return await res.json();
  } catch (e) {
    console.error("[EWS] apiSaveBreak failed:", e);
  }
}

// ── Timeline ──────────────────────────────────────────────────

/**
 * Log an activity entry for a child
 * @param {string} child "arjun" | "meera"
 * @param {string} text  e.g. "Used device for 15 mins"
 */
async function apiAddTimeline(child, text) {
  try {
    const res = await fetch(`${EWS_API}/api/timeline`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ child, text })
    });
    return await res.json();
  } catch (e) {
    console.error("[EWS] apiAddTimeline failed:", e);
  }
}

/**
 * Get timeline entries for a child
 * @param {string} child "arjun" | "meera"
 */
async function apiGetTimeline(child) {
  try {
    const res = await fetch(`${EWS_API}/api/timeline/${child}`);
    return await res.json(); // { child, timeline: [...] }
  } catch (e) {
    console.error("[EWS] apiGetTimeline failed:", e);
  }
}

// ── Dashboard ─────────────────────────────────────────────────

/**
 * Fetch aggregated dashboard data for a role
 * @param {string} role "parent" | "teen" | "child"
 */
async function apiGetDashboard(role) {
  try {
    const res = await fetch(`${EWS_API}/api/dashboard/${role}`);
    return await res.json();
    // { role, children: { arjun: { usageTime, unlocks, risk, locked, limits, ... }, meera: {...} } }
  } catch (e) {
    console.error("[EWS] apiGetDashboard failed:", e);
  }
}

// ── Real-time polling helper ──────────────────────────────────
// Since we're using REST (not WebSocket), this polls every N seconds
// and fires a callback when data changes. Use instead of Firebase onValue.

/**
 * Start polling the backend for a child's usage data
 * @param {string}   child      "arjun" | "meera"
 * @param {Function} callback   called with latest data on each poll
 * @param {number}   intervalMs poll interval (default 5000ms)
 * @returns {Function} stop function — call it to stop polling
 */
function pollUsage(child, callback, intervalMs = 5000) {
  let lastHash = null;
  const tick = async () => {
    const data = await apiGetUsage(child);
    if (!data) return;
    const hash = JSON.stringify(data);
    if (hash !== lastHash) {
      lastHash = hash;
      callback(data);
    }
  };
  tick(); // immediate first call
  const timer = setInterval(tick, intervalMs);
  return () => clearInterval(timer); // return stop fn
}

/**
 * Start polling lock state for a child (child view uses this)
 * @param {string}   child      "arjun" | "meera"
 * @param {Function} callback   called with { locked } when state changes
 * @param {number}   intervalMs poll interval (default 3000ms)
 * @returns {Function} stop function
 */
function pollLock(child, callback, intervalMs = 3000) {
  let lastState = null;
  const tick = async () => {
    const data = await apiGetLock(child);
    if (!data) return;
    if (data.locked !== lastState) {
      lastState = data.locked;
      callback(data);
    }
  };
  tick();
  const timer = setInterval(tick, intervalMs);
  return () => clearInterval(timer);
}
