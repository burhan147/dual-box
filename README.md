# DUEL BOX — 2-Player Party Games (Pour Duel)

A lightweight, mobile-first 2-player web game arcade featuring **Pour Duel** (inspired by the viral bottle-pouring bluffing duel).

## Features
- **Two Modes:**
  - **Same Device (Pass & Play):** Built-in privacy screen between turns so neither player sees the other's pour.
  - **Online Room Code:** Create a 4-character room code or share an invite link (`/?room=XXXX`) to play across phones or laptops.
- **Customizable Rules (before match starts):**
  - **First to 3** or **First to 5** round wins
  - **Show** or **Hide** opponent's remaining bottle level
  - **Exact ties replay the round** (poured liquid stays spent!)
- **Hold to Pour Mechanic:** Each player starts with a `500 ml` bottle and pours into a `200 ml` cup per round with live `ml` feedback—no take-backs once poured!

## Play Locally (Laptop + Phone on Same Wi-Fi)
1. Install dependencies once:
   ```bash
   npm install
   ```
2. Start the server:
   ```bash
   npm start
   ```
3. The terminal prints two URLs:
   - `http://localhost:3000` (open on your laptop)
   - `http://<your-wifi-ip>:3000` (open on your phone's browser on the same Wi-Fi)

## Deploy Online for Free (Play Anywhere)
Because this is a single lightweight Node.js + WebSocket app (no database or build step required), you can deploy it in a couple of minutes on **Render** (or Railway / Fly.io):
1. Push this folder to a GitHub repository.
2. Create a free **Web Service** on [Render](https://render.com) connected to that repo.
3. Set:
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
4. Open your `.onrender.com` link on your phone and share the room code or invite link with a friend!

## Run Tests
```bash
npm test
```
