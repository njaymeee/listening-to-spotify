// server/server.js

const express = require("express");
const fetch = (...args) => import('node-fetch').then(({ default: fetch }) => fetch(...args));
const Vibrant = require("node-vibrant/node");
const cors = require("cors");
require("dotenv").config();

const app = express();
app.use(cors());
app.use(express.static("public"));

const CLIENT_ID = process.env.SPOTIFY_CLIENT_ID;
const CLIENT_SECRET = process.env.SPOTIFY_CLIENT_SECRET;
const REFRESH_TOKEN = process.env.SPOTIFY_REFRESH_TOKEN;
const PORT = process.env.PORT || 4000;
const POLL_INTERVAL_MS = Number(process.env.POLL_INTERVAL_MS) || 3000;

let accessToken = null;
let lastTrackId = null;
let clients = [];

// 🔑 Refresh the Spotify access token using your refresh token
async function refreshAccessToken() {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: REFRESH_TOKEN,
    client_id: CLIENT_ID,
    client_secret: CLIENT_SECRET,
  });

  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!res.ok) {
    const error = await res.text();
    throw new Error("Failed to refresh token: " + error);
  }

  const data = await res.json();
  accessToken = data.access_token;
  console.log("✅ Access token refreshed.");
}

// 🎵 Get the currently playing track from Spotify
async function fetchNowPlaying() {
  if (!accessToken) await refreshAccessToken();

  const res = await fetch("https://api.spotify.com/v1/me/player/currently-playing", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (res.status === 204) return null; // nothing playing
  if (res.status === 401) {
    // token expired, refresh
    await refreshAccessToken();
    return fetchNowPlaying();
  }

  if (!res.ok) {
    const text = await res.text();
    console.error("Spotify API Error:", res.status, text);
    return null;
  }

  const data = await res.json();
  return data;
}

// 🎨 Extract album color palette using node-vibrant
async function extractColors(imageUrl) {
  try {
    const palette = await Vibrant.from(imageUrl).getPalette();
    const keys = ["Vibrant", "LightVibrant", "DarkVibrant", "Muted"];
    return keys
      .map((key) => (palette[key] ? palette[key].getHex() : null))
      .filter(Boolean);
  } catch (err) {
    console.error("Color extraction failed:", err.message);
    return null;
  }
}

// 🌐 SSE (Server-Sent Events) endpoint for real-time updates
app.get("/events", (req, res) => {
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.flushHeaders();

  const clientId = Date.now();
  clients.push(res);

  console.log(`🧩 New client connected. Total: ${clients.length}`);

  req.on("close", () => {
    clients = clients.filter((client) => client !== res);
    console.log(`❌ Client disconnected. Total: ${clients.length}`);
  });
});

// Send updates to all connected clients
function sendToClients(payload) {
  clients.forEach((res) => res.write(`data: ${JSON.stringify(payload)}\n\n`));
}

// 🔁 Poll Spotify every few seconds
async function pollLoop() {
  try {
    const data = await fetchNowPlaying();
    if (!data || !data.item) {
      // No music playing
      if (lastTrackId) {
        lastTrackId = null;
        sendToClients({ type: "stopped" });
      }
      return;
    }

    const track = data.item;
    const trackId = track.id;
    const isPlaying = data.is_playing;
    const progress = data.progress_ms;
    const duration = track.duration_ms;
    const artist = track.artists.map((a) => a.name).join(", ");
    const album = track.album.name;
    const image = track.album.images?.[0]?.url;
    const device = data.device ? data.device.name : "Unknown Device";

    let colors = null;
    if (image) {
      colors = await extractColors(image);
    }

    const payload = {
      type: "playing",
      title: track.name,
      artist,
      album,
      image,
      device,
      progress,
      duration,
      colors,
      isPlaying,
    };

    if (trackId !== lastTrackId || isPlaying) {
      lastTrackId = trackId;
      sendToClients(payload);
    }
  } catch (err) {
    console.error("Polling Error:", err.message);
  }
}

// Run polling loop
setInterval(pollLoop, POLL_INTERVAL_MS);
pollLoop();

app.get("/", (req, res) => {
  res.send("🎧 Spotify Now Playing Server is running!");
});

app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
});
