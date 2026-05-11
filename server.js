/**
 * Betting Analysis Backend
 * --------------------------------------------------
 * Role: TRANSPORT ONLY.
 *   - Receives entries from the Chrome extension
 *   - Stores them in matches.json on disk
 *   - Serves them to the website dashboard
 *
 * It does NOT calculate anything. All math is done in
 * the extension and in the website frontend.
 *
 * Match identity rule (per project decision):
 *   Two entries belong to the same match when
 *   teamA + teamB match (case-insensitive, trimmed).
 *
 * The "6h vs 2h" row decision is made by the website,
 * not the backend. The backend just appends every
 * entry that comes in, keyed by match.
 */

const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, "matches.json");

app.use(cors());
app.use(express.json({ limit: "1mb" }));

/* ---------- tiny JSON-file store ---------- */

function readStore() {
  try {
    if (!fs.existsSync(DATA_FILE)) return { matches: {} };
    const raw = fs.readFileSync(DATA_FILE, "utf8");
    if (!raw.trim()) return { matches: {} };
    return JSON.parse(raw);
  } catch (err) {
    console.error("readStore error:", err);
    return { matches: {} };
  }
}

function writeStore(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), "utf8");
}

function matchKey(teamA, teamB) {
  return `${(teamA || "").trim().toLowerCase()}__${(teamB || "")
    .trim()
    .toLowerCase()}`;
}

/* ---------- routes ---------- */

// Health check (Railway uses this)
app.get("/", (_req, res) => {
  res.json({ ok: true, service: "betting-backend" });
});

// Push a new entry from the extension
// Body: { mode: "FULL"|"1H"|"2H", teamA, teamB, odds: [..], result, timestamp }
app.post("/api/entries", (req, res) => {
  const { mode, teamA, teamB, odds, result, timestamp } = req.body || {};

  if (!mode || !teamA || !teamB || !Array.isArray(odds) || result == null) {
    return res.status(400).json({ error: "Missing required fields." });
  }

  const store = readStore();
  const key = matchKey(teamA, teamB);

  if (!store.matches[key]) {
    store.matches[key] = {
      id: key,
      teamA: teamA.trim(),
      teamB: teamB.trim(),
      entries: [],
      createdAt: Date.now(),
    };
  }

  const entry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    mode, // FULL | 1H | 2H
    odds,
    result,
    timestamp: timestamp || Date.now(),
  };

  store.matches[key].entries.push(entry);
  store.matches[key].updatedAt = Date.now();

  writeStore(store);
  res.json({ ok: true, match: store.matches[key], entry });
});

// Website pulls everything (it does its own 6h/2h reasoning)
app.get("/api/matches", (_req, res) => {
  const store = readStore();
  res.json({ matches: Object.values(store.matches) });
});

// Delete one match (website "Delete Box")
app.delete("/api/matches/:id", (req, res) => {
  const store = readStore();
  if (store.matches[req.params.id]) {
    delete store.matches[req.params.id];
    writeStore(store);
    return res.json({ ok: true });
  }
  res.status(404).json({ error: "Not found" });
});

// Delete everything (website "Delete All")
app.delete("/api/matches", (_req, res) => {
  writeStore({ matches: {} });
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`Backend listening on :${PORT}`);
});
