// Direct Telegram Test Route (Chrome mein khol kar test karein)
app.get('/test-telegram', async (req, res) => {
  if (!BOT_TOKEN || !CHAT_ID) {
    return res.json({
      ok: false,
      error: 'BOT_TOKEN ya CHAT_ID missing hai',
      hasToken: Boolean(BOT_TOKEN),
      hasChatId: Boolean(CHAT_ID)
    });
  }
  try {
    const url = `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`;
    const tgRes = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: CHAT_ID,
        text: '✅ Render Server se Telegram Test Alert Successful!'
      })
    });
    const data = await tgRes.json();
    res.json(data);
  } catch (err) {
    res.json({ ok: false, fetchError: err.message });
  }
});
