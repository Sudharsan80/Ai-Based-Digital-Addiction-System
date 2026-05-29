// ============================================================
// Digital Addiction EWS — Backend Server
// ============================================================
// Routes:
//   POST /api/usage          — child reports usage data
//   GET  /api/usage/:child   — get latest usage for a child
//   POST /api/limits         — parent saves daily limits
//   GET  /api/limits/:child  — get limits for a child
//   POST /api/lock           — parent locks/unlocks a device
//   GET  /api/lock/:child    — get lock state for a child
//   POST /api/apps           — parent updates app permissions
//   GET  /api/apps/:child    — get app permissions for a child
//   POST /api/night          — parent saves night block settings
//   GET  /api/night/:child   — get night block settings for a child
//   POST /api/break          — parent saves break reminder
//   GET  /api/break/:child   — get break reminder settings
//   POST /api/timeline       — child adds a timeline entry
//   GET  /api/timeline/:child — get timeline for a child
//   GET  /api/risk/:child    — compute risk level for a child
//   GET  /api/dashboard/:role — aggregated dashboard data
// ============================================================

const express = require("express");
const cors = require("cors");
const admin = require("firebase-admin");

const app = express();
app.use(cors());
app.use(express.json());

// ── Firebase Admin Init ──────────────────────────────────────
// Place your Firebase service account JSON at ./serviceAccountKey.json
// Download it from: Firebase Console → Project Settings → Service Accounts
let db;
try {
  const serviceAccount = require("./serviceAccountKey.json");
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
    databaseURL: "https://digital-addiction-system-default-rtdb.asia-southeast1.firebasedatabase.app/"
  });
  db = admin.database();
  console.log("✅ Firebase Admin connected");
} catch (e) {
  console.warn("⚠️  serviceAccountKey.json not found — using in-memory store");
  console.warn("   (Generate it: Firebase Console → Project Settings → Service Accounts)");
  db = null;
}

// ── In-memory fallback store (used if Firebase not configured) ─
const store = {
  usage:    { arjun: { usageTime: 0, unlocks: 38, riskScore: 0, nightUsage: 0, lastUpdated: Date.now() },
              meera: { usageTime: 0, unlocks: 10, riskScore: 0, nightUsage: 0, lastUpdated: Date.now() } },
  limits:   { arjun: 4, meera: 2 },
  lock:     { arjun: false, meera: false },
  apps:     {
    arjun: [
      { id: "social", name: "Social Media",     sub: "Instagram, Snapchat, TikTok", icon: "📸", color: "rgba(167,139,250,0.15)", allowed: true  },
      { id: "gaming", name: "Gaming",            sub: "BGMI, Ludo King, etc.",       icon: "🎮", color: "rgba(239,68,68,0.1)",    allowed: true  },
      { id: "video",  name: "Video Streaming",   sub: "YouTube, Netflix, etc.",      icon: "▶️", color: "rgba(248,113,113,0.1)",  allowed: true  },
      { id: "chat",   name: "Chat & Messaging",  sub: "WhatsApp, Telegram",          icon: "💬", color: "rgba(45,212,191,0.1)",   allowed: true  }
    ],
    meera: [
      { id: "social", name: "Social Media",      sub: "Instagram, TikTok",           icon: "📸", color: "rgba(167,139,250,0.15)", allowed: false },
      { id: "gaming", name: "Gaming",             sub: "Educational games only",      icon: "🎮", color: "rgba(239,68,68,0.1)",    allowed: true  },
      { id: "video",  name: "Video (Kids)",       sub: "YouTube Kids only",           icon: "▶️", color: "rgba(248,113,113,0.1)",  allowed: true  },
      { id: "chat",   name: "Chat & Messaging",   sub: "WhatsApp, Telegram",          icon: "💬", color: "rgba(45,212,191,0.1)",   allowed: false }
    ]
  },
  night:    {
    arjun: { enabled: true,  from: 21, to: 6 },
    meera: { enabled: true,  from: 21, to: 6 }
  },
  breakReminder: { arjun: 30, meera: 30 },
  timeline: { arjun: [], meera: [] }
};

