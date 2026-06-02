const express = require('express');
const axios = require('axios');
const config = require('./config');
const dbHelper = require('./database');

// Parse command line arguments
// Ví dụ: node src/secondary.js --id 1 --port 3001 --db data/secondary_1_db.json
const args = process.argv.slice(2);
let nodeId = 1;
let port = 3001;
let dbPath = config.DB_PATHS.SECONDARY_1;

for (let i = 0; i < args.length; i++) {
    if (args[i] === '--id') nodeId = Number(args[i + 1]);
    if (args[i] === '--port') port = Number(args[i + 1]);
    if (args[i] === '--db') dbPath = args[i + 1];
}

const app = express();
app.use(express.json());

// Giả lập trạng thái node hoạt động
let isOnline = true;

// Middleware kiểm tra xem node có online không
app.use((req, res, next) => {
    // API điều khiển bật/tắt thì luôn cho phép truy cập
    if (req.path === '/secondary/toggle' || req.path === '/secondary/status') {
        return next();
    }
    
    if (!isOnline) {
        return res.status(503).json({
            success: false,
            error: `Secondary Node ${nodeId} đang offline (Simulated Crash)`
        });
    }
    next();
});

console.log(`[Secondary Node ${nodeId}] Sử dụng database tại: ${dbPath}`);

/**
 * API: POST /secondary/apply
 * Nhận một batch updates từ Replication Service và áp dụng
 */
app.post('/secondary/apply', (req, res) => {
    const { updates } = req.body;
    if (!updates || !Array.isArray(updates)) {
        return res.status(400).json({ error: 'Dữ liệu update không hợp lệ' });
    }
    
    const db = dbHelper.readDB(dbPath);
    let appliedCount = 0;
    const appliedLogs = [];
    
    // Sắp xếp các cập nhật theo đúng thứ tự updateId để đảm bảo tính nhất quán
    const sortedUpdates = [...updates].sort((a, b) => a.updateId - b.updateId);
    
    for (const update of sortedUpdates) {
        // Chỉ áp dụng nếu updateId lớn hơn lastAppliedUpdateId đã có (Tránh trùng lặp)
        if (update.updateId > (db.lastAppliedUpdateId || 0)) {
            // Cập nhật LikeCount
            if (db.posts[update.postId] === undefined) {
                db.posts[update.postId] = 0;
            }
            db.posts[update.postId] += update.delta;
            if (db.posts[update.postId] < 0) db.posts[update.postId] = 0;
            
            db.lastAppliedUpdateId = update.updateId;
            db.lastAppliedPrimaryTime = update.primaryUpdateTime;
            db.secondaryAppliedTime = Date.now();
            
            appliedCount++;
            appliedLogs.push({
                updateId: update.updateId,
                postId: update.postId,
                appliedTime: db.secondaryAppliedTime
            });
        }
    }
    
    if (appliedCount > 0) {
        dbHelper.writeDB(dbPath, db);
        console.log(`[Secondary ${nodeId}] Đã áp dụng thành công ${appliedCount} cập nhật mới.`);
    }
    
    res.json({
        success: true,
        nodeId,
        appliedCount,
        lastAppliedUpdateId: db.lastAppliedUpdateId,
        lastAppliedPrimaryTime: db.lastAppliedPrimaryTime,
        secondaryAppliedTime: db.secondaryAppliedTime,
        appliedLogs
    });
});

/**
 * API: GET /secondary/posts/:postId
 * Đọc dữ liệu từ Secondary và tính toán độ stale (lệch dữ liệu) so với Primary
 */
app.get('/secondary/posts/:postId', async (req, res) => {
    const { postId } = req.params;
    const db = dbHelper.readDB(dbPath);
    
    const secondaryLikeCount = db.posts[postId] !== undefined ? db.posts[postId] : 0;
    const lastAppliedUpdateId = db.lastAppliedUpdateId || 0;
    const lastAppliedPrimaryTime = db.lastAppliedPrimaryTime;
    const secondaryAppliedTime = db.secondaryAppliedTime;
    
    let primaryLikeCount = null;
    let staleness = 0;
    let timeStalenessSeconds = null;
    let isStale = false;
    
    try {
        // Gọi sang Primary để lấy LikeCount mới nhất phục vụ tính toán staleness
        const primaryRes = await axios.get(`http://localhost:${config.PRIMARY_PORT}/primary/posts/${postId}`, { timeout: 1000 });
        primaryLikeCount = primaryRes.data.likeCount;
        
        staleness = primaryLikeCount - secondaryLikeCount;
        isStale = (primaryLikeCount !== secondaryLikeCount);
        
        if (lastAppliedPrimaryTime) {
            timeStalenessSeconds = Number(((Date.now() - lastAppliedPrimaryTime) / 1000).toFixed(2));
        }
    } catch (err) {
        console.warn(`[Secondary ${nodeId}] Không thể kết nối với Primary để tính staleness: ${err.message}`);
    }
    
    res.json({
        nodeId,
        postId,
        secondaryLikeCount,
        primaryLikeCount,
        staleness,
        timeStalenessSeconds,
        isStale,
        lastAppliedUpdateId,
        lastAppliedPrimaryTime,
        secondaryAppliedTime,
        isOnline
    });
});

/**
 * API: GET /secondary/status
 * Trả về trạng thái của Secondary Node (online/offline)
 */
app.get('/secondary/status', (req, res) => {
    const db = dbHelper.readDB(dbPath);
    res.json({
        nodeId,
        isOnline,
        lastAppliedUpdateId: db.lastAppliedUpdateId || 0
    });
});

/**
 * API: POST /secondary/toggle
 * Điều khiển bật/tắt node (giả lập online/offline)
 */
app.post('/secondary/toggle', (req, res) => {
    const { online } = req.body;
    if (online !== undefined) {
        isOnline = !!online;
    } else {
        isOnline = !isOnline;
    }
    console.log(`[Secondary ${nodeId}] Đã chuyển trạng thái hoạt động thành: ${isOnline ? 'ONLINE' : 'OFFLINE'}`);
    res.json({ nodeId, isOnline });
});

// Khởi chạy server
app.listen(port, () => {
    console.log(`[Secondary Node ${nodeId}] Server đang chạy tại http://localhost:${port}`);
});
