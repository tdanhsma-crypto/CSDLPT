const fs = require('fs');
const path = require('path');
const config = require('../src/config');
const dbHelper = require('../src/database');

function init() {
    console.log('=== KHỞI TẠO CƠ SỞ DỮ LIỆU PHÂN TÁN MẪU ===');
    
    // Tạo 20 bài post mẫu
    const initialPosts = {};
    for (let i = 1; i <= 20; i++) {
        const postId = `post_${i}`;
        // Random số like ban đầu từ 10 đến 100
        const initialLikes = Math.floor(Math.random() * 91) + 10;
        initialPosts[postId] = initialLikes;
    }
    
    // Cấu trúc dữ liệu ban đầu
    const primaryData = {
        posts: { ...initialPosts },
        updates: [] // Hàng đợi các bản ghi cập nhật trên Primary
    };
    
    const secondaryData = {
        posts: { ...initialPosts },
        lastAppliedUpdateId: 0,
        lastAppliedPrimaryTime: null,
        secondaryAppliedTime: null
    };
    
    // Ghi dữ liệu vào Primary
    dbHelper.writeDB(config.DB_PATHS.PRIMARY, primaryData);
    console.log(`[Primary] Đã khởi tạo 20 bài post tại: ${config.DB_PATHS.PRIMARY}`);
    
    // Ghi dữ liệu vào Secondary 1
    dbHelper.writeDB(config.DB_PATHS.SECONDARY_1, { ...secondaryData });
    console.log(`[Secondary 1] Đã khởi tạo 20 bài post tại: ${config.DB_PATHS.SECONDARY_1}`);
    
    // Ghi dữ liệu vào Secondary 2
    dbHelper.writeDB(config.DB_PATHS.SECONDARY_2, { ...secondaryData });
    console.log(`[Secondary 2] Đã khởi tạo 20 bài post tại: ${config.DB_PATHS.SECONDARY_2}`);
    
    // Tạo thư mục kết quả nếu chưa có
    const resultsDir = path.dirname(config.RESULTS.LOG_CSV);
    if (!fs.existsSync(resultsDir)) {
        fs.mkdirSync(resultsDir, { recursive: true });
    }
    
    // Khởi tạo file log CSV trống với tiêu đề cột
    const headers = 'updateId,postId,primaryUpdateTime,secondary1AppliedTime,secondary2AppliedTime,lastSecondaryAppliedTime,inconsistencyWindowMs,primaryLikeCount,secondaryLikeCountBeforeSync,secondaryLikeCountAfterSync\n';
    fs.writeFileSync(config.RESULTS.LOG_CSV, headers, 'utf8');
    console.log(`[Logs] Khởi tạo file log kết quả tại: ${config.RESULTS.LOG_CSV}`);
    
    // Khởi tạo file summary JSON
    const summary = {
        totalUpdates: 0,
        avgInconsistencyWindowMs: 0,
        maxInconsistencyWindowMs: 0,
        minInconsistencyWindowMs: 0,
        staleReadsDetected: 0
    };
    fs.writeFileSync(config.RESULTS.SUMMARY_JSON, JSON.stringify(summary, null, 2), 'utf8');
    console.log(`[Summary] Khởi tạo file tổng kết tại: ${config.RESULTS.SUMMARY_JSON}`);
    
    console.log('=== KHỞI TẠO THÀNH CÔNG ===\n');
}

if (require.main === module) {
    init();
}
