const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const initSqlJs = require('sql.js');

const app = express();
const PORT = parseInt(process.env.PORT || '49152') + Math.floor(Math.random() * 10000);

app.use(cors());
app.use(express.json({ limit: '20mb' }));
app.use(express.static('frontend'));

const dataDir = path.join(__dirname, 'data');
const photosDir = path.join(dataDir, 'photos');
const portfolioDir = path.join(dataDir, 'portfolio');
const dbPath = path.join(dataDir, 'posture.db');

if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
}
if (!fs.existsSync(photosDir)) {
    fs.mkdirSync(photosDir, { recursive: true });
}
if (!fs.existsSync(portfolioDir)) {
    fs.mkdirSync(portfolioDir, { recursive: true });
}

let db = null;

async function initDatabase() {
    const SQL = await initSqlJs();
    
    if (fs.existsSync(dbPath)) {
        const buffer = fs.readFileSync(dbPath);
        db = new SQL.Database(buffer);
    } else {
        db = new SQL.Database();
    }
    
    db.run(`
        CREATE TABLE IF NOT EXISTS records (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
            spine_tilt REAL,
            wrist_angle REAL,
            posture_status TEXT,
            feedback TEXT,
            photo_path TEXT
        )
    `);
    
    db.run(`
        CREATE TABLE IF NOT EXISTS sessions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT DEFAULT 'default',
            start_time DATETIME,
            end_time DATETIME,
            duration_seconds INTEGER,
            good_posture_percentage REAL,
            avg_spine_tilt REAL,
            avg_wrist_angle REAL,
            rest_taken INTEGER DEFAULT 0
        )
    `);
    
    db.run(`
        CREATE TABLE IF NOT EXISTS pressure_readings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id INTEGER,
            timestamp DATETIME,
            pressure REAL,
            tilt_x REAL,
            tilt_y REAL
        )
    `);
    
    db.run(`
        CREATE TABLE IF NOT EXISTS portfolio (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT DEFAULT 'default',
            title TEXT,
            description TEXT,
            photo_path TEXT,
            posture_score INTEGER,
            created_at DATETIME,
            tags TEXT
        )
    `);
    
    db.run(`
        CREATE TABLE IF NOT EXISTS user_profiles (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT UNIQUE,
            name TEXT,
            avatar TEXT,
            is_parent INTEGER DEFAULT 0,
            daily_goal_minutes INTEGER DEFAULT 30,
            rest_interval_minutes INTEGER DEFAULT 45,
            created_at DATETIME
        )
    `);
    
    db.run(`
        CREATE TABLE IF NOT EXISTS daily_stats (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT,
            date TEXT,
            total_minutes INTEGER,
            good_posture_minutes INTEGER,
            sessions_count INTEGER,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);
    
    saveDatabase();
}

function saveDatabase() {
    const data = db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(dbPath, buffer);
}

function getCurrentTimestamp() {
    return new Date().toISOString();
}

app.get('/api/records', (req, res) => {
    try {
        const stmt = db.prepare(`
            SELECT * FROM records 
            ORDER BY timestamp DESC 
            LIMIT 50
        `);
        const records = [];
        let row;
        while ((row = stmt.step()) === true) {
            records.push(stmt.getAsObject());
        }
        stmt.free();
        res.json({ success: true, records });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

app.post('/api/records', (req, res) => {
    try {
        const { spineTilt, wristAngle, postureStatus, feedback, photo, timestamp } = req.body;
        
        const recordTimestamp = timestamp || getCurrentTimestamp();
        
        let photoPath = null;
        if (photo) {
            const base64Data = photo.replace(/^data:image\/png;base64,/, '');
            const photoTimestamp = Date.now();
            const fileName = `photo_${photoTimestamp}.png`;
            const fullPath = path.join(photosDir, fileName);
            fs.writeFileSync(fullPath, base64Data, 'base64');
            photoPath = `/photos/${fileName}`;
        }

        db.run(`
            INSERT INTO records (timestamp, spine_tilt, wrist_angle, posture_status, feedback, photo_path)
            VALUES (?, ?, ?, ?, ?, ?)
        `, [recordTimestamp, spineTilt, wristAngle, postureStatus, feedback, photoPath]);
        
        saveDatabase();
        
        const stmt = db.prepare('SELECT last_insert_rowid() as id');
        stmt.step();
        const result = stmt.getAsObject();
        stmt.free();
        
        res.json({ 
            success: true, 
            id: result.id 
        });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

app.get('/photos/:filename', (req, res) => {
    const filename = req.params.filename;
    const photoPath = path.join(photosDir, filename);
    if (fs.existsSync(photoPath)) {
        res.sendFile(photoPath);
    } else {
        res.status(404).json({ success: false, error: 'Photo not found' });
    }
});

app.delete('/api/records/:id', (req, res) => {
    try {
        const id = parseInt(req.params.id);
        
        const selectStmt = db.prepare('SELECT * FROM records WHERE id = ?');
        selectStmt.bind([id]);
        let record = null;
        if (selectStmt.step() === true) {
            record = selectStmt.getAsObject();
        }
        selectStmt.free();
        
        if (record && record.photo_path) {
            const filename = record.photo_path.split('/').pop();
            const photoPath = path.join(photosDir, filename);
            if (fs.existsSync(photoPath)) {
                fs.unlinkSync(photoPath);
            }
        }
        
        db.run('DELETE FROM records WHERE id = ?', [id]);
        saveDatabase();
        
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

app.post('/api/sessions/start', (req, res) => {
    try {
        const { userId = 'default', timestamp } = req.body;
        const startTime = timestamp || getCurrentTimestamp();
        
        db.run(`
            INSERT INTO sessions (user_id, start_time, good_posture_percentage, rest_taken)
            VALUES (?, ?, 0, 0)
        `, [userId, startTime]);
        
        saveDatabase();
        
        const stmt = db.prepare('SELECT last_insert_rowid() as id');
        stmt.step();
        const result = stmt.getAsObject();
        stmt.free();
        
        res.json({ 
            success: true, 
            sessionId: result.id,
            startTime
        });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

app.post('/api/sessions/:id/end', (req, res) => {
    try {
        const sessionId = parseInt(req.params.id);
        const { durationSeconds, goodPosturePercentage, avgSpineTilt, avgWristAngle, restTaken = 0, timestamp } = req.body;
        const endTime = timestamp || getCurrentTimestamp();
        
        db.run(`
            UPDATE sessions 
            SET end_time = ?, 
                duration_seconds = ?, 
                good_posture_percentage = ?,
                avg_spine_tilt = ?,
                avg_wrist_angle = ?,
                rest_taken = ?
            WHERE id = ?
        `, [endTime, durationSeconds, goodPosturePercentage, avgSpineTilt, avgWristAngle, restTaken, sessionId]);
        
        saveDatabase();
        
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

app.get('/api/sessions/today', (req, res) => {
    try {
        const { userId = 'default', date } = req.query;
        const targetDate = date || new Date().toISOString().split('T')[0];
        
        const stmt = db.prepare(`
            SELECT * FROM sessions 
            WHERE user_id = ? AND DATE(start_time) = ?
            ORDER BY start_time DESC
        `);
        stmt.bind([userId, targetDate]);
        
        const sessions = [];
        let row;
        while ((row = stmt.step()) === true) {
            sessions.push(stmt.getAsObject());
        }
        stmt.free();
        
        const totalMinutes = sessions.reduce((sum, s) => sum + (s.duration_seconds || 0), 0) / 60;
        
        res.json({ 
            success: true, 
            sessions,
            totalMinutes: Math.round(totalMinutes)
        });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

app.get('/api/sessions/stats', (req, res) => {
    try {
        const { userId = 'default', days = 7 } = req.query;
        
        const stmt = db.prepare(`
            SELECT 
                DATE(start_time) as date,
                SUM(COALESCE(duration_seconds, 0)) as total_seconds,
                COUNT(*) as sessions_count,
                AVG(COALESCE(good_posture_percentage, 0)) as avg_good_posture
            FROM sessions 
            WHERE user_id = ? 
                AND start_time >= datetime('now', '-' || ? || ' days')
            GROUP BY DATE(start_time)
            ORDER BY date DESC
        `);
        stmt.bind([userId, days]);
        
        const stats = [];
        let row;
        while ((row = stmt.step()) === true) {
            const obj = stmt.getAsObject();
            stats.push({
                date: obj.date,
                totalMinutes: Math.round(obj.total_seconds / 60),
                sessionsCount: obj.sessions_count,
                avgGoodPosture: Math.round(obj.avg_good_posture)
            });
        }
        stmt.free();
        
        res.json({ success: true, stats });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

app.post('/api/pressure', (req, res) => {
    try {
        const { sessionId, pressure, tiltX, tiltY, timestamp } = req.body;
        const readingTime = timestamp || getCurrentTimestamp();
        
        db.run(`
            INSERT INTO pressure_readings (session_id, timestamp, pressure, tilt_x, tilt_y)
            VALUES (?, ?, ?, ?, ?)
        `, [sessionId, readingTime, pressure, tiltX, tiltY]);
        
        saveDatabase();
        
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

app.get('/api/pressure/:sessionId', (req, res) => {
    try {
        const sessionId = parseInt(req.params.sessionId);
        
        const stmt = db.prepare(`
            SELECT * FROM pressure_readings 
            WHERE session_id = ?
            ORDER BY timestamp ASC
            LIMIT 1000
        `);
        stmt.bind([sessionId]);
        
        const readings = [];
        let row;
        while ((row = stmt.step()) === true) {
            readings.push(stmt.getAsObject());
        }
        stmt.free();
        
        res.json({ success: true, readings });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

app.post('/api/portfolio', (req, res) => {
    try {
        const { userId = 'default', title, description, photo, postureScore, tags, timestamp } = req.body;
        const createdAt = timestamp || getCurrentTimestamp();
        
        let photoPath = null;
        if (photo) {
            const base64Data = photo.replace(/^data:image\/png;base64,/, '');
            const photoTimestamp = Date.now();
            const fileName = `portfolio_${photoTimestamp}.png`;
            const fullPath = path.join(portfolioDir, fileName);
            fs.writeFileSync(fullPath, base64Data, 'base64');
            photoPath = `/portfolio/${fileName}`;
        }
        
        db.run(`
            INSERT INTO portfolio (user_id, title, description, photo_path, posture_score, created_at, tags)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `, [userId, title, description, photoPath, postureScore, createdAt, tags || '']);
        
        saveDatabase();
        
        const stmt = db.prepare('SELECT last_insert_rowid() as id');
        stmt.step();
        const result = stmt.getAsObject();
        stmt.free();
        
        res.json({ 
            success: true, 
            id: result.id 
        });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

app.get('/api/portfolio', (req, res) => {
    try {
        const { userId = 'default' } = req.query;
        
        const stmt = db.prepare(`
            SELECT * FROM portfolio 
            WHERE user_id = ?
            ORDER BY created_at DESC
            LIMIT 50
        `);
        stmt.bind([userId]);
        
        const items = [];
        let row;
        while ((row = stmt.step()) === true) {
            items.push(stmt.getAsObject());
        }
        stmt.free();
        
        res.json({ success: true, items });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

app.delete('/api/portfolio/:id', (req, res) => {
    try {
        const id = parseInt(req.params.id);
        
        const selectStmt = db.prepare('SELECT * FROM portfolio WHERE id = ?');
        selectStmt.bind([id]);
        let item = null;
        if (selectStmt.step() === true) {
            item = selectStmt.getAsObject();
        }
        selectStmt.free();
        
        if (item && item.photo_path) {
            const filename = item.photo_path.split('/').pop();
            const photoPath = path.join(portfolioDir, filename);
            if (fs.existsSync(photoPath)) {
                fs.unlinkSync(photoPath);
            }
        }
        
        db.run('DELETE FROM portfolio WHERE id = ?', [id]);
        saveDatabase();
        
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

app.get('/portfolio/:filename', (req, res) => {
    const filename = req.params.filename;
    const photoPath = path.join(portfolioDir, filename);
    if (fs.existsSync(photoPath)) {
        res.sendFile(photoPath);
    } else {
        res.status(404).json({ success: false, error: 'Portfolio item not found' });
    }
});

app.post('/api/profile', (req, res) => {
    try {
        const { userId = 'default', name, avatar, isParent, dailyGoalMinutes, restIntervalMinutes } = req.body;
        
        const profileName = name || null;
        const profileAvatar = avatar || null;
        const profileIsParent = isParent ? 1 : 0;
        const profileDailyGoal = dailyGoalMinutes || 30;
        const profileRestInterval = restIntervalMinutes || 45;
        
        const checkStmt = db.prepare('SELECT * FROM user_profiles WHERE user_id = ?');
        checkStmt.bind([userId]);
        let exists = checkStmt.step();
        checkStmt.free();
        
        if (exists) {
            db.run(`
                UPDATE user_profiles 
                SET name = ?, avatar = ?, is_parent = ?, 
                    daily_goal_minutes = ?, rest_interval_minutes = ?
                WHERE user_id = ?
            `, [profileName, profileAvatar, profileIsParent, profileDailyGoal, profileRestInterval, userId]);
        } else {
            db.run(`
                INSERT INTO user_profiles (user_id, name, avatar, is_parent, daily_goal_minutes, rest_interval_minutes, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `, [userId, profileName, profileAvatar, profileIsParent, profileDailyGoal, profileRestInterval, getCurrentTimestamp()]);
        }
        
        saveDatabase();
        res.json({ success: true });
    } catch (error) {
        console.error('保存用户配置出错:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

app.get('/api/profile', (req, res) => {
    try {
        const { userId = 'default' } = req.query;
        
        const stmt = db.prepare('SELECT * FROM user_profiles WHERE user_id = ?');
        stmt.bind([userId]);
        
        let profile = null;
        if (stmt.step() === true) {
            profile = stmt.getAsObject();
        }
        stmt.free();
        
        if (!profile) {
            profile = {
                user_id: userId,
                name: '用户',
                avatar: null,
                is_parent: 0,
                daily_goal_minutes: 30,
                rest_interval_minutes: 45
            };
        }
        
        res.json({ success: true, profile });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

app.post('/api/daily-stats', (req, res) => {
    try {
        const { userId = 'default', date, totalMinutes, goodPostureMinutes, sessionsCount } = req.body;
        const targetDate = date || new Date().toISOString().split('T')[0];
        
        const checkStmt = db.prepare('SELECT * FROM daily_stats WHERE user_id = ? AND date = ?');
        checkStmt.bind([userId, targetDate]);
        let exists = checkStmt.step();
        checkStmt.free();
        
        if (exists) {
            db.run(`
                UPDATE daily_stats 
                SET total_minutes = ?, good_posture_minutes = ?, sessions_count = ?
                WHERE user_id = ? AND date = ?
            `, [totalMinutes, goodPostureMinutes, sessionsCount, userId, targetDate]);
        } else {
            db.run(`
                INSERT INTO daily_stats (user_id, date, total_minutes, good_posture_minutes, sessions_count)
                VALUES (?, ?, ?, ?, ?)
            `, [userId, targetDate, totalMinutes, goodPostureMinutes, sessionsCount]);
        }
        
        saveDatabase();
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

app.get('/api/daily-stats', (req, res) => {
    try {
        const { userId = 'default', days = 30 } = req.query;
        
        const stmt = db.prepare(`
            SELECT * FROM daily_stats 
            WHERE user_id = ? AND date >= date('now', '-' || ? || ' days')
            ORDER BY date DESC
        `);
        stmt.bind([userId, days]);
        
        const stats = [];
        let row;
        while ((row = stmt.step()) === true) {
            stats.push(stmt.getAsObject());
        }
        stmt.free();
        
        res.json({ success: true, stats });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

initDatabase().then(() => {
    app.listen(PORT, () => {
        console.log(`服务器运行在 http://localhost:${PORT}`);
        console.log(`数据库位置: ${dbPath}`);
    });
}).catch(err => {
    console.error('数据库初始化失败:', err);
});
