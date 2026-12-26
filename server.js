const express = require("express");
const bcrypt = require("bcryptjs");
const axios = require("axios");
const path = require("path");

const app = express();
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// ==========================================
// 1. SETTINGS (Environment Variables se)
// ==========================================
const BOT_TOKEN = process.env.BOT_TOKEN;
const CHAT_ID = process.env.CHAT_ID;
// Admin password (default: CHAMUNDAMA)
const ADMIN_PASS_HASH = bcrypt.hashSync("CHAMUNDAMA", 10);

let failedAttempts = 0;
let lockUntil = 0;
let isFrozen = false;

// ==========================================
// 2. TELEGRAM ALERT FUNCTION
// ==========================================
async function sendAlert(msg) {
  console.log("ALERT:", msg);
  if (!BOT_TOKEN || !CHAT_ID) return;

  const url = `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`;
  try {
    await axios.post(url, {
      chat_id: CHAT_ID,
      text: `SECURITY ALERT:\n${msg}`,
    });
  } catch (err) {
    console.log("Telegram Error:", err.message);
  }
}

// Freeze check middleware
app.use((req, res, next) => {
  if (isFrozen && !req.path.startsWith("/admin")) {
    return res
      .status(503)
      .send("<h1 style='text-align:center;margin-top:50px;'>Website Temporarily Frozen by Admin</h1>");
  }
  next();
});

// Main Website
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

// Admin Login Page
app.get("/admin", (req, res) => {
  if (Date.now() < lockUntil) {
    const minsLeft = Math.ceil((lockUntil - Date.now()) / 60000);
    return res.send(
      `<h2 style='color:red;text-align:center;margin-top:50px;'>Account Locked! Try again in ${minsLeft} minute(s).</h2>`
    );
  }

  res.send(`
    <div style="font-family:sans-serif;max-width:350px;margin:80px auto;padding:20px;border:1px solid #ccc;border-radius:8px;text-align:center;">
      <h2>Admin Login</h2>
      <form method="POST" action="/admin/login">
        <input type="password" name="password" placeholder="Enter Password" required style="width:90%;padding:10px;margin-bottom:15px;" />
        <button type="submit" style="padding:10px 25px;background:#007bff;color:#fff;border:none;border-radius:4px;cursor:pointer;">Login</button>
      </form>
    </div>
  `);
});

// Admin Login Check
app.post("/admin/login", async (req, res) => {
  if (Date.now() < lockUntil) {
    return res.send("<h3>Account is locked. Please wait.</h3>");
  }

  const { password } = req.body;
  const isMatch = await bcrypt.compare(password || "", ADMIN_PASS_HASH);

  if (isMatch) {
    failedAttempts = 0;
    return res.send(`
      <div style="font-family:sans-serif;max-width:400px;margin:80px auto;padding:20px;border:1px solid #ccc;border-radius:8px;text-align:center;">
        <h2>Admin Panel</h2>
        <p>Website Status: <strong>${isFrozen ? "FROZEN" : "LIVE"}</strong></p>
        <form method="POST" action="/admin/toggle-freeze">
          <button type="submit" style="padding:12px 24px;background:${isFrozen ? "#28a745" : "#dc3545"};color:#fff;border:none;border-radius:5px;font-size:16px;cursor:pointer;">
            ${isFrozen ? "UNFREEZE WEBSITE" : "FREEZE WEBSITE NOW"}
          </button>
        </form>
      </div>
    `);
  } else {
    failedAttempts++;
    if (failedAttempts >= 3) {
      lockUntil = Date.now() + 3 * 60 * 1000; // 3 minute lock
      failedAttempts = 0;
      await sendAlert("Someone entered the wrong Admin password 3 times! Admin panel locked for 3 minutes.");
      return res.send(
        "<h2 style='color:red;text-align:center;margin-top:50px;'>3 wrong attempts! Locked for 3 minutes. Alert sent.</h2>"
      );
    }
    return res.send(
      `<div style="text-align:center;margin-top:50px;"><h3 style="color:red;">Wrong password! Attempt ${failedAttempts}/3</h3><a href="/admin">Try Again</a></div>`
    );
  }
});

// Freeze / Unfreeze Toggle
app.post("/admin/toggle-freeze", async (req, res) => {
  isFrozen = !isFrozen;
  await sendAlert(`Website was ${isFrozen ? "FROZEN" : "UNFROZEN"} from the Admin Panel.`);
  res.send(
    `<div style="text-align:center;margin-top:50px;font-family:sans-serif;"><h2>Website is now ${isFrozen ? "FROZEN" : "LIVE"}</h2><a href="/admin">Back to Admin</a></div>`
  );
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
