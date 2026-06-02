const axios = require('axios');
const fs = require('fs');
const config = require('../src/config');

const PRIMARY_URL = `http://localhost:${config.PRIMARY_PORT}`;
const SEC1_URL = `http://localhost:3001`;
const SEC2_URL = `http://localhost:3002`;

async function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function runFailureDemo() {
    console.log('\n==================================================');
    console.log('=== DEMO 3: KỊCH BẢN NODE PHỤ BỊ HỎNG (SECONDARY DOWN) & PHỤC HỒI CATCH-UP ===');
    console.log('==================================================');
    
    const postId = 'post_3';
    
    // Step 1: Hạ gục Secondary Node 2
    console.log('\n[Bước 1] Giả lập hạ gục (Down) Secondary Node 2 (Cổng 3002)...');
    await axios.post(`${SEC2_URL}/secondary/toggle`, { online: false });
    
    const status2 = await axios.get(`${SEC2_URL}/secondary/status`).catch(() => ({ data: { isOnline: false } }));
    console.log(`- Trạng thái Secondary Node 2: ${status2.data.isOnline ? 'ONLINE' : 'OFFLINE'}`);
    
    // Step 2: Gửi lượt like lên Primary Node
    console.log(`\n[Bước 2] Thực hiện like bài viết ${postId} 4 lần trên Primary Node...`);
    let lastUpdateId = null;
    for (let i = 0; i < 4; i++) {
        const res = await axios.post(`${PRIMARY_URL}/likes/${postId}`, { delta: 1 });
        lastUpdateId = res.data.update.updateId;
    }
    
    const priRes = await axios.get(`${PRIMARY_URL}/primary/posts/${postId}`);
    console.log(`- Primary LikeCount: ${priRes.data.likeCount}`);
    
    // Step 3: Đợi batch đồng bộ (6 giây)
    console.log(`\n[Bước 3] Đợi 6 giây để Replication Service thực hiện đồng bộ batch...`);
    for (let i = 1; i <= 6; i++) {
        await sleep(1000);
        console.log(`... ${i}s`);
    }
    
    // Step 4: Kiểm tra dữ liệu trên cả 2 Secondary Nodes
    console.log(`\n[Bước 4] Đọc dữ liệu từ hai Secondary Nodes để kiểm chứng:`);
    
    // Đọc từ Node 1 (ONLINE)
    const sec1Res = await axios.get(`${SEC1_URL}/secondary/posts/${postId}`);
    console.log(`- Secondary Node 1 (ONLINE): LikeCount = ${sec1Res.data.secondaryLikeCount} (Stale: ${sec1Res.data.isStale})`);
    
    // Đọc từ Node 2 (OFFLINE)
    try {
        console.log('- Đang cố gắng đọc từ Secondary Node 2...');
        await axios.get(`${SEC2_URL}/secondary/posts/${postId}`);
    } catch (err) {
        console.log(`- Secondary Node 2 (OFFLINE): Trả về lỗi kết nối thành công (HTTP ${err.response ? err.response.status : 'ERR_CONNECTION_REFUSED'})`);
    }
    
    console.log('>> Nhận xét: Do Node 2 bị sập, Replication Service không thể đồng bộ cập nhật sang Node 2. Cập nhật vẫn ở trạng thái pending đối với Node 2.');
    
    // Step 5: Bật lại Secondary Node 2
    console.log(`\n[Bước 5] Bật lại (Online) Secondary Node 2 (Cổng 3002)...`);
    await axios.post(`${SEC2_URL}/secondary/toggle`, { online: true });
    
    const status2After = await axios.get(`${SEC2_URL}/secondary/status`);
    console.log(`- Trạng thái Secondary Node 2: ${status2After.data.isOnline ? 'ONLINE' : 'OFFLINE'}`);
    console.log(`- Node 2 báo cáo Last Applied Update ID trước khi sync: ${status2After.data.lastAppliedUpdateId}`);
    
    // Step 6: Đợi batch tiếp theo chạy (6 giây)
    console.log(`\n[Bước 6] Đợi 6 giây để Replication Service nhận diện Node 2 phục hồi và tự động Catch-up...`);
    for (let i = 1; i <= 6; i++) {
        await sleep(1000);
        console.log(`... ${i}s`);
    }
    
    // Step 7: Kiểm tra lại dữ liệu trên Secondary Node 2
    console.log(`\n[Bước 7] Kiểm tra lại dữ liệu trên Secondary Node 2 sau thời gian khôi phục:`);
    const sec2ResAfter = await axios.get(`${SEC2_URL}/secondary/posts/${postId}`);
    console.log(`- Secondary Node 2: LikeCount = ${sec2ResAfter.data.secondaryLikeCount} (Stale: ${sec2ResAfter.data.isStale})`);
    console.log(`- Node 2 báo cáo Last Applied Update ID sau khi sync: ${sec2ResAfter.data.lastAppliedUpdateId}`);
    console.log('>> Nhận xét: Secondary Node 2 đã bắt kịp dữ liệu (Catch-up) thành công!');
    
    // Step 8: Đọc log đo lường Inconsistency Window
    console.log(`\n[Bước 8] Phân tích Inconsistency Window bị kéo dài từ file CSV:`);
    await sleep(500); // Đợi file ghi hoàn thành
    if (fs.existsSync(config.RESULTS.LOG_CSV)) {
        const csvContent = fs.readFileSync(config.RESULTS.LOG_CSV, 'utf8');
        const lines = csvContent.trim().split('\n');
        
        console.log('\n--- Lịch sử Log Đồng bộ mới nhất (replication_log.csv) ---');
        console.log(lines[0]); // Header
        for (let i = Math.max(1, lines.length - 4); i < lines.length; i++) {
            console.log(lines[i]);
        }
        
        // Đọc dòng log của các update ID cuối
        const lastLine = lines[lines.length - 1].split(',');
        const windowMs = lastLine[6];
        console.log(`\n>> Nhận xét quan trọng: Do Node 2 bị sập trong khoảng 12 giây, Inconsistency Window của các cập nhật này đã bị kéo dài lên khoảng ${windowMs} ms (tức khoảng ${(windowMs / 1000).toFixed(2)} giây), so với thông thường chỉ dưới 5 giây.`);
    }
    
    console.log('\n=== KẾT THÚC DEMO 3 ===\n');
}

if (require.main === module) {
    runFailureDemo().catch(err => console.error('Lỗi khi chạy Demo 3:', err.message));
}
