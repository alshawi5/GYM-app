'use strict';

/* ---------- Storage ---------- */
const STORE_KEY = 'gymlog:v1';
const defaultState = () => ({
  days: {},
  templates: [],
  settings: { weeklyGoal: 4, unit: 'kg', restSeconds: 90, autoRest: true },
});

function normalize(data) {
  const d = defaultState();
  return {
    ...d,
    ...data,
    templates: Array.isArray(data.templates) ? data.templates : [],
    settings: { ...d.settings, ...data.settings },
  };
}

function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    return raw ? normalize(JSON.parse(raw)) : defaultState();
  } catch {
    return defaultState();
  }
}
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch { /* storage full / blocked */ }
}

let state = load();

/* ---------- Date helpers (local time, no UTC drift) ---------- */
const pad = (n) => String(n).padStart(2, '0');
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const today = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };
const mondayOf = (d) => addDays(d, -((d.getDay() + 6) % 7));
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function getDay(k) { return state.days[k]; }
function ensureDay(k) { return (state.days[k] ||= { status: null, note: '', exercises: [] }); }
function pruneDay(k) {
  const d = state.days[k];
  if (d && !d.status && !d.note && !d.bw && !(d.exercises && d.exercises.length)) delete state.days[k];
}

/* ---------- Stats ---------- */
function statusOf(d) { return state.days[keyOf(d)]?.status || null; }

// Rest days keep a streak alive; missed (or unmarked) days break it.
function currentStreak() {
  let d = today();
  if (!statusOf(d)) d = addDays(d, -1); // today not marked yet — don't break streak
  let count = 0;
  for (let i = 0; i < 3650; i++, d = addDays(d, -1)) {
    const s = statusOf(d);
    if (s === 'gym') count++;
    else if (s === 'rest') continue;
    else break;
  }
  return count;
}

function bestStreak() {
  const keys = Object.keys(state.days).filter((k) => state.days[k].status).sort();
  if (!keys.length) return 0;
  let best = 0, run = 0;
  const end = today();
  for (let d = parseKey(keys[0]); d <= end; d = addDays(d, 1)) {
    const s = statusOf(d);
    if (s === 'gym') best = Math.max(best, ++run);
    else if (s !== 'rest') run = 0;
  }
  return best;
}

function weekGymCount() {
  const start = mondayOf(today());
  let n = 0;
  for (let i = 0; i < 7; i++) if (statusOf(addDays(start, i)) === 'gym') n++;
  return n;
}

function monthCounts(year, month) {
  const c = { gym: 0, missed: 0, rest: 0 };
  const days = new Date(year, month + 1, 0).getDate();
  for (let i = 1; i <= days; i++) {
    const s = statusOf(new Date(year, month, i));
    if (s) c[s]++;
  }
  return c;
}

/* ---------- Calendar ---------- */
let viewYear = today().getFullYear();
let viewMonth = today().getMonth();

function renderCalendar() {
  $('monthLabel').textContent = `${MONTHS[viewMonth]} ${viewYear}`;
  const grid = $('calendarGrid');
  const first = new Date(viewYear, viewMonth, 1);
  const lead = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const tKey = keyOf(today());
  const tTime = today().getTime();
  const marks = { gym: '💪', missed: '✖', rest: '😴' };

  let html = '';
  for (let i = 0; i < lead; i++) html += '<div class="day empty"></div>';
  for (let i = 1; i <= daysInMonth; i++) {
    const date = new Date(viewYear, viewMonth, i);
    const k = keyOf(date);
    const d = getDay(k);
    const cls = ['day'];
    if (d?.status) cls.push(d.status);
    if (k === tKey) cls.push('today');
    if (date.getTime() > tTime) cls.push('future');
    if (d && (d.note || d.exercises?.length)) cls.push('has-log');
    html += `<button class="${cls.join(' ')}" data-key="${k}" aria-label="${MONTHS[viewMonth]} ${i}${d?.status ? ', ' + d.status : ''}">
      ${i}${d?.status ? `<span class="mark">${marks[d.status]}</span>` : ''}</button>`;
  }
  grid.innerHTML = html;

  const c = monthCounts(viewYear, viewMonth);
  $('mGym').textContent = c.gym;
  $('mMissed').textContent = c.missed;
  $('mRest').textContent = c.rest;
  $('mRate').textContent = c.gym + c.missed ? Math.round((c.gym / (c.gym + c.missed)) * 100) + '%' : '–';

  $('streakNow').textContent = currentStreak();
  $('streakBest').textContent = bestStreak();
  $('weekProgress').textContent = `${weekGymCount()}/${state.settings.weeklyGoal}`;
}

$('calendarGrid').addEventListener('click', (e) => {
  const btn = e.target.closest('.day[data-key]');
  if (btn) openSheet(btn.dataset.key);
});
$('prevMonth').onclick = () => { if (--viewMonth < 0) { viewMonth = 11; viewYear--; } renderCalendar(); };
$('nextMonth').onclick = () => { if (++viewMonth > 11) { viewMonth = 0; viewYear++; } renderCalendar(); };
$('todayBtn').onclick = () => {
  viewYear = today().getFullYear(); viewMonth = today().getMonth();
  switchView('calendar');
  openSheet(keyOf(today()));
};

// Swipe between months
(() => {
  let x0 = null;
  const g = $('calendarGrid');
  g.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  g.addEventListener('touchend', (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0;
    if (Math.abs(dx) > 60) (dx < 0 ? $('nextMonth') : $('prevMonth')).click();
    x0 = null;
  });
})();

/* ---------- Day sheet ---------- */
let sheetKey = null;

function openSheet(k) {
  sheetKey = k;
  const date = parseKey(k);
  $('sheetTitle').textContent = date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  $('dayNote').value = getDay(k)?.note || '';
  $('dayBw').value = getDay(k)?.bw || '';
  renderSheet();
  $('sheetBackdrop').hidden = false;
  $('daySheet').hidden = false;
  document.body.classList.add('sheet-open');
}

function closeSheet() {
  if (sheetKey) { pruneDay(sheetKey); save(); }
  sheetKey = null;
  $('sheetBackdrop').hidden = true;
  $('daySheet').hidden = true;
  document.body.classList.remove('sheet-open');
  renderAll();
}

function renderSheet() {
  const d = getDay(sheetKey);
  document.querySelectorAll('.status-btn').forEach((b) =>
    b.classList.toggle('selected', d?.status === b.dataset.status));
  $('workoutSection').hidden = d?.status === 'missed' || d?.status === 'rest';

  const unit = state.settings.unit;
  $('exerciseList').innerHTML = (d?.exercises || []).map((ex, i) => `
    <li>
      <div class="ex-head"><span>${esc(ex.name)}</span><button class="ex-del" data-ex="${i}" aria-label="Remove exercise">🗑</button></div>
      <div class="ex-sets">${ex.sets.map((s, j) => `
        <span class="ex-set">${s.w ? `${s.w} ${unit} × ` : ''}${s.r}<button data-ex="${i}" data-set="${j}" aria-label="Remove set">×</button></span>`).join('')}
      </div>
    </li>`).join('');

  $('exerciseNames').innerHTML = allExerciseNames().map((n) => `<option value="${esc(n)}">`).join('');

  const tpl = state.templates;
  $('templateSelect').innerHTML = tpl.length
    ? tpl.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('')
    : '<option value="">No templates yet</option>';
  $('templateSelect').disabled = $('loadTemplate').disabled = !tpl.length;
  $('saveTemplate').disabled = !(d?.exercises?.length);
}

document.querySelector('.status-picker').addEventListener('click', (e) => {
  const b = e.target.closest('.status-btn');
  if (!b) return;
  const d = ensureDay(sheetKey);
  d.status = d.status === b.dataset.status ? null : b.dataset.status; // tap again to unmark
  save();
  renderSheet();
  renderCalendar();
});

$('addSetForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('exName').value.trim();
  const w = parseFloat($('exWeight').value) || 0;
  const r = parseInt($('exReps').value, 10);
  const sets = Math.min(Math.max(parseInt($('exSets').value, 10) || 1, 1), 20);
  if (!name || !r) return;

  const d = ensureDay(sheetKey);
  if (!d.status) d.status = 'gym';
  // Reuse existing casing if this exercise was logged before
  const canonical = allExerciseNames().find((n) => n.toLowerCase() === name.toLowerCase()) || name;
  let ex = d.exercises.find((x) => x.name.toLowerCase() === canonical.toLowerCase());
  if (!ex) d.exercises.push((ex = { name: canonical, sets: [] }));
  for (let i = 0; i < sets; i++) ex.sets.push({ w, r });
  save();

  $('exReps').value = '';
  $('exSets').value = 1;
  renderSheet();
  renderCalendar();
  if (state.settings.autoRest) startRest(state.settings.restSeconds);
});

/* ---------- Templates ---------- */
$('saveTemplate').onclick = () => {
  const d = getDay(sheetKey);
  if (!d?.exercises?.length) return;
  const suggested = d.exercises.map((e) => e.name).slice(0, 2).join(' + ');
  const name = prompt('Template name (e.g. Push Day):', suggested);
  if (!name || !name.trim()) return;
  const existing = state.templates.find((t) => t.name.toLowerCase() === name.trim().toLowerCase());
  if (existing && !confirm(`Replace the existing "${existing.name}" template?`)) return;
  const exercises = d.exercises.map((e) => ({ name: e.name, sets: e.sets.map((s) => ({ w: s.w, r: s.r })) }));
  if (existing) existing.exercises = exercises;
  else state.templates.push({ id: Date.now().toString(36), name: name.trim(), exercises });
  save();
  renderSheet();
  renderTemplateList();
};

$('loadTemplate').onclick = () => {
  const t = state.templates.find((x) => x.id === $('templateSelect').value);
  if (!t) return;
  const d = ensureDay(sheetKey);
  d.status = 'gym';
  for (const tex of t.exercises) {
    let ex = d.exercises.find((x) => x.name.toLowerCase() === tex.name.toLowerCase());
    if (!ex) d.exercises.push((ex = { name: tex.name, sets: [] }));
    ex.sets.push(...tex.sets.map((s) => ({ w: s.w, r: s.r })));
  }
  save();
  renderSheet();
  renderCalendar();
};

function renderTemplateList() {
  const el = $('templateList');
  if (!state.templates.length) {
    el.innerHTML = '<li class="muted">No templates saved yet.</li>';
    return;
  }
  el.innerHTML = state.templates.map((t) => `
    <li><div>${esc(t.name)}<small>${t.exercises.map((e) => esc(e.name)).join(', ')}</small></div>
    <button data-del="${t.id}">Delete</button></li>`).join('');
}
$('templateList').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-del]');
  if (!b) return;
  const t = state.templates.find((x) => x.id === b.dataset.del);
  if (!t || !confirm(`Delete the "${t.name}" template?`)) return;
  state.templates = state.templates.filter((x) => x !== t);
  save();
  renderTemplateList();
});

/* ---------- Rest timer ---------- */
let restEnd = 0, restTick = null, restHide = null, audioCtx = null;
const fmtTime = (s) => `${Math.floor(s / 60)}:${pad(s % 60)}`;

function startRest(seconds) {
  // Unlock audio during the user's tap so the end beep can play later (iOS requirement)
  try {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    audioCtx.resume();
  } catch { /* no audio */ }
  clearTimeout(restHide);
  restEnd = Date.now() + seconds * 1000;
  $('restTimer').classList.remove('done');
  $('restTimer').hidden = false;
  clearInterval(restTick);
  restTick = setInterval(updateRest, 250);
  updateRest();
}

function updateRest() {
  const left = Math.max(0, Math.ceil((restEnd - Date.now()) / 1000));
  $('rtTime').textContent = fmtTime(left);
  if (left > 0) return;
  clearInterval(restTick);
  restTick = null;
  $('rtTime').textContent = 'Go!';
  $('restTimer').classList.add('done');
  navigator.vibrate?.([200, 100, 200, 100, 400]);
  beep();
  restHide = setTimeout(stopRest, 5000);
}

function stopRest() {
  clearInterval(restTick);
  clearTimeout(restHide);
  restTick = null;
  $('restTimer').hidden = true;
}

function beep() {
  if (!audioCtx) return;
  try {
    [0, 0.25, 0.5].forEach((t, i) => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.frequency.value = i === 2 ? 1320 : 880;
      g.gain.setValueAtTime(0.25, audioCtx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + t + 0.2);
      o.connect(g).connect(audioCtx.destination);
      o.start(audioCtx.currentTime + t);
      o.stop(audioCtx.currentTime + t + 0.2);
    });
  } catch { /* ignore */ }
}

document.querySelector('.rest-row').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-rest]');
  if (b) startRest(+b.dataset.rest);
});
$('rtPlus').onclick = () => { if (restTick) restEnd += 15000; else startRest(15); updateRest(); };
$('rtMinus').onclick = () => { if (restTick) { restEnd = Math.max(Date.now(), restEnd - 15000); updateRest(); } };
$('rtStop').onclick = stopRest;

$('exerciseList').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-ex]');
  if (!b) return;
  const d = getDay(sheetKey);
  const i = +b.dataset.ex;
  if (b.dataset.set !== undefined) {
    d.exercises[i].sets.splice(+b.dataset.set, 1);
    if (!d.exercises[i].sets.length) d.exercises.splice(i, 1);
  } else {
    d.exercises.splice(i, 1);
  }
  save();
  renderSheet();
});

$('dayNote').addEventListener('input', (e) => {
  ensureDay(sheetKey).note = e.target.value;
  save();
});

$('dayBw').addEventListener('input', (e) => {
  const v = parseFloat(e.target.value);
  ensureDay(sheetKey).bw = v > 0 ? v : null;
  save();
});

$('clearDay').onclick = () => {
  const d = getDay(sheetKey);
  const hasWorkout = d?.exercises?.length || d?.note || d?.bw;
  if (hasWorkout && !confirm('Clear this day, including its workout and notes?')) return;
  delete state.days[sheetKey];
  save();
  $('dayNote').value = '';
  closeSheet();
};
$('closeSheet').onclick = closeSheet;
$('sheetBackdrop').onclick = closeSheet;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheetKey) closeSheet(); });

/* ---------- Progress ---------- */
function allExerciseNames() {
  const set = new Map();
  for (const d of Object.values(state.days))
    for (const ex of d.exercises || []) set.set(ex.name.toLowerCase(), ex.name);
  return [...set.values()].sort((a, b) => a.localeCompare(b));
}

function renderHeatmap() {
  const end = today();
  const start = mondayOf(addDays(end, -364));
  let html = '';
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const s = statusOf(d);
    html += `<i class="${s || ''}" title="${keyOf(d)}${s ? ' · ' + s : ''}"></i>`;
  }
  const el = $('heatmap');
  el.innerHTML = html;
  el.scrollLeft = el.scrollWidth;
}

function renderMonthBars() {
  const t = today();
  const months = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(t.getFullYear(), t.getMonth() - i, 1);
    months.push({ label: MONTHS[d.getMonth()].slice(0, 3), n: monthCounts(d.getFullYear(), d.getMonth()).gym });
  }
  const max = Math.max(1, ...months.map((m) => m.n));
  $('monthBars').innerHTML = months.map((m) => `
    <div class="bar">
      <span class="bar-val">${m.n || ''}</span>
      <div class="bar-fill" style="height:${(m.n / max) * 100}%"></div>
      <span class="bar-label">${m.label}</span>
    </div>`).join('');
}

function exerciseHistory(name) {
  const lower = name.toLowerCase();
  return Object.keys(state.days).sort().flatMap((k) => {
    const ex = (state.days[k].exercises || []).find((x) => x.name.toLowerCase() === lower);
    if (!ex || !ex.sets.length) return [];
    const top = ex.sets.reduce((a, b) => (b.w > a.w || (b.w === a.w && b.r > a.r) ? b : a));
    const volume = ex.sets.reduce((s, x) => s + x.w * x.r, 0);
    return [{ key: k, top, sets: ex.sets.length, volume }];
  });
}

function renderExerciseProgress() {
  const sel = $('exerciseSelect');
  const names = allExerciseNames();
  const prev = sel.value;
  if (!names.length) {
    sel.innerHTML = '<option>No exercises logged yet</option>';
    sel.disabled = true;
    $('exerciseChart').innerHTML = '<p class="muted">Log a workout from the calendar to see your progress here.</p>';
    $('exerciseHistory').innerHTML = '';
    return;
  }
  sel.disabled = false;
  sel.innerHTML = names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
  sel.value = names.includes(prev) ? prev : names[0];

  const hist = exerciseHistory(sel.value);
  const unit = state.settings.unit;
  const useReps = hist.every((h) => !h.top.w); // bodyweight exercise: chart reps instead
  const val = (h) => (useReps ? h.top.r : h.top.w);
  $('exerciseChart').innerHTML = lineChart(hist.map((h) => ({ x: h.key, y: val(h) })), useReps ? 'reps' : unit, 'Top set over time');

  const best = Math.max(...hist.map(val));
  $('exerciseHistory').innerHTML = hist.slice().reverse().slice(0, 15).map((h) => `
    <li><span>${parseKey(h.key).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}${val(h) === best ? ' 🏆' : ''}</span>
    <span>${h.top.w ? `${h.top.w} ${unit} × ` : ''}${h.top.r} · ${h.sets} set${h.sets > 1 ? 's' : ''}</span></li>`).join('');
}
$('exerciseSelect').onchange = renderExerciseProgress;

function lineChart(points, label, title, emptyMsg = 'Log this exercise on another day to see a trend line.') {
  if (points.length < 2) {
    return `<p class="muted">${emptyMsg}</p>`;
  }
  const W = 320, H = 160, L = 34, R = 10, T = 10, B = 22;
  const ys = points.map((p) => p.y);
  let min = Math.min(...ys), max = Math.max(...ys);
  if (min === max) { min -= 1; max += 1; }
  const x = (i) => L + (i / (points.length - 1)) * (W - L - R);
  const y = (v) => T + (1 - (v - min) / (max - min)) * (H - T - B);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.y).toFixed(1)}`).join('');
  const ticks = [min, (min + max) / 2, max];
  const fmt = (v) => (Math.round(v * 10) / 10).toString();
  const dl = (k) => { const d = parseKey(k); return `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`; };
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${title} in ${label}">
    ${ticks.map((t) => `<line class="gridline" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/>
      <text class="axis" x="${L - 6}" y="${y(t) + 3}" text-anchor="end">${fmt(t)}</text>`).join('')}
    <path class="line" d="${path}"/>
    ${points.map((p, i) => `<circle class="pt" cx="${x(i)}" cy="${y(p.y)}" r="3"><title>${p.x}: ${p.y} ${label}</title></circle>`).join('')}
    <text class="axis" x="${L}" y="${H - 6}">${dl(points[0].x)}</text>
    <text class="axis" x="${W - R}" y="${H - 6}" text-anchor="end">${dl(points[points.length - 1].x)}</text>
  </svg>`;
}

function renderBodyWeight() {
  const unit = state.settings.unit;
  const pts = Object.keys(state.days).sort()
    .filter((k) => state.days[k].bw > 0)
    .map((k) => ({ x: k, y: state.days[k].bw }));
  const fmt = (v) => `${Math.round(v * 10) / 10} ${unit}`;
  if (!pts.length) {
    $('bwLatest').textContent = $('bwChange').textContent = $('bwLow').textContent = '–';
  } else {
    const latest = pts[pts.length - 1];
    const cutoff = keyOf(addDays(parseKey(latest.x), -30));
    const base = pts.find((p) => p.x >= cutoff);
    const diff = latest.y - base.y;
    $('bwLatest').textContent = fmt(latest.y);
    $('bwChange').textContent = base === latest ? '–' : `${diff > 0 ? '+' : ''}${fmt(diff)}`;
    $('bwLow').textContent = fmt(Math.min(...pts.map((p) => p.y)));
  }
  $('bwChart').innerHTML = lineChart(pts.slice(-90), unit, 'Body weight over time',
    pts.length ? 'Log your weight on another day to see a trend line.' : 'Add your body weight on any day in the calendar to track it here.');
}

function renderProgress() {
  renderHeatmap();
  renderMonthBars();
  renderBodyWeight();
  renderExerciseProgress();
}

/* ---------- Settings ---------- */
function syncSettingsInputs() {
  $('goalInput').value = state.settings.weeklyGoal;
  $('unitInput').value = state.settings.unit;
  $('restInput').value = state.settings.restSeconds;
  $('autoRestInput').checked = state.settings.autoRest;
  document.querySelectorAll('.unit-label').forEach((el) => { el.textContent = state.settings.unit; });
  renderTemplateList();
}
syncSettingsInputs();

$('restInput').onchange = (e) => {
  state.settings.restSeconds = Math.min(Math.max(parseInt(e.target.value, 10) || 90, 10), 600);
  e.target.value = state.settings.restSeconds;
  save();
};
$('autoRestInput').onchange = (e) => { state.settings.autoRest = e.target.checked; save(); };

$('goalInput').onchange = (e) => {
  state.settings.weeklyGoal = Math.min(Math.max(parseInt(e.target.value, 10) || 1, 1), 7);
  e.target.value = state.settings.weeklyGoal;
  save(); renderCalendar();
};
$('unitInput').onchange = (e) => { state.settings.unit = e.target.value; save(); syncSettingsInputs(); };

$('exportBtn').onclick = () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `gym-log-${keyOf(today())}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

$('importInput').onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!data || typeof data.days !== 'object') throw new Error('bad file');
    if (!confirm('Replace your current data with this backup?')) return;
    state = normalize(data);
    save();
    syncSettingsInputs();
    renderAll();
    alert('Backup imported.');
  } catch {
    alert('That file is not a valid Gym Log backup.');
  } finally {
    e.target.value = '';
  }
};

$('resetBtn').onclick = () => {
  if (!confirm('Delete ALL your gym data? This cannot be undone.')) return;
  state = defaultState();
  save();
  syncSettingsInputs();
  renderAll();
};

/* ---------- Navigation ---------- */
let currentView = 'calendar';
function switchView(v) {
  currentView = v;
  document.querySelectorAll('.view').forEach((s) => s.classList.toggle('active', s.id === `view-${v}`));
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.view === v));
  if (v === 'progress') renderProgress();
  window.scrollTo(0, 0);
}
document.querySelector('.tabbar').addEventListener('click', (e) => {
  const t = e.target.closest('.tab');
  if (t) switchView(t.dataset.view);
});

function renderAll() {
  renderCalendar();
  if (currentView === 'progress') renderProgress();
}

// Refresh when returning to the app (e.g. the date changed overnight)
document.addEventListener('visibilitychange', () => { if (!document.hidden && !sheetKey) renderAll(); });

renderAll();

/* ---------- PWA ---------- */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