// ── Firebase helpers ─────────────────────────────────────────
async function fbGet(path) {
  if (!db) return null;
  const snap = await db.ref(path).once("value");
  return snap.val();
}
async function fbSet(path, value) {
  if (!db) return;
  await db.ref(path).set(value);
}
async function fbUpdate(path, value) {
  if (!db) return;
  await db.ref(path).update(value);
}

// ── Risk calculation ─────────────────────────────────────────
function calcRisk(usageTime, unlocks, nightUsage) {
  const usageHours = Math.max(0, usageTime) / 60;
  const usageScore  = Math.min(100, (usageHours / 5) * 100);
  const unlockScore = Math.min(100, (unlocks    / 70) * 100);
  const nightScore  = Math.min(100, (nightUsage / 60) * 100);
  const score = Math.round(usageScore * 0.4 + unlockScore * 0.3 + nightScore * 0.3);
  const level = score >= 70 ? "High" : score >= 40 ? "Moderate" : "Low";
  return { score: Math.min(100, Math.max(0, score)), level };
}

// ── Routes ───────────────────────────────────────────────────

// POST /api/usage  — child reports usage
// Body: { child: "arjun"|"meera", usageTime, unlocks, nightUsage, riskScore }
app.post("/api/usage", async (req, res) => {
  const { child, usageTime, unlocks, nightUsage, riskScore } = req.body;
  if (!child || !["arjun", "meera"].includes(child))
    return res.status(400).json({ error: "Invalid child" });

  const data = {
    usageTime:   Number(usageTime)   || 0,
    unlocks:     Number(unlocks)     || 0,
    nightUsage:  Number(nightUsage)  || 0,
    riskScore:   Number(riskScore)   || 0,
    lastUpdated: Date.now()
  };

  if (db) {
    await fbUpdate(`users/${child}`, data);
  } else {
    store.usage[child] = { ...store.usage[child], ...data };
  }

  // Recompute risk
  const risk = calcRisk(data.usageTime, data.unlocks, data.nightUsage);

  // Save the calculated risk score back to Firebase so dashboard reads correct value
  if (db) {
    await fbUpdate(`users/${child}`, { riskScore: risk.score });
  } else {
    store.usage[child].riskScore = risk.score;
  }

  res.json({ ok: true, risk });
});

// GET /api/usage/:child
app.get("/api/usage/:child", async (req, res) => {
  const { child } = req.params;
  if (!["arjun", "meera"].includes(child))
    return res.status(400).json({ error: "Invalid child" });

  let data;
  if (db) {
    data = await fbGet(`users/${child}`);
  } else {
    data = store.usage[child];
  }
  if (!data) data = { usageTime: 0, unlocks: 0, riskScore: 0, nightUsage: 0 };

  const risk = calcRisk(data.usageTime, data.unlocks, data.nightUsage);
  res.json({ ...data, risk });
});

// POST /api/limits — parent saves limit
// Body: { child, hours }
app.post("/api/limits", async (req, res) => {
  const { child, hours } = req.body;
  if (!child || !["arjun", "meera"].includes(child))
    return res.status(400).json({ error: "Invalid child" });
  const h = Number(hours);
  if (!h || h < 0.5 || h > 16)
    return res.status(400).json({ error: "Hours must be 0.5–16" });

  if (db) {
    await fbSet(`limits/${child}`, h);
  } else {
    store.limits[child] = h;
  }
  res.json({ ok: true, child, hours: h });
});

// GET /api/limits/:child
app.get("/api/limits/:child", async (req, res) => {
  const { child } = req.params;
  if (!["arjun", "meera"].includes(child))
    return res.status(400).json({ error: "Invalid child" });

  let hours;
  if (db) {
    hours = await fbGet(`limits/${child}`);
  } else {
    hours = store.limits[child];
  }
  res.json({ child, hours: hours ?? 4 });
});

// POST /api/lock — parent locks/unlocks device
// Body: { child, locked: true|false }
app.post("/api/lock", async (req, res) => {
  const { child, locked } = req.body;
  if (!child || !["arjun", "meera"].includes(child))
    return res.status(400).json({ error: "Invalid child" });

  if (db) {
    await fbSet(`lock/${child}`, !!locked);
  } else {
    store.lock[child] = !!locked;
  }
  res.json({ ok: true, child, locked: !!locked });
});

// GET /api/lock/:child
app.get("/api/lock/:child", async (req, res) => {
  const { child } = req.params;
  if (!["arjun", "meera"].includes(child))
    return res.status(400).json({ error: "Invalid child" });

  let locked;
  if (db) {
    locked = await fbGet(`lock/${child}`);
  } else {
    locked = store.lock[child];
  }
  res.json({ child, locked: !!locked });
});

// POST /api/apps — parent updates app permissions
// Body: { child, apps: [{ id, allowed }] }
app.post("/api/apps", async (req, res) => {
  const { child, apps } = req.body;
  if (!child || !["arjun", "meera"].includes(child))
    return res.status(400).json({ error: "Invalid child" });
  if (!Array.isArray(apps))
    return res.status(400).json({ error: "apps must be an array" });

  // Merge into existing
  const base = store.apps[child];
  const updated = base.map(cat => {
    const patch = apps.find(a => a.id === cat.id);
    return patch ? { ...cat, allowed: !!patch.allowed } : cat;
  });

  if (db) {
    await fbSet(`apps/${child}`, updated);
  } else {
    store.apps[child] = updated;
  }
  res.json({ ok: true, child, apps: updated });
});

// GET /api/apps/:child
app.get("/api/apps/:child", async (req, res) => {
  const { child } = req.params;
  if (!["arjun", "meera"].includes(child))
    return res.status(400).json({ error: "Invalid child" });

  let apps;
  if (db) {
    apps = await fbGet(`apps/${child}`);
  }
  if (!apps) apps = store.apps[child];
  res.json({ child, apps });
});

// POST /api/night — parent saves night block settings
// Body: { child, enabled, from, to }
app.post("/api/night", async (req, res) => {
  const { child, enabled, from, to } = req.body;
  if (!child || !["arjun", "meera"].includes(child))
    return res.status(400).json({ error: "Invalid child" });

  const data = { enabled: !!enabled, from: Number(from) || 21, to: Number(to) || 6 };

  if (db) {
    await fbSet(`night/${child}`, data);
  } else {
    store.night[child] = data;
  }
  res.json({ ok: true, child, ...data });
});

// GET /api/night/:child
app.get("/api/night/:child", async (req, res) => {
  const { child } = req.params;
  if (!["arjun", "meera"].includes(child))
    return res.status(400).json({ error: "Invalid child" });

  let data;
  if (db) {
    data = await fbGet(`night/${child}`);
  }
  if (!data) data = store.night[child];
  res.json({ child, ...data });
});

// POST /api/break — save break reminder
// Body: { child, minutes }
app.post("/api/break", async (req, res) => {
  const { child, minutes } = req.body;
  if (!child || !["arjun", "meera"].includes(child))
    return res.status(400).json({ error: "Invalid child" });

  const mins = Number(minutes) || 30;
  if (db) {
    await fbSet(`breakReminder/${child}`, mins);
  } else {
    store.breakReminder[child] = mins;
  }
  res.json({ ok: true, child, minutes: mins });
});

// GET /api/break/:child
app.get("/api/break/:child", async (req, res) => {
  const { child } = req.params;
  if (!["arjun", "meera"].includes(child))
    return res.status(400).json({ error: "Invalid child" });

  let mins;
  if (db) {
    mins = await fbGet(`breakReminder/${child}`);
  }
  if (!mins) mins = store.breakReminder[child];
  res.json({ child, minutes: mins ?? 30 });
});

// POST /api/timeline — add a timeline entry
// Body: { child, text }
app.post("/api/timeline", async (req, res) => {
  const { child, text } = req.body;
  if (!child || !["arjun", "meera"].includes(child))
    return res.status(400).json({ error: "Invalid child" });
  if (!text) return res.status(400).json({ error: "text required" });

  const entry = { text, time: new Date().toLocaleTimeString(), ts: Date.now() };

  if (db) {
    // Push to Firebase list
    await db.ref(`timeline/${child}`).push(entry);
  } else {
    store.timeline[child].push(entry);
    if (store.timeline[child].length > 100)
      store.timeline[child] = store.timeline[child].slice(-100);
  }
  res.json({ ok: true, entry });
});

// GET /api/timeline/:child
app.get("/api/timeline/:child", async (req, res) => {
  const { child } = req.params;
  if (!["arjun", "meera"].includes(child))
    return res.status(400).json({ error: "Invalid child" });

  let entries;
  if (db) {
    const raw = await fbGet(`timeline/${child}`);
    entries = raw ? Object.values(raw).sort((a, b) => b.ts - a.ts).slice(0, 50) : [];
  } else {
    entries = [...store.timeline[child]].reverse().slice(0, 50);
  }
  res.json({ child, timeline: entries });
});

// GET /api/risk/:child — compute live risk
app.get("/api/risk/:child", async (req, res) => {
  const { child } = req.params;
  if (!["arjun", "meera"].includes(child))
    return res.status(400).json({ error: "Invalid child" });

  let data;
  if (db) {
    data = await fbGet(`users/${child}`);
  }
  if (!data) data = store.usage[child] || { usageTime: 0, unlocks: 0, nightUsage: 0 };

  const risk = calcRisk(data.usageTime, data.unlocks, data.nightUsage);
  res.json({ child, ...risk, usageTime: data.usageTime, unlocks: data.unlocks, nightUsage: data.nightUsage });
});

// GET /api/dashboard/:role — aggregated data for role
app.get("/api/dashboard/:role", async (req, res) => {
  const { role } = req.params;
  if (!["parent", "teen", "child"].includes(role))
    return res.status(400).json({ error: "Invalid role" });

  const children = ["arjun", "meera"];
  const results = {};

  for (const child of children) {
    let data;
    if (db) {
      data = await fbGet(`users/${child}`);
    }
    if (!data) data = store.usage[child] || { usageTime: 0, unlocks: 0, nightUsage: 0 };

    let limits;
    if (db) {
      limits = await fbGet(`limits/${child}`);
    }
    if (!limits) limits = store.limits[child];

    let locked;
    if (db) {
      locked = await fbGet(`lock/${child}`);
    }
    if (locked === null || locked === undefined) locked = store.lock[child];

    const risk = calcRisk(data.usageTime, data.unlocks, data.nightUsage);
    results[child] = {
      usageTime:  data.usageTime  || 0,
      unlocks:    data.unlocks    || 0,
      nightUsage: data.nightUsage || 0,
      riskScore:  data.riskScore  || 0,
      lastUpdated: data.lastUpdated || null,
      limits,
      locked: !!locked,
      risk
    };
  }

  res.json({ role, children: results });
});

// ── Serve frontend static files ───────────────────────────────
// Place index.html, script.js, style.css, api-client.js in the same folder
const path = require("path");
app.use(express.static(path.join(__dirname)));
// Catch-all: serve index.html for any unknown routes
app.get("*", (_, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

// ── Health check ─────────────────────────────────────────────
app.get("/health", (_, res) => res.json({ ok: true, ts: Date.now() }));

// ── Start ────────────────────────────────────────────────────
const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`\n🚀 EWS Backend running on http://localhost:${PORT}`);
  console.log(`   GET  /health`);
  console.log(`   POST /api/usage         — child reports usage`);
  console.log(`   GET  /api/usage/:child  — fetch usage`);
  console.log(`   POST /api/limits        — parent sets daily limit`);
  console.log(`   POST /api/lock          — parent locks device`);
  console.log(`   GET  /api/lock/:child   — get lock state`);
  console.log(`   POST /api/apps          — parent sets app perms`);
  console.log(`   POST /api/night         — parent sets night block`);
  console.log(`   POST /api/break         — parent sets break reminder`);
  console.log(`   POST /api/timeline      — log activity`);
  console.log(`   GET  /api/dashboard/:role — full dashboard data\n`);
});