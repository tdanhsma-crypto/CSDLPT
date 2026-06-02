const axios = require('axios');
const fs = require('fs');
const path = require('path');
const config = require('../src/config');

const PRIMARY_URL = `http://localhost:${config.PRIMARY_PORT}`;
const SEC1_URL = `http://localhost:3001`;
const SEC2_URL = `http://localhost:3002`;

async function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function runNormalDemo() {
    console.log('\n==================================================');
    console.log('=== DEMO 1: KỊCH BẢN ĐỒNG BỘ TRONG ĐIỀU KIỆN BÌNH THƯỜNG ===');
    console.log('==================================================');
    
    const postId = 'post_1';
    
    // Step 1: Lấy lượt like ban đầu
    console.log(`\n[Bước 1] Đọc lượt like ban đầu của ${postId}:`);
    const initPri = await axios.get(`${PRIMARY_URL}/primary/posts/${postId}`);
    const initSec1 = await axios.get(`${SEC1_URL}/secondary/posts/${postId}`);
    const initSec2 = await axios.get(`${SEC2_URL}/secondary/posts/${postId}`);
    
    console.log(`- Primary LikeCount: ${initPri.data.likeCount}`);
    console.log(`- Secondary 1 LikeCount: ${initSec1.data.secondaryLikeCount}`);
    console.log(`- Secondary 2 LikeCount: ${initSec2.data.secondaryLikeCount}`);
    
    // Step 2: Thực hiện Like tại Primary
    console.log(`\n[Bước 2] Gửi 5 yêu cầu Like liên tục cho ${postId} tới Primary Node...`);
    let lastUpdateId = null;
    for (let i = 0; i < 5; i++) {
        const res = await axios.post(`${PRIMARY_URL}/likes/${postId}`, { delta: 1 });
        lastUpdateId = res.data.update.updateId;
        console.log(`- Đã gửi Like #${i+1}. Phản hồi Primary: LikeCount mới = ${res.data.update.newPrimaryLikeCount}`);
    }
    
    // Step 3: Kiểm tra Secondary ngay lập tức (Chưa chạy batch replication)
    console.log(`\n[Bước 3] Kiểm tra dữ liệu trên Secondary Nodes ngay lập tức (trước khi batch chạy):`);
    const instantSec1 = await axios.get(`${SEC1_URL}/secondary/posts/${postId}`);
    const instantSec2 = await axios.get(`${SEC2_URL}/secondary/posts/${postId}`);
    
    console.log(`- Secondary 1 LikeCount: ${instantSec1.data.secondaryLikeCount} (Stale: ${instantSec1.data.isStale})`);
    console.log(`- Secondary 2 LikeCount: ${instantSec2.data.secondaryLikeCount} (Stale: ${instantSec2.data.isStale})`);
    console.log('>> Nhận xét: Dữ liệu trên các Secondary chưa thay đổi vì tiến trình đồng bộ lười (Lazy) chưa kích hoạt.');
    
    // Step 4: Chờ batch replication chạy qua (Khoảng 6 giây)
    console.log(`\n[Bước 4] Đợi 6 giây để Replication Service (chu kỳ 5s) quét batch và đồng bộ...`);
    for (let i = 1; i <= 6; i++) {
        await sleep(1000);
        console.log(`... ${i}s`);
    }
    
    // Step 5: Kiểm tra dữ liệu sau khi đồng bộ
    console.log(`\n[Bước 5] Kiểm tra lại dữ liệu trên Secondary Nodes sau khi đồng bộ:`);
    const afterSec1 = await axios.get(`${SEC1_URL}/secondary/posts/${postId}`);
    const afterSec2 = await axios.get(`${SEC2_URL}/secondary/posts/${postId}`);
    
    console.log(`- Secondary 1 LikeCount: ${afterSec1.data.secondaryLikeCount} (Stale: ${afterSec1.data.isStale})`);
    console.log(`- Secondary 2 LikeCount: ${afterSec2.data.secondaryLikeCount} (Stale: ${afterSec2.data.isStale})`);
    console.log('>> Nhận xét: Dữ liệu đã đạt trạng thái nhất quán cuối cùng (Eventual Consistency).');
    
    // Step 6: Đọc log đo lường Inconsistency Window
    console.log(`\n[Bước 6] Đọc log đo lường Inconsistency Window từ file CSV:`);
    await sleep(500); // Đợi file ghi hoàn thành
    if (fs.existsSync(config.RESULTS.LOG_CSV)) {
        const csvContent = fs.readFileSync(config.RESULTS.LOG_CSV, 'utf8');
        const lines = csvContent.trim().split('\n');
        // Lấy các dòng log cuối cùng ứng với các update vừa thực hiện
        console.log('\n--- Lịch sử Log Đồng bộ mới nhất (replication_log.csv) ---');
        console.log(lines[0]); // Header
        for (let i = Math.max(1, lines.length - 3); i < lines.length; i++) {
            console.log(lines[i]);
        }
        
        // In ra tóm tắt thống kê hiện tại
        if (fs.existsSync(config.RESULTS.SUMMARY_JSON)) {
            const summary = JSON.parse(fs.readFileSync(config.RESULTS.SUMMARY_JSON, 'utf8'));
            console.log('\n--- Summary Metrics (inconsistency_summary.json) ---');
            console.log(JSON.stringify(summary, null, 2));
        }
    } else {
        console.log('Chưa tìm thấy file replication_log.csv');
    }
    
    console.log('\n=== KẾT THÚC DEMO 1 ===\n');
}

if (require.main === module) {
    runNormalDemo().catch(err => console.error('Lỗi khi chạy Demo 1:', err.message));
}
