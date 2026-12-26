const express = require('express');
const path = require('path');
const https = require('https');

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ==========================================
// 1. SETTINGS (Render Environment Variables)
// ==========================================
const BOT_TOKEN = (process.env.BOT_TOKEN || '').trim();
const CHAT_ID = (process.env.CHAT_ID || '').trim();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';

const MAX_ATTEMPTS = 3;
const LOCKOUT_MS = 3 * 60 * 1000; // 3 minutes

// Track attempts by IP
const loginAttempts = new Map();

function getClientIp(req) {
  return (req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim();
}

function sendTelegramAlert(message) {
  return new Promise((resolve) => {
    if (!BOT_TOKEN || !CHAT_ID) {
      console.log('TELEGRAM ERROR: BOT_TOKEN ya CHAT_ID missing hai.');
      return resolve({ ok: false, error: 'Missing BOT_TOKEN or CHAT_ID' });
    }

    const payload = JSON.stringify({
      chat_id: CHAT_ID,
      text: message
    });

    const options = {
      hostname: 'api.telegram.org',
      port: 443,
      path: `/bot${BOT_TOKEN}/sendMessage`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      }
    };

    const req = https.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        console.log('TELEGRAM RESPONSE:', body);
        try {
          resolve(JSON.parse(body));
        } catch {
          resolve({ ok: false, raw: body });
        }
      });
    });

    req.on('error', (err) => {
      console.log('TELEGRAM ERROR:', err.message);
      resolve({ ok: false, error: err.message });
    });

    req.write(payload);
    req.end();
  });
}

// Main website
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// Admin 1 (Firebase) se 3 failed attempts hone par direct alert route
app.post('/api/alert', async (req, res) => {
  const ip = getClientIp(req);
  const source = req.body?.source || 'Admin 1 (Firebase)';
  const msg = `⚠️ Security Alert!\n\nSource: ${source}\nStatus: 3 baar galat login attempt (3 min locked)\nIP: ${ip}\nTime: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`;
  await sendTelegramAlert(msg);
  res.json({ ok: true });
});

// Admin 2 Login Page
app.get('/admin', (req, res) => {
  const ip = getClientIp(req);
  const record = loginAttempts.get(ip) || { count: 0, lockUntil: 0 };
  const now = Date.now();
  const isLocked = record.lockUntil > now;
  const remainingSec = isLocked ? Math.ceil((record.lockUntil - now) / 1000) : 0;

  res.send(`
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Admin 2 Login</title>
      <style>
        body { font-family: sans-serif; background: #1A0A00; color: #fff; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; }
        .box { background: #fff; color: #1A0A00; padding: 30px; border-radius: 16px; width: 90%; max-width: 360px; text-align: center; }
        input { width: 100%; padding: 12px; margin: 12px 0; border: 2px solid #eee; border-radius: 8px; box-sizing: border-box; font-size: 15px; }
        button { width: 100%; padding: 12px; background: #FF6B1A; color: #fff; border: none; border-radius: 8px; font-size: 16px; font-weight: bold; cursor: pointer; }
        button:disabled { opacity: 0.6; cursor: not-allowed; }
        .err { color: #d32f2f; margin-top: 10px; font-size: 14px; }
        a { display: inline-block; margin-top: 14px; color: #666; font-size: 13px; text-decoration: none; }
      </style>
    </head>
    <body>
      <div class="box">
        <h2>Admin 2 Login</h2>
        <form method="POST" action="/admin/login">
          <input type="password" name="password" placeholder="Enter Password" required ${isLocked ? 'disabled' : ''}>
          <button type="submit" ${isLocked ? 'disabled' : ''}>Login</button>
        </form>
        ${isLocked ? `<p class="err" id="lockMsg">3 wrong attempts! Locked for ${Math.floor(remainingSec/60)}m ${remainingSec%60}s.</p>` : ''}
        <a href="/">← Back to Website</a>
      </div>
      ${isLocked ? `<script>
        let sec = ${remainingSec};
        const el = document.getElementById('lockMsg');
        const t = setInterval(() => {
          sec--;
          if (sec <= 0) { clearInterval(t); location.reload(); return; }
          el.innerText = '3 wrong attempts! Locked for ' + Math.floor(sec/60) + 'm ' + (sec%60) + 's.';
        }, 1000);
      </script>` : ''}
    </body>
    </html>
  `);
});

// Admin 2 Login POST
app.post('/admin/login', async (req, res) => {
  const ip = getClientIp(req);
  const now = Date.now();
  let record = loginAttempts.get(ip) || { count: 0, lockUntil: 0 };

  if (record.lockUntil > now) {
    return res.redirect('/admin');
  }

  const enteredPassword = req.body?.password || '';
  if (enteredPassword === ADMIN_PASSWORD) {
    loginAttempts.delete(ip);
    return res.send(`<h2>Admin 2 Login Successful!</h2><p><a href="/">← Back to Website</a></p>`);
  }

  record.count += 1;
  if (record.count >= MAX_ATTEMPTS) {
    record.lockUntil = now + LOCKOUT_MS;
    record.count = 0;
    loginAttempts.set(ip, record);

    const msg = `⚠️ Security Alert!\n\nSource: Admin 2 (/admin)\nStatus: 3 baar galat password (3 min locked)\nIP: ${ip}\nTime: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`;
    await sendTelegramAlert(msg);

    return res.redirect('/admin');
  }

  loginAttempts.set(ip, record);
  res.send(`
    <div style="font-family:sans-serif;text-align:center;margin-top:60px;">
      <h3 style="color:#d32f2f;">Galat Password! (Attempt ${record.count}/${MAX_ATTEMPTS})</h3>
      <a href="/admin">Try Again</a>
    </div>
  `);
});

const PORT = process.env.PORT || 10000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
