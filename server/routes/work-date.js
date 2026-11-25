// "Master Date" for each sheet — just a date to remember when work was last done there.
// One entry per sheet key, e.g. "challan:12:2026", "school:MASTER:12:2026", "party:12:2026".
// Stored as an object in db.data.work_dates: { [key]: { date, by, at } }
const express = require('express');
const router = express.Router();
const { db } = require('../db');

const KEY_RE = /^[A-Za-z0-9:_-]{1,100}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

router.get('/', (req, res) => {
  const key = String(req.query.key || '');
  if (!KEY_RE.test(key)) return res.status(400).json({ error: 'Bad key' });
  const e = db.data.work_dates?.[key];
  res.json({ date: e?.date || null, by: e?.by || null });
});

router.put('/', async (req, res) => {
  const key = String(req.body?.key || '');
  const date = String(req.body?.date ?? '');
  if (!KEY_RE.test(key)) return res.status(400).json({ error: 'Bad key' });
  if (date && !DATE_RE.test(date)) return res.status(400).json({ error: 'Bad date' });
  db.data.work_dates ||= {};
  if (!date) delete db.data.work_dates[key];
  else db.data.work_dates[key] = { date, by: req.user?.username || null, at: new Date().toISOString() };
  await db.write();
  res.json({ date: date || null });
});

module.exports = router;