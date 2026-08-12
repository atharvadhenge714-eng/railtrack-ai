require('dotenv').config();
const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const initSqlJs = require('sql.js');

const app = express();
const PORT = process.env.PORT || 3000;

// ── Database (sql.js — pure JS, no native build required) ──
const DB_PATH = path.join(__dirname, 'railtrack.db');
let db;

async function initDatabase() {
  const SQL = await initSqlJs();

  // Load existing database or create new
  if (fs.existsSync(DB_PATH)) {
    const buffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(buffer);
  } else {
    db = new SQL.Database();
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      case_id TEXT UNIQUE NOT NULL,
      image_path TEXT NOT NULL,
      defect_type TEXT,
      confidence REAL,
      severity TEXT,
      risk_score INTEGER,
      recommended_action TEXT,
      latitude REAL,
      longitude REAL,
      accuracy REAL,
      description TEXT,
      status TEXT DEFAULT 'REPORTED',
      created_at DATETIME DEFAULT (datetime('now'))
    )
  `);
  saveDb();
}

function saveDb() {
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(DB_PATH, buffer);
}

// Helper to run SELECT and return array of objects
function dbAll(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const results = [];
  while (stmt.step()) {
    results.push(stmt.getAsObject());
  }
  stmt.free();
  return results;
}

function dbGet(sql, params = []) {
  const results = dbAll(sql, params);
  return results.length > 0 ? results[0] : null;
}

function dbRun(sql, params = []) {
  db.run(sql, params);
  saveDb();
}

// ── File Upload ─────────────────────────────────────────────
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const unique = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, unique + path.extname(file.originalname).toLowerCase());
  }
});

const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (['.jpg', '.jpeg', '.png'].includes(ext)) cb(null, true);
    else cb(new Error('Only JPG, JPEG, and PNG files are allowed'));
  },
  limits: { fileSize: 10 * 1024 * 1024 }
});

// ── Middleware ───────────────────────────────────────────────
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(uploadsDir));

// ── Case ID Generator ───────────────────────────────────────
function generateCaseId() {
  const year = new Date().getFullYear();
  const last = dbGet(
    "SELECT case_id FROM reports WHERE case_id LIKE ? ORDER BY id DESC LIMIT 1",
    [`RTA-${year}-%`]
  );

  let num = 1;
  if (last) {
    const parts = last.case_id.split('-');
    num = parseInt(parts[2], 10) + 1;
  }
  return `RTA-${year}-${String(num).padStart(4, '0')}`;
}

// ── Groq Vision AI ──────────────────────────────────────────
async function analyzeWithGroq(base64Image, mimeType) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error('GROQ_API_KEY not configured');

  const models = [
    'meta-llama/llama-4-scout-17b-16e-instruct',
    'llama-3.2-11b-vision-preview',
    'llama-3.2-90b-vision-preview'
  ];

  let lastError;
  for (const model of models) {
    try {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model,
          messages: [{
            role: 'user',
            content: [
              {
                type: 'text',
                text: `You are a railway infrastructure defect detection AI system. Analyze this image and identify the most likely railway infrastructure defect.

Classify the defect into ONE of these categories:
- Rail Crack
- Track Damage
- Corrosion
- Pothole
- Signal Issue
- Electrical Issue
- Structural Damage
- Other

Respond ONLY with valid JSON in this exact format (no markdown, no code fences, just raw JSON):
{
  "defect_type": "category from the list above",
  "confidence": 85,
  "severity": "HIGH",
  "risk_score": 75,
  "recommended_action": "brief recommended action"
}

Rules:
- confidence: integer 0-100
- severity: exactly one of LOW, MEDIUM, HIGH, CRITICAL
- risk_score: integer 0-100
- If the image is unclear or not railway-related, still provide your best assessment using "Other" if needed`
              },
              {
                type: 'image_url',
                image_url: { url: `data:${mimeType};base64,${base64Image}` }
              }
            ]
          }],
          temperature: 0.2,
          max_tokens: 400
        })
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`API ${response.status}: ${errText}`);
      }

      const data = await response.json();
      const content = data.choices[0].message.content.trim();
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error('No JSON in AI response');

      const parsed = JSON.parse(jsonMatch[0]);
      return {
        defect_type: parsed.defect_type || 'Other',
        confidence: Math.min(100, Math.max(0, Number(parsed.confidence) || 50)),
        severity: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(parsed.severity) ? parsed.severity : 'MEDIUM',
        risk_score: Math.min(100, Math.max(0, Number(parsed.risk_score) || 50)),
        recommended_action: parsed.recommended_action || 'Further inspection recommended'
      };
    } catch (err) {
      lastError = err;
      console.error(`Model ${model} failed:`, err.message);
    }
  }
  throw lastError;
}

function getDemoResult() {
  const demos = [
    { defect_type: 'Rail Crack', confidence: 94, severity: 'HIGH', risk_score: 82, recommended_action: 'Priority inspection required. Immediate track assessment needed.' },
    { defect_type: 'Corrosion', confidence: 87, severity: 'MEDIUM', risk_score: 65, recommended_action: 'Schedule maintenance within 7 days. Apply anti-corrosion treatment.' },
    { defect_type: 'Track Damage', confidence: 91, severity: 'CRITICAL', risk_score: 95, recommended_action: 'Immediate closure and emergency repair required.' },
    { defect_type: 'Structural Damage', confidence: 88, severity: 'HIGH', risk_score: 78, recommended_action: 'Structural assessment required within 48 hours.' }
  ];
  return demos[Math.floor(Math.random() * demos.length)];
}

// ── API Routes ──────────────────────────────────────────────

// Analyze image with AI
app.post('/api/analyze', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No image uploaded' });

    const imageBuffer = fs.readFileSync(req.file.path);
    const base64 = imageBuffer.toString('base64');
    const mime = req.file.mimetype;

    let result;
    let demoMode = false;
    try {
      result = await analyzeWithGroq(base64, mime);
    } catch (err) {
      console.error('AI analysis failed, using demo mode:', err.message);
      result = getDemoResult();
      demoMode = true;
    }

    res.json({
      ...result,
      demo_mode: demoMode,
      image_url: `/uploads/${req.file.filename}`
    });
  } catch (error) {
    console.error('Analysis error:', error);
    res.status(500).json({ error: 'Analysis failed' });
  }
});

// Create report
app.post('/api/reports', (req, res) => {
  try {
    const { image_url, defect_type, confidence, severity, risk_score,
            recommended_action, latitude, longitude, accuracy, description } = req.body;

    const case_id = generateCaseId();
    dbRun(`
      INSERT INTO reports (case_id, image_path, defect_type, confidence, severity,
        risk_score, recommended_action, latitude, longitude, accuracy, description)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [case_id, image_url, defect_type, confidence, severity, risk_score,
        recommended_action, latitude || null, longitude || null, accuracy || null, description || '']);

    res.json({ case_id, message: 'Report created successfully' });
  } catch (error) {
    console.error('Create report error:', error);
    res.status(500).json({ error: 'Failed to create report' });
  }
});

