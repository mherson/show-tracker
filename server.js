const express = require('express');
const cron = require('node-cron');
const twilio = require('twilio');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, 'data', 'shows.json');

// ── Middleware ────────────────────────────────────────────────────────────────
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ── Data helpers ──────────────────────────────────────────────────────────────
function loadData() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    }
  } catch (e) {
    console.error('Error loading data:', e.message);
  }
  return { shows: [], lastScan: null, lastNotified: null };
}

function saveData(data) {
  try {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
  } catch (e) {
    console.error('Error saving data:', e.message);
  }
}

// ── Twilio helper ─────────────────────────────────────────────────────────────
async function sendSms(body) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM;
  const to = process.env.TWILIO_TO;

  if (!sid || !token || !from || !to) {
    throw new Error('Missing Twilio environment variables');
  }

  const client = twilio(sid, token);
  const message = await client.messages.create({ body, from, to });
  return message.sid;
}

// ── Episode checker ───────────────────────────────────────────────────────────
const SVC_EMOJI = {
  'Netflix': '🎬', 'Hulu': '📺', 'Paramount+': '⭐', 'Max': '👁',
  'YouTube': '▶', 'Disney+': '✨', 'Apple TV+': '🍎',
  'Peacock': '🦚', 'Amazon Prime': '📦'
};

function getEpisodesForDate(shows, targetDate) {
  const target = new Date(targetDate);
  const results = [];

  shows.forEach(show => {
    if (!show.episodes) return;
    show.episodes.forEach(ep => {
      if (!ep.aired || ep.aired === 'TBA') return;
      try {
        const epDate = new Date(ep.aired);
        if (
          epDate.getFullYear() === target.getFullYear() &&
          epDate.getMonth() === target.getMonth() &&
          epDate.getDate() === target.getDate()
        ) {
          results.push({ show, ep });
        }
      } catch (e) {}
    });
  });

  return results;
}

async function checkAndNotify(testDate = null) {
  const data = loadData();
  const today = testDate ? new Date(testDate) : new Date();
  const episodes = getEpisodesForDate(data.shows, today);

  console.log(`[${new Date().toISOString()}] Checking for episodes on ${today.toDateString()} — found ${episodes.length}`);

  const results = [];

  for (const { show, ep } of episodes) {
    const emoji = SVC_EMOJI[show.service] || '📺';
    const body = `${emoji} New episode today!\n\n${show.name} — S${show.season}E${ep.num} "${ep.title}"\n${show.service} · ${ep.aired}`;

    try {
      const sid = await sendSms(body);
      console.log(`  Sent for "${show.name}" S${show.season}E${ep.num} — SID: ${sid}`);
      results.push({ show: show.name, ep: `S${show.season}E${ep.num}`, status: 'sent', sid });
    } catch (e) {
      console.error(`  Failed for "${show.name}": ${e.message}`);
      results.push({ show: show.name, ep: `S${show.season}E${ep.num}`, status: 'failed', error: e.message });
    }
  }

  data.lastNotified = new Date().toISOString();
  saveData(data);

  return { date: today.toDateString(), checked: episodes.length, results };
}

// ── Daily cron — runs at 8:00 AM every day ────────────────────────────────────
cron.schedule('0 8 * * *', () => {
  checkAndNotify().catch(e => console.error('Cron error:', e.message));
}, { timezone: process.env.TIMEZONE || 'America/New_York' });

console.log('Daily notification cron scheduled for 8:00 AM ET');

// ── API Routes ────────────────────────────────────────────────────────────────

// Get all data
app.get('/api/data', (req, res) => {
  res.json(loadData());
});

// Save all shows
app.post('/api/shows', (req, res) => {
  const data = loadData();
  data.shows = req.body.shows || [];
  saveData(data);
  res.json({ ok: true, count: data.shows.length });
});

// Add a single show
app.post('/api/shows/add', (req, res) => {
  const data = loadData();
  const show = req.body;
  if (!show.name || !show.service) {
    return res.status(400).json({ error: 'Name and service required' });
  }
  const exists = data.shows.find(s => s.name.toLowerCase() === show.name.toLowerCase());
  if (exists) return res.status(409).json({ error: 'Show already exists' });
  show.watched = false;
  show.hasNew = false;
  show.newEpInfo = '';
  show.episodes = show.episodes || null;
  data.shows.push(show);
  saveData(data);
  res.json({ ok: true, show });
});

// Update a show
app.put('/api/shows/:index', (req, res) => {
  const data = loadData();
  const i = parseInt(req.params.index);
  if (i < 0 || i >= data.shows.length) return res.status(404).json({ error: 'Not found' });
  data.shows[i] = { ...data.shows[i], ...req.body };
  saveData(data);
  res.json({ ok: true });
});

// Delete a show
app.delete('/api/shows/:index', (req, res) => {
  const data = loadData();
  const i = parseInt(req.params.index);
  if (i < 0 || i >= data.shows.length) return res.status(404).json({ error: 'Not found' });
  data.shows.splice(i, 1);
  saveData(data);
  res.json({ ok: true });
});

// Update episodes for a show
app.put('/api/shows/:index/episodes', (req, res) => {
  const data = loadData();
  const i = parseInt(req.params.index);
  if (i < 0 || i >= data.shows.length) return res.status(404).json({ error: 'Not found' });
  data.shows[i].episodes = req.body.episodes || [];
  saveData(data);
  res.json({ ok: true, count: data.shows[i].episodes.length });
});

// Manual trigger — check & notify (optionally with a test date)
app.post('/api/notify', async (req, res) => {
  const testDate = req.body.date || null;
  try {
    const result = await checkAndNotify(testDate);
    res.json({ ok: true, ...result });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

// Send a single test SMS
app.post('/api/test-sms', async (req, res) => {
  try {
    const sid = await sendSms('👋 Test from your Show Tracker! Twilio is connected and ready to send episode alerts.');
    res.json({ ok: true, sid });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

// Health check
app.get('/api/health', (req, res) => {
  const data = loadData();
  res.json({
    ok: true,
    shows: data.shows.length,
    lastNotified: data.lastNotified,
    twilioConfigured: !!(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN),
    timezone: process.env.TIMEZONE || 'America/New_York'
  });
});

// ── Start ─────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`Show Tracker running on port ${PORT}`);
  const data = loadData();
  console.log(`Loaded ${data.shows.length} shows`);
});
