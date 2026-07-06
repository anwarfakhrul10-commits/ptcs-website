const express = require('express');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const cors = require('cors');
const path = require('path');
const multer = require('multer');
const fs = require('fs');

// Ensure uploads directory exists
const UPLOADS_DIR = path.join(__dirname, 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR);

// Multer storage — keep original extension
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `file_${Date.now()}${ext}`);
  }
});
// Gallery upload (images only)
const uploadImage = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only image files are allowed'));
  }
});
// Message file upload (any file)
const uploadFile = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 }
});

const app = express();
const PORT = 4040;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname)));
app.use('/uploads', express.static(UPLOADS_DIR));

// ===================== DATABASE SETUP =====================
const db = new Database(path.join(__dirname, 'ptcs.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ===================== SCHEMA =====================
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('teacher','parent','admin')),
    avatar TEXT,
    class TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS students (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    age INTEGER,
    ic_number TEXT,
    condition TEXT,
    class_name TEXT,
    parent_id INTEGER REFERENCES users(id),
    teacher_id INTEGER REFERENCES users(id),
    iep_progress INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sender_id INTEGER NOT NULL REFERENCES users(id),
    receiver_id INTEGER NOT NULL REFERENCES users(id),
    content TEXT NOT NULL,
    file_url TEXT,
    file_name TEXT,
    file_type TEXT,
    is_read INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS progress_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL REFERENCES students(id),
    teacher_id INTEGER NOT NULL REFERENCES users(id),
    report_date DATE NOT NULL,
    mood TEXT,
    communication_score INTEGER,
    social_score INTEGER,
    motor_score INTEGER,
    academic_score INTEGER,
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS iep_goals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL REFERENCES students(id),
    goal_text TEXT NOT NULL,
    current_pct INTEGER DEFAULT 0,
    target_pct INTEGER DEFAULT 100,
    target_date DATE,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS behavior_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL REFERENCES students(id),
    log_date DATE NOT NULL,
    period TEXT,
    behavior_type TEXT CHECK(behavior_type IN ('positive','neutral','needs_support')),
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS appointments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    teacher_id INTEGER NOT NULL REFERENCES users(id),
    parent_id INTEGER NOT NULL REFERENCES users(id),
    student_id INTEGER REFERENCES students(id),
    appt_datetime DATETIME NOT NULL,
    purpose TEXT,
    meeting_type TEXT DEFAULT 'in_person',
    status TEXT DEFAULT 'pending' CHECK(status IN ('pending','confirmed','completed','cancelled')),
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS gallery (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    teacher_id INTEGER NOT NULL REFERENCES users(id),
    title TEXT NOT NULL,
    description TEXT,
    category TEXT,
    photo_url TEXT,
    likes INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS gallery_comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    gallery_id INTEGER NOT NULL REFERENCES gallery(id),
    user_id INTEGER NOT NULL REFERENCES users(id),
    comment TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS contact_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL,
    subject TEXT,
    message TEXT NOT NULL,
    is_read INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

// ===================== SEED DATA =====================
function seedData() {
  const userCount = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  if (userCount > 0) return;

  const hash = (pw) => bcrypt.hashSync(pw, 10);

  // Users
  const insertUser = db.prepare('INSERT INTO users (name, email, password, role, class, avatar) VALUES (?,?,?,?,?,?)');
  insertUser.run('Amirah Tan', 'teacher@ptcs.my', hash('teacher123'), 'teacher', '6A', 'AT');
  insertUser.run('Razif Hassan', 'parent1@ptcs.my', hash('parent123'), 'parent', null, 'RH');
  insertUser.run('Nor Khatijah', 'parent2@ptcs.my', hash('parent123'), 'parent', null, 'NK');
  insertUser.run('Ahmad Mustafa', 'parent3@ptcs.my', hash('parent123'), 'parent', null, 'AM');
  insertUser.run('Siti Rashidah', 'parent4@ptcs.my', hash('parent123'), 'parent', null, 'SR');
  insertUser.run('Admin PTCS', 'admin@ptcs.my', hash('admin123'), 'admin', null, 'AD');

  // Students
  const insertStudent = db.prepare('INSERT INTO students (name, age, ic_number, condition, class_name, parent_id, teacher_id, iep_progress) VALUES (?,?,?,?,?,?,?,?)');
  insertStudent.run('Ahmad Hairul', 12, '140302-XX-XXXX', 'Autism Spectrum Disorder', '6A', 2, 1, 72);
  insertStudent.run('Nur Insyirah', 11, '150514-XX-XXXX', 'Down Syndrome', '6A', 5, 1, 85);
  insertStudent.run('Muhammad Farhan', 13, '130828-XX-XXXX', 'ADHD', '6A', 4, 1, 60);
  insertStudent.run('Azlan Hafizi', 12, '140710-XX-XXXX', 'Cerebral Palsy', '6A', 3, 1, 55);

  // IEP Goals
  const insertGoal = db.prepare('INSERT INTO iep_goals (student_id, goal_text, current_pct, target_pct, target_date) VALUES (?,?,?,?,?)');
  insertGoal.run(1, 'Can identify 5 colors', 85, 90, '2026-08-31');
  insertGoal.run(1, 'Can count 1–10', 70, 80, '2026-08-31');
  insertGoal.run(1, 'Communicates needs verbally', 60, 75, '2026-08-31');
  insertGoal.run(1, 'Participates in group activities', 78, 85, '2026-08-31');
  insertGoal.run(2, 'Recognizes own name in writing', 90, 95, '2026-08-31');
  insertGoal.run(2, 'Can sort objects by shape', 80, 90, '2026-08-31');
  insertGoal.run(3, 'Stays on task for 10 minutes', 65, 80, '2026-08-31');
  insertGoal.run(3, 'Raises hand before speaking', 55, 75, '2026-08-31');

  // Progress Reports
  const insertReport = db.prepare('INSERT INTO progress_reports (student_id, teacher_id, report_date, mood, communication_score, social_score, motor_score, academic_score, notes) VALUES (?,?,?,?,?,?,?,?,?)');
  insertReport.run(1, 1, '2026-06-15', 'Good', 8, 7, 8, 6, 'Ahmad had a great session today! He successfully completed his color-sorting activity and participated well in group circle time. Keep practicing counting at home.');
  insertReport.run(1, 1, '2026-06-14', 'Excellent', 9, 8, 8, 7, 'Outstanding day. Ahmad initiated conversation twice during snack time!');
  insertReport.run(2, 1, '2026-06-15', 'Excellent', 9, 9, 7, 8, 'Nur Insyirah was very engaged during story time. She recognized 4 out of 5 letters today.');
  insertReport.run(3, 1, '2026-06-15', 'Fair', 6, 5, 7, 6, 'Farhan needed extra support during transitions. Recommend consistent routine at home.');

  // Behavior Logs
  const insertBehav = db.prepare('INSERT INTO behavior_logs (student_id, log_date, period, behavior_type, notes) VALUES (?,?,?,?,?)');
  const days = ['2026-06-09','2026-06-10','2026-06-11','2026-06-12','2026-06-13'];
  const types = ['positive','positive','neutral','positive','positive'];
  const notes = ['Excellent engagement','Meltdown during transition','Best day this week!','Good overall','Happy and cooperative'];
  days.forEach((d,i) => insertBehav.run(1, d, 'Morning', types[i], notes[i]));

  // Messages
  const insertMsg = db.prepare('INSERT INTO messages (sender_id, receiver_id, content, is_read, created_at) VALUES (?,?,?,?,?)');
  insertMsg.run(2, 1, 'Assalamualaikum Cikgu Amirah, macam mana Ahmad hari ini?', 0, '2026-06-15 09:12:00');
  insertMsg.run(1, 2, 'Waalaikumsalam Encik Razif! Ahmad sangat baik hari ini. Dia berjaya siapkan aktiviti menyusun warna dengan baik.', 1, '2026-06-15 09:15:00');
  insertMsg.run(2, 1, 'Alhamdulillah! Terima kasih banyak-banyak. Boleh saya tahu aktiviti apa yang patut saya buat dengan dia di rumah?', 0, '2026-06-15 09:18:00');
  insertMsg.run(1, 2, 'Saya cadangkan latihan mengira 1-10 dengan benda-benda di rumah. Juga, teruskan latihan bercakap dengan Ahmad setiap hari.', 1, '2026-06-15 09:20:00');
  insertMsg.run(2, 1, 'Boleh saya jumpa Cikgu minggu depan untuk bincang lebih lanjut tentang IEP Ahmad?', 0, '2026-06-15 10:45:00');
  insertMsg.run(5, 1, 'Thank you for today\'s progress report!', 0, '2026-06-15 11:00:00');
  insertMsg.run(4, 1, 'Can we reschedule Monday\'s meeting?', 1, '2026-06-14 14:30:00');

  // Appointments
  const insertAppt = db.prepare('INSERT INTO appointments (teacher_id, parent_id, student_id, appt_datetime, purpose, meeting_type, status) VALUES (?,?,?,?,?,?,?)');
  insertAppt.run(1, 2, 1, '2026-06-15 09:00:00', 'Ahmad\'s IEP Review Q3', 'in_person', 'confirmed');
  insertAppt.run(1, 5, 2, '2026-06-15 14:00:00', 'Nur Insyirah Quarterly Review', 'in_person', 'pending');
  insertAppt.run(1, 4, 3, '2026-06-18 10:00:00', 'Farhan Progress Discussion', 'virtual', 'confirmed');
  insertAppt.run(1, 3, 4, '2026-06-22 09:30:00', 'Azlan General Meeting', 'in_person', 'pending');

  // Gallery — with picsum cover images
  const insertGallery = db.prepare('INSERT INTO gallery (teacher_id, title, description, category, photo_url, likes) VALUES (?,?,?,?,?,?)');
  insertGallery.run(1, 'Finger Painting Session',  'Students explored colors through finger painting',        'art',     'https://loremflickr.com/600/400/children,painting,art?lock=1',      12);
  insertGallery.run(1, 'Ball Games Activity',       'Outdoor PE — students practiced throwing and catching',  'pe',      'https://loremflickr.com/600/400/children,ball,playground?lock=2',   18);
  insertGallery.run(1, 'Group Circle Time',         'Morning circle — sharing and listening practice',        'social',  'https://loremflickr.com/600/400/children,classroom,circle?lock=3',  24);
  insertGallery.run(1, 'Story Reading Time',        'Interactive story session with props',                   'learning','https://loremflickr.com/600/400/children,reading,book?lock=4',     20);
  insertGallery.run(1, 'Coloring Activity',         'Fine motor skills through guided coloring',              'art',     'https://loremflickr.com/600/400/children,drawing,crayon?lock=5',   15);
  insertGallery.run(1, 'Snack Time Together',       'Social skills practice during snack',                    'social',  'https://loremflickr.com/600/400/children,eating,snack?lock=6',     28);

  console.log('✅ Database seeded with sample data');
}

seedData();

// ===================== API ROUTES =====================

// --- AUTH ---
app.post('/api/login', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Please fill in all fields', code: 'MISSING_FIELDS' });

  const user = db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').get(email.trim());
  if (!user) return res.status(404).json({ error: `No account found for "${email}". Please register or contact your school admin.`, code: 'EMAIL_NOT_FOUND' });
  if (!bcrypt.compareSync(password, user.password)) return res.status(401).json({ error: 'Incorrect password. Please try again.', code: 'WRONG_PASSWORD' });

  const { password: _, ...safeUser } = user;
  res.json({ success: true, user: safeUser });
});

// --- PHOTO UPLOAD ---
app.post('/api/upload', uploadImage.single('photo'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  const { teacher_id, title, description, category } = req.body;
  const photo_url = `/uploads/${req.file.filename}`;
  const result = db.prepare('INSERT INTO gallery (teacher_id, title, description, category, photo_url) VALUES (?,?,?,?,?)').run(teacher_id || 1, title || req.file.originalname, description || '', category || 'art', photo_url);
  res.json({ success: true, id: result.lastInsertRowid, photo_url });
});

// --- GALLERY by ID ---
app.get('/api/gallery/:id', (req, res) => {
  const item = db.prepare('SELECT g.*, u.name as teacher_name FROM gallery g JOIN users u ON g.teacher_id = u.id WHERE g.id = ?').get(req.params.id);
  if (!item) return res.status(404).json({ error: 'Not found' });
  res.json(item);
});

// --- USERS ---
app.get('/api/users', (req, res) => {
  const users = db.prepare('SELECT id, name, email, role, class, avatar FROM users').all();
  res.json(users);
});

// All contacts a user can message (everyone except themselves)
app.get('/api/users/contacts/:userId', (req, res) => {
  const uid = req.params.userId;
  const contacts = db.prepare(`
    SELECT u.id, u.name, u.email, u.role, u.avatar,
      (SELECT content FROM messages
        WHERE (sender_id=u.id AND receiver_id=?) OR (sender_id=? AND receiver_id=u.id)
        ORDER BY created_at DESC LIMIT 1) as last_message,
      (SELECT created_at FROM messages
        WHERE (sender_id=u.id AND receiver_id=?) OR (sender_id=? AND receiver_id=u.id)
        ORDER BY created_at DESC LIMIT 1) as last_time,
      (SELECT COUNT(*) FROM messages WHERE sender_id=u.id AND receiver_id=? AND is_read=0) as unread_count
    FROM users u WHERE u.id != ?
    ORDER BY last_time DESC NULLS LAST, u.name ASC
  `).all(uid,uid,uid,uid,uid,uid);
  res.json(contacts);
});

// --- STUDENTS ---
app.get('/api/students', (req, res) => {
  const rows = db.prepare(`
    SELECT s.*,
      u_parent.name as parent_name, u_parent.email as parent_email,
      u_teacher.name as teacher_name
    FROM students s
    LEFT JOIN users u_parent ON s.parent_id = u_parent.id
    LEFT JOIN users u_teacher ON s.teacher_id = u_teacher.id
  `).all();
  res.json(rows);
});

app.get('/api/students/:id', (req, res) => {
  const student = db.prepare(`
    SELECT s.*, u_parent.name as parent_name, u_teacher.name as teacher_name
    FROM students s
    LEFT JOIN users u_parent ON s.parent_id = u_parent.id
    LEFT JOIN users u_teacher ON s.teacher_id = u_teacher.id
    WHERE s.id = ?
  `).get(req.params.id);
  if (!student) return res.status(404).json({ error: 'Student not found' });
  const goals = db.prepare('SELECT * FROM iep_goals WHERE student_id = ?').all(req.params.id);
  res.json({ ...student, goals });
});

app.post('/api/students', (req, res) => {
  const { name, age, ic_number, condition, class_name, parent_id, teacher_id } = req.body;
  const result = db.prepare('INSERT INTO students (name, age, ic_number, condition, class_name, parent_id, teacher_id) VALUES (?,?,?,?,?,?,?)').run(name, age, ic_number, condition, class_name, parent_id, teacher_id);
  res.json({ success: true, id: result.lastInsertRowid });
});

// --- MESSAGES ---
app.get('/api/messages', (req, res) => {
  const { user1, user2 } = req.query;
  const msgs = db.prepare(`
    SELECT m.*,
      s.name as sender_name, s.avatar as sender_avatar,
      r.name as receiver_name
    FROM messages m
    JOIN users s ON m.sender_id = s.id
    JOIN users r ON m.receiver_id = r.id
    WHERE (m.sender_id = ? AND m.receiver_id = ?) OR (m.sender_id = ? AND m.receiver_id = ?)
    ORDER BY m.created_at ASC
  `).all(user1, user2, user2, user1);
  res.json(msgs);
});

app.get('/api/messages/conversations/:userId', (req, res) => {
  const convs = db.prepare(`
    SELECT DISTINCT
      CASE WHEN m.sender_id = ? THEN m.receiver_id ELSE m.sender_id END as other_id,
      u.name, u.avatar, u.role,
      (SELECT content FROM messages WHERE (sender_id = ? AND receiver_id = u.id) OR (sender_id = u.id AND receiver_id = ?) ORDER BY created_at DESC LIMIT 1) as last_message,
      (SELECT created_at FROM messages WHERE (sender_id = ? AND receiver_id = u.id) OR (sender_id = u.id AND receiver_id = ?) ORDER BY created_at DESC LIMIT 1) as last_time,
      (SELECT COUNT(*) FROM messages WHERE sender_id = u.id AND receiver_id = ? AND is_read = 0) as unread_count
    FROM messages m
    JOIN users u ON u.id = CASE WHEN m.sender_id = ? THEN m.receiver_id ELSE m.sender_id END
    WHERE m.sender_id = ? OR m.receiver_id = ?
    ORDER BY last_time DESC
  `).all(req.params.userId, req.params.userId, req.params.userId, req.params.userId, req.params.userId, req.params.userId, req.params.userId, req.params.userId, req.params.userId);
  res.json(convs);
});

app.post('/api/messages', (req, res) => {
  const { sender_id, receiver_id, content } = req.body;
  if (!content?.trim()) return res.status(400).json({ error: 'Message cannot be empty' });
  const result = db.prepare('INSERT INTO messages (sender_id, receiver_id, content) VALUES (?,?,?)').run(sender_id, receiver_id, content.trim());
  const msg = db.prepare(`SELECT m.*, s.name as sender_name, s.avatar as sender_avatar FROM messages m JOIN users s ON m.sender_id=s.id WHERE m.id=?`).get(result.lastInsertRowid);
  res.json(msg);
});

// Send file in message
app.post('/api/messages/file', uploadFile.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  const { sender_id, receiver_id } = req.body;
  const file_url  = `/uploads/${req.file.filename}`;
  const file_name = req.file.originalname;
  const file_type = req.file.mimetype;
  const content   = `📎 ${file_name}`;
  const result = db.prepare('INSERT INTO messages (sender_id,receiver_id,content,file_url,file_name,file_type) VALUES (?,?,?,?,?,?)').run(sender_id, receiver_id, content, file_url, file_name, file_type);
  const msg = db.prepare(`SELECT m.*, s.name as sender_name, s.avatar as sender_avatar FROM messages m JOIN users s ON m.sender_id=s.id WHERE m.id=?`).get(result.lastInsertRowid);
  res.json(msg);
});

app.patch('/api/messages/read', (req, res) => {
  const { sender_id, receiver_id } = req.body;
  db.prepare('UPDATE messages SET is_read = 1 WHERE sender_id = ? AND receiver_id = ?').run(sender_id, receiver_id);
  res.json({ success: true });
});

app.delete('/api/messages/:id', (req, res) => {
  const { user_id } = req.body;
  const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(req.params.id);
  if (!msg) return res.status(404).json({ error: 'Not found' });
  if (msg.sender_id !== user_id) return res.status(403).json({ error: 'Forbidden' });
  db.prepare('DELETE FROM messages WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// --- PROGRESS REPORTS ---
app.get('/api/progress', (req, res) => {
  const { student_id } = req.query;
  const q = student_id
    ? db.prepare('SELECT p.*, s.name as student_name, u.name as teacher_name FROM progress_reports p JOIN students s ON p.student_id = s.id JOIN users u ON p.teacher_id = u.id WHERE p.student_id = ? ORDER BY p.report_date DESC').all(student_id)
    : db.prepare('SELECT p.*, s.name as student_name, u.name as teacher_name FROM progress_reports p JOIN students s ON p.student_id = s.id JOIN users u ON p.teacher_id = u.id ORDER BY p.report_date DESC').all();
  res.json(q);
});

app.post('/api/progress', (req, res) => {
  const { student_id, teacher_id, report_date, mood, communication_score, social_score, motor_score, academic_score, notes } = req.body;
  const result = db.prepare('INSERT INTO progress_reports (student_id, teacher_id, report_date, mood, communication_score, social_score, motor_score, academic_score, notes) VALUES (?,?,?,?,?,?,?,?,?)').run(student_id, teacher_id, report_date, mood, communication_score, social_score, motor_score, academic_score, notes);
  // Update student IEP progress (average of scores)
  const avg = Math.round(((communication_score + social_score + motor_score + academic_score) / 40) * 100);
  db.prepare('UPDATE students SET iep_progress = ? WHERE id = ?').run(avg, student_id);
  res.json({ success: true, id: result.lastInsertRowid });
});

// --- IEP GOALS ---
app.get('/api/iep/:student_id', (req, res) => {
  const goals = db.prepare('SELECT * FROM iep_goals WHERE student_id = ? ORDER BY created_at').all(req.params.student_id);
  res.json(goals);
});

app.patch('/api/iep/:id', (req, res) => {
  const { current_pct } = req.body;
  db.prepare('UPDATE iep_goals SET current_pct = ? WHERE id = ?').run(current_pct, req.params.id);
  res.json({ success: true });
});

// --- BEHAVIOR LOGS ---
app.get('/api/behavior/:student_id', (req, res) => {
  const logs = db.prepare('SELECT * FROM behavior_logs WHERE student_id = ? ORDER BY log_date DESC LIMIT 10').all(req.params.student_id);
  res.json(logs);
});

app.post('/api/behavior', (req, res) => {
  const { student_id, log_date, period, behavior_type, notes } = req.body;
  const result = db.prepare('INSERT INTO behavior_logs (student_id, log_date, period, behavior_type, notes) VALUES (?,?,?,?,?)').run(student_id, log_date, period, behavior_type, notes);
  res.json({ success: true, id: result.lastInsertRowid });
});

// --- APPOINTMENTS ---
app.get('/api/appointments', (req, res) => {
  const { teacher_id, parent_id } = req.query;
  let q = `SELECT a.*,
    t.name as teacher_name, p.name as parent_name, s.name as student_name
    FROM appointments a
    JOIN users t ON a.teacher_id = t.id
    JOIN users p ON a.parent_id = p.id
    LEFT JOIN students s ON a.student_id = s.id`;
  const params = [];
  if (teacher_id) { q += ' WHERE a.teacher_id = ?'; params.push(teacher_id); }
  else if (parent_id) { q += ' WHERE a.parent_id = ?'; params.push(parent_id); }
  q += ' ORDER BY a.appt_datetime ASC';
  res.json(db.prepare(q).all(...params));
});

app.post('/api/appointments', (req, res) => {
  const { teacher_id, parent_id, student_id, appt_datetime, purpose, meeting_type, notes } = req.body;
  const result = db.prepare('INSERT INTO appointments (teacher_id, parent_id, student_id, appt_datetime, purpose, meeting_type, notes) VALUES (?,?,?,?,?,?,?)').run(teacher_id, parent_id, student_id, appt_datetime, purpose, meeting_type, notes);
  res.json({ success: true, id: result.lastInsertRowid });
});

app.patch('/api/appointments/:id', (req, res) => {
  const { status } = req.body;
  db.prepare('UPDATE appointments SET status = ? WHERE id = ?').run(status, req.params.id);
  res.json({ success: true });
});

app.delete('/api/appointments/:id', (req, res) => {
  db.prepare('DELETE FROM appointments WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// --- GALLERY ---
app.get('/api/gallery', (req, res) => {
  const { category } = req.query;
  const q = category && category !== 'all'
    ? db.prepare('SELECT g.*, u.name as teacher_name FROM gallery g JOIN users u ON g.teacher_id = u.id WHERE g.category = ? ORDER BY g.created_at DESC').all(category)
    : db.prepare('SELECT g.*, u.name as teacher_name FROM gallery g JOIN users u ON g.teacher_id = u.id ORDER BY g.created_at DESC').all();
  res.json(q);
});

app.post('/api/gallery', (req, res) => {
  const { teacher_id, title, description, category } = req.body;
  const result = db.prepare('INSERT INTO gallery (teacher_id, title, description, category) VALUES (?,?,?,?)').run(teacher_id, title, description, category);
  res.json({ success: true, id: result.lastInsertRowid });
});

app.patch('/api/gallery/:id/like', (req, res) => {
  db.prepare('UPDATE gallery SET likes = likes + 1 WHERE id = ?').run(req.params.id);
  const item = db.prepare('SELECT likes FROM gallery WHERE id = ?').get(req.params.id);
  res.json({ success: true, likes: item.likes });
});

app.delete('/api/gallery/:id', (req, res) => {
  db.prepare('DELETE FROM gallery_comments WHERE gallery_id = ?').run(req.params.id);
  db.prepare('DELETE FROM gallery WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// --- DASHBOARD STATS ---
app.get('/api/stats/:teacher_id', (req, res) => {
  const tid = req.params.teacher_id;
  const total_students = db.prepare('SELECT COUNT(*) as c FROM students WHERE teacher_id = ?').get(tid).c;
  const unread_messages = db.prepare('SELECT COUNT(*) as c FROM messages WHERE receiver_id = ? AND is_read = 0').get(tid).c;
  const today = new Date().toISOString().split('T')[0];
  const appts_today = db.prepare("SELECT COUNT(*) as c FROM appointments WHERE teacher_id = ? AND date(appt_datetime) = ?").get(tid, today).c;
  const reports_this_week = db.prepare("SELECT COUNT(*) as c FROM progress_reports WHERE teacher_id = ? AND report_date >= date('now','-7 days')").get(tid).c;
  res.json({ total_students, unread_messages, appts_today, reports_this_week });
});

// --- ADMIN STATS ---
app.get('/api/admin/stats', (req, res) => {
  const total_users        = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  const total_students     = db.prepare('SELECT COUNT(*) as c FROM students').get().c;
  const total_messages     = db.prepare('SELECT COUNT(*) as c FROM messages').get().c;
  const total_appointments = db.prepare('SELECT COUNT(*) as c FROM appointments').get().c;
  const total_gallery      = db.prepare('SELECT COUNT(*) as c FROM gallery').get().c;
  const total_reports      = db.prepare('SELECT COUNT(*) as c FROM progress_reports').get().c;
  const users_by_role      = db.prepare("SELECT role, COUNT(*) as count FROM users GROUP BY role").all();
  res.json({ total_users, total_students, total_messages, total_appointments, total_gallery, total_reports, users_by_role });
});

// --- ADMIN: ALL APPOINTMENTS ---
app.get('/api/admin/appointments', (req, res) => {
  const rows = db.prepare(`
    SELECT a.*, u1.name as teacher_name, u2.name as parent_name, s.name as student_name
    FROM appointments a
    LEFT JOIN users u1 ON a.teacher_id = u1.id
    LEFT JOIN users u2 ON a.parent_id  = u2.id
    LEFT JOIN students s ON a.student_id = s.id
    ORDER BY a.appt_datetime DESC
  `).all();
  res.json(rows);
});

// --- ADMIN: USER MANAGEMENT ---
app.patch('/api/admin/users/:id/role', (req, res) => {
  const { role } = req.body;
  db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, req.params.id);
  res.json({ success: true });
});

app.delete('/api/admin/users/:id', (req, res) => {
  db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// --- CONTACT MESSAGES ---
app.post('/api/contact', (req, res) => {
  const { full_name, email, subject, message } = req.body;
  if (!full_name || !email || !message) return res.status(400).json({ error: 'Missing fields' });
  db.prepare('INSERT INTO contact_messages (full_name, email, subject, message) VALUES (?,?,?,?)').run(full_name, email, subject || '', message);
  res.json({ success: true });
});

app.get('/api/admin/contact', (req, res) => {
  const rows = db.prepare('SELECT * FROM contact_messages ORDER BY created_at DESC').all();
  res.json(rows);
});

app.patch('/api/admin/contact/:id/read', (req, res) => {
  db.prepare('UPDATE contact_messages SET is_read = 1 WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

app.delete('/api/admin/contact/:id', (req, res) => {
  db.prepare('DELETE FROM contact_messages WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// ===================== START =====================
app.listen(PORT, () => {
  console.log(`\n🎓 PTCS Server running at http://localhost:${PORT}`);
  console.log(`📦 Database: ptcs.db`);
  console.log(`\n📋 Demo Accounts:`);
  console.log(`   Teacher : teacher@ptcs.my  / teacher123`);
  console.log(`   Parent  : parent1@ptcs.my  / parent123`);
  console.log(`   Admin   : admin@ptcs.my    / admin123\n`);
});