// Get all reports
app.get('/api/reports', (req, res) => {
  try {
    const reports = dbAll('SELECT * FROM reports ORDER BY id DESC');
    res.json(reports);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch reports' });
  }
});

// Get single report
app.get('/api/reports/:caseId', (req, res) => {
  try {
    const report = dbGet('SELECT * FROM reports WHERE case_id = ?', [req.params.caseId]);
    if (!report) return res.status(404).json({ error: 'Report not found' });
    res.json(report);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch report' });
  }
});

// Update status
app.patch('/api/reports/:caseId/status', (req, res) => {
  try {
    const { status } = req.body;
    if (!['REPORTED', 'IN PROGRESS', 'RESOLVED'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }
    dbRun('UPDATE reports SET status = ? WHERE case_id = ?', [status, req.params.caseId]);
    res.json({ message: 'Status updated' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to update status' });
  }
});

// Dashboard statistics
app.get('/api/stats', (req, res) => {
  try {
    const total = dbGet('SELECT COUNT(*) as c FROM reports').c;
    const open = dbGet("SELECT COUNT(*) as c FROM reports WHERE status IN ('REPORTED','IN PROGRESS')").c;
    const highRisk = dbGet("SELECT COUNT(*) as c FROM reports WHERE severity IN ('HIGH','CRITICAL')").c;
    const resolved = dbGet("SELECT COUNT(*) as c FROM reports WHERE status = 'RESOLVED'").c;
    res.json({ total, open, high_risk: highRisk, resolved });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch statistics' });
  }
});

// ── Start Server ────────────────────────────────────────────
initDatabase().then(() => {
  app.listen(PORT, () => {
    console.log('');
    console.log('  ╔══════════════════════════════════════╗');
    console.log('  ║       RAILTRACK AI  —  Running       ║');
    console.log(`  ║  http://localhost:${PORT}               ║`);
    console.log('  ╚══════════════════════════════════════╝');
    console.log('');
  });
}).catch(err => {
  console.error('Failed to initialize database:', err);
  process.exit(1);
});
