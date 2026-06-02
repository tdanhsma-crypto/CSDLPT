const express = require('express');
const config = require('./config');
const dbHelper = require('./database');

const app = express();
app.use(express.json());

// Thư mục dữ liệu Primary
const DB_PATH = config.DB_PATHS.PRIMARY;

console.log(`[Primary] Sử dụng database tại: ${DB_PATH}`);

/**
 * API: POST /likes/:postId
 * Tăng hoặc giảm LikeCount của bài viết trên Primary
 */
app.post('/likes/:postId', (req, res) => {
    const { postId } = req.params;
    const delta = req.body.delta !== undefined ? Number(req.body.delta) : 1;
    
    // Đọc DB hiện tại
    const db = dbHelper.readDB(DB_PATH);
    
    // Tăng lượt like trên Primary
    const newPrimaryLikeCount = dbHelper.incrementLikes(DB_PATH, postId, delta);
    
    // Tạo bản ghi log update mới
    const updateId = db.updates.length + 1;
    const primaryUpdateTime = Date.now();
    
    const updateLog = {
        updateId,
        postId,
        delta,
        newPrimaryLikeCount,
        primaryUpdateTime,
        batchStatus: 'pending' // pending -> sent -> applied
    };
    
    // Lưu log update vào database Primary
    const updatedDb = dbHelper.readDB(DB_PATH);
    updatedDb.updates.push(updateLog);
    dbHelper.writeDB(DB_PATH, updatedDb);
    
    console.log(`[Primary] Update #${updateId}: ${delta >= 0 ? 'Like' : 'Unlike'} post ${postId}. LikeCount mới = ${newPrimaryLikeCount}`);
    
    res.json({
        success: true,
        message: 'Đã cập nhật lượt like thành công trên Primary',
        update: updateLog
    });
});

/**
 * API: GET /primary/posts/:postId
 * Đọc số lượt like hiện tại của bài viết tại Primary
 */
app.get('/primary/posts/:postId', (req, res) => {
    const { postId } = req.params;
    const likeCount = dbHelper.getLikes(DB_PATH, postId);
    res.json({
        postId,
        likeCount,
        node: 'Primary',
        timestamp: Date.now()
    });
});

/**
 * API: GET /primary/updates/pending
 * Lấy các update chưa được đồng bộ hết sang các Secondary
 */
app.get('/primary/updates/pending', (req, res) => {
    const db = dbHelper.readDB(DB_PATH);
    const pending = db.updates.filter(u => u.batchStatus === 'pending');
    res.json(pending);
});

/**
 * API: POST /primary/updates/ack
 * Xác nhận các update đã được đồng bộ thành công sang tất cả các Secondary
 */
app.post('/primary/updates/ack', (req, res) => {
    const { updateIds } = req.body;
    if (!updateIds || !Array.isArray(updateIds)) {
        return res.status(400).json({ error: 'updateIds không hợp lệ' });
    }
    
    const db = dbHelper.readDB(DB_PATH);
    db.updates.forEach(u => {
        if (updateIds.includes(u.updateId)) {
            u.batchStatus = 'applied';
        }
    });
    dbHelper.writeDB(DB_PATH, db);
    
    console.log(`[Primary] Đã xác nhận đồng bộ (ACK) cho các update: ${updateIds.join(', ')}`);
    res.json({ success: true, message: 'Đã xác nhận cập nhật thành công' });
});

// Khởi chạy server
app.listen(config.PRIMARY_PORT, () => {
    console.log(`[Primary Node] Server đang chạy tại http://localhost:${config.PRIMARY_PORT}`);
});
