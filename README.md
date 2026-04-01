# Show Tracker

A TV show tracker that texts you every morning when a new episode airs, powered by Twilio and deployed on Railway.

## Deploy to Railway (5 minutes)

### 1. Create a GitHub repo
- Go to github.com → New repository → name it `show-tracker`
- Upload all these files to it

### 2. Deploy on Railway
- Go to railway.app and sign up (free)
- Click **New Project** → **Deploy from GitHub repo**
- Select your `show-tracker` repo
- Railway will auto-detect Node.js and deploy it

### 3. Set environment variables on Railway
In your Railway project → **Variables** tab, add these:

```
TWILIO_ACCOUNT_SID     = ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
TWILIO_AUTH_TOKEN      = your_auth_token
TWILIO_FROM            = +15551234567   (your Twilio number)
TWILIO_TO              = +15559876543   (your mobile number)
TIMEZONE               = America/New_York
```

Timezone options: `America/New_York`, `America/Chicago`, `America/Denver`, `America/Los_Angeles`

### 4. Open your app
Railway gives you a URL like `https://show-tracker-production.up.railway.app`
Open it — your shows are pre-loaded and texts will fire at 8 AM daily.

### 5. Test it
- Go to the **Notifications** tab
- Set the date to `2026-04-03` (Your Friends & Neighbors S2E1)
- Click **Send test message** first to confirm Twilio works
- Click **Send texts for this date** to fire the real message

## How the daily cron works

Every morning at 8 AM (in your configured timezone), the server:
1. Loads your show list from `data/shows.json`
2. Checks if any episode air dates match today
3. Sends a Twilio SMS for each match

## Managing your shows

Use the web UI at your Railway URL to:
- Add/remove shows
- Mark episodes as watched
- View the full episode schedule
- Manually trigger notifications for any date

## File structure

```
show-tracker/
├── server.js          — Express server + cron scheduler
├── package.json       — Dependencies
├── data/
│   └── shows.json     — Your show data (persisted on Railway volume)
└── public/
    └── index.html     — Web UI
```

## Keeping data persistent on Railway

By default Railway's filesystem resets on redeploy. To persist your show data:
- In Railway → your service → **Volumes** → Add a volume mounted at `/app/data`
- This keeps `shows.json` safe across deployments

## Adding new shows

In the web UI → **+ Add show** tab:
1. Enter the show name and streaming service
2. Optionally enter the current season/episode number
3. To get episode lists with air dates, ask Claude:
   `"TVTRACKER_EPISODES: Look up all episodes for Season X of [Show] on [Service]"`
   Then paste Claude's reply in the episode paste box
