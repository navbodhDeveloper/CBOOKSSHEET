import { useState, useEffect, useRef, useCallback } from 'react';
import { api, downloadFile } from './api';
import WorkDate from './WorkDate';

const LIST_TABS = [
  { key: 'MASTER', label: 'School Master List' },
  { key: 'MASTER_NEW', label: 'School Master List (NEW)' },
  { key: 'CBSE', label: 'CBSE' },
];

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

const COLUMN_VISIBILITY_KEY = 'schoolMasterList.visibleColumns';

// Field/label pairs, in the exact sequence from the reference sheet.
// specimen_given_2021/22/23 = "Specimen Given Yogya" (reused from before so existing data carries over)
// NOTE: "School Visit Date / App Location - I/II/III" used to be 3 separate fixed
// columns (visit_1/2/3). They're now ONE "School Visit Date" column backed by an
// open-ended `visits` array per school — a school can have as many visits as needed,
// each with its own Date + Remark, added one at a time through a popup (see
// getVisits / VisitDialog below). visit_1/2/3 are no longer edited directly, but old
// data saved under those fields is still read and shown via getVisits' fallback.
const COLUMNS = [
  ['school_code', 'School Code'],
  ['school_name_address', 'School Name / Address'],
  ['principal_name_mobile', 'Principal Name / Mobile No.'],
  ['grade', 'Grade'],
  ['medium', 'Medium'],
  ['board', 'Board'],
  ['specimen_give_month', 'Specimen Give Month'],
  ['book_delivery_month', 'Book Delivery Month'],

  ['specimen_given_2021', '2021 Specimen Given Yogya'],
  ['specimen_given_ayogya_2021', '2021 Specimen Given Ayogya'],
  ['TOTAL_DISTRIBUTE_2021', '2021 Total Spec. Distribute'],
  ['specimen_returned_2021', '2021 Specimen Returned'],
  ['NET_SPE_2021', '2021 NET SPE'],

  ['specimen_given_2022', '2022 Specimen Given Yogya'],
  ['specimen_given_ayogya_2022', '2022 Specimen Given Ayogya'],
  ['TOTAL_DISTRIBUTE_2022', '2022 Total Spec. Distribute'],
  ['specimen_returned_2022', '2022 Specimen Returned'],
  ['NET_SPE_2022', '2022 NET SPE'],

  ['specimen_given_2023', '2023 Specimen Given Yogya'],
  ['specimen_given_ayogya_2023', '2023 Specimen Given Ayogya'],
  ['TOTAL_DISTRIBUTE_2023', '2023 Total Spec. Distribute'],
  ['specimen_returned_2023', '2023 Specimen Returned'],
  ['NET_SPE_2023', '2023 NET SPE'],

  ['sale_details_2021', '2021 Sale Details'],
  ['sale_return_2021', '2021 Sale Return'],
  ['NET_SALE_2021', '2021 Net Sale'],

  ['sale_details_2022', '2022 Sale Details'],
  ['sale_return_2022', '2022 Sale Return'],
  ['NET_SALE_2022', '2022 Net Sale'],

  ['sale_details_2023', '2023 Sale Details'],
  ['sale_return_2023', '2023 Sale Return'],
  ['NET_SALE_2023', '2023 Net Sale'],

  ['visits', 'School Visit Date'],

  ['supplying_party', 'Supplying Party'],
  ['discussion_2023', 'Discussion 2023'],
  ['discussion_2024', 'Discussion 2024'],
  ['remark', 'Remark'],
];

const COMPUTED = {
  TOTAL_DISTRIBUTE_2021: s => (Number(s.specimen_given_2021) || 0) + (Number(s.specimen_given_ayogya_2021) || 0),
  TOTAL_DISTRIBUTE_2022: s => (Number(s.specimen_given_2022) || 0) + (Number(s.specimen_given_ayogya_2022) || 0),
  TOTAL_DISTRIBUTE_2023: s => (Number(s.specimen_given_2023) || 0) + (Number(s.specimen_given_ayogya_2023) || 0),
  NET_SPE_2021: s => ((Number(s.specimen_given_2021) || 0) + (Number(s.specimen_given_ayogya_2021) || 0)) - (Number(s.specimen_returned_2021) || 0),
  NET_SPE_2022: s => ((Number(s.specimen_given_2022) || 0) + (Number(s.specimen_given_ayogya_2022) || 0)) - (Number(s.specimen_returned_2022) || 0),
  NET_SPE_2023: s => ((Number(s.specimen_given_2023) || 0) + (Number(s.specimen_given_ayogya_2023) || 0)) - (Number(s.specimen_returned_2023) || 0),
  NET_SALE_2021: s => (Number(s.sale_details_2021) || 0) - (Number(s.sale_return_2021) || 0),
  NET_SALE_2022: s => (Number(s.sale_details_2022) || 0) - (Number(s.sale_return_2022) || 0),
  NET_SALE_2023: s => (Number(s.sale_details_2023) || 0) - (Number(s.sale_return_2023) || 0),
};

const NUMERIC_FIELDS = new Set([
  'specimen_given_2021', 'specimen_given_ayogya_2021', 'specimen_returned_2021',
  'specimen_given_2022', 'specimen_given_ayogya_2022', 'specimen_returned_2022',
  'specimen_given_2023', 'specimen_given_ayogya_2023', 'specimen_returned_2023',
  'sale_details_2021', 'sale_return_2021',
  'sale_details_2022', 'sale_return_2022',
  'sale_details_2023', 'sale_return_2023',
]);
const TEXTAREA_FIELDS = new Set(['school_name_address', 'principal_name_mobile', 'remark']);

// Discussion 2023 / 2024 work like School Visit Date: a numbered list of entries added
// one at a time in a popup — but each entry is a Remark only (no date).
const DISCUSSION_FIELDS = new Set(['discussion_2023', 'discussion_2024']);
const MONTH_FIELDS = new Set(['specimen_give_month', 'book_delivery_month']);

// Same key definition used server-side for duplicate detection: School Code + School Name/Address
function dupKey(s) {
  const code = (s.school_code || '').trim().toLowerCase();
  const name = (s.school_name_address || '').trim().toLowerCase();
  if (!code && !name) return null;
  return `${code}|${name}`;
}

// Reads a school's visits as an array of { date, remark }. If the school already has
// the new `visits` array, use it as-is. Otherwise (older data saved before this
// feature), fall back to building one from the old fixed visit_1/2/3 fields — nothing
// is lost, it just displays as 1-3 undated entries until the user edits and saves,
// at which point the real `visits` array takes over and visit_1/2/3 are cleared.
function getVisits(school) {
  if (Array.isArray(school.visits)) return school.visits;
  const legacy = [school.visit_1, school.visit_2, school.visit_3].filter(v => (v || '').toString().trim());
  return legacy.map(v => ({ date: '', remark: String(v) }));
}

// Reads a Discussion field as an array of { remark }. Older data (and Excel imports)
// stored it as one plain text string — that shows up as a single entry, nothing is lost.
function getDiscussion(school, field) {
  const v = school[field];
  if (Array.isArray(v)) return v;
  const t = (v || '').toString().trim();
  return t ? [{ remark: t }] : [];
}

// Deletes many records one-by-one on the server (10 at a time) using the normal
// single-record DELETE routes, so it works with the backend exactly as it is today.
// Returns how many failed.
async function deleteMany(paths) {
  let failed = 0;
  for (let i = 0; i < paths.length; i += 10) {
    const results = await Promise.allSettled(paths.slice(i, i + 10).map(p => api(p, { method: 'DELETE' })));
    failed += results.filter(r => r.status === 'rejected').length;
  }
  return failed;
}

