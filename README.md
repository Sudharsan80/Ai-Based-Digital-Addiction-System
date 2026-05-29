# Digital Addiction EWS — Backend

## What this is
A Node.js/Express REST backend for your **Digital Addiction Early Warning System** frontend.  
It connects your existing Firebase Realtime Database with a proper server-side API layer that:

- Persists **usage data, limits, lock state, app permissions, night blocks, break reminders, and timelines**
- Serves a **live risk score** calculated server-side (usage × 0.4 + unlocks × 0.3 + night usage × 0.3)
- Exposes a **/api/dashboard** endpoint with aggregated data per role (parent / teen / child)
- **Serves your frontend** — open `http://localhost:3001` and the full app runs
- Falls back to **in-memory storage** if Firebase is not configured (great for local testing)

---

## Folder structure
```
ews-backend/
├── server.js              ← Express backend (all API routes)
├── api-client.js          ← Frontend helper (included in index.html already)
├── index.html             ← Your frontend (patched to call the backend)
├── script.js              ← Your frontend JS (patched with backend calls)
├── style.css              ← Your CSS (unchanged)
├── serviceAccountKey.json ← REPLACE with your real Firebase key
├── package.json
└── README.md
```

---

## Quick start (2 steps)

### Step 1 — Install dependencies
```bash
npm install
```

### Step 2 — Run the server
```bash
npm start
```

Then open **http://localhost:3001** in your browser. The full app loads.

---

## Firebase setup (optional but recommended for persistence)

Without Firebase the server uses in-memory storage — data resets every time you restart.  
To enable Firebase:

1. Go to [https://console.firebase.google.com](https://console.firebase.google.com)
2. Select project **digital-addiction-system**
3. Gear icon → **Project Settings** → **Service accounts** tab
4. Click **"Generate new private key"**
5. Save the downloaded JSON as **`serviceAccountKey.json`** in this folder (replacing the placeholder)
6. Restart the server — you'll see `✅ Firebase Admin connected`

---

## API reference

| Method | Route | Description |
|--------|-------|-------------|
| GET | `/health` | Server health check |
| POST | `/api/usage` | Child reports usage `{ child, usageTime, unlocks, nightUsage, riskScore }` |
| GET | `/api/usage/:child` | Get latest usage for arjun or meera |
| POST | `/api/limits` | Parent saves daily limit `{ child, hours }` |
| GET | `/api/limits/:child` | Get daily limit for a child |
| POST | `/api/lock` | Parent locks/unlocks device `{ child, locked }` |
| GET | `/api/lock/:child` | Get lock state (child polls this every 3s) |
| POST | `/api/apps` | Parent updates app permissions `{ child, apps: [{id, allowed}] }` |
| GET | `/api/apps/:child` | Get app permissions for a child |
| POST | `/api/night` | Parent saves night block `{ child, enabled, from, to }` |
| GET | `/api/night/:child` | Get night block settings |
| POST | `/api/break` | Parent saves break reminder `{ child, minutes }` |
| GET | `/api/break/:child` | Get break reminder setting |
| POST | `/api/timeline` | Log activity `{ child, text }` |
| GET | `/api/timeline/:child` | Get last 50 timeline entries |
| GET | `/api/risk/:child` | Live risk score + level |
| GET | `/api/dashboard/:role` | Full dashboard data for parent/teen/child |

---

## How real-time works

| Feature | Mechanism |
|---------|-----------|
| Parent sees child usage update | Firebase `onValue` listener (instant) OR 5s REST poll fallback |
| Child sees device lock/unlock | 3-second REST poll of `/api/lock/:child` |
| Risk score updates | Recalculated on every `/api/usage` POST + `/api/risk/:child` |
| App permissions sync | Loaded on login from `/api/apps/:child` |
| Limits sync | Loaded on login from `/api/limits/:child` |

---

## Deploying to production

### Option A — Railway (easiest, free tier)
```bash
npm install -g @railway/cli
railway login
railway init
railway up
```
Set env var: `PORT=3001`

### Option B — Render
1. Push this folder to a GitHub repo
2. New Web Service on [render.com](https://render.com) → connect repo
3. Build command: `npm install`  
4. Start command: `npm start`

### Option C — VPS / DigitalOcean
```bash
scp -r ./ews-backend user@your-server:/app
ssh user@your-server
cd /app && npm install && npm start
```

After deploying, change the `EWS_API` URL in `api-client.js` (line 7) and `script.js` (line 4) to your deployed URL:
```js
const EWS_API = "https://your-app.railway.app"; // replace localhost
```

---

## Development with auto-reload
```bash
npm run dev
```
(Uses nodemon — restarts server on file changes)
