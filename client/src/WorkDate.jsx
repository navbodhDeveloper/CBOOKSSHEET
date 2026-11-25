import { useState, useEffect, useRef } from 'react';
import { api } from './api';

function todayLocal() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

// One "Master Date" per sheet, only there to help people remember when work was last done.
// It fills itself with today's date whenever data is saved in this sheet, and can also be
// set / changed / cleared by hand. `sheetKey` = null means no sheet is loaded yet.
export default function WorkDate({ sheetKey }) {
  const [date, setDate] = useState('');
  const keyRef = useRef(sheetKey);
  const dateRef = useRef('');
  keyRef.current = sheetKey;

  // Load the saved date whenever the sheet changes
  useEffect(() => {
    let cancelled = false;
    dateRef.current = '';
    setDate('');
    if (!sheetKey) return;
    api(`/work-date?key=${encodeURIComponent(sheetKey)}`)
      .then(r => { if (!cancelled) { dateRef.current = r.date || ''; setDate(r.date || ''); } })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [sheetKey]);

  async function save(key, value) {
    dateRef.current = value;
    setDate(value);
    try { await api('/work-date', { method: 'PUT', body: JSON.stringify({ key, date: value }) }); } catch { /* ignore */ }
  }

  // Data saved anywhere in this module -> stamp today's date on the open sheet
  useEffect(() => {
    function onSaved() {
      const key = keyRef.current;
      if (!key) return;
      const today = todayLocal();
      if (dateRef.current !== today) save(key, today);
    }
    window.addEventListener('cbook-data-saved', onSaved);
    return () => window.removeEventListener('cbook-data-saved', onSaved);
  }, []);

  return (
    <div className="field">
      <label htmlFor="masterDate">Master Date</label>
      <input
        id="masterDate"
        type="date"
        value={date}
        disabled={!sheetKey}
        title="The date work was last done on this sheet. It fills in automatically when you save data, and you can also change it yourself."
        onChange={(e) => sheetKey && save(sheetKey, e.target.value)}
      />
    </div>
  );
}