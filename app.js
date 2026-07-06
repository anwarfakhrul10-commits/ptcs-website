/* ===================== API BASE ===================== */
const API = 'http://localhost:4040/api';
let currentUser = JSON.parse(localStorage.getItem('ptcs_user') || 'null');
let currentRole = 'teacher';
let activeChatUserId = null;
let chatPollInterval = null;

async function apiFetch(path, opts = {}) {
  try {
    const res = await fetch(API + path, {
      method: opts.method || 'GET',
      headers: opts.body instanceof FormData ? {} : { 'Content-Type': 'application/json' },
      ...opts,
      body: opts.body instanceof FormData ? opts.body : (opts.body ? JSON.stringify(opts.body) : undefined)
    });
    return await res.json();
  } catch (e) { console.error('API error:', e); return null; }
}

/* ===================== PAGE NAVIGATION ===================== */
function showPage(page) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  const target = document.getElementById('page-' + page);
  if (target) { target.classList.add('active'); window.scrollTo(0, 0); }
  document.querySelectorAll('.nav-link').forEach(l => l.classList.toggle('active', l.dataset.page === page));
  const dashPages = ['dashboard-teacher','dashboard-parent','dashboard-admin','messaging','progress','appointments','gallery','students'];
  document.getElementById('navbar').style.display = dashPages.includes(page) ? 'none' : '';

  clearInterval(chatPollInterval);
  if (page === 'dashboard-teacher' && currentUser) loadTeacherDashboard();
  if (page === 'dashboard-parent'  && currentUser) loadParentDashboard();
  if (page === 'dashboard-admin'   && currentUser) loadAdminDashboard();
  if (page === 'messaging' && currentUser) { loadContacts(); if (activeChatUserId) startChatPoll(); }
  if (page === 'progress')      loadProgress();
  if (page === 'appointments')  { loadAppointments(); renderCalendar(); }
  if (page === 'gallery')       loadGallery();
  if (page === 'students')      loadStudents();
}

/* ===================== AUTH ===================== */
function selectRole(btn, role) {
  document.querySelectorAll('.role-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active'); currentRole = role;
  const demos = { teacher:['teacher@ptcs.my','teacher123'], parent:['parent1@ptcs.my','parent123'], admin:['admin@ptcs.my','admin123'] };
  document.getElementById('loginEmail').value = demos[role][0];
  document.getElementById('loginPass').value  = demos[role][1];
}

async function doLogin(e) {
  e.preventDefault();
  const email = document.getElementById('loginEmail').value.trim();
  const pass  = document.getElementById('loginPass').value;
  const emailErr = document.getElementById('emailError');
  const passErr  = document.getElementById('passError');
  emailErr.textContent = ''; passErr.textContent = '';

  const btn = e.target.querySelector('button[type="submit"]');
  btn.disabled = true; btn.textContent = 'Signing in...';

  const res  = await fetch(`${API}/login`, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ email, password: pass }) });
  const data = await res.json();
  btn.disabled = false; btn.textContent = 'Sign In';

  if (!res.ok) {
    const el = data.code === 'WRONG_PASSWORD' ? passErr : emailErr;
    el.textContent = data.error || 'Login failed';
    el.style.animation = 'none';
    requestAnimationFrame(() => { el.style.animation = 'shake 0.4s ease'; });
    return;
  }
  currentUser = data.user;
  localStorage.setItem('ptcs_user', JSON.stringify(currentUser));
  showToast(`Welcome back, ${currentUser.name.split(' ')[0]}!`);
  if (currentUser.role === 'parent') showPage('dashboard-parent');
  else if (currentUser.role === 'admin') showPage('dashboard-admin');
  else showPage('dashboard-teacher');
}

function showFieldError(el, msg) {
  el.textContent = msg;
  el.style.animation = 'none';
  requestAnimationFrame(() => { el.style.animation = 'shake 0.4s ease'; });
}

function signOut() {
  currentUser = null; activeChatUserId = null;
  clearInterval(chatPollInterval);
  localStorage.removeItem('ptcs_user');
  showPage('home'); showToast('Signed out successfully');
}

/* ===================== TEACHER DASHBOARD ===================== */
async function loadTeacherDashboard() {
  if (!currentUser) return;
  const stats = await apiFetch(`/stats/${currentUser.id}`);
  if (stats) {
    const nums = document.querySelectorAll('#page-dashboard-teacher .kpi-num');
    if (nums[0]) nums[0].textContent = stats.total_students;
    if (nums[1]) nums[1].textContent = stats.unread_messages;
    if (nums[2]) nums[2].textContent = stats.appts_today;
    if (nums[3]) nums[3].textContent = stats.total_students > 0 ? Math.round((stats.reports_this_week / stats.total_students) * 100) + '%' : '0%';
  }
  const contacts = await apiFetch(`/users/contacts/${currentUser.id}`);
  if (contacts) {
    const list = document.querySelector('#page-dashboard-teacher .msg-list');
    if (list) list.innerHTML = contacts.slice(0,3).map(c => `
      <div class="msg-item ${c.unread_count>0?'unread':''}" onclick="showPage('messaging')">
        <div class="msg-avatar" style="background:${avatarGrad(c.id)}">${c.avatar||initials(c.name)}</div>
        <div class="msg-body"><strong>${esc(c.name)}</strong><p>${esc(c.last_message||'Tap to start chatting')}</p><small>${timeAgo(c.last_time)}</small></div>
        ${c.unread_count>0?'<div class="msg-dot"></div>':''}
      </div>`).join('');
  }
  const appts = await apiFetch(`/appointments?teacher_id=${currentUser.id}`);
  if (appts) {
    const list = document.querySelector('#page-dashboard-teacher .schedule-list');
    if (list) list.innerHTML = appts.slice(0,3).map(a => `
      <div class="sched-item">
        <div class="sched-time">${formatTime(a.appt_datetime)}</div>
        <div class="sched-body"><strong>${esc(a.parent_name)}</strong><p>${esc(a.purpose||'')}</p></div>
        <span class="sched-badge" style="background:rgba(${statusRGB(a.status)},0.2);color:rgb(${statusRGB(a.status)})">${cap(a.status)}</span>
      </div>`).join('') || '<p class="muted" style="padding:1rem">No appointments today.</p>';
  }
  const students = await apiFetch('/students');
  if (students) {
    const table = document.querySelector('#page-dashboard-teacher .student-table');
    if (table) table.innerHTML = `
      <div class="st-header"><span>Student</span><span>Condition</span><span>Status</span><span>Parent</span><span>Action</span></div>
      ${students.slice(0,4).map(s=>`
        <div class="st-row" onclick="showPage('students')">
          <div class="st-name"><div class="mini-avatar" style="background:${avatarGrad(s.id)}">${initials(s.name)}</div>${esc(s.name)}</div>
          <span class="condition-badge">${esc(s.condition||'—')}</span>
          <span class="status-badge good">Present</span>
          <span>${esc(s.parent_name||'—')}</span>
          <button class="btn-ghost-sm" onclick="event.stopPropagation();goChat(${s.parent_id})">Message</button>
        </div>`).join('')}`;
  }
}

async function goChat(userId) { showPage('messaging'); setTimeout(()=>openChat(userId), 400); }

/* ===================== PARENT DASHBOARD ===================== */
async function loadParentDashboard() {
  if (!currentUser) return;
  const students = await apiFetch('/students');
  const myStudent = students?.find(s => s.parent_id === currentUser.id);
  if (!myStudent) return;
  const h1 = document.querySelector('#page-dashboard-parent .dash-header h1');
  const sub = document.querySelector('#page-dashboard-parent .dash-header .muted');
  if (h1) h1.textContent = `Welcome, ${currentUser.name.split(' ')[0]}!`;
  if (sub) sub.textContent = `${myStudent.name}'s updates for today`;
  const reports = await apiFetch(`/progress?student_id=${myStudent.id}`);
  if (reports?.length) {
    const l = reports[0];
    const bars = document.querySelectorAll('#page-dashboard-parent .prog-item');
    [['Communication Skills',l.communication_score],['Social Interaction',l.social_score],['Motor Skills',l.motor_score],['Academic Tasks',l.academic_score]].forEach(([lbl,val],i)=>{
      if (bars[i]) {
        bars[i].querySelector('span:first-child').textContent = lbl;
        bars[i].querySelector('.prog-fill').style.width = (val||0)*10+'%';
        bars[i].querySelector('span:last-child').textContent = (val||0)*10+'%';
      }
    });
    const note = document.querySelector('#page-dashboard-parent .teacher-note p');
    if (note && l.notes) note.textContent = l.notes;
  }
  const kpis = document.querySelectorAll('#page-dashboard-parent .kpi-num');
  if (kpis[1]) kpis[1].textContent = myStudent.iep_progress + '%';
}

/* ===================== MESSAGING ===================== */
async function loadContacts() {
  if (!currentUser) return;
  const contacts = await apiFetch(`/users/contacts/${currentUser.id}`);
  if (!contacts) return;
  const list = document.getElementById('convList');
  if (!list) return;
  list.innerHTML = contacts.map(c => `
    <div class="conv-item" data-uid="${c.id}" onclick="openChat(${c.id})">
      <div class="conv-avatar" style="background:${avatarGrad(c.id)}">${c.avatar||initials(c.name)}</div>
      <div class="conv-body">
        <strong>${esc(c.name)}</strong>
        <span class="role-tag">${cap(c.role)}</span>
        <p>${esc(c.last_message||'Tap to start chatting')}</p>
      </div>
      <div class="conv-meta">
        <small>${c.last_time ? timeAgo(c.last_time) : ''}</small>
        ${c.unread_count>0 ? `<div class="msg-dot"></div>` : ''}
      </div>
    </div>`).join('');
  // Open first with existing message
  const withMsg = contacts.find(c => c.last_message);
  if (withMsg && !activeChatUserId) openChat(withMsg.id);
}

async function openChat(uid) {
  if (!currentUser) return;
  activeChatUserId = uid;
  clearInterval(chatPollInterval);

  // Highlight in sidebar
  document.querySelectorAll('.conv-item').forEach(i => i.classList.remove('active'));
  document.querySelector(`.conv-item[data-uid="${uid}"]`)?.classList.add('active');

  // Get contact info
  const all = await apiFetch('/users');
  const contact = all?.find(u => u.id === uid);
  if (contact) {
    document.getElementById('chatName').textContent = contact.name;
    document.getElementById('chatSub').textContent = cap(contact.role) + ' · Online';
    document.getElementById('chatAvatar').textContent = contact.avatar || initials(contact.name);
    document.getElementById('chatAvatar').style.background = avatarGrad(contact.id);
  }

  await renderMessages(uid);
  await apiFetch('/messages/read', { method:'PATCH', body:{ sender_id:uid, receiver_id:currentUser.id } });
  // Remove unread dot
  document.querySelector(`.conv-item[data-uid="${uid}"] .msg-dot`)?.remove();

  startChatPoll();
}

async function renderMessages(uid) {
  const msgs = await apiFetch(`/messages?user1=${currentUser.id}&user2=${uid}`);
  const container = document.getElementById('chatMessages');
  if (!msgs || !container) return;
  const prevScroll = container.scrollHeight - container.scrollTop;
  container.innerHTML = msgs.map(m => buildBubble(m)).join('');
  container.scrollTop = container.scrollHeight;
}

function buildBubble(m) {
  const isMine = m.sender_id === currentUser.id;
  const cls = isMine ? 'sent' : 'received';
  let inner = '';
  if (m.file_url) {
    const isImg = m.file_type?.startsWith('image/');
    if (isImg) {
      inner = `<img src="${m.file_url}" alt="${esc(m.file_name)}" onclick="openLightbox('${m.file_url}')" style="max-width:220px;max-height:180px;border-radius:10px;display:block;cursor:zoom-in">`;
    } else {
      inner = `<a href="${m.file_url}" target="_blank" class="file-attach">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
        ${esc(m.file_name)}</a>`;
    }
  } else {
    inner = `<p>${esc(m.content)}</p>`;
  }
  const deleteBtn = isMine
    ? `<button class="msg-delete-btn" onclick="deleteMessage(${m.id},this)" title="Delete">✕</button>`
    : '';
  return `<div class="msg-bubble ${cls}" data-msg-id="${m.id}">${deleteBtn}${inner}<small>${formatDateTime(m.created_at)}</small></div>`;
}

function startChatPoll() {
  chatPollInterval = setInterval(async () => {
    if (!activeChatUserId || !currentUser) return;
    const msgs = await apiFetch(`/messages?user1=${currentUser.id}&user2=${activeChatUserId}`);
    const container = document.getElementById('chatMessages');
    if (!msgs || !container) return;
    const newCount = msgs.length;
    const oldCount = container.querySelectorAll('.msg-bubble').length;
    if (newCount !== oldCount) {
      const atBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 60;
      container.innerHTML = msgs.map(m => buildBubble(m)).join('');
      if (atBottom) container.scrollTop = container.scrollHeight;
      loadContacts(); // refresh sidebar
    }
  }, 2000);
}

async function sendMessage() {
  const input = document.getElementById('msgInput');
  const text  = input.value.trim();
  if (!text || !currentUser || !activeChatUserId) return;
  input.value = '';
  const msg = await apiFetch('/messages', { method:'POST', body:{ sender_id:currentUser.id, receiver_id:activeChatUserId, content:text } });
  if (msg) {
    const container = document.getElementById('chatMessages');
    container.insertAdjacentHTML('beforeend', buildBubble(msg));
    container.scrollTop = container.scrollHeight;
    loadContacts();
  }
}

function handleMsgKey(e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } }

function attachFile() {
  if (!currentUser || !activeChatUserId) { showToast('Select a conversation first'); return; }
  document.getElementById('fileInput').click();
}

async function handleFileSelect(input) {
  const file = input.files[0];
  if (!file) return;
  showToast('Sending file...');
  const fd = new FormData();
  fd.append('file', file);
  fd.append('sender_id', currentUser.id);
  fd.append('receiver_id', activeChatUserId);
  try {
    const res  = await fetch(`${API}/messages/file`, { method:'POST', body:fd });
    const data = await res.json();
    if (data.id) {
      const container = document.getElementById('chatMessages');
      container.insertAdjacentHTML('beforeend', buildBubble(data));
      container.scrollTop = container.scrollHeight;
      loadContacts();
      showToast('File sent!');
    }
  } catch(e) { showToast('Failed to send file'); }
  input.value = '';
}

function filterChats(val) {
  document.querySelectorAll('.conv-item').forEach(item => {
    const name = item.querySelector('strong')?.textContent.toLowerCase() || '';
    item.style.display = name.includes(val.toLowerCase()) ? '' : 'none';
  });
}

/* ===================== PROGRESS ===================== */
async function loadProgress() {
  const isParent = currentUser?.role === 'parent';
  const btn = document.getElementById('submitReportBtn');
  if (btn) btn.style.display = isParent ? 'none' : '';
  const btnForm = document.getElementById('submitReportFormBtn');
  if (btnForm) btnForm.style.display = isParent ? 'none' : '';
  const students = await apiFetch('/students');
  const sel = document.getElementById('progressStudentSel');
  if (sel && students) {
    sel.innerHTML = students.map(s => `<option value="${s.id}">${esc(s.name)} — ${esc(s.condition)}</option>`).join('');
    sel.onchange = e => loadStudentProgress(e.target.value);
    loadStudentProgress(students[0]?.id);
  }
}

async function loadStudentProgress(studentId) {
  if (!studentId) return;
  const goals = await apiFetch(`/iep/${studentId}`);
  const goalsEl = document.querySelector('#page-progress .iep-goals');
  if (goals && goalsEl) goalsEl.innerHTML = goals.map(g => `
    <div class="iep-item">
      <div class="iep-header"><span>${esc(g.goal_text)}</span><span class="iep-pct">${g.current_pct}%</span></div>
      <div class="prog-bar"><div class="prog-fill" style="width:${g.current_pct}%;background:linear-gradient(90deg,#6366F1,#8B5CF6)"></div></div>
      <small class="muted">Target: ${g.target_pct}% by ${g.target_date||'—'}</small>
    </div>`).join('');

  const logs = await apiFetch(`/behavior/${studentId}`);
  const logEl = document.querySelector('#page-progress .behavior-log');
  const days = ['Mon','Tue','Wed','Thu','Fri'];
  if (logs && logEl) logEl.innerHTML = logs.slice(0,5).map((l,i) => {
    const dot = l.behavior_type==='positive'?'green':l.behavior_type==='neutral'?'yellow':'red';
    return `<div class="behav-row"><span class="day-badge">${days[i]||'—'}</span><div class="behav-dots"><span class="bdot ${dot}"></span><span class="bdot ${dot}"></span><span class="bdot ${dot}"></span><span class="bdot ${dot}"></span></div><small>${esc(l.notes||'')}</small></div>`;
  }).join('');

  const reports = await apiFetch(`/progress?student_id=${studentId}`);
  if (reports?.length) {
    const l = reports[0];
    document.querySelectorAll('#page-progress .progress-bars .prog-item').forEach((bar,i) => {
      const vals = [[l.communication_score,l.social_score,l.motor_score,l.academic_score][i]||0]*10;
      bar.querySelector('.prog-fill').style.width = vals+'%';
      bar.querySelector('span:last-child').textContent = vals+'%';
    });
    const note = document.querySelector('#page-progress .teacher-note p');
    if (note && l.notes) note.textContent = l.notes;
  }
}

async function submitReport(e) {
  if (e) e.preventDefault();
  if (!currentUser) { showToast('Please log in first'); return; }
  const studentId = document.getElementById('progressStudentSel')?.value;
  const date = document.querySelector('#page-progress input[type="date"]')?.value;
  const ranges = document.querySelectorAll('#page-progress input[type="range"]');
  const notes = document.querySelector('#page-progress textarea')?.value || '';
  const data = {
    student_id: studentId, teacher_id: currentUser.id,
    report_date: date || new Date().toISOString().split('T')[0],
    mood: 'Good',
    communication_score: parseInt(ranges[0]?.value||7),
    social_score: parseInt(ranges[1]?.value||7),
    motor_score:7, academic_score:7, notes
  };
  const result = await apiFetch('/progress', { method:'POST', body:data });
  if (result?.success) { showToast('Report submitted!'); loadStudentProgress(studentId); }
}

/* ===================== APPOINTMENTS ===================== */
async function loadAppointments() {
  if (!currentUser) return;
  const param = currentUser.role==='parent' ? `parent_id` : `teacher_id`;
  const appts = await apiFetch(`/appointments?${param}=${currentUser.id}`);
  const list = document.querySelector('#page-appointments .appt-list');
  if (!list) return;
  if (!appts?.length) { list.innerHTML = '<p class="muted" style="padding:1rem">No appointments found.</p>'; return; }
  list.innerHTML = appts.map(a => {
    const d = new Date(a.appt_datetime);
    return `<div class="appt-item">
      <div class="appt-date-badge"><span>${d.getDate()}</span><small>${d.toLocaleString('default',{month:'short'})}</small></div>
      <div class="appt-body"><strong>${esc(currentUser.role==='teacher'?a.parent_name:a.teacher_name)}</strong><p>${esc(a.purpose||'')} · ${formatTime(a.appt_datetime)}</p></div>
      <span class="sched-badge" style="background:rgba(${statusRGB(a.status)},0.2);color:rgb(${statusRGB(a.status)})">${cap(a.status)}</span>
    </div>`;
  }).join('');
}

async function bookAppt(e) {
  e.preventDefault();
  if (!currentUser) { showToast('Please log in first'); return; }
  const form = e.target;
  const selects = form.querySelectorAll('select');
  const dateInput = form.querySelector('input[type="date"]');
  const timeInput = form.querySelector('input[type="time"]');
  const textarea  = form.querySelector('textarea');
  const users  = await apiFetch('/users');
  const parents = users?.filter(u=>u.role==='parent')||[];
  const parent  = parents.find(p=>p.name===selects[0]?.value) || parents[0];
  const data = {
    teacher_id: currentUser.role==='teacher'?currentUser.id:1,
    parent_id:  parent?.id||2, student_id:1,
    appt_datetime: `${dateInput?.value} ${timeInput?.value||'09:00'}:00`,
    purpose: selects[1]?.value||'IEP Review',
    meeting_type:'in_person', notes: textarea?.value||''
  };
  const result = await apiFetch('/appointments', { method:'POST', body:data });
  if (result?.success) { showToast('Appointment booked!'); closeModal(); loadAppointments(); renderCalendar(); }
}

function showBookingModal() { document.getElementById('modalOverlay').classList.add('show'); }
function closeModal()       { document.getElementById('modalOverlay').classList.remove('show'); }

/* ===================== CALENDAR ===================== */
let calYear = new Date().getFullYear(), calMonth = new Date().getMonth();

// Malaysian Public Holidays 2026 — stored as "YYYY-M-D"
const MY_HOLIDAYS = {
  '2026-1-1':  { label:'New Year\'s Day',     type:'public' },
  '2026-1-29': { label:'Thaipusam',            type:'public' },
  '2026-2-1':  { label:'Federal Territory Day',type:'public' },
  '2026-2-17': { label:'Chinese New Year',     type:'public' },
  '2026-2-18': { label:'CNY (2nd Day)',         type:'public' },
  '2026-3-20': { label:'Hari Raya Aidilfitri', type:'public' },
  '2026-3-21': { label:'Hari Raya (2nd Day)',   type:'public' },
  '2026-5-1':  { label:'Labour Day',           type:'public' },
  '2026-5-13': { label:'Wesak Day',            type:'public' },
  '2026-6-1':  { label:'Agong\'s Birthday',    type:'public' },
  '2026-6-7':  { label:'Hari Raya Haji',       type:'public' },
  '2026-6-28': { label:'Awal Muharram',        type:'public' },
  '2026-8-31': { label:'National Day (Merdeka)',type:'national' },
  '2026-9-6':  { label:'Maulidur Rasul',       type:'public' },
  '2026-9-16': { label:'Malaysia Day',         type:'national' },
  '2026-10-19':{ label:'Deepavali',            type:'public' },
  '2026-12-25':{ label:'Christmas Day',        type:'public' },
};

// School exam / busy periods (ranges stored as objects with start/end)
const BUSY_RANGES = [
  { start:'2026-3-14', end:'2026-3-19', label:'Mid-Term Exam' },
  { start:'2026-6-15', end:'2026-6-19', label:'Year-Mid Exam' },
  { start:'2026-11-2', end:'2026-11-13', label:'Final Exam' },
];

function parseBusyDate(str) {
  // '2026-3-14' → new Date(2026, 2, 14)  (month is 0-indexed)
  const [y,m,d] = str.split('-').map(Number);
  return new Date(y, m-1, d);
}

function isBusy(year, month0, day) {
  const d = new Date(year, month0, day);
  return BUSY_RANGES.find(r => d >= parseBusyDate(r.start) && d <= parseBusyDate(r.end));
}

async function renderCalendar() {
  const months = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  document.getElementById('calTitle').textContent = `${months[calMonth]} ${calYear}`;
  const container = document.getElementById('calDays');
  if (!container) return;

  // Remove old cursor/tooltip before clearing innerHTML
  document.getElementById('calCursor')?.remove();
  document.getElementById('calTooltip')?.remove();
  container.innerHTML = '';

  // Cursor highlight — lives INSIDE container so position:absolute aligns correctly
  const calCursor = document.createElement('div');
  calCursor.id = 'calCursor'; calCursor.className = 'cal-cursor';
  container.appendChild(calCursor);

  // Tooltip — lives inside container as well
  const tooltip = document.createElement('div');
  tooltip.id = 'calTooltip'; tooltip.className = 'cal-tooltip';
  container.appendChild(tooltip);

  const firstDay    = new Date(calYear, calMonth, 1).getDay();
  const daysInMonth = new Date(calYear, calMonth+1, 0).getDate();
  const today       = new Date();

  // Shared helper — positions cursor over any given cell element
  function placeCursor(cell) {
    const elRect  = cell.getBoundingClientRect();
    const boxRect = container.getBoundingClientRect();
    calCursor.style.left   = (elRect.left - boxRect.left) + 'px';
    calCursor.style.top    = (elRect.top  - boxRect.top)  + 'px';
    calCursor.style.width  = elRect.width  + 'px';
    calCursor.style.height = elRect.height + 'px';
    calCursor.style.opacity = '1';
  }

  // Returns the currently selected cell (if any)
  function selectedCell() { return container.querySelector('.cal-day.selected'); }

  for (let i = 0; i < firstDay; i++) {
    const el = document.createElement('div'); el.className = 'cal-day empty'; container.appendChild(el);
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const el = document.createElement('div'); el.className = 'cal-day';
    const key = `${calYear}-${calMonth+1}-${d}`;
    const holiday  = MY_HOLIDAYS[key];
    const busy     = isBusy(calYear, calMonth, d);
    const isToday  = d===today.getDate() && calMonth===today.getMonth() && calYear===today.getFullYear();
    const isWeekend= [0,6].includes(new Date(calYear,calMonth,d).getDay());

    if (isToday)               el.classList.add('today');
    if (isWeekend && !holiday) el.classList.add('weekend');
    if (holiday)               el.classList.add('holiday', `holiday-${holiday.type}`);
    if (busy)                  el.classList.add('busy-day');

    el.innerHTML = `<span class="day-num">${d}</span>`
      + (holiday ? `<span class="day-dot holiday-dot"></span>` : '')
      + (busy    ? `<span class="day-dot busy-dot"></span>`    : '');

    const label = holiday?.label || busy?.label || null;

    el.addEventListener('mouseenter', () => {
      placeCursor(el);
      tooltip.style.opacity = '0';
      if (label) {
        const elRect  = el.getBoundingClientRect();
        const boxRect = container.getBoundingClientRect();
        tooltip.textContent = label;
        tooltip.style.left = (elRect.left - boxRect.left + elRect.width/2) + 'px';
        tooltip.style.top  = (elRect.top  - boxRect.top  - 34) + 'px';
        tooltip.style.opacity = '1';
      }
    });

    el.addEventListener('mouseleave', () => {
      tooltip.style.opacity = '0';
      const sel = selectedCell();
      if (sel) {
        // Snap back to the selected date
        placeCursor(sel);
      } else {
        calCursor.style.opacity = '0';
      }
    });

    el.addEventListener('click', () => {
      container.querySelectorAll('.cal-day.selected').forEach(c => c.classList.remove('selected'));
      el.classList.add('selected');
      placeCursor(el);
      showToast(label ? `${months[calMonth]} ${d}: ${label}` : `${months[calMonth]} ${d}, ${calYear}`);
    });

    container.appendChild(el);
  }

  // Highlight appointment days
  if (currentUser) {
    const appts = await apiFetch(`/appointments?teacher_id=${currentUser.id}`);
    appts?.forEach(a => {
      const ad = new Date(a.appt_datetime);
      if (ad.getMonth()===calMonth && ad.getFullYear()===calYear) {
        const cells = [...container.querySelectorAll('.cal-day:not(.empty)')];
        const cell  = cells[ad.getDate()-1];
        if (cell) cell.classList.add('has-event');
      }
    });
  }
}

function prevMonth() { calMonth--; if(calMonth<0){calMonth=11;calYear--;} renderCalendar(); }
function nextMonth() { calMonth++; if(calMonth>11){calMonth=0;calYear++;} renderCalendar(); }

/* ===================== GALLERY ===================== */
async function loadGallery(category='all') {
  const param = category!=='all' ? `?category=${category}` : '';
  const items = await apiFetch(`/gallery${param}`);
  const grid  = document.getElementById('photoGrid');
  if (!items || !grid) return;

  const isParent = currentUser?.role === 'parent';
  const canManage = currentUser?.role === 'teacher' || currentUser?.role === 'admin';

  const uploadBtn = document.getElementById('uploadPhotoBtn');
  if (uploadBtn) uploadBtn.style.display = isParent ? 'none' : '';

  const grads = ['linear-gradient(135deg,#6366F1,#EC4899)','linear-gradient(135deg,#10B981,#06B6D4)','linear-gradient(135deg,#F59E0B,#EF4444)','linear-gradient(135deg,#8B5CF6,#3B82F6)','linear-gradient(135deg,#EC4899,#F59E0B)','linear-gradient(135deg,#14B8A6,#6366F1)'];

  grid.innerHTML = items.map((item, i) => `
    <div class="photo-card" data-cat="${esc(item.category)}" data-id="${item.id}" onclick="likePhoto(event,this)">
      ${canManage ? `<button class="gallery-delete-btn" onclick="event.stopPropagation();deleteGalleryPhoto(${item.id},this)" title="Delete photo">✕</button>` : ''}
      <div class="photo-img" style="background:${grads[i%grads.length]}">
        ${item.photo_url
          ? `<img src="${item.photo_url}" alt="${esc(item.title)}" loading="lazy" style="width:100%;height:100%;object-fit:cover;position:absolute;inset:0;border-radius:0">`
          : `<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`}
        <div class="photo-overlay"><span class="photo-cat-badge">${cap(item.category)}</span></div>
      </div>
      <div class="photo-info">
        <strong>${esc(item.title)}</strong>
        <p>${esc(item.description||'')} · ${esc(item.teacher_name||'')}</p>
        <div class="photo-likes">
          <button class="like-btn" id="like-btn-${item.id}" onclick="event.stopPropagation();likePhoto(event,this.closest('.photo-card'))">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="rgba(236,72,153,0.4)" stroke="#EC4899" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
          </button>
          <span id="likes-${item.id}">${item.likes}</span> likes
        </div>
      </div>
    </div>`).join('');
}

async function deleteGalleryPhoto(id, btn) {
  if (!confirm('Delete this photo from the gallery?')) return;
  const res = await apiFetch(`/gallery/${id}`, { method: 'DELETE' });
  if (res?.success) {
    btn.closest('.photo-card').remove();
    showToast('Photo deleted');
  } else {
    showToast('Could not delete photo');
  }
}

async function likePhoto(ev, card) {
  if (!card) return;
  const id = card.dataset.id;
  const result = await apiFetch(`/gallery/${id}/like`, { method:'PATCH' });
  if (result?.success) {
    const el = document.getElementById(`likes-${id}`);
    if (el) el.textContent = result.likes;
    const btn = document.getElementById(`like-btn-${id}`);
    if (btn) btn.querySelector('svg').setAttribute('fill','#EC4899');
  }
}

async function filterGallery(cat, btn) {
  document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  await loadGallery(cat);
}

function uploadPhoto() {
  if (!currentUser) { showToast('Please log in first'); return; }
  document.getElementById('uploadModalOverlay').classList.add('show');
}
function closeUploadModal() {
  document.getElementById('uploadModalOverlay').classList.remove('show');
  document.getElementById('uploadPreview').src = '';
  document.getElementById('uploadPreviewWrap').style.display = 'none';
  document.getElementById('uploadForm').reset();
}
function previewUploadImage(input) {
  const file = input.files[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = e => { document.getElementById('uploadPreview').src = e.target.result; document.getElementById('uploadPreviewWrap').style.display = 'block'; };
  reader.readAsDataURL(file);
}
async function submitUpload(e) {
  e.preventDefault(); if (!currentUser) return;
  const fileInput = document.getElementById('uploadFile');
  if (!fileInput.files[0]) { showToast('Please select a photo'); return; }
  const btn = e.target.querySelector('button[type="submit"]');
  btn.disabled = true; btn.textContent = 'Uploading...';
  const fd = new FormData();
  fd.append('photo', fileInput.files[0]);
  fd.append('teacher_id', currentUser.id);
  fd.append('title', document.getElementById('uploadTitle').value || fileInput.files[0].name);
  fd.append('description', document.getElementById('uploadDesc').value || '');
  fd.append('category', document.getElementById('uploadCat').value || 'art');
  try {
    const res  = await fetch(`${API}/upload`, { method:'POST', body:fd });
    const data = await res.json();
    btn.disabled = false; btn.textContent = 'Upload Photo';
    if (data.success) { showToast('Photo uploaded!'); closeUploadModal(); loadGallery(); }
    else showToast('Upload failed');
  } catch(err) { btn.disabled = false; btn.textContent = 'Upload Photo'; showToast('Upload error'); }
}

/* ===================== ADMIN DASHBOARD ===================== */
let allAdminUsers = [];

async function loadAdminDashboard() {
  if (!currentUser) return;

  // Update sidebar user info
  const su = document.getElementById('adminSidebarUser');
  if (su) su.innerHTML = `<div class="sidebar-avatar" style="background:linear-gradient(135deg,#EF4444,#F97316)">${initials(currentUser.name)}</div><div><strong>${esc(currentUser.name)}</strong><small>Administrator</small></div>`;

  // Load KPIs
  const stats = await apiFetch('/admin/stats');
  if (stats) {
    document.getElementById('adminStatUsers').textContent    = stats.total_users;
    document.getElementById('adminStatStudents').textContent = stats.total_students;
    document.getElementById('adminStatMessages').textContent = stats.total_messages;
    document.getElementById('adminStatAppts').textContent    = stats.total_appointments;
    document.getElementById('adminStatGallery').textContent  = stats.total_gallery;
    document.getElementById('adminStatReports').textContent  = stats.total_reports;
  }

  // Load default tab
  showAdminTab('users');
}

function showAdminTab(tab) {
  document.querySelectorAll('.admin-tab').forEach((t, i) => {
    const tabs = ['users','appointments','students','gallery','contact'];
    t.classList.toggle('active', tabs[i] === tab);
  });
  document.querySelectorAll('.admin-panel').forEach(p => p.classList.remove('active'));
  document.getElementById(`adminPanel-${tab}`)?.classList.add('active');

  if (tab === 'users')        loadAdminUsers();
  if (tab === 'appointments') loadAdminAppointments();
  if (tab === 'students')     loadAdminStudents();
  if (tab === 'gallery')      loadAdminGallery();
  if (tab === 'contact')      loadAdminContact();
}

async function loadAdminUsers() {
  const users = await apiFetch('/users');
  if (!users) return;
  allAdminUsers = users;
  renderAdminUsers(users);
}

function renderAdminUsers(users) {
  const el = document.getElementById('adminUserTable');
  if (!el) return;
  el.innerHTML = `
    <table class="admin-table">
      <thead><tr>
        <th>#</th><th>Name</th><th>Email</th><th>Role</th><th>Action</th>
      </tr></thead>
      <tbody>
        ${users.map(u => `
          <tr>
            <td>${u.id}</td>
            <td><div style="display:flex;align-items:center;gap:0.6rem">
              <div style="width:32px;height:32px;border-radius:50%;background:${avatarGrad(u.id)};display:flex;align-items:center;justify-content:center;font-weight:700;font-size:0.75rem">${u.avatar||initials(u.name)}</div>
              ${esc(u.name)}
            </div></td>
            <td style="color:var(--text-muted)">${esc(u.email)}</td>
            <td><span class="role-pill ${u.role}">${cap(u.role)}</span></td>
            <td>
              <select class="glass-select" style="padding:0.25rem 0.5rem;font-size:0.8rem;margin-right:0.5rem" onchange="changeUserRole(${u.id},this.value)">
                <option value="teacher" ${u.role==='teacher'?'selected':''}>Teacher</option>
                <option value="parent"  ${u.role==='parent'?'selected':''}>Parent</option>
                <option value="admin"   ${u.role==='admin'?'selected':''}>Admin</option>
              </select>
              ${u.id !== currentUser.id ? `<button class="btn-danger-sm" onclick="deleteUser(${u.id},'${esc(u.name)}')">Remove</button>` : '<span style="font-size:0.75rem;color:var(--text-muted)">(You)</span>'}
            </td>
          </tr>`).join('')}
      </tbody>
    </table>`;
}

function filterAdminUsers(val) {
  const filtered = allAdminUsers.filter(u =>
    u.name.toLowerCase().includes(val.toLowerCase()) ||
    u.email.toLowerCase().includes(val.toLowerCase()) ||
    u.role.toLowerCase().includes(val.toLowerCase())
  );
  renderAdminUsers(filtered);
}

async function changeUserRole(userId, newRole) {
  const result = await apiFetch(`/admin/users/${userId}/role`, { method:'PATCH', body:{ role: newRole } });
  if (result?.success) { showToast('Role updated successfully'); loadAdminUsers(); }
}

async function deleteUser(userId, name) {
  if (!confirm(`Remove user "${name}" from the system? This cannot be undone.`)) return;
  const result = await apiFetch(`/admin/users/${userId}`, { method:'DELETE' });
  if (result?.success) { showToast(`${name} removed`); loadAdminUsers(); }
}

async function loadAdminAppointments() {
  const appts = await apiFetch('/admin/appointments');
  const el = document.getElementById('adminApptTable');
  if (!appts || !el) return;
  if (!appts.length) { el.innerHTML = '<p class="muted" style="padding:1rem">No appointments found.</p>'; return; }
  el.innerHTML = `
    <table class="admin-table">
      <thead><tr><th>Date & Time</th><th>Teacher</th><th>Parent</th><th>Student</th><th>Purpose</th><th>Status</th><th>Action</th></tr></thead>
      <tbody>
        ${appts.map(a => {
          const d = new Date(a.appt_datetime);
          const isPending   = a.status === 'pending';
          const isConfirmed = a.status === 'confirmed';
          const isCancelled = a.status === 'cancelled';
          const actionBtns = isPending
            ? `<button class="btn-approve" onclick="updateApptStatus(${a.id},'confirmed')">✓ Approve</button>
               <button class="btn-decline" onclick="updateApptStatus(${a.id},'cancelled')">✕ Decline</button>`
            : isConfirmed
              ? `<button class="btn-decline" onclick="updateApptStatus(${a.id},'cancelled')">✕ Cancel</button>`
              : isCancelled
                ? `<button class="btn-approve" onclick="updateApptStatus(${a.id},'confirmed')">↩ Restore</button>`
                : '<span style="color:var(--text-muted);font-size:0.78rem">Completed</span>';
          return `<tr id="appt-row-${a.id}">
            <td>${d.toLocaleDateString('en-MY',{day:'numeric',month:'short',year:'numeric'})} <span style="color:var(--text-muted)">${formatTime(a.appt_datetime)}</span></td>
            <td>${esc(a.teacher_name||'—')}</td>
            <td>${esc(a.parent_name||'—')}</td>
            <td>${esc(a.student_name||'—')}</td>
            <td>${esc(a.purpose||'—')}</td>
            <td><span class="sched-badge" style="background:rgba(${statusRGB(a.status)},0.2);color:rgb(${statusRGB(a.status)})">${cap(a.status)}</span></td>
            <td class="appt-actions">${actionBtns}</td>
          </tr>`;
        }).join('')}
      </tbody>
    </table>`;
}

async function updateApptStatus(id, status) {
  const result = await apiFetch(`/appointments/${id}`, { method:'PATCH', body:{ status } });
  if (result?.success) {
    const label = status === 'confirmed' ? 'Approved' : status === 'cancelled' ? 'Declined' : cap(status);
    showToast(`Appointment ${label}`);
    loadAdminAppointments();
  }
}

async function loadAdminStudents() {
  const students = await apiFetch('/students');
  const el = document.getElementById('adminStudentTable');
  if (!students || !el) return;
  el.innerHTML = `
    <table class="admin-table">
      <thead><tr><th>#</th><th>Name</th><th>Condition</th><th>Age</th><th>Parent</th><th>Teacher</th><th>IEP Progress</th></tr></thead>
      <tbody>
        ${students.map(s => `<tr>
          <td>${s.id}</td>
          <td><strong>${esc(s.name)}</strong></td>
          <td><span class="condition-badge">${esc(s.condition||'—')}</span></td>
          <td>${s.age||'—'}</td>
          <td>${esc(s.parent_name||'—')}</td>
          <td>${esc(s.teacher_name||'—')}</td>
          <td>
            <div style="display:flex;align-items:center;gap:0.5rem">
              <div class="prog-bar" style="flex:1;margin:0"><div class="prog-fill" style="width:${s.iep_progress}%;background:${avatarGrad(s.id)}"></div></div>
              <span style="font-size:0.78rem;font-weight:700;min-width:32px">${s.iep_progress}%</span>
            </div>
          </td>
        </tr>`).join('')}
      </tbody>
    </table>`;
}

async function loadAdminGallery() {
  const items = await apiFetch('/gallery');
  const el = document.getElementById('adminGalleryGrid');
  if (!items || !el) return;
  const grads = ['linear-gradient(135deg,#6366F1,#EC4899)','linear-gradient(135deg,#10B981,#06B6D4)','linear-gradient(135deg,#F59E0B,#EF4444)','linear-gradient(135deg,#8B5CF6,#3B82F6)','linear-gradient(135deg,#EC4899,#F59E0B)','linear-gradient(135deg,#14B8A6,#6366F1)'];
  el.innerHTML = items.map((item, i) => `
    <div class="photo-card">
      <button class="gallery-delete-btn" onclick="event.stopPropagation();deleteGalleryPhotoAdmin(${item.id},this)" title="Delete photo">✕</button>
      <div class="photo-img" style="background:${grads[i%grads.length]}">
        ${item.photo_url ? `<img src="${item.photo_url}" alt="${esc(item.title)}" loading="lazy" style="width:100%;height:100%;object-fit:cover;position:absolute;inset:0;border-radius:0">` : ''}
        <div class="photo-overlay"><span class="photo-cat-badge">${cap(item.category)}</span></div>
      </div>
      <div class="photo-info">
        <strong>${esc(item.title)}</strong>
        <p>${esc(item.teacher_name||'')} · ${item.likes} likes</p>
      </div>
    </div>`).join('');
}

async function deleteGalleryPhotoAdmin(id, btn) {
  if (!confirm('Delete this photo from the gallery?')) return;
  const res = await apiFetch(`/gallery/${id}`, { method: 'DELETE' });
  if (res?.success) {
    btn.closest('.photo-card').remove();
    showToast('Photo deleted');
  } else {
    showToast('Could not delete photo');
  }
}

/* ===================== ADMIN CONTACT ===================== */
async function loadAdminContact() {
  const msgs = await apiFetch('/admin/contact');
  const el = document.getElementById('adminContactTable');
  if (!el) return;
  if (!msgs?.length) { el.innerHTML = '<p style="opacity:0.5;text-align:center;padding:2rem">No contact messages yet.</p>'; return; }

  const unread = msgs.filter(m => !m.is_read).length;
  const badge = document.getElementById('contactBadge');
  if (badge) { badge.textContent = unread; badge.style.display = unread ? 'inline' : 'none'; }

  el.innerHTML = `<table class="admin-table"><thead><tr>
    <th>Name</th><th>Email</th><th>Subject</th><th>Message</th><th>Date</th><th>Action</th>
  </tr></thead><tbody>
  ${msgs.map(m => `<tr style="${m.is_read ? '' : 'background:rgba(99,102,241,0.08)'}">
    <td><strong>${esc(m.full_name)}</strong>${m.is_read ? '' : ' <span style="color:#6366F1;font-size:0.7rem">NEW</span>'}</td>
    <td>${esc(m.email)}</td>
    <td>${esc(m.subject||'—')}</td>
    <td style="max-width:250px;white-space:normal">${esc(m.message)}</td>
    <td style="white-space:nowrap;font-size:0.8rem">${m.created_at?.slice(0,16)||''}</td>
    <td style="white-space:nowrap">
      ${!m.is_read ? `<button class="btn-approve" onclick="markContactRead(${m.id},this)">Mark Read</button>` : ''}
      <button class="btn-danger-sm" onclick="deleteContact(${m.id},this)">Delete</button>
    </td>
  </tr>`).join('')}
  </tbody></table>`;
}

async function markContactRead(id, btn) {
  const res = await apiFetch(`/admin/contact/${id}/read`, { method: 'PATCH' });
  if (res?.success) loadAdminContact();
}

async function deleteContact(id, btn) {
  if (!confirm('Delete this message?')) return;
  const res = await apiFetch(`/admin/contact/${id}`, { method: 'DELETE' });
  if (res?.success) { btn.closest('tr').remove(); showToast('Message deleted'); }
}

/* ===================== STUDENTS ===================== */
async function loadStudents() {
  const students = await apiFetch('/students');
  const container = document.querySelector('#page-students .student-cards');
  if (!students || !container) return;
  container.innerHTML = students.map((s,i) => `
    <div class="student-profile-card" onclick="viewStudent(${s.id},'${esc(s.name)}')">
      <div class="profile-header" style="background:${avatarGrad(s.id)}">
        <div class="profile-avatar-lg">${initials(s.name)}</div>
      </div>
      <div class="profile-body">
        <h3>${esc(s.name)}</h3>
        <span class="condition-badge">${esc(s.condition||'—')}</span>
        <div class="profile-meta"><span>Age: ${s.age||'—'}</span><span>IC: ${s.ic_number||'—'}</span></div>
        <div class="profile-meta"><span>Parent: ${esc(s.parent_name||'—')}</span></div>
        <div class="iep-mini"><strong>IEP Progress: ${s.iep_progress}%</strong>
          <div class="prog-bar"><div class="prog-fill" style="width:${s.iep_progress}%;background:${avatarGrad(s.id)}"></div></div>
        </div>
        <div class="profile-actions">
          <button class="btn-ghost-sm" onclick="event.stopPropagation();goChat(${s.parent_id})">Message Parent</button>
          <button class="btn-ghost-sm" onclick="event.stopPropagation();viewStudent(${s.id},'${esc(s.name)}')">View Report</button>
        </div>
      </div>
    </div>`).join('');
}

async function viewStudent(id, name) {
  showToast(`Loading ${name}'s profile...`);
  showPage('progress');
  setTimeout(() => loadStudentProgress(id), 300);
}

/* ===================== CONTACT FORM ===================== */
function submitContact(e) {
  e.preventDefault();
  showToast("Message sent! We'll reply within 24 hours.");
  e.target.reset();
}

/* ===================== TOAST ===================== */
async function deleteMessage(id, btn) {
  if (!confirm('Delete this message?')) return;
  const res = await apiFetch(`/messages/${id}`, { method: 'DELETE', body: { user_id: currentUser.id } });
  if (res?.success) {
    btn.closest('.msg-bubble').remove();
  } else {
    showToast('Could not delete message');
  }
}

async function submitContact(e) {
  e.preventDefault();
  const form = e.target;
  const full_name = form.querySelector('input[type="text"]').value.trim();
  const email    = form.querySelector('input[type="email"]').value.trim();
  const subject  = form.querySelectorAll('input[type="text"]')[1]?.value.trim() || form.querySelector('input[placeholder="How can we help?"]')?.value.trim() || '';
  const message  = form.querySelector('textarea').value.trim();
  if (!full_name || !email || !message) { showToast('Please fill in all required fields'); return; }
  const btn = form.querySelector('button[type="submit"]');
  btn.disabled = true; btn.textContent = 'Sending...';
  const res = await apiFetch('/contact', { method: 'POST', body: { full_name, email, subject, message } });
  btn.disabled = false; btn.textContent = 'Send Message';
  if (res?.success) { showToast('Message sent to admin!'); form.reset(); }
  else showToast('Failed to send message. Please try again.');
}

function openLightbox(url) {
  let lb = document.getElementById('lightbox');
  if (!lb) {
    lb = document.createElement('div');
    lb.id = 'lightbox';
    lb.innerHTML = `<button onclick="closeLightbox()" class="lb-close">✕</button><img id="lbImg" src="">`;
    lb.addEventListener('click', e => { if (e.target === lb) closeLightbox(); });
    document.body.appendChild(lb);
  }
  document.getElementById('lbImg').src = url;
  lb.style.display = 'flex';
  document.body.style.overflow = 'hidden';
}
function closeLightbox() {
  const lb = document.getElementById('lightbox');
  if (lb) lb.style.display = 'none';
  document.body.style.overflow = '';
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeLightbox(); });

let toastTimer;
function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3500);
}

/* ===================== NAV ===================== */
function toggleMenu() { document.getElementById('navLinks').classList.toggle('open'); }

/* ===================== HELPERS ===================== */
function esc(t)  { if(!t) return ''; return String(t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function initials(n) { return n?.split(' ').map(w=>w[0]).slice(0,2).join('').toUpperCase()||'?'; }
function cap(s)  { return s?s.charAt(0).toUpperCase()+s.slice(1):''; }
function statusRGB(s) { return {confirmed:'99,102,241',pending:'245,158,11',completed:'16,185,129',cancelled:'239,68,68'}[s]||'99,102,241'; }
function avatarGrad(id) { const g=[['#6366F1','#8B5CF6'],['#10B981','#059669'],['#F59E0B','#EF4444'],['#06B6D4','#3B82F6'],['#EC4899','#8B5CF6'],['#14B8A6','#6366F1']]; const p=g[id%g.length]; return `linear-gradient(135deg,${p[0]},${p[1]})`; }
function timeAgo(dt) {
  if (!dt) return '';
  const diff = Date.now()-new Date(dt).getTime(), m=Math.floor(diff/60000);
  if (m<1) return 'Just now'; if (m<60) return m+'m ago';
  const h=Math.floor(m/60); if (h<24) return h+'h ago';
  return Math.floor(h/24)+'d ago';
}
function formatTime(dt)     { if(!dt) return ''; return new Date(dt).toLocaleTimeString('en-MY',{hour:'2-digit',minute:'2-digit'}); }
function formatDateTime(dt) { if(!dt) return ''; return new Date(dt).toLocaleString('en-MY',{hour:'2-digit',minute:'2-digit',month:'short',day:'numeric'}); }

/* ===================== INIT ===================== */
document.addEventListener('DOMContentLoaded', () => {
  if (currentUser) {
    showToast(`Welcome back, ${currentUser.name.split(' ')[0]}!`);
    if (currentUser.role==='parent') showPage('dashboard-parent');
    else if (currentUser.role==='admin') showPage('dashboard-admin');
    else showPage('dashboard-teacher');
  } else {
    showPage('home');
  }

  // Scroll animations
  const obs = new IntersectionObserver(entries => {
    entries.forEach(e => { if(e.isIntersecting){e.target.style.opacity='1';e.target.style.transform='translateY(0)';} });
  }, { threshold:0.1 });
  document.querySelectorAll('.feat-card,.testi-card,.step-card,.glass-card').forEach(el => {
    el.style.opacity='0'; el.style.transform='translateY(24px)'; el.style.transition='opacity 0.5s ease,transform 0.5s ease';
    obs.observe(el);
  });
});