export default function SchoolModule({ setStatus }) {
  const [listType, setListType] = useState('MASTER');
  // Each year has its own separate list of schools (same idea as the Challan sheet's Year).
  const currentYear = new Date().getFullYear();
  const yearOptions = [currentYear - 3, currentYear - 2, currentYear - 1, currentYear, currentYear + 1];
  const [year, setYear] = useState(currentYear);
  const [schools, setSchools] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [importing, setImporting] = useState(false);
  const saveTimers = useRef({});
  const fileInputRef = useRef(null);
  const cellRefs = useRef(new Map());
  // Which school's visit popup is open (by id), or null when none is open.
  const [visitEditorId, setVisitEditorId] = useState(null);
  // Which school + Discussion field's remark popup is open ({ id, field }), or null.
  const [discussionEditor, setDiscussionEditor] = useState(null);
  // Export-to-Excel Board filter popup: open/closed, and which Board values are
  // currently checked (keyed by the exact free-text value typed into the Board column,
  // e.g. "MP", "CG", "CBSE" — whatever values are actually in use).
  const [showExportDialog, setShowExportDialog] = useState(false);
  const [exportBoards, setExportBoards] = useState(new Set());
  // Row selection (checkbox per row, like the Columns picker but for rows): which
  // school ids are checked. Selecting any rows restricts "Export to Excel" to just
  // those rows, skipping the Board picker — picking exact rows is more specific than
  // picking a board. Empty selection = export behaves exactly as before (every row,
  // optionally narrowed by Board).
  const [selectedIds, setSelectedIds] = useState(new Set());
  // When on, the sheet shows ONLY the checked rows instead of the full list — a quick
  // way to review just what's selected before exporting.
  const [showSelectedOnly, setShowSelectedOnly] = useState(false);
  // Always holds the CURRENT schools array. saveSchool reads from this ref (not a
  // closure over `schools`) so a debounced save firing 400ms later always picks up
  // every keystroke typed in the meantime, instead of overwriting them with whatever
  // was in state when the save was first scheduled. Without this, the very first
  // character typed into a brand-new row could get silently wiped out when the
  // debounced save fired with stale (empty) data and replaced the row with the
  // server's response.
  const schoolsRef = useRef(schools);
  useEffect(() => { schoolsRef.current = schools; }, [schools]);

  const [states, setStates] = useState(['MP', 'CG']);
  const [selectedState, setSelectedState] = useState('MP');
  const [areas, setAreas] = useState([]);
  const [selectedAreaId, setSelectedAreaId] = useState('');
  const [agents, setAgents] = useState([]);

  // Which data columns are shown, keyed by field name (S.N. and the delete/action
  // column are structural and always shown, not toggleable). Restored from
  // localStorage so the choice persists across visits; defaults to "all visible".
  const [visibleColumns, setVisibleColumns] = useState(() => {
    try {
      const saved = window.localStorage.getItem(COLUMN_VISIBILITY_KEY);
      if (saved) {
        const savedFields = new Set(JSON.parse(saved));
        // Guard against a stale saved list missing newer columns — anything not
        // present in the saved list yet still stays hidden only if it WAS present
        // and unchecked; brand-new fields default to visible.
        const restored = new Set(COLUMNS.map(([field]) => field).filter(field => savedFields.has(field)));
        // 'visits' replaces the old visit_1/2/3 columns — always show it even for a
        // visitor whose saved column selection predates this change, so it doesn't
        // just silently disappear from view.
        restored.add('visits');
        return restored;
      }
    } catch {
      // ignore malformed/missing localStorage data and fall back to defaults
    }
    return new Set(COLUMNS.map(([field]) => field));
  });
  const [showColumnPicker, setShowColumnPicker] = useState(false);
  const columnPickerRef = useRef(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(COLUMN_VISIBILITY_KEY, JSON.stringify([...visibleColumns]));
    } catch {
      // localStorage may be unavailable (private browsing etc.) — fine to skip persisting
    }
  }, [visibleColumns]);

  // Close the column picker when clicking anywhere outside it.
  useEffect(() => {
    if (!showColumnPicker) return;
    function handleClickOutside(e) {
      if (columnPickerRef.current && !columnPickerRef.current.contains(e.target)) {
        setShowColumnPicker(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showColumnPicker]);

  function toggleColumn(field) {
    setVisibleColumns(prev => {
      const next = new Set(prev);
      if (next.has(field)) next.delete(field);
      else next.add(field);
      return next;
    });
  }

  function selectAllColumns() {
    setVisibleColumns(new Set(COLUMNS.map(([field]) => field)));
  }

  function clearAllColumns() {
    setVisibleColumns(new Set());
  }

  const displayColumns = COLUMNS.filter(([field]) => visibleColumns.has(field));

  useEffect(() => {
    (async () => {
      try {
        const [st, ag] = await Promise.all([api('/states'), api('/agents')]);
        setStates(st.length ? st : ['MP', 'CG']);
        setAgents(ag);
      } catch (err) {
        setStatus(err.message, true);
      }
    })();
  }, [setStatus]);

  useEffect(() => {
    (async () => {
      try {
        const ar = await api(`/areas?state=${selectedState}`);
        setAreas(ar);
        setSelectedAreaId(ar.length ? String(ar[0].id) : '');
      } catch (err) {
        setStatus(err.message, true);
      }
    })();
  }, [selectedState, setStatus]);

  const selectedAgent = agents.find(a => String(a.area_id) === String(selectedAreaId)) || null;
  const selectedAgentId = selectedAgent?.id ?? null;

  const load = useCallback(async (lt, agentId, yr) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ list_type: lt });
      if (agentId) qs.set('agent_id', agentId);
      if (yr) qs.set('year', yr);
      const data = await api(`/schools?${qs.toString()}`);
      setSchools(data);
    } catch (err) {
      setStatus(err.message, true);
    } finally {
      setLoading(false);
    }
  }, [setStatus]);

  useEffect(() => { load(listType, selectedAgentId, year); setPage(1); setSelectedIds(new Set()); setShowSelectedOnly(false); }, [listType, selectedAgentId, year, load]);
  useEffect(() => { setPage(1); }, [search, pageSize, showSelectedOnly]);

  const duplicateIds = (() => {
    const counts = new Map();
    for (const s of schools) {
      const key = dupKey(s);
      if (!key) continue;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const ids = new Set();
    for (const s of schools) {
      const key = dupKey(s);
      if (key && counts.get(key) > 1) ids.add(s.id);
    }
    return ids;
  })();

  let filtered = search.trim()
    ? schools.filter(s =>
        (s.school_name_address || '').toLowerCase().includes(search.toLowerCase()) ||
        (s.school_code || '').toLowerCase().includes(search.toLowerCase()))
    : schools;
  if (showSelectedOnly) filtered = filtered.filter(s => selectedIds.has(s.id));

  // Distinct Board values actually present in the currently loaded list (e.g. "MP",
  // "CG", "CBSE") — whatever agents have typed into the Board column — used to build
  // the checkbox list in the Export dialog. Board is free text, not a fixed dropdown,
  // so this reflects real data instead of a hardcoded guess.
  const boardOptions = Array.from(
    new Set(schools.map(s => (s.board || '').trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const totals = {};
  for (const [field] of COLUMNS) {
    if (NUMERIC_FIELDS.has(field) || COMPUTED[field]) {
      totals[field] = filtered.reduce((sum, s) => {
        const v = COMPUTED[field] ? COMPUTED[field](s) : Number(s[field]) || 0;
        return sum + (Number(v) || 0);
      }, 0);
    }
  }

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * pageSize;
  const pageRows = filtered.slice(pageStart, pageStart + pageSize);

  function updateLocal(id, field, value) {
    setSchools(prev => prev.map(s => (s.id === id ? { ...s, [field]: value } : s)));
  }

  function toggleRowSelected(id) {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  // Header checkbox: selects/clears every row in the CURRENT filtered list (i.e. what
  // search is showing), not just the current page — matches what someone expects from
  // "select all" while searched/filtered.
  const allFilteredSelected = filtered.length > 0 && filtered.every(s => selectedIds.has(s.id));
  function toggleSelectAllFiltered() {
    setSelectedIds(prev => {
      if (allFilteredSelected) {
        const next = new Set(prev);
        filtered.forEach(s => next.delete(s.id));
        return next;
      }
      const next = new Set(prev);
      filtered.forEach(s => next.add(s.id));
      return next;
    });
  }
  function clearSelection() {
    setSelectedIds(new Set());
    setShowSelectedOnly(false); // nothing left to show-only once selection is cleared
  }

  const setCellRef = (rowIndex, colIndex) => (el) => {
    const key = `${rowIndex}-${colIndex}`;
    if (el) cellRefs.current.set(key, el);
    else cellRefs.current.delete(key);
  };

  function focusCell(el) {
    if (!el) return;
    el.focus();
    if (el.tagName === 'INPUT' && typeof el.select === 'function') el.select();
  }

  function handleCellKeyDown(e, rowIndex, colIndex) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      focusCell(cellRefs.current.get(`${rowIndex + 1}-${colIndex}`));
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const el = e.currentTarget;
    const down = e.key === 'ArrowDown';
    // In a multi-line box, arrows should move the cursor between lines first;
    // only jump to the next/previous row when the cursor is already on the first/last line.
    if (el.tagName === 'TEXTAREA') {
      const v = el.value;
      const pos = down ? el.selectionEnd : el.selectionStart;
      const onEdgeLine = down ? v.indexOf('\n', pos) === -1 : v.lastIndexOf('\n', pos - 1) === -1;
      if (!onEdgeLine) return;
    }
    e.preventDefault();
    focusCell(cellRefs.current.get(`${rowIndex + (down ? 1 : -1)}-${colIndex}`));
  }

  // Reads from schoolsRef.current (always fresh) rather than closing over the
  // `schools` state variable, so this always saves whatever was most recently typed —
  // even if this exact function instance was scheduled several keystrokes ago.
  const saveSchool = useCallback(async (id) => {
    const school = schoolsRef.current.find(s => s.id === id);
    if (!school) return;
    try {
      if (String(id).startsWith('new-')) {
        const { id: newId, list_type, ...fields } = school;
        const created = await api('/schools', { method: 'POST', body: JSON.stringify({ list_type: listType, ...fields }) });
        setSchools(prev => prev.map(s => (s.id === id ? created : s)));
      } else {
        await api(`/schools/${id}`, { method: 'PUT', body: JSON.stringify(school) });
      }
      setStatus('Saved');
    } catch (err) {
      setStatus(err.message, true);
      window.alert(err.message);
    }
  }, [listType, setStatus]);

  const queueSave = useCallback((id) => {
    clearTimeout(saveTimers.current[id]);
    saveTimers.current[id] = setTimeout(() => saveSchool(id), 400);
  }, [saveSchool]);

  // Saves a school's edited visit list. Clears the legacy visit_1/2/3 fields at the
  // same time so a school only ever carries its visits in one place going forward.
  function saveVisits(schoolId, visits) {
    updateLocal(schoolId, 'visits', visits);
    updateLocal(schoolId, 'visit_1', null);
    updateLocal(schoolId, 'visit_2', null);
    updateLocal(schoolId, 'visit_3', null);
    queueSave(schoolId);
    setVisitEditorId(null);
  }

  function saveDiscussion(schoolId, field, entries) {
    updateLocal(schoolId, field, entries);
    queueSave(schoolId);
    setDiscussionEditor(null);
  }

  function addBlankSchool() {
    const tempId = `new-${Date.now()}`;
    const blank = { id: tempId, list_type: listType, agent_id: selectedAgentId, year };
    for (const [field] of COLUMNS) blank[field] = field === 'visits' ? [] : '';
    setSchools(prev => [blank, ...prev]);
    setPage(1);
  }

  // DELETE ALL: removes every school in the list currently loaded (this list + area/agent),
  // not just the ones visible on this page or matching the search, after a single warning.
  async function deleteAllSchools() {
    const saved = schools.filter(s => !String(s.id).startsWith('new-'));
    if (!schools.length) { setStatus('Nothing to delete', true); return; }
    const listName = { MASTER: 'School Master List', MASTER_NEW: 'School Master List (NEW)', CBSE: 'CBSE' }[listType] || listType;
    if (!window.confirm(`⚠ DELETE ALL?\n\nThis will permanently delete ALL ${schools.length} schools in "${listName}" for the selected area/agent and year ${year}.\n\nThis cannot be undone.`)) return;
    try {
      setStatus('Deleting all schools...');
      const failed = await deleteMany(saved.map(s => `/schools/${s.id}`));
      setSelectedIds(new Set());
      setShowSelectedOnly(false);
      await load(listType, selectedAgentId, year);
      setStatus(failed ? `Deleted with ${failed} failure(s) — remaining schools are shown` : 'All schools deleted', !!failed);
    } catch (err) {
      setStatus(err.message, true);
    }
  }

  async function deleteSchool(id) {
    if (!window.confirm('Delete this school? This cannot be undone.')) return;
    try {
      if (!String(id).startsWith('new-')) {
        await api(`/schools/${id}`, { method: 'DELETE' });
      }
      setSchools(prev => prev.filter(s => s.id !== id));
      setStatus('School deleted');
    } catch (err) {
      setStatus(err.message, true);
    }
  }

  // "Export to Excel": if specific rows are checked (the new row-selection checkboxes),
  // export exactly those rows and skip the Board picker — an explicit row selection is
  // more specific than a board filter. Otherwise, fall back to the Board-filter popup
  // (if more than one Board value is in use) or a plain full export.
  function doExport() {
    if (selectedIds.size > 0) {
      runExport(null);
      return;
    }
    if (boardOptions.length > 1) {
      setExportBoards(new Set(boardOptions)); // default: every board checked
      setShowExportDialog(true);
    } else {
      runExport(null);
    }
  }

  // selectedBoards: a Set of Board values to include, or null for "every board" (no
  // filter param sent at all — same as the export behaved before this feature existed).
  // Ignored entirely when specific rows are checked (selectedIds), since picking exact
  // rows already says precisely what to export.
  function runExport(selectedBoards) {
    const qs = new URLSearchParams({ list_type: listType });
    if (selectedAgentId) qs.set('agent_id', selectedAgentId);
    qs.set('year', year);
    // Only the checked columns are included, in the fixed canonical order (not the
    // order they were checked). A partial export is fine for viewing/printing/sharing,
    // but is NOT safe to re-import — Import expects every column in its fixed position.
    qs.set('fields', displayColumns.map(([field]) => field).join(','));
    if (selectedIds.size > 0) {
      qs.set('ids', [...selectedIds].join(','));
    } else if (selectedBoards && selectedBoards.size > 0 && selectedBoards.size < boardOptions.length) {
      qs.set('board', [...selectedBoards].join(','));
    }
    if (displayColumns.length < COLUMNS.length) {
      const proceed = window.confirm(
        `You're exporting ${displayColumns.length} of ${COLUMNS.length} columns. This file is fine for viewing or printing, but it should NOT be used with "Import from Excel" later — only a full export (Select All) is safe to re-import.\n\nContinue with this partial export?`
      );
      if (!proceed) return;
    }
    downloadFile(`/export/school-list?${qs.toString()}`).catch(err => setStatus(err.message, true));
  }

  function confirmExportDialog() {
    if (exportBoards.size === 0) {
      window.alert('Select at least one Board to export.');
      return;
    }
    setShowExportDialog(false);
    runExport(exportBoards);
  }

  function toggleExportBoard(board) {
    setExportBoards(prev => {
      const next = new Set(prev);
      if (next.has(board)) next.delete(board); else next.add(board);
      return next;
    });
  }

  function handleImportClick() {
    if (!selectedAgentId) { setStatus('Select an Area first — imported schools need an owning agent', true); return; }
    fileInputRef.current?.click();
  }

  async function handleFileSelected(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;

    setImporting(true);
    try {
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const result = await api('/schools/import', {
        method: 'POST',
        body: JSON.stringify({ list_type: listType, agent_id: selectedAgentId, year, fileBase64: base64 }),
      });
      setStatus(`Imported ${result.imported} schools${result.skipped ? `, skipped ${result.skipped} duplicates` : ''}`);
      await load(listType, selectedAgentId, year);
    } catch (err) {
      setStatus(err.message, true);
    } finally {
      setImporting(false);
    }
  }

  async function handleDedupe() {
    if (!window.confirm(`Remove duplicate and completely empty rows from "${listType}"? This keeps the first copy of each duplicate and deletes the rest, plus any row with no School Code and no School Name/Address. This cannot be undone.`)) return;
    try {
      const result = await api('/schools/dedupe', { method: 'POST', body: JSON.stringify({ list_type: listType, year }) });
      setStatus(`Removed ${result.removed} duplicate rows`);
      await load(listType, selectedAgentId, year);
    } catch (err) {
      setStatus(err.message, true);
      window.alert(err.message);
    }
  }

  function sortByName() {
    setSchools(prev => [...prev].sort((a, b) =>
      (a.school_name_address || '').localeCompare(b.school_name_address || '', undefined, { sensitivity: 'base' })
    ));
    setPage(1);
  }

  const visitEditorSchool = visitEditorId !== null ? schools.find(s => s.id === visitEditorId) : null;
  const discussionSchool = discussionEditor ? schools.find(s => s.id === discussionEditor.id) : null;

  return (
    <>
      <div className="module-title">School Master List</div>

      <section className="controls">
        <div className="field">
          <label htmlFor="schoolStateSelect">State</label>
          <select id="schoolStateSelect" value={selectedState} onChange={(e) => setSelectedState(e.target.value)}>
            {states.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="schoolAreaSelect">Area</label>
          <select id="schoolAreaSelect" value={selectedAreaId} onChange={(e) => setSelectedAreaId(e.target.value)}>
            {areas.length === 0 && <option value="">No areas</option>}
            {areas.map(a => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select>
        </div>
        <div className="field">
          <label>Agent</label>
          <input type="text" value={selectedAgent?.name || '—'} readOnly disabled />
        </div>
        <div className="field">
          <label htmlFor="schoolYear">Year</label>
          <select id="schoolYear" value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {yearOptions.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
        <WorkDate sheetKey={selectedAgentId ? `school:${listType}:${selectedAgentId}:${year}` : null} />
        <div className="tabs">
          {LIST_TABS.map(t => (
            <button
              key={t.key}
              className={`tab-btn ${listType === t.key ? 'active' : ''}`}
              onClick={() => setListType(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="field">
          <label htmlFor="schoolSearch">Search</label>
          <input
            id="schoolSearch"
            placeholder="Search by name or code..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="pageSize">Rows per page</label>
          <select id="pageSize" value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))}>
            <option value={10}>10</option>
            <option value={25}>25</option>
            <option value={50}>50</option>
            <option value={100}>100</option>
          </select>
        </div>
        <button onClick={addBlankSchool}>+ Add School</button>
        <button className="secondary" onClick={handleImportClick} disabled={importing}>
          {importing ? 'Importing...' : '⬆ Import from Excel'}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx"
          style={{ display: 'none' }}
          onChange={handleFileSelected}
        />
        <button className="secondary" onClick={doExport}>⬇ Export to Excel</button>
        <button className="secondary" onClick={handleDedupe}>🧹 Clean Duplicates</button>
        <button className="secondary" onClick={sortByName}>⇅ Sort by School Name</button>
        <div className="field" style={{ position: 'relative' }} ref={columnPickerRef}>
          <button className="secondary" onClick={() => setShowColumnPicker(v => !v)}>
            ☑ Columns ({displayColumns.length}/{COLUMNS.length})
          </button>
          {showColumnPicker && (
            <div
              style={{
                position: 'absolute', top: '100%', left: 0, zIndex: 20,
                background: '#fff', border: '1px solid #ccc', borderRadius: 4,
                boxShadow: '0 4px 12px rgba(0,0,0,0.15)', padding: 10,
                width: 320, maxHeight: 420, overflowY: 'auto', marginTop: 4,
              }}
            >
              <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                <button className="secondary" type="button" onClick={selectAllColumns}>Select All</button>
                <button className="secondary" type="button" onClick={clearAllColumns}>Clear All</button>
              </div>
              {COLUMNS.map(([field, label]) => (
                <label key={field} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '3px 0', fontSize: 13, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={visibleColumns.has(field)}
                    onChange={() => toggleColumn(field)}
                  />
                  {label}
                </label>
              ))}
            </div>
          )}
        </div>
        <span className="status">
          {loading ? 'Loading...' : `${filtered.length} schools`}
          {duplicateIds.size > 0 && <span style={{ color: '#b00020', fontWeight: 'bold' }}> — {duplicateIds.size} duplicate rows highlighted in red</span>}
          {selectedIds.size > 0 && (
            <span style={{ color: '#1f4e78', fontWeight: 'bold' }}>
              {' '}— {selectedIds.size} row{selectedIds.size > 1 ? 's' : ''} selected (Export will use only these)
              <label style={{ marginLeft: 10, fontWeight: 'normal', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={showSelectedOnly}
                  onChange={(e) => setShowSelectedOnly(e.target.checked)}
                  style={{ marginRight: 4 }}
                />
                Show selected only
              </label>
              <button type="button" className="secondary" style={{ marginLeft: 6, padding: '2px 6px', fontSize: 11 }} onClick={clearSelection}>Clear</button>
            </span>
          )}
        </span>
        {/* Kept alone in the far right corner so it is not clicked by mistake. */}
        <button
          className="secondary"
          style={{ color: '#b00020', borderColor: '#b00020', marginLeft: 'auto', fontSize: 11, padding: '3px 8px' }}
          onClick={deleteAllSchools}
          disabled={!schools.length}
        >🗑 Delete All</button>
      </section>

      <div id="sheetWrap">
        <div className="table-scroll">
          <table className="grid school-grid">
            <thead>
              <tr>
                <th className="select-col">
                  {/* Row-selection "select all" — same idea as the Columns picker, but for
                      rows: checks/unchecks every row currently shown by the search filter. */}
                  <input type="checkbox" checked={allFilteredSelected} onChange={toggleSelectAllFiltered} title="Select all (filtered) rows" />
                </th>
                <th>S.N.</th>
                {displayColumns.map(([field, label]) => <th key={field}>{label}</th>)}
                <th></th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((school, idx) => (
                <SchoolRow
                  key={school.id}
                  school={school}
                  index={pageStart + idx}
                  rowIndex={idx}
                  columns={displayColumns}
                  updateLocal={updateLocal}
                  queueSave={queueSave}
                  onDelete={() => deleteSchool(school.id)}
                  isDuplicate={duplicateIds.has(school.id)}
                  setCellRef={setCellRef}
                  handleCellKeyDown={handleCellKeyDown}
                  onOpenVisits={() => setVisitEditorId(school.id)}
                  onOpenDiscussion={(field) => setDiscussionEditor({ id: school.id, field })}
                  isSelected={selectedIds.has(school.id)}
                  onToggleSelected={() => toggleRowSelected(school.id)}
                />
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td></td>
                <td>TOTAL:-</td>
                {displayColumns.map(([field]) => (
                  <td key={field}>{totals[field] !== undefined ? totals[field] : ''}</td>
                ))}
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="pagination">
          <button className="secondary" disabled={safePage <= 1} onClick={() => setPage(1)}>« First</button>
          <button className="secondary" disabled={safePage <= 1} onClick={() => setPage(p => p - 1)}>‹ Prev</button>
          <span className="page-info">Page {safePage} of {totalPages}</span>
          <button className="secondary" disabled={safePage >= totalPages} onClick={() => setPage(p => p + 1)}>Next ›</button>
          <button className="secondary" disabled={safePage >= totalPages} onClick={() => setPage(totalPages)}>Last »</button>
        </div>
      </div>

      {visitEditorSchool && (
        <VisitDialog
          school={visitEditorSchool}
          onClose={() => setVisitEditorId(null)}
          onSave={(visits) => saveVisits(visitEditorSchool.id, visits)}
        />
      )}

      {discussionSchool && (
        <DiscussionDialog
          school={discussionSchool}
          field={discussionEditor.field}
          title={COLUMNS.find(([f]) => f === discussionEditor.field)?.[1] || 'Discussion'}
          onClose={() => setDiscussionEditor(null)}
          onSave={(entries) => saveDiscussion(discussionSchool.id, discussionEditor.field, entries)}
        />
      )}

      {showExportDialog && (
        <ExportBoardDialog
          boardOptions={boardOptions}
          selected={exportBoards}
          onToggle={toggleExportBoard}
          onSelectAll={() => setExportBoards(new Set(boardOptions))}
          onClearAll={() => setExportBoards(new Set())}
          onClose={() => setShowExportDialog(false)}
          onConfirm={confirmExportDialog}
        />
      )}
    </>
  );
}

// Popup shown when "Export to Excel" is clicked and more than one Board value is in
// use (e.g. MP, CG, CBSE) — lets the user check which Board(s) to include so they can
// export a board-wise file instead of always getting everything.
function ExportBoardDialog({ boardOptions, selected, onToggle, onSelectAll, onClearAll, onClose, onConfirm }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (el && !el.open) el.showModal();
  }, []);

  return (
    <dialog ref={dialogRef} onClose={onClose} onCancel={onClose} style={{ width: 320 }}>
      <h2>Export to Excel</h2>
      <p style={{ fontSize: 12, color: '#666', margin: '0 0 10px' }}>
        Choose which Board(s) to include:
      </p>
      {boardOptions.map(board => (
        <label key={board} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '3px 0', fontSize: 13, cursor: 'pointer' }}>
          {/* The global `dialog input { width:100% }` rule would otherwise stretch a
              bare checkbox into a full-width bar — pin it to its natural checkbox size. */}
          <input
            type="checkbox"
            checked={selected.has(board)}
            onChange={() => onToggle(board)}
            style={{ width: 16, height: 16, minWidth: 16, flex: '0 0 auto', margin: 0 }}
          />
          <span>{board}</span>
        </label>
      ))}
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <button className="secondary" type="button" onClick={onSelectAll}>Select All</button>
        <button className="secondary" type="button" onClick={onClearAll}>Clear All</button>
      </div>
      <div className="dialog-actions">
        <button type="button" className="secondary" onClick={onClose}>Cancel</button>
        <button type="button" onClick={onConfirm}>Export</button>
      </div>
    </dialog>
  );
}

function SchoolRow({ school, index, rowIndex, columns, updateLocal, queueSave, onDelete, isDuplicate, setCellRef, handleCellKeyDown, onOpenVisits, onOpenDiscussion, isSelected, onToggleSelected }) {
  function handleChange(field, value) {
    updateLocal(school.id, field, value);
    queueSave(school.id);
  }

  return (
    <tr className={isDuplicate ? 'duplicate-row' : ''}>
      <td className="select-col"><input type="checkbox" checked={isSelected} onChange={onToggleSelected} title="Select this row" /></td>
      <td>{index + 1}</td>
      {columns.map(([field], colIndex) => (
        <td key={field} className={TEXTAREA_FIELDS.has(field) ? 'text-left' : ''}>
          {field === 'visits' ? (
            <button
              type="button"
              className="secondary"
              style={{ fontSize: 12, padding: '4px 8px', width: '100%' }}
              onClick={onOpenVisits}
            >
              {getVisits(school).length ? `📅 ${getVisits(school).length} visit${getVisits(school).length > 1 ? 's' : ''}` : '+ Add visit'}
            </button>
          ) : DISCUSSION_FIELDS.has(field) ? (
            <button
              type="button"
              className="secondary"
              style={{ fontSize: 12, padding: '4px 8px', width: '100%' }}
              onClick={() => onOpenDiscussion(field)}
            >
              {getDiscussion(school, field).length
                ? `📝 ${getDiscussion(school, field).length} remark${getDiscussion(school, field).length > 1 ? 's' : ''}`
                : '+ Add remark'}
            </button>
          ) : COMPUTED[field] ? (
            <span className="computed-cell">{COMPUTED[field](school)}</span>
          ) : MONTH_FIELDS.has(field) ? (
            <select
              ref={setCellRef(rowIndex, colIndex)}
              value={school[field] || ''}
              onChange={(e) => handleChange(field, e.target.value)}
              onKeyDown={(e) => handleCellKeyDown(e, rowIndex, colIndex)}
            >
              <option value=""></option>
              {MONTHS.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          ) : TEXTAREA_FIELDS.has(field) ? (
            <textarea
              ref={setCellRef(rowIndex, colIndex)}
              rows={2}
              value={school[field] || ''}
              onChange={(e) => handleChange(field, e.target.value)}
              onKeyDown={(e) => handleCellKeyDown(e, rowIndex, colIndex)}
            />
          ) : NUMERIC_FIELDS.has(field) ? (
            <input
              ref={setCellRef(rowIndex, colIndex)}
              type="text"
              inputMode="numeric"
              value={school[field] ?? ''}
              onChange={(e) => handleChange(field, e.target.value.replace(/[^0-9]/g, ''))}
              onKeyDown={(e) => handleCellKeyDown(e, rowIndex, colIndex)}
            />
          ) : (
            <input
              ref={setCellRef(rowIndex, colIndex)}
              type="text"
              value={school[field] || ''}
              onChange={(e) => handleChange(field, e.target.value)}
              onKeyDown={(e) => handleCellKeyDown(e, rowIndex, colIndex)}
            />
          )}
        </td>
      ))}
      <td className="delete-col">
        <button type="button" className="delete-row-btn" title="Delete school" onClick={onDelete}>✕</button>
      </td>
    </tr>
  );
}

// Popup for viewing/editing one school's visits. Each visit is just a Date, added one
// at a time with "+ Add Visit" — no cap on how many a school can have. (Older visits
// that were saved with a remark keep it untouched and show it as a small grey note.)
// Edits are local to the dialog until Save; Cancel (or closing the dialog) discards them.
function VisitDialog({ school, onClose, onSave }) {
  const dialogRef = useRef(null);
  // What was saved when the dialog opened — used to warn before an old date is overwritten or removed.
  const original = useRef(getVisits(school).map(v => ({ ...v })));
  const [draft, setDraft] = useState(() => getVisits(school).map((v, i) => ({ ...v, _orig: i })));

  useEffect(() => {
    const el = dialogRef.current;
    if (el && !el.open) el.showModal();
  }, []);

  function fmt(d) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || '');
    return m ? `${m[3]}/${m[2]}/${m[1]}` : '(khali)';
  }
  function updateVisit(idx, value) {
    setDraft(prev => prev.map((v, i) => (i === idx ? { ...v, date: value } : v)));
  }
  function addVisit() {
    setDraft(prev => [...prev, { date: '' }]);
  }
  function removeVisit(idx) {
    setDraft(prev => prev.filter((_, i) => i !== idx));
  }
  function handleSave() {
    // Warn if an already-saved date is being changed or removed — it cannot be brought back.
    const lost = [];
    original.current.forEach((o, i) => {
      if (!(o.date || '').trim()) return;
      const now = draft.find(v => v._orig === i);
      if (!now) lost.push(`• ${fmt(o.date)} → hata di jayegi`);
      else if ((now.date || '') !== o.date) lost.push(`• ${fmt(o.date)} → ${fmt(now.date)}`);
    });
    if (lost.length && !window.confirm(
      `Aap purani date badal / hata rahe ho:\n\n${lost.join('\n')}\n\nSave karne par purani date wapas nahi aayegi. Save karein?`
    )) return;
    // Drop any still-empty rows (e.g. "+ Add Visit" clicked but never filled in).
    onSave(
      draft
        .filter(v => (v.date || '').trim() || (v.remark || '').trim())
        .map(({ _orig, ...rest }) => rest)
    );
  }

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onCancel={onClose}
      style={{ width: 380, maxWidth: '92vw' }}
    >
      <h2>School Visits{school.school_name_address ? ` — ${school.school_name_address}` : ''}</h2>
      {draft.length === 0 && (
        <p style={{ fontSize: 12, color: '#666', margin: '0 0 10px' }}>No visits logged yet.</p>
      )}
      {draft.map((v, idx) => (
        <div key={idx} style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}>
          <span style={{ fontSize: 12, fontWeight: 'bold', width: 16, flex: '0 0 auto' }}>{idx + 1}.</span>
          {/* Own flex item so the global `dialog input { width:100% }` rule resolves to
              "100% of this box" instead of fighting the flex layout. */}
          <div style={{ flex: '0 0 160px' }}>
            <input
              type="date"
              value={v.date || ''}
              onChange={(e) => updateVisit(idx, e.target.value)}
              style={{ width: '100%', margin: 0 }}
            />
          </div>
          {v.remark ? (
            <span style={{ fontSize: 11, color: '#888', flex: '1 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={v.remark}>
              {v.remark}
            </span>
          ) : <span style={{ flex: '1 1 auto' }} />}
          {v._orig !== undefined && original.current[v._orig]?.date && (original.current[v._orig].date !== (v.date || '')) && (
            <span style={{ fontSize: 10, color: '#b26a00', flex: '0 0 auto' }} title="This date was changed and not saved yet">
              pehle: {fmt(original.current[v._orig].date)}
            </span>
          )}
          <button
            type="button"
            className="delete-row-btn"
            title="Remove this visit"
            onClick={() => removeVisit(idx)}
            style={{ flex: '0 0 auto', width: 'auto', padding: '4px 8px' }}
          >✕</button>
        </div>
      ))}
      <div className="dialog-actions">
        <button type="button" className="secondary" onClick={addVisit}>+ Add Visit</button>
        <button type="button" className="secondary" onClick={onClose}>Cancel</button>
        <button type="button" onClick={handleSave}>Save</button>
      </div>
    </dialog>
  );
}

// Popup for one school's Discussion 2023 / 2024 entries. Same idea as VisitDialog, but
// each numbered entry is a Remark only — no date.
function DiscussionDialog({ school, field, title, onClose, onSave }) {
  const dialogRef = useRef(null);
  const [draft, setDraft] = useState(() => getDiscussion(school, field).map(d => ({ ...d })));

  useEffect(() => {
    const el = dialogRef.current;
    if (el && !el.open) el.showModal();
  }, []);

  function updateEntry(idx, value) {
    setDraft(prev => prev.map((d, i) => (i === idx ? { ...d, remark: value } : d)));
  }
  function addEntry() {
    setDraft(prev => [...prev, { remark: '' }]);
  }
  function removeEntry(idx) {
    setDraft(prev => prev.filter((_, i) => i !== idx));
  }
  function handleSave() {
    onSave(draft.filter(d => (d.remark || '').trim()).map(d => ({ remark: d.remark.trim() })));
  }

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onCancel={onClose}
      style={{ width: 560, maxWidth: '92vw' }}
    >
      <h2>{title}{school.school_name_address ? ` — ${school.school_name_address}` : ''}</h2>
      {draft.length === 0 && (
        <p style={{ fontSize: 12, color: '#666', margin: '0 0 10px' }}>No remarks yet.</p>
      )}
      {draft.map((d, idx) => (
        <div key={idx} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 10 }}>
          <span style={{ fontSize: 12, fontWeight: 'bold', width: 16, flex: '0 0 auto', paddingTop: 8 }}>{idx + 1}.</span>
          <div style={{ flex: '1 1 auto', minWidth: 0 }}>
            <textarea
              rows={3}
              placeholder="Remark"
              value={d.remark || ''}
              onChange={(e) => updateEntry(idx, e.target.value)}
              style={{ width: '100%', margin: 0, boxSizing: 'border-box', resize: 'vertical', font: 'inherit', fontSize: 13, padding: '6px 8px', minHeight: 60 }}
            />
          </div>
          <button
            type="button"
            className="delete-row-btn"
            title="Remove this remark"
            onClick={() => removeEntry(idx)}
            style={{ flex: '0 0 auto', width: 'auto', padding: '4px 8px' }}
          >✕</button>
        </div>
      ))}
      <div className="dialog-actions">
        <button type="button" className="secondary" onClick={addEntry}>+ Add Remark</button>
        <button type="button" className="secondary" onClick={onClose}>Cancel</button>
        <button type="button" onClick={handleSave}>Save</button>
      </div>
    </dialog>
  );
}