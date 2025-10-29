const express = require("express");
const fetch = (...args) => import("node-fetch").then(({ default: fetch }) => fetch(...args));
require("dotenv").config();

const app = express();
const port = 8888;

const redirect_uri = "http://localhost:8888/callback";
const scopes = "user-read-currently-playing user-read-playback-state";

app.get("/login", (req, res) => {
  const authUrl = `https://accounts.spotify.com/authorize?response_type=code&client_id=${process.env.SPOTIFY_CLIENT_ID}&scope=${encodeURIComponent(
    scopes
  )}&redirect_uri=${encodeURIComponent(redirect_uri)}`;
  res.redirect(authUrl);
});

app.get("/callback", async (req, res) => {
  const code = req.query.code;
  const authOptions = {
    method: "POST",
    headers: {
      Authorization:
        "Basic " +
        Buffer.from(`${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`).toString("base64"),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri,
    }).toString(),
  };

  const response = await fetch("https://accounts.spotify.com/api/token", authOptions);
  const data = await response.json();

  res.send(`
    <h3>✅ Refresh Token Generated!</h3>
    <pre>${JSON.stringify(data, null, 2)}</pre>
  `);
});

app.listen(port, () => console.log(`Visit http://localhost:8888/login to get your refresh token`));
