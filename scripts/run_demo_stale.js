const axios = require('axios');
const config = require('../src/config');

const PRIMARY_URL = `http://localhost:${config.PRIMARY_PORT}`;
const SEC1_URL = `http://localhost:3001`;
const SEC2_URL = `http://localhost:3002`;

async function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function runStaleDemo() {
    console.log('\n==================================================');
    console.log('=== DEMO 2: MÔ PHỎNG HIỆN TƯỢNG STALE READ (ĐỌC DỮ LIỆU CŨ) ===');
    console.log('==================================================');
    
    const postId = 'post_2';
    
    // Đọc trạng thái ban đầu của post_2
    const initRes = await axios.get(`${PRIMARY_URL}/primary/posts/${postId}`);
    const initialLikes = initRes.data.likeCount;
    console.log(`Lượt like ban đầu trên Primary cho ${postId} là: ${initialLikes}`);
    
    // Gửi update (like thêm 5 lượt) lên Primary
    console.log(`\n[Hành động] Thực hiện like bài viết ${postId} thêm 5 lần trên Primary...`);
    for (let i = 0; i < 5; i++) {
        await axios.post(`${PRIMARY_URL}/likes/${postId}`, { delta: 1 });
    }
    
    const newPriRes = await axios.get(`${PRIMARY_URL}/primary/posts/${postId}`);
    console.log(`Lượt like mới trên Primary (Đã cập nhật ngay): ${newPriRes.data.likeCount}`);
    
    // Thực hiện đọc liên tục từ Secondary mỗi 1.2 giây trong vòng 6 giây để ghi nhận hiện tượng Stale Read
    console.log('\n[Tiến trình] Bắt đầu đọc dữ liệu từ các Secondary trong lúc đợi đồng bộ (Batch interval = 5s)...');
    
    let staleReadsCount = 0;
    
    for (let sec = 1.2; sec <= 6.0; sec += 1.2) {
        await sleep(1200);
        console.log(`\n--- Đọc tại thời điểm: +${sec.toFixed(1)} giây kể từ lúc update ---`);
        
        try {
            const sec1Res = await axios.get(`${SEC1_URL}/secondary/posts/${postId}`);
            const sec2Res = await axios.get(`${SEC2_URL}/secondary/posts/${postId}`);
            
            console.log(`- Secondary 1 (Port 3001): LikeCount = ${sec1Res.data.secondaryLikeCount}`);
            console.log(`  + Trạng thái: ${sec1Res.data.isStale ? 'STALE (Cũ)' : 'UP-TO-DATE (Mới nhất)'}`);
            console.log(`  + Staleness (Lệch số like): ${sec1Res.data.staleness}`);
            console.log(`  + Time Staleness (Trễ thời gian): ${sec1Res.data.timeStalenessSeconds} giây`);
            
            console.log(`- Secondary 2 (Port 3002): LikeCount = ${sec2Res.data.secondaryLikeCount}`);
            console.log(`  + Trạng thái: ${sec2Res.data.isStale ? 'STALE (Cũ)' : 'UP-TO-DATE (Mới nhất)'}`);
            console.log(`  + Staleness (Lệch số like): ${sec2Res.data.staleness}`);
            console.log(`  + Time Staleness (Trễ thời gian): ${sec2Res.data.timeStalenessSeconds} giây`);
            
            if (sec1Res.data.isStale || sec2Res.data.isStale) {
                staleReadsCount++;
            }
        } catch (err) {
            console.error(`Lỗi kết nối node phụ: ${err.message}`);
        }
    }
    
    console.log(`\n>> Kết luận: Phát hiện ${staleReadsCount} lần đọc phải dữ liệu stale từ phía client.`);
    console.log('Điều này chứng minh trong Lazy Replication, hệ thống chỉ đạt được Nhất quán cuối cùng (Eventual Consistency), tồn tại một khoảng thời gian người dùng đọc phải dữ liệu cũ trên các bản sao phụ.');
    console.log('=== KẾT THÚC DEMO 2 ===\n');
}

if (require.main === module) {
    runStaleDemo().catch(err => console.error('Lỗi khi chạy Demo 2:', err.message));
}
