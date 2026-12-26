const express = require('express');
const bcrypt = require('bcryptjs');
const axios = require('axios');
const path = require('path');

const app = express();
app.use(express.urlencoded({
  extended: true
}));
app.use(express.json());

// ================================
// 1. APNI SETTINGS YAHAN BADLEIN
// ================================
const ADMIN_PASS = "admin123";
const UNFREEZE_PASS = "unfreeze999";

// Telegram Alert (abhi khali chhod dein)
const BOT_TOKEN = "";
const CHAT_ID = "";

// Password Hash
const ADMIN_HASH = bcrypt.hashSync(
  ADMIN_PASS, 10
);
const UNFREEZE_HASH = bcrypt.hashSync(
  UNFREEZE_PASS, 10
);

// Security Variables
let isFrozen = false;
let isLoggedIn = false;
const fails = {};
const MAX_TRIES = 3;
const LOCK_MS = 3 * 60 * 1000;

// ================================
// 2. PHONE ALERT FUNCTION
// ================================
async function sendAlert(msg) {
  console.log("ALERT:", msg);
  if (!BOT_TOKEN || !CHAT_ID) return;

  const url =
    `https://api.telegram.org/bot` +
    `${BOT_TOKEN}/sendMessage`;

  try {
    await axios.post(url, {
      chat_id: CHAT_ID,
      text: `SECURITY ALERT:\n${msg}`
    });
  } catch (err) {
    console.log("Error:", err.message);
  }
}

// ================================
// 3. FREEZE CHECK
// ================================
app.use((req, res, next) => {
  if (isFrozen && req.path !== '/unfreeze') {
    return res.status(503).send(`
      <body style="text-align:center;
        padding-top:60px;
        font-family:sans-serif;
        background:#ffe6e6;">
        <h2 style="color:red;">
          Website Frozen (Lockdown)
        </h2>
        <p>Site abhi band hai.</p>
        <a href="/unfreeze">
          Admin Unfreeze Page
        </a>
      </body>
    `);
  }
  next();
});

// ================================
// 4. AAPKI MAIN HTML FILE
// ================================
app.get('/', (req, res) => {
  const file = path.join(
    __dirname, 'index.html'
  );
  res.sendFile(file);
});

// ================================
// 5. ADMIN LOGIN PAGE
// ================================
app.get('/admin', (req, res) => {
  if (isLoggedIn) {
    return res.send(`
      <body style="text-align:center;
        padding-top:60px;
        font-family:sans-serif;">
        <h2>Admin Panel</h2>
        <p>Site freeze karne ke liye
           neeche button dabayein.</p>
        <form action="/admin/freeze"
              method="POST">
          <button type="submit"
            style="padding:12px 20px;
            background:red; color:white;
            border:none; cursor:pointer;">
            FREEZE WEBSITE NOW
          </button>
        </form>
        <br>
        <a href="/admin/logout">Logout</a>
      </body>
    `);
  }

  res.send(`
    <body style="text-align:center;
      padding-top:60px;
      font-family:sans-serif;">
      <h2>Admin Login</h2>
      <form action="/admin/login"
            method="POST">
        <input type="password"
          name="password"
          placeholder="Admin Password"
          required
          style="padding:8px;" />
        <br><br>
        <button type="submit"
          style="padding:8px 16px;">
          Login
        </button>
      </form>
    </body>
  `);
});

// ================================
// 6. LOGIN CHECK (3 MIN LOCK)
// ================================
app.post('/admin/login', async (req, res) => {
  const ip = req.ip;
  const pass = req.body.password;
  const now = Date.now();

  // Check karein IP locked hai ya nahi
  if (fails[ip] && fails[ip].lock > now) {
    const sec = Math.ceil(
      (fails[ip].lock - now) / 1000
    );
    return res.status(429).send(`
      <h3 style="color:red;
        text-align:center;">
        Locked! ${sec} sec baad try karein.
      </h3>
    `);
  }

  const ok = await bcrypt.compare(
    pass, ADMIN_HASH
  );

  if (ok) {
    delete fails[ip];
    isLoggedIn = true;
    return res.redirect('/admin');
  }

  if (!fails[ip]) {
    fails[ip] = { count: 1, lock: 0 };
  } else {
    fails[ip].count += 1;
  }

  if (fails[ip].count >= MAX_TRIES) {
    fails[ip].lock = now + LOCK_MS;
    fails[ip].count = 0;

    await sendAlert(
      `IP ${ip} ne 3 baar galat ` +
      `password dala. 3 min lock!`
    );

    return res.status(429).send(`
      <h3 style="color:red;
        text-align:center;">
        3 galat koshish! 3 min lock.
      </h3>
    `);
  }

  const c = fails[ip].count;
  res.send(`
    <h3 style="text-align:center;">
      Galat password! (${c}/${MAX_TRIES})
    </h3>
    <div style="text-align:center;">
      <a href="/admin">Wapas Try Karein</a>
    </div>
  `);
});

// ================================
// 7. FREEZE & LOGOUT
// ================================
app.post('/admin/freeze', async (req, res) => {
  if (!isLoggedIn) {
    return res.status(403).send(
      "Pehle login karein!"
    );
  }
  isFrozen = true;
  isLoggedIn = false;
  await sendAlert(
    "Admin ne website FREEZE kar di!"
  );
  res.redirect('/');
});

app.get('/admin/logout', (req, res) => {
  isLoggedIn = false;
  res.redirect('/');
});

// ================================
// 8. UNFREEZE PAGE & LOGIC
// ================================
app.get('/unfreeze', (req, res) => {
  res.send(`
    <body style="text-align:center;
      padding-top:60px;
      font-family:sans-serif;">
      <h2>Unfreeze Website</h2>
      <form action="/unfreeze"
            method="POST">
        <input type="password"
          name="unfreezePassword"
          placeholder="Unfreeze Password"
          required
          style="padding:8px;" />
        <br><br>
        <button type="submit"
          style="padding:8px 16px;
          background:green; color:white;
          border:none; cursor:pointer;">
          Unfreeze Now
        </button>
      </form>
    </body>
  `);
});

app.post('/unfreeze', async (req, res) => {
  const pass = req.body.unfreezePassword;
  const ok = await bcrypt.compare(
    pass, UNFREEZE_HASH
  );

  if (ok) {
    isFrozen = false;
    await sendAlert(
      "Website UNFREEZE ho gayi hai."
    );
    return res.redirect('/');
  }

  await sendAlert(
    `Galat Unfreeze try from IP: ${req.ip}`
  );
  res.send(`
    <h3 style="color:red;
      text-align:center;">
      Galat Unfreeze Password!
    </h3>
    <div style="text-align:center;">
      <a href="/unfreeze">
        Wapas Try Karein
      </a>
    </div>
  `);
});

// ================================
// 9. SERVER START
// ================================
const PORT = 3000;
app.listen(PORT, () => {
  console.log(
    `Server live: http://localhost:${PORT}`
  );
});