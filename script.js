// script.js — robust main project script (replace your existing file)
(async () => {
  // helpers
  const $ = id => document.getElementById(id);
  const esc = s => String(s||'').replace(/[&<>"']/g, m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const fmt = sec => String(Math.floor(sec/60)).padStart(2,'0') + ':' + String(sec%60).padStart(2,'0');

  // DOM references (match your HTML)
  const timerDisplay = $('timer'),
        startPauseBtn = $('start-pause-btn'),
        resetBtn = $('reset-btn'),
        stopBtn = $('stop-btn'),
        modeButtons = document.querySelectorAll('.mode-btn'),
        sessionCountEl = $('session-count'),
        beepSound = $('beep-sound'),
        historyList = $('history-list'),
        taskList = $('task-list'),
        addTaskBtn = $('add-task-btn'),
        taskInput = $('task-input'),
        saveSettingsBtn = $('save-settings'),
        pomodoroInput = $('pomodoro-input'),
        shortInput = $('short-input'),
        longInput = $('long-input'),
        goalInput = $('goal-input'),
        progressBar = document.querySelector('.progress > i');

  // state
  let timer = null, isRunning = false, mode = 'pomodoro';
  let settings = { pomodoro:25, short:5, long:15 };
  let timeLeft = settings[mode]*60;
  let sessions = 0;
  let activeTaskId = null;

  // local fallbacks (localStorage keys)
  const LS_TASKS = 'ff_tasks_v1';
  const LS_SESSIONS = 'ff_sessions_v1';
  const LS_SETTINGS = 'ff_settings_v1';

  // generic fetch -> json helper
  async function fetchJson(url, opts={}) {
    try {
      const r = await fetch(url, opts);
      const text = await r.text();
      if (!text) return null;
      return JSON.parse(text);
    } catch (e) {
      console.warn('fetchJson error', e, url, opts && opts.method);
      return null;
    }
  }

  // --- API wrappers with localStorage fallback ---
  async function loadSettings(){
    const d = await fetchJson('api/settings.php');
    if (d && typeof d.pomodoro !== 'undefined') return { pomodoro:+d.pomodoro, short:+d.short, long:+d.long };
    // fallback to localStorage
    try { const s = JSON.parse(localStorage.getItem(LS_SETTINGS)); if (s) return s; } catch(e){}
    return settings;
  }
  async function saveSettings(s){
    const r = await fetchJson('api/settings.php', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(s) });
    try { localStorage.setItem(LS_SETTINGS, JSON.stringify(s)); } catch(e){}
    return r;
  }

  async function loadTasks(){
    const d = await fetchJson('api/tasks.php');
    if (Array.isArray(d)) return d;
    // fallback: load from localStorage
    try { const t = JSON.parse(localStorage.getItem(LS_TASKS)); return Array.isArray(t)?t:[]; } catch(e){ return []; }
  }

  async function persistLocalTasks(tasks){
    try { localStorage.setItem(LS_TASKS, JSON.stringify(tasks)); } catch(e){ console.warn('persistLocalTasks fail', e); }
  }

  async function addTask(taskText){
    // try API
    const r = await fetchJson('api/tasks.php', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ task: taskText }) });
    if (r) return r;
    // fallback: create local task
    const tasks = await loadTasks();
    const id = Date.now();
    const newTask = { id, task_text: taskText, is_done: false };
    tasks.push(newTask);
    await persistLocalTasks(tasks);
    return newTask;
  }

  async function deleteTask(id){
    // try API
    const r = await fetchJson('api/tasks.php', { method:'DELETE', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id }) });
    if (r) return r;
    // fallback local
    let tasks = await loadTasks();
    tasks = tasks.filter(t => String(t.id) !== String(id));
    await persistLocalTasks(tasks);
    return true;
  }

  async function updateTask(id, patch){
    // try API PUT
    const r = await fetchJson('api/tasks.php', { method:'PUT', headers:{'Content-Type':'application/json'}, body: JSON.stringify(Object.assign({ id }, patch)) });
    if (r) return r;
    // fallback local update
    const tasks = await loadTasks();
    let changed = false;
    for (let t of tasks) {
      if (String(t.id) === String(id)) {
        Object.assign(t, patch); changed = true; break;
      }
    }
    if (changed) await persistLocalTasks(tasks);
    return changed;
  }

  async function loadSessions(){
    const d = await fetchJson('api/sessions.php');
    if (Array.isArray(d)) return d;
    try { const s = JSON.parse(localStorage.getItem(LS_SESSIONS)); return Array.isArray(s)?s:[]; } catch(e){ return []; }
  }

  async function addSessionEntry(timeStr){
    const r = await fetchJson('api/sessions.php', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ time: timeStr }) });
    if (r) return r;
    const arr = await loadSessions();
    const entry = { session_time: timeStr, created_at: (new Date()).toLocaleString() };
    arr.unshift(entry);
    try { localStorage.setItem(LS_SESSIONS, JSON.stringify(arr)); } catch(e){}
    return entry;
  }

  // UI helpers
  function updateTimerUI(){ if (timerDisplay) timerDisplay.textContent = fmt(timeLeft); }
  function setActiveMode(){ modeButtons.forEach(b => b.classList.toggle('active', b.dataset.mode === mode)); }
  function updateProgress(){ const goal = Math.max(1, Number(goalInput?.value || 1)); const p = Math.min(((sessions||0)/goal)*100,100); if (progressBar) progressBar.style.width = `${p}%`; }

  // render tasks — direct listeners per li (robust)
  async function renderTasks() {
    if (!taskList) return;
    const tasks = await loadTasks();
    taskList.innerHTML = '';
    // ensure consistent order (incomplete first)
    tasks.sort((a,b) => (a.is_done?1:0) - (b.is_done?1:0));
    for (const task of tasks) {
      const li = document.createElement('li');
      li.dataset.id = task.id;
      if (activeTaskId && String(activeTaskId) === String(task.id)) li.classList.add('active-task');

      li.innerHTML = `
        <div class="left">
          <input class="task-check" type="checkbox" ${task.is_done ? 'checked' : ''} />
          <span class="task-text">${esc(task.task_text)}</span>
        </div>
        <button class="delete-btn task-delete" aria-label="delete task">❌</button>
      `;
      taskList.appendChild(li);

      const cb = li.querySelector('.task-check');
      const txt = li.querySelector('.task-text');
      const del = li.querySelector('.delete-btn');

      // checkbox change
      if (cb) {
        cb.addEventListener('change', async (ev) => {
          try { await updateTask(task.id, { is_done: cb.checked }); } catch(e){ console.warn('updateTask error', e); }
          // if it was active and now checked, unselect
          if (cb.checked && activeTaskId && String(activeTaskId) === String(task.id)) {
            activeTaskId = null;
            li.classList.remove('active-task');
          }
        });
      }

      // text click -> select
      if (txt) {
        txt.addEventListener('click', (ev) => {
          // don't select checked tasks
          if (cb && cb.checked) {
            if (activeTaskId && String(activeTaskId) === String(task.id)) {
              activeTaskId = null; li.classList.remove('active-task');
            }
            return;
          }
          // remove active from others
          taskList.querySelectorAll('li').forEach(x => x.classList.remove('active-task'));
          activeTaskId = String(task.id);
          li.classList.add('active-task');
        });
      }

      // delete
      if (del) {
        del.addEventListener('click', async (ev) => {
          ev.stopPropagation();
          await deleteTask(task.id);
          if (activeTaskId && String(activeTaskId) === String(task.id)) activeTaskId = null;
          await renderTasks();
          await autoSelectNext();
        });
      }
    }
  }

  // render sessions/history
  async function renderSessions() {
    if (!historyList) return;
    const rows = await loadSessions();
    historyList.innerHTML = '';
    rows.slice(0,50).forEach(r => { // limit listing
      const t = (r.session_time||'').slice(0,5);
      const li = document.createElement('li');
      li.textContent = `Pomodoro completed at ${t} (${r.created_at||''})`;
      historyList.appendChild(li);
    });
  }

  // pick first incomplete if available
  async function autoSelectNext() {
    const lis = Array.from(taskList.querySelectorAll('li'));
    for (let li of lis) {
      const cb = li.querySelector('.task-check');
      if (cb && !cb.checked) {
        activeTaskId = li.dataset.id;
        lis.forEach(x => x.classList.remove('active-task'));
        li.classList.add('active-task');
        return activeTaskId;
      }
    }
    activeTaskId = null;
    lis.forEach(x => x.classList.remove('active-task'));
    return null;
  }

  // timer functions
  async function startTimer() {
    if (!activeTaskId) await autoSelectNext();
    if (!activeTaskId) { alert('Please select a task before starting.'); return; }
    if (isRunning) return;
    isRunning = true;
    startPauseBtn && (startPauseBtn.textContent = '⏸ Pause');

    timer = setInterval(async () => {
      timeLeft--;
      updateTimerUI();
      if (timeLeft <= 0) {
        clearInterval(timer); timer = null; isRunning = false;
        startPauseBtn && (startPauseBtn.textContent = '▶ Start');
        try { await (beepSound?.play?.()); } catch(e){}
        if (mode === 'pomodoro') {
          sessions++; sessionCountEl && (sessionCountEl.textContent = sessions); updateProgress();
          const now = new Date();
          await addSessionEntry(now.toTimeString().split(' ')[0]);
          // remove completed task
          if (activeTaskId) {
            await deleteTask(Number(activeTaskId));
            await renderTasks();
            await autoSelectNext();
            activeTaskId = null;
          }
          // append to UI history quickly
          const li = document.createElement('li');
          li.textContent = `Pomodoro completed at ${now.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}`;
          historyList?.prepend(li);
        }
        timeLeft = (settings[mode] || 25) * 60;
        updateTimerUI();
      }
    }, 1000);
  }

  function pauseTimer(){ if (!isRunning) return; clearInterval(timer); timer = null; isRunning = false; startPauseBtn && (startPauseBtn.textContent = '▶ Start'); }
  function resetTimer(){ pauseTimer(); timeLeft = (settings[mode]||25)*60; updateTimerUI(); }

  async function stopSession() {
    pauseTimer(); startPauseBtn && (startPauseBtn.textContent = '▶ Start');
    if (mode === 'pomodoro') {
      sessions++; sessionCountEl && (sessionCountEl.textContent = sessions); updateProgress();
      const now = new Date(); await addSessionEntry(now.toTimeString().split(' ')[0]);
      if (activeTaskId) { await deleteTask(Number(activeTaskId)); activeTaskId = null; await renderTasks(); await autoSelectNext(); }
      const li = document.createElement('li'); li.textContent = `Pomodoro completed at ${now.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}`; historyList?.prepend(li);
    }
    timeLeft = (settings[mode] || 25) * 60;
    updateTimerUI();
  }

  // button events
  startPauseBtn && startPauseBtn.addEventListener('click', () => isRunning ? pauseTimer() : startTimer());
  resetBtn && resetBtn.addEventListener('click', resetTimer);
  stopBtn && stopBtn.addEventListener('click', stopSession);
  modeButtons.forEach(b => b.addEventListener('click', () => { mode = b.dataset.mode; setActiveMode(); resetTimer(); }));

  addTaskBtn && addTaskBtn.addEventListener('click', async () => {
    const txt = (taskInput?.value || '').trim(); if (!txt) return;
    await addTask(txt);
    taskInput.value = '';
    await renderTasks();
    await autoSelectNext();
  });

  saveSettingsBtn && saveSettingsBtn.addEventListener('click', async () => {
    const p = Math.max(1, Number(pomodoroInput?.value||25)), s = Math.max(1, Number(shortInput?.value||5)), l = Math.max(1, Number(longInput?.value||15));
    settings = { pomodoro:p, short:s, long:l };
    await saveSettings(settings);
    timeLeft = (settings[mode] || 25) * 60; updateTimerUI();
    alert('Settings saved.');
  });

  // init (load settings/tasks/sessions)
  settings = await loadSettings();
  pomodoroInput && (pomodoroInput.value = settings.pomodoro);
  shortInput && (shortInput.value = settings.short);
  longInput && (longInput.value = settings.long);
  timeLeft = (settings[mode] || 25) * 60;
  updateTimerUI();
  setActiveMode();

  await renderTasks();
  await renderSessions();
  await autoSelectNext();
  updateProgress();

  // expose for debugging
  window.FocusFlow = { startTimer, pauseTimer, resetTimer, stopSession, renderTasks, loadTasks };
})();
