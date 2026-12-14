/* ==========================================================================
   Tagesplan – Tageskalender mit Live-Zeitlinie und To-do-Seitenleiste
   Reines JavaScript, kein Build-Schritt. Alle Daten liegen in localStorage.
   ========================================================================== */
(() => {
  'use strict';

  // ---------------------------------------------------------------- Konstanten
  const PPM = 1.2;                 // Pixel pro Minute  → 72 px pro Stunde
  const DAY = 24 * 60;             // Minuten pro Tag
  const SNAP = 15;                 // Raster beim Ziehen/Klicken (Minuten)
  const MIN_DURATION = 15;
  const DEFAULT_DURATION = 60;
  const TICK_MS = 10_000;          // Zeitlinie alle 10 s aktualisieren
  const STORE_KEY = 'tagesplan:v1';
  const COLORS = [
    { hex: '#6366f1', name: 'Indigo' },
    { hex: '#0ea5e9', name: 'Himmelblau' },
    { hex: '#10b981', name: 'Grün' },
    { hex: '#f59e0b', name: 'Orange' },
    { hex: '#ef4444', name: 'Rot' },
    { hex: '#ec4899', name: 'Pink' },
    { hex: '#8b5cf6', name: 'Violett' },
    { hex: '#64748b', name: 'Grau' },
  ];

  // ---------------------------------------------------------------- Helfer
  const $ = (sel, root = document) => root.querySelector(sel);
  const pad = (n) => String(n).padStart(2, '0');
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const snap = (m) => Math.round(m / SNAP) * SNAP;
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (k, n) => { const d = parseKey(k); d.setDate(d.getDate() + n); return dateKey(d); };
  const todayKey = () => dateKey(new Date());
  const isDateKey = (k) => typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k);

  const fmtMin = (m) => { m = Math.round(m); return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`; };
  const toMin = (s) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + m; };
  const nowMin = () => { const n = new Date(); return n.getHours() * 60 + n.getMinutes() + n.getSeconds() / 60; };
  const fmtDur = (min) => {
    const h = Math.floor(min / 60), m = min % 60;
    if (!h) return `${m} Min`;
    return m ? `${h} Std ${m} Min` : `${h} Std`;
  };

  // ---------------------------------------------------------------- Speicher
  const defaults = () => ({ activities: [], todos: [], settings: { hideDone: false, theme: 'auto' } });

  function sanitize(raw) {
    const base = defaults();
    if (!raw || typeof raw !== 'object') return base;
    const activities = (Array.isArray(raw.activities) ? raw.activities : [])
      .filter((a) => a && isDateKey(a.date) && Number.isFinite(a.start) && Number.isFinite(a.end) && a.end > a.start)
      .map((a) => ({
        id: String(a.id || uid()),
        date: a.date,
        title: String(a.title || 'Ohne Titel'),
        start: clamp(Math.round(a.start), 0, DAY - 1),
        end: clamp(Math.round(a.end), 1, DAY),
        color: typeof a.color === 'string' ? a.color : COLORS[0].hex,
        note: String(a.note || ''),
      }));
    const todos = (Array.isArray(raw.todos) ? raw.todos : [])
      .filter((t) => t && typeof t.text === 'string')
      .map((t) => ({ id: String(t.id || uid()), text: t.text, done: !!t.done }));
    return { activities, todos, settings: { ...base.settings, ...(raw.settings || {}) } };
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      return raw ? sanitize(JSON.parse(raw)) : defaults();
    } catch {
      return defaults();
    }
  }

  let saveWarned = false;
  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(data));
    } catch {
      if (!saveWarned) {
        saveWarned = true;
        toast('Speichern nicht möglich – localStorage ist blockiert oder voll.');
      }
    }
  }

  const data = load();
  const state = { view: todayKey(), lastToday: todayKey() };

  // ---------------------------------------------------------------- DOM
  const scroller = $('#scroller');
  const grid = $('#grid');
  const gutter = $('#gutter');
  const track = $('#track');
  const pastShade = $('#pastShade');
  const slotHover = $('#slotHover');
  const dropPreview = $('#dropPreview');
  const nowLine = $('#nowLine');
  const nowLabel = $('#nowLabel');
  const nowInfo = $('#nowInfo');
  const sidebar = $('#sidebar');
  const todoList = $('#todoList');
  const todoInput = $('#todoInput');
  const editor = $('#editor');
  const form = $('#editorForm');
  const F = form.elements;

  const mobileQuery = window.matchMedia('(max-width: 820px)');
  const isMobile = () => mobileQuery.matches;

  // ---------------------------------------------------------------- Theme
  const THEME_ORDER = ['auto', 'light', 'dark'];
  const THEME_ICON = {
    auto: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/></svg>',
    light: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    dark: '<svg viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
  };
  const THEME_NAME = { auto: 'System', light: 'Hell', dark: 'Dunkel' };

  function applyTheme() {
    const t = THEME_ORDER.includes(data.settings.theme) ? data.settings.theme : 'auto';
    if (t === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', t);
    const btn = $('#themeBtn');
    btn.innerHTML = THEME_ICON[t];
    btn.title = `Design: ${THEME_NAME[t]} (klicken zum Wechseln)`;
  }

  // ---------------------------------------------------------------- Raster
  function buildGrid() {
    document.documentElement.style.setProperty('--hour', `${60 * PPM}px`);
    grid.style.height = `${DAY * PPM}px`;
    const frag = document.createDocumentFragment();
    for (let h = 0; h <= 24; h++) {
      const el = document.createElement('div');
      el.className = 'hour-label';
      el.dataset.hour = h;
      el.style.top = `${h * 60 * PPM}px`;
      el.textContent = `${pad(h)}:00`;
      frag.appendChild(el);
    }
    gutter.appendChild(frag);
  }

  const minuteAt = (clientY) => (clientY - track.getBoundingClientRect().top) / PPM;

  // ---------------------------------------------------------------- Kopfzeile
  function renderHeader() {
    const d = parseKey(state.view);
    $('#dateLabel').textContent = d.toLocaleDateString('de-DE', isMobile()
      ? { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }
      : { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const diff = Math.round((d - parseKey(todayKey())) / 864e5);
    const sub = $('#dateSub');
    sub.textContent =
      diff === 0 ? 'Heute' :
      diff === 1 ? 'Morgen' :
      diff === -1 ? 'Gestern' :
      diff > 0 ? `in ${diff} Tagen` : `vor ${-diff} Tagen`;
    sub.classList.toggle('is-today', diff === 0);
    $('#datePicker').value = state.view;
    document.title = diff === 0 ? 'Tagesplan – Heute' : `Tagesplan – ${d.toLocaleDateString('de-DE')}`;
  }

  // ---------------------------------------------------------------- Aktivitäten
  const byId = (id) => data.activities.find((a) => a.id === id);

  /** Überlappende Aktivitäten in Spalten verteilen (wie in Google/Apple-Kalender). */
  function layoutColumns(items) {
    let cluster = [];
    let clusterEnd = -1;
    const flush = () => {
      const colEnds = [];
      for (const it of cluster) {
        let col = colEnds.findIndex((end) => end <= it.start);
        if (col === -1) { col = colEnds.length; colEnds.push(0); }
        colEnds[col] = it.end;
        it.col = col;
      }
      for (const it of cluster) it.cols = colEnds.length;
      // Blöcke nach rechts ausdehnen, wenn die Nachbarspalten frei sind
      for (const it of cluster) {
        let span = 1;
        for (let c = it.col + 1; c < it.cols; c++) {
          const blocked = cluster.some((o) => o.col === c && o.start < it.end && o.end > it.start);
          if (blocked) break;
          span++;
        }
        it.span = span;
      }
      cluster = [];
      clusterEnd = -1;
    };
    for (const it of items) {
      if (cluster.length && it.start >= clusterEnd) flush();
      cluster.push(it);
      clusterEnd = Math.max(clusterEnd, it.end);
    }
    if (cluster.length) flush();
  }

  function positionBlock(el, a) {
    el.style.top = `${a.start * PPM + 1}px`;
    el.style.height = `${Math.max((a.end - a.start) * PPM - 2, 14)}px`;
    el.classList.toggle('compact', a.end - a.start < 45);
    $('.block-time', el).textContent = `${fmtMin(a.start)} – ${fmtMin(a.end)}`;
  }

  function createBlock(it) {
    const el = document.createElement('div');
    el.className = 'block';
    el.dataset.id = it.id;
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', `${it.title}, ${fmtMin(it.start)} bis ${fmtMin(it.end)}. Enter zum Bearbeiten.`);
    el.style.setProperty('--c', it.color || COLORS[0].hex);
    const w = 100 / it.cols;
    el.style.left = `calc(${it.col * w}% + 3px)`;
    el.style.width = `calc(${w * it.span}% - 6px)`;
    el.innerHTML =
      '<div class="block-inner"><div class="block-title"></div><div class="block-time"></div><div class="block-note"></div></div>' +
      '<span class="now-badge">Jetzt</span><div class="resize" title="Ziehen, um die Dauer zu ändern"></div>';
    $('.block-title', el).textContent = it.title;
    $('.block-note', el).textContent = it.note || '';
    if (it.note) el.title = it.note;
    positionBlock(el, it);
    return el;
  }

  function renderBlocks() {
    track.querySelectorAll('.block').forEach((el) => el.remove());
    const items = data.activities
      .filter((a) => a.date === state.view)
      .map((a) => ({ ...a }))
      .sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));
    layoutColumns(items);
    const frag = document.createDocumentFragment();
    for (const it of items) frag.appendChild(createBlock(it));
    track.appendChild(frag);
    updateNow();
  }

  function render() {
    renderHeader();
    renderBlocks();
  }

  // ---------------------------------------------------------------- Live-Zeitlinie
  function updateNow() {
    const today = todayKey();
    if (today !== state.lastToday) {
      // Mitternacht überschritten: wer "heute" angesehen hat, springt mit
      if (state.view === state.lastToday) state.view = today;
      state.lastToday = today;
      renderHeader();
      renderBlocks();
      return;
    }
    const isToday = state.view === today;
    const m = nowMin();

    nowLine.hidden = !isToday;
    if (isToday) {
      nowLine.style.top = `${m * PPM}px`;
      nowLabel.textContent = fmtMin(Math.floor(m));
    }
    pastShade.style.height = isToday ? `${m * PPM}px` : state.view < today ? '100%' : '0';

    gutter.querySelectorAll('.hour-label').forEach((el) => {
      const h = Number(el.dataset.hour);
      el.classList.toggle('current', isToday && h === Math.floor(m / 60));
      el.classList.toggle('covered', isToday && Math.abs(h * 60 - m) < 14); // vom Uhrzeit-Label verdeckt
    });

    track.querySelectorAll('.block').forEach((el) => {
      const a = byId(el.dataset.id);
      if (!a) return;
      const past = state.view < today || (isToday && a.end <= m);
      const current = isToday && a.start <= m && m < a.end;
      el.classList.toggle('past', past);
      el.classList.toggle('is-now', current);
    });

    renderNowInfo(today, m);
  }

  function renderNowInfo(today, m) {
    const todays = data.activities.filter((a) => a.date === today).sort((a, b) => a.start - b.start);
    const current = todays.filter((a) => a.start <= m && m < a.end);
    const next = todays.find((a) => a.start > m);
    nowInfo.innerHTML = '';
    const pill = (html) => {
      const span = document.createElement('span');
      span.className = 'pill';
      span.innerHTML = html;
      nowInfo.appendChild(span);
      return span;
    };
    const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    if (current.length) {
      const a = current[0];
      const left = Math.ceil(a.end - m);
      const more = current.length > 1 ? ` (+${current.length - 1})` : '';
      pill(`<span class="pulse"></span>Jetzt: <strong>${esc(a.title)}</strong>${more} · noch ${fmtDur(left)}`);
    } else if (next) {
      pill(`Als Nächstes: <strong>${esc(next.title)}</strong> um ${fmtMin(next.start)} · in ${fmtDur(Math.ceil(next.start - m))}`);
    }
  }

  function scrollToMinute(min, smooth = false) {
    const y = min * PPM + grid.offsetTop - scroller.clientHeight / 3;
    scroller.scrollTo({ top: Math.max(0, y), behavior: smooth ? 'smooth' : 'auto' });
  }

  function scrollToSensibleSpot(smooth = false) {
    if (state.view === todayKey()) return scrollToMinute(nowMin(), smooth);
    const first = data.activities.filter((a) => a.date === state.view).sort((a, b) => a.start - b.start)[0];
    scrollToMinute(first ? Math.max(0, first.start - 30) + scroller.clientHeight / 3 / PPM : 7 * 60 + scroller.clientHeight / 3 / PPM, smooth);
  }

  // ---------------------------------------------------------------- Navigation
  function goTo(key, { scroll = true } = {}) {
    state.view = key;
    render();
    if (scroll) scrollToSensibleSpot();
  }

  $('#prevBtn').addEventListener('click', () => goTo(addDays(state.view, -1)));
  $('#nextBtn').addEventListener('click', () => goTo(addDays(state.view, 1)));
  $('#todayBtn').addEventListener('click', () => {
    const wasToday = state.view === todayKey();
    state.view = todayKey();
    render();
    scrollToMinute(nowMin(), wasToday);
  });
  $('#dateBtn').addEventListener('click', () => {
    const picker = $('#datePicker');
    try { picker.showPicker(); } catch { picker.focus(); picker.click(); }
  });
  $('#datePicker').addEventListener('change', (e) => { if (isDateKey(e.target.value)) goTo(e.target.value); });
  $('#addBtn').addEventListener('click', () => {
    const base = state.view === todayKey() ? Math.ceil(nowMin() / SNAP) * SNAP : 9 * 60;
    const start = clamp(base, 0, DAY - MIN_DURATION);
    openEditor(null, { start, end: Math.min(start + DEFAULT_DURATION, DAY) });
  });
  $('#themeBtn').addEventListener('click', () => {
    const i = THEME_ORDER.indexOf(data.settings.theme);
    data.settings.theme = THEME_ORDER[(i + 1) % THEME_ORDER.length];
    applyTheme();
    save();
    toast(`Design: ${THEME_NAME[data.settings.theme]}`);
  });

  // ---------------------------------------------------------------- Klick in freie Zeit
  let suppressClickUntil = 0;

  track.addEventListener('click', (e) => {
    if (e.target !== track || Date.now() < suppressClickUntil) return;
    const start = clamp(Math.floor(minuteAt(e.clientY) / SNAP) * SNAP, 0, DAY - MIN_DURATION);
    openEditor(null, { start, end: Math.min(start + DEFAULT_DURATION, DAY) });
  });

  track.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || drag || todoDrag || e.target !== track) {
      slotHover.hidden = true;
      return;
    }
    const start = clamp(Math.floor(minuteAt(e.clientY) / SNAP) * SNAP, 0, DAY - MIN_DURATION);
    slotHover.hidden = false;
    slotHover.style.top = `${start * PPM + 1}px`;
    slotHover.style.height = `${SNAP * 2 * PPM - 2}px`;
    slotHover.textContent = `+ ${fmtMin(start)}`;
  });
  track.addEventListener('pointerleave', () => { slotHover.hidden = true; });

  // ---------------------------------------------------------------- Blöcke ziehen / Dauer ändern
  let drag = null;
  let lastPointer = { x: 0, y: 0 };
  let autoScrollRaf = 0;

  track.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.block');
    if (!el || e.button > 0) return;
    const a = byId(el.dataset.id);
    if (!a) return;
    const mode = e.target.closest('.resize') ? 'resize' : 'move';
    const touch = e.pointerType !== 'mouse';
    drag = {
      el, a, mode, touch,
      pointerId: e.pointerId,
      startY: e.clientY,
      startMin: minuteAt(e.clientY),
      orig: { start: a.start, end: a.end },
      active: false,
      timer: 0,
    };
    lastPointer = { x: e.clientX, y: e.clientY };
    if (!touch) e.preventDefault();
    // Auf Touch-Geräten: Verschieben erst nach langem Drücken, damit normales Scrollen funktioniert
    if (touch && mode === 'move') {
      drag.timer = setTimeout(() => {
        if (drag && !drag.active) {
          activateDrag();
          navigator.vibrate?.(12);
        }
      }, 320);
    }
  });

  function activateDrag() {
    drag.active = true;
    slotHover.hidden = true;
    drag.el.classList.add(drag.mode === 'move' ? 'dragging' : 'resizing');
    if (drag.mode === 'move') drag.el.style.zIndex = 20;
    document.body.classList.add('is-dragging');
    startAutoScroll();
  }

  function applyDrag() {
    const { a, orig, mode, el } = drag;
    const delta = minuteAt(lastPointer.y) - drag.startMin;
    const dur = orig.end - orig.start;
    if (mode === 'move') {
      const s = clamp(snap(orig.start + delta), 0, DAY - dur);
      a.start = s;
      a.end = s + dur;
    } else {
      a.end = clamp(snap(orig.end + delta), orig.start + MIN_DURATION, DAY);
    }
    positionBlock(el, a);
  }

  window.addEventListener('pointermove', (e) => {
    if (drag && e.pointerId === drag.pointerId) {
      lastPointer = { x: e.clientX, y: e.clientY };
      const dy = e.clientY - drag.startY;
      if (!drag.active) {
        if (drag.touch && drag.mode === 'move') {
          if (Math.abs(dy) > 8) cancelBlockDrag(); // Nutzer scrollt
          return;
        }
        if (Math.abs(dy) < 4) return;
        activateDrag();
      }
      applyDrag();
    } else if (todoDrag && e.pointerId === todoDrag.pointerId) {
      onTodoDragMove(e);
    }
  });

  window.addEventListener('pointerup', (e) => {
    if (drag && e.pointerId === drag.pointerId) finishBlockDrag(false);
    else if (todoDrag && e.pointerId === todoDrag.pointerId) finishTodoDrag(false);
  });
  window.addEventListener('pointercancel', (e) => {
    if (drag && e.pointerId === drag.pointerId) finishBlockDrag(true);
    else if (todoDrag && e.pointerId === todoDrag.pointerId) finishTodoDrag(true);
  });

  function cancelBlockDrag() {
    clearTimeout(drag.timer);
    drag = null;
  }

  function finishBlockDrag(cancelled) {
    const d = drag;
    clearTimeout(d.timer);
    drag = null;
    stopAutoScroll();
    document.body.classList.remove('is-dragging');
    if (!d.active) {
      // Einfacher Klick/Tap → bearbeiten
      if (!cancelled) openEditor(d.a);
      return;
    }
    suppressClickUntil = Date.now() + 300;
    if (cancelled) {
      d.a.start = d.orig.start;
      d.a.end = d.orig.end;
    } else if (d.a.start !== d.orig.start || d.a.end !== d.orig.end) {
      save();
    }
    renderBlocks();
  }

  // Seiten-Scrollen während eines Drags (Touch) verhindern
  document.addEventListener('touchmove', (e) => {
    if ((drag && drag.active) || (todoDrag && todoDrag.active)) e.preventDefault();
  }, { passive: false });
  track.addEventListener('contextmenu', (e) => { if (e.target.closest('.block')) e.preventDefault(); });

  // Automatisch scrollen, wenn man beim Ziehen an den Rand kommt
  function startAutoScroll() {
    cancelAnimationFrame(autoScrollRaf);
    const step = () => {
      const r = scroller.getBoundingClientRect();
      const y = lastPointer.y;
      const overCalendar = lastPointer.x >= r.left && lastPointer.x <= r.right;
      const edge = 56;
      let v = 0;
      if (overCalendar && y < r.top + edge) v = -Math.ceil((r.top + edge - y) / 4);
      else if (overCalendar && y > r.bottom - edge) v = Math.ceil((y - (r.bottom - edge)) / 4);
      if (v) {
        const before = scroller.scrollTop;
        scroller.scrollTop += clamp(v, -18, 18);
        if (scroller.scrollTop !== before) {
          if (drag && drag.active) applyDrag();
          else if (todoDrag && todoDrag.active) updateTodoDropTarget();
        }
      }
      autoScrollRaf = requestAnimationFrame(step);
    };
    autoScrollRaf = requestAnimationFrame(step);
  }
  function stopAutoScroll() { cancelAnimationFrame(autoScrollRaf); }

  // Tastatur auf Blöcken
  track.addEventListener('keydown', (e) => {
    const el = e.target.closest('.block');
    if (!el) return;
    const a = byId(el.dataset.id);
    if (!a) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openEditor(a); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteActivity(a); }
  });

  // ---------------------------------------------------------------- Editor-Dialog
  let editing = null;

  function buildSwatches() {
    const host = $('#swatches');
    host.innerHTML = COLORS.map((c, i) =>
      `<label class="swatch" title="${c.name}"><input type="radio" name="color" value="${c.hex}" aria-label="${c.name}"${i === 0 ? ' checked' : ''}><span style="--sw:${c.hex}"></span></label>`
    ).join('');
  }

  function openEditor(activity, preset = {}) {
    editing = activity;
    const a = activity || {
      title: preset.title || '',
      date: state.view,
      start: preset.start ?? 9 * 60,
      end: preset.end ?? 10 * 60,
      color: lastColor(),
      note: '',
    };
    $('#editorTitle').textContent = activity ? 'Aktivität bearbeiten' : 'Neue Aktivität';
    F.title.value = a.title;
    F.date.value = a.date;
    F.start.value = fmtMin(a.start);
    F.end.value = fmtMin(a.end === DAY ? 0 : a.end);
    F.note.value = a.note || '';
    const radio = form.querySelector(`input[name="color"][value="${a.color}"]`) || form.querySelector('input[name="color"]');
    radio.checked = true;
    $('#deleteBtn').hidden = !activity;
    $('#editorError').textContent = '';
    updateDurationHint();
    editor.showModal();
    requestAnimationFrame(() => {
      F.title.focus();
      if (activity) F.title.select();
    });
  }

  function lastColor() {
    const last = data.activities[data.activities.length - 1];
    return last ? last.color : COLORS[0].hex;
  }

  function readTimes() {
    if (!F.start.value || !F.end.value) return null;
    const start = toMin(F.start.value);
    let end = toMin(F.end.value);
    if (end === 0 && start > 0) end = DAY; // 00:00 als Ende = Mitternacht
    return { start, end };
  }

  function updateDurationHint() {
    const t = readTimes();
    $('#durationHint').textContent = t && t.end > t.start ? `Dauer: ${fmtDur(t.end - t.start)}` : '';
  }
  F.start.addEventListener('input', updateDurationHint);
  F.end.addEventListener('input', updateDurationHint);
  // Beim Ändern der Startzeit die Dauer beibehalten
  let prevStart = null;
  F.start.addEventListener('focus', () => { prevStart = F.start.value; });
  F.start.addEventListener('change', () => {
    if (!prevStart || !F.start.value || !F.end.value) return;
    const oldStart = toMin(prevStart);
    let oldEnd = toMin(F.end.value);
    if (oldEnd === 0 && oldStart > 0) oldEnd = DAY;
    const dur = oldEnd - oldStart;
    if (dur > 0) {
      const ns = toMin(F.start.value);
      const ne = Math.min(ns + dur, DAY);
      F.end.value = fmtMin(ne === DAY ? 0 : ne);
    }
    prevStart = F.start.value;
    updateDurationHint();
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = F.title.value.trim();
    const t = readTimes();
    const date = F.date.value;
    const err = $('#editorError');
    if (!title) { err.textContent = 'Bitte gib einen Titel ein.'; F.title.focus(); return; }
    if (!isDateKey(date)) { err.textContent = 'Bitte wähle ein gültiges Datum.'; return; }
    if (!t) { err.textContent = 'Bitte gib Start- und Endzeit an.'; return; }
    if (t.end <= t.start) { err.textContent = 'Die Endzeit muss nach der Startzeit liegen.'; F.end.focus(); return; }

    const values = {
      title,
      date,
      start: t.start,
      end: t.end,
      color: (form.querySelector('input[name="color"]:checked') || {}).value || COLORS[0].hex,
      note: F.note.value.trim(),
    };
    if (editing) Object.assign(editing, values);
    else data.activities.push({ id: uid(), ...values });
    save();
    editor.close();
    if (date !== state.view) {
      goTo(date, { scroll: false });
      scrollToMinute(values.start + scroller.clientHeight / 3 / PPM - 30);
      toast(`Gespeichert am ${parseKey(date).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' })}`);
    } else {
      renderBlocks();
    }
  });

  $('#cancelBtn').addEventListener('click', () => editor.close());
  $('#deleteBtn').addEventListener('click', () => {
    if (!editing) return;
    const a = editing;
    editor.close();
    deleteActivity(a);
  });
  editor.addEventListener('click', (e) => { if (e.target === editor) editor.close(); });
  editor.addEventListener('close', () => { editing = null; });

  function deleteActivity(a) {
    const idx = data.activities.indexOf(a);
    if (idx === -1) return;
    data.activities.splice(idx, 1);
    save();
    renderBlocks();
    toast(`„${a.title}“ gelöscht`, {
      action: 'Rückgängig',
      onAction: () => {
        data.activities.splice(Math.min(idx, data.activities.length), 0, a);
        save();
        if (a.date === state.view) renderBlocks();
      },
    });
  }

  // ---------------------------------------------------------------- To-dos
  function renderTodos() {
    const open = data.todos.filter((t) => !t.done);
    const done = data.todos.filter((t) => t.done);
    const showDone = !data.settings.hideDone;
    todoList.innerHTML = '';
    const frag = document.createDocumentFragment();
    for (const t of open) frag.appendChild(todoItem(t));
    if (showDone && done.length) {
      const sep = document.createElement('li');
      sep.className = 'todo-sep';
      sep.textContent = `Erledigt (${done.length})`;
      frag.appendChild(sep);
      for (const t of done) frag.appendChild(todoItem(t));
    }
    todoList.appendChild(frag);

    $('#todoCount').textContent = data.todos.length ? `${open.length} offen` : '';
    $('#todoEmpty').hidden = data.todos.length > 0;
    $('#hideDone').checked = !!data.settings.hideDone;
    $('#clearDone').hidden = done.length === 0;
  }

  function todoItem(t) {
    const li = document.createElement('li');
    li.className = 'todo' + (t.done ? ' done' : '');
    li.dataset.id = t.id;
    li.innerHTML =
      '<button class="handle" type="button" aria-label="Ziehen zum Sortieren oder Einplanen" title="Ziehen: sortieren oder in den Kalender legen">⋮⋮</button>' +
      '<label class="check"><input type="checkbox"><span class="box"></span></label>' +
      '<span class="todo-text"></span>' +
      '<button class="del" type="button" aria-label="Aufgabe löschen" title="Löschen"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';
    const cb = $('input', li);
    cb.checked = t.done;
    cb.setAttribute('aria-label', t.done ? `„${t.text}“ als offen markieren` : `„${t.text}“ abhaken`);
    $('.todo-text', li).textContent = t.text;
    return li;
  }

  const todoById = (id) => data.todos.find((t) => t.id === id);

  $('#todoForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = todoInput.value.trim();
    if (!text) return;
    data.todos.push({ id: uid(), text, done: false });
    todoInput.value = '';
    save();
    renderTodos();
    todoList.lastElementChild && scrollTodoIntoView(data.todos[data.todos.length - 1].id);
  });

  function scrollTodoIntoView(id) {
    const li = todoList.querySelector(`[data-id="${CSS.escape(id)}"]`);
    li?.scrollIntoView({ block: 'nearest' });
  }

  todoList.addEventListener('change', (e) => {
    if (!e.target.matches('.check input')) return;
    const t = todoById(e.target.closest('.todo').dataset.id);
    if (!t) return;
    t.done = e.target.checked;
    save();
    renderTodos();
  });

  todoList.addEventListener('click', (e) => {
    const del = e.target.closest('.del');
    if (!del) return;
    const li = del.closest('.todo');
    const idx = data.todos.findIndex((t) => t.id === li.dataset.id);
    if (idx === -1) return;
    const [t] = data.todos.splice(idx, 1);
    save();
    renderTodos();
    toast(`Aufgabe gelöscht`, {
      action: 'Rückgängig',
      onAction: () => { data.todos.splice(Math.min(idx, data.todos.length), 0, t); save(); renderTodos(); },
    });
  });

  // Doppelklick → Text bearbeiten
  todoList.addEventListener('dblclick', (e) => {
    const span = e.target.closest('.todo-text');
    if (span) startTodoEdit(span);
  });

  function startTodoEdit(span) {
    const li = span.closest('.todo');
    const t = todoById(li.dataset.id);
    if (!t) return;
    const input = document.createElement('input');
    input.className = 'todo-edit';
    input.value = t.text;
    input.maxLength = 200;
    span.replaceWith(input);
    input.focus();
    input.select();
    let done = false;
    const commit = (keep) => {
      if (done) return;
      done = true;
      const v = input.value.trim();
      if (keep && v) { t.text = v; save(); }
      renderTodos();
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); commit(true); }
      else if (e.key === 'Escape') { e.preventDefault(); commit(false); }
    });
    input.addEventListener('blur', () => commit(true));
  }

  $('#hideDone').addEventListener('change', (e) => {
    data.settings.hideDone = e.target.checked;
    save();
    renderTodos();
  });

  $('#clearDone').addEventListener('click', () => {
    const removed = data.todos.filter((t) => t.done);
    if (!removed.length) return;
    const before = data.todos.slice();
    data.todos = data.todos.filter((t) => !t.done);
    save();
    renderTodos();
    toast(`${removed.length} erledigte gelöscht`, {
      action: 'Rückgängig',
      onAction: () => { data.todos = before; save(); renderTodos(); },
    });
  });

  // ---------------------------------------------------------------- To-dos ziehen (sortieren / einplanen)
  let todoDrag = null;

  todoList.addEventListener('pointerdown', (e) => {
    const handle = e.target.closest('.handle');
    if (!handle || e.button > 0) return;
    e.preventDefault();
    const li = handle.closest('.todo');
    todoDrag = {
      id: li.dataset.id,
      li,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      offsetX: e.clientX - li.getBoundingClientRect().left,
      offsetY: e.clientY - li.getBoundingClientRect().top,
      active: false,
      ghost: null,
      dropMin: null,
      moved: false,
    };
    lastPointer = { x: e.clientX, y: e.clientY };
  });

  function onTodoDragMove(e) {
    lastPointer = { x: e.clientX, y: e.clientY };
    const d = todoDrag;
    if (!d.active) {
      if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 5) return;
      d.active = true;
      const r = d.li.getBoundingClientRect();
      const ghost = d.li.cloneNode(true);
      ghost.classList.add('drag-ghost');
      ghost.style.width = `${r.width}px`;
      document.body.appendChild(ghost);
      d.ghost = ghost;
      d.li.classList.add('drag-source');
      document.body.classList.add('is-dragging');
      slotHover.hidden = true;
      startAutoScroll();
    }
    d.ghost.style.left = `${e.clientX - d.offsetX}px`;
    d.ghost.style.top = `${e.clientY - d.offsetY}px`;
    updateTodoDropTarget();
  }

  function pointIn(el, x, y) {
    const r = el.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }

  function updateTodoDropTarget() {
    const d = todoDrag;
    const { x, y } = lastPointer;
    const overSidebar = pointIn(sidebar, x, y) && (!isMobile() || sidebar.classList.contains('open'));
    const overCalendar = !overSidebar && pointIn(scroller, x, y) && pointIn(track, x, y);

    if (overSidebar) {
      hideDropPreview();
      // Position in der Liste bestimmen (nur innerhalb der gleichen Gruppe: offen/erledigt)
      const t = todoById(d.id);
      const siblings = [...todoList.querySelectorAll('.todo')].filter(
        (li) => li !== d.li && li.classList.contains('done') === !!t.done
      );
      let before = null;
      for (const li of siblings) {
        const r = li.getBoundingClientRect();
        if (y < r.top + r.height / 2) { before = li; break; }
      }
      if (before) {
        if (d.li.nextElementSibling !== before) { todoList.insertBefore(d.li, before); d.moved = true; }
      } else if (siblings.length) {
        const last = siblings[siblings.length - 1];
        if (last.nextElementSibling !== d.li) { last.after(d.li); d.moved = true; }
      }
    } else if (overCalendar) {
      const start = clamp(Math.floor(minuteAt(y) / SNAP) * SNAP, 0, DAY - MIN_DURATION);
      const end = Math.min(start + DEFAULT_DURATION, DAY);
      d.dropMin = start;
      dropPreview.hidden = false;
      dropPreview.style.top = `${start * PPM + 1}px`;
      dropPreview.style.height = `${(end - start) * PPM - 2}px`;
      dropPreview.textContent = `${fmtMin(start)} – ${fmtMin(end)} · ${todoById(d.id)?.text || ''}`;
      d.ghost.classList.add('over-calendar');
    } else {
      hideDropPreview();
    }

    // Auf dem Handy das Panel beim Ziehen nach oben einklappen, damit der Kalender frei wird
    if (isMobile() && sidebar.classList.contains('open') && y < sidebar.getBoundingClientRect().top - 10) {
      setSheet(false);
    }
  }

  function hideDropPreview() {
    if (!todoDrag) return;
    todoDrag.dropMin = null;
    dropPreview.hidden = true;
    todoDrag.ghost?.classList.remove('over-calendar');
  }

  function finishTodoDrag(cancelled) {
    const d = todoDrag;
    stopAutoScroll();
    document.body.classList.remove('is-dragging');
    dropPreview.hidden = true;
    d.ghost?.remove();
    d.li.classList.remove('drag-source');
    todoDrag = null;
    if (!d.active) return;

    if (!cancelled && d.dropMin != null) {
      const t = todoById(d.id);
      if (t) {
        const start = d.dropMin;
        const end = Math.min(start + DEFAULT_DURATION, DAY);
        const a = { id: uid(), title: t.text, date: state.view, start, end, color: lastColor(), note: '' };
        data.activities.push(a);
        save();
        renderBlocks();
        toast(`„${t.text}“ eingeplant: ${fmtMin(start)} – ${fmtMin(end)}`, {
          action: 'Rückgängig',
          onAction: () => {
            const i = data.activities.indexOf(a);
            if (i !== -1) { data.activities.splice(i, 1); save(); renderBlocks(); }
          },
        });
      }
      renderTodos();
      return;
    }

    if (!cancelled && d.moved) {
      // Neue Reihenfolge aus dem DOM übernehmen; ausgeblendete Einträge behalten ihre Position am Ende
      const visible = [...todoList.querySelectorAll('.todo')].map((li) => li.dataset.id);
      const ordered = visible.map(todoById).filter(Boolean);
      const rest = data.todos.filter((t) => !visible.includes(t.id));
      data.todos = [...ordered, ...rest];
      save();
    }
    renderTodos();
  }

  // ---------------------------------------------------------------- Mobiles Panel
  function setSheet(open) {
    sidebar.classList.toggle('open', open);
    $('#sheetToggle').setAttribute('aria-expanded', String(open));
  }
  $('#sidebarHead').addEventListener('click', () => {
    if (!isMobile()) return;
    setSheet(!sidebar.classList.contains('open'));
  });
  mobileQuery.addEventListener('change', () => { if (!isMobile()) setSheet(false); renderHeader(); });

  // ---------------------------------------------------------------- Toasts
  function toast(message, { action, onAction, duration = 4500 } = {}) {
    const host = $('#toastHost');
    const el = document.createElement('div');
    el.className = 'toast';
    const text = document.createElement('span');
    text.textContent = message;
    el.appendChild(text);
    let timer;
    const close = () => {
      clearTimeout(timer);
      el.classList.add('out');
      setTimeout(() => el.remove(), 220);
    };
    if (action) {
      const btn = document.createElement('button');
      btn.textContent = action;
      btn.addEventListener('click', () => { onAction?.(); close(); });
      el.appendChild(btn);
    }
    while (host.children.length >= 3) host.firstElementChild.remove();
    host.appendChild(el);
    timer = setTimeout(close, duration);
  }

  // ---------------------------------------------------------------- Tastaturkürzel
  document.addEventListener('keydown', (e) => {
    if (editor.open || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(addDays(state.view, -1)); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); goTo(addDays(state.view, 1)); }
    else if (e.key === 't' || e.key === 'T') { $('#todayBtn').click(); }
    else if (e.key === 'n' || e.key === 'N') { e.preventDefault(); $('#addBtn').click(); }
    else if (e.key === 'Escape' && todoDrag) { finishTodoDrag(true); }
  });

  // ---------------------------------------------------------------- Synchronisierung zwischen Tabs
  window.addEventListener('storage', (e) => {
    if (e.key !== STORE_KEY) return;
    const fresh = load();
    data.activities = fresh.activities;
    data.todos = fresh.todos;
    data.settings = fresh.settings;
    applyTheme();
    render();
    renderTodos();
  });

  // ---------------------------------------------------------------- Start
  buildSwatches();
  buildGrid();
  applyTheme();
  render();
  renderTodos();
  scrollToMinute(nowMin());

  setInterval(updateNow, TICK_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) updateNow(); });
})();
