const fs = require('fs');
const axios = require('axios');
const config = require('./config');

const PRIMARY_URL = `http://localhost:${config.PRIMARY_PORT}`;

// Cache in-memory lưu trữ thời gian áp dụng của từng update trên các Secondary
// Cấu trúc: { [updateId]: { [nodeId]: timestamp } }
const appliedTimesMap = {};

// Cache lưu giá trị LikeCount trước khi sync để ghi log CSV chính xác
// Cấu trúc: { [updateId]: { [nodeId]: likeCountBefore } }
const beforeSyncLikesMap = {};

console.log('=== KHỞI CHẠY REPLICATION SERVICE ===');
console.log(`Tần suất đồng bộ (Batch Interval): ${config.BATCH_INTERVAL_MS / 1000} giây.`);

/**
 * Hàm ghi log vào file CSV kết quả
 */
function writeToCSV(logData) {
    const filePath = config.RESULTS.LOG_CSV;
    const row = `${logData.updateId},${logData.postId},${logData.primaryUpdateTime},${logData.secondary1AppliedTime},${logData.secondary2AppliedTime},${logData.lastSecondaryAppliedTime},${logData.inconsistencyWindowMs},${logData.primaryLikeCount},${logData.secondaryLikeCountBeforeSync},${logData.secondaryLikeCountAfterSync}\n`;
    fs.appendFileSync(filePath, row, 'utf8');
}

/**
 * Cập nhật file Summary JSON
 */
function updateSummary(newWindowMs) {
    const filePath = config.RESULTS.SUMMARY_JSON;
    let summary = {
        totalUpdates: 0,
        avgInconsistencyWindowMs: 0,
        maxInconsistencyWindowMs: 0,
        minInconsistencyWindowMs: 0,
        staleReadsDetected: 0
    };
    
    if (fs.existsSync(filePath)) {
        try {
            summary = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        } catch (e) {
            // Sử dụng mặc định nếu file lỗi
        }
    }
    
    const total = summary.totalUpdates + 1;
    const max = summary.maxInconsistencyWindowMs === 0 ? newWindowMs : Math.max(summary.maxInconsistencyWindowMs, newWindowMs);
    const min = summary.minInconsistencyWindowMs === 0 ? newWindowMs : Math.min(summary.minInconsistencyWindowMs, newWindowMs);
    const avg = Number(((summary.avgInconsistencyWindowMs * summary.totalUpdates + newWindowMs) / total).toFixed(2));
    
    summary.totalUpdates = total;
    summary.avgInconsistencyWindowMs = avg;
    summary.maxInconsistencyWindowMs = max;
    summary.minInconsistencyWindowMs = min;
    
    fs.writeFileSync(filePath, JSON.stringify(summary, null, 2), 'utf8');
}

/**
 * Tiến trình đồng bộ chính
 */
async function replicateBatch() {
    console.log(`\n[Replicator] --- Bắt đầu chu kỳ đồng bộ lúc: ${new Date().toLocaleTimeString()} ---`);
    
    try {
        // Step 1: Lấy danh sách update đang pending từ Primary
        const pendingRes = await axios.get(`${PRIMARY_URL}/primary/updates/pending`);
        const pendingUpdates = pendingRes.data;
        
        if (pendingUpdates.length === 0) {
            console.log('[Replicator] Không có cập nhật nào đang chờ (0 pending updates).');
            return;
        }
        
        console.log(`[Replicator] Phát hiện ${pendingUpdates.length} cập nhật đang chờ đồng bộ.`);
        
        // Step 2: Quét trạng thái của các Secondary Nodes
        const activeNodes = [];
        const nodeStatuses = {};
        
        for (const nodeConfig of config.SECONDARY_NODES) {
            try {
                const statusRes = await axios.get(`${nodeConfig.url}/secondary/status`, { timeout: 1000 });
                nodeStatuses[nodeConfig.id] = statusRes.data;
                activeNodes.push(nodeConfig);
                console.log(`[Replicator] Secondary Node ${nodeConfig.id}: ONLINE (Last applied ID: ${statusRes.data.lastAppliedUpdateId})`);
            } catch (err) {
                console.log(`[Replicator] Secondary Node ${nodeConfig.id}: OFFLINE (Lỗi kết nối)`);
            }
        }
        
        if (activeNodes.length === 0) {
            console.log('[Replicator] Không có Secondary Node nào online. Bỏ qua chu kỳ này.');
            return;
        }
        
        // Step 3: Với mỗi node online, lọc các update thiếu và gửi đi
        const completedUpdateIds = [];
        
        for (const node of activeNodes) {
            const lastAppliedId = nodeStatuses[node.id].lastAppliedUpdateId;
            // Lọc ra các update chưa được áp dụng cho node này
            const missingUpdates = pendingUpdates.filter(u => u.updateId > lastAppliedId);
            
            if (missingUpdates.length > 0) {
                console.log(`[Replicator] Gửi batch ${missingUpdates.length} updates sang Node ${node.id}...`);
                
                // Thu thập lượt like hiện tại của bài viết trước khi sync để ghi log
                for (const u of missingUpdates) {
                    try {
                        const postRes = await axios.get(`${node.url}/secondary/posts/${u.postId}`);
                        if (!beforeSyncLikesMap[u.updateId]) {
                            beforeSyncLikesMap[u.updateId] = {};
                        }
                        beforeSyncLikesMap[u.updateId][node.id] = postRes.data.secondaryLikeCount;
                    } catch (err) {
                        // Bỏ qua nếu lỗi
                    }
                }
                
                try {
                    const applyRes = await axios.post(`${node.url}/secondary/apply`, { updates: missingUpdates });
                    const { appliedLogs } = applyRes.data;
                    
                    // Ghi nhận thời gian áp dụng của từng update
                    if (appliedLogs && Array.isArray(appliedLogs)) {
                        appliedLogs.forEach(log => {
                            if (!appliedTimesMap[log.updateId]) {
                                appliedTimesMap[log.updateId] = {};
                            }
                            appliedTimesMap[log.updateId][node.id] = log.appliedTime;
                        });
                    }
                } catch (err) {
                    console.error(`[Replicator] Gửi cập nhật tới Node ${node.id} thất bại: ${err.message}`);
                }
            } else {
                console.log(`[Replicator] Node ${node.id} đã cập nhật đầy đủ.`);
            }
        }
        
        // Step 4: Kiểm tra xem các update nào đã hoàn thành đồng bộ trên toàn bộ các node (kể cả những node offline trước đó nay đã online và catch up)
        for (const update of pendingUpdates) {
            const uId = update.updateId;
            const appliedNodeTimes = appliedTimesMap[uId] || {};
            
            // Một update được coi là hoàn thành đồng bộ khi tất cả các Secondary (ở đây là 1 và 2) đều đã áp dụng xong
            const totalRequiredNodes = config.SECONDARY_NODES.length;
            const appliedNodesCount = Object.keys(appliedNodeTimes).length;
            
            if (appliedNodesCount === totalRequiredNodes) {
                // Đủ điều kiện tính toán Inconsistency Window
                const times = Object.values(appliedNodeTimes);
                const lastSecondaryAppliedTime = Math.max(...times);
                const inconsistencyWindowMs = lastSecondaryAppliedTime - update.primaryUpdateTime;
                
                // Lấy LikeCount trước khi sync của các Secondary (mặc định bằng 0 nếu thiếu)
                const beforeSyncNode1 = (beforeSyncLikesMap[uId] && beforeSyncLikesMap[uId][1]) !== undefined ? beforeSyncLikesMap[uId][1] : 0;
                const beforeSyncNode2 = (beforeSyncLikesMap[uId] && beforeSyncLikesMap[uId][2]) !== undefined ? beforeSyncLikesMap[uId][2] : 0;
                
                const logData = {
                    updateId: uId,
                    postId: update.postId,
                    primaryUpdateTime: update.primaryUpdateTime,
                    secondary1AppliedTime: appliedNodeTimes[1],
                    secondary2AppliedTime: appliedNodeTimes[2],
                    lastSecondaryAppliedTime,
                    inconsistencyWindowMs,
                    primaryLikeCount: update.newPrimaryLikeCount,
                    secondaryLikeCountBeforeSync: Math.min(beforeSyncNode1, beforeSyncNode2), // lấy mức cũ nhất
                    secondaryLikeCountAfterSync: update.newPrimaryLikeCount
                };
                
                // Ghi vào file CSV
                writeToCSV(logData);
                
                // Cập nhật thống kê summary
                updateSummary(inconsistencyWindowMs);
                
                console.log(`[Replicator] Update #${uId} hoàn thành sync! Inconsistency Window: ${inconsistencyWindowMs} ms.`);
                
                completedUpdateIds.push(uId);
                
                // Dọn dẹp cache
                delete appliedTimesMap[uId];
                delete beforeSyncLikesMap[uId];
            } else {
                console.log(`[Replicator] Update #${uId} chưa đồng bộ xong (chỉ mới áp dụng trên ${appliedNodesCount}/${totalRequiredNodes} nodes).`);
            }
        }
        
        // Step 5: Gửi ACK về cho Primary để xóa hàng đợi pending
        if (completedUpdateIds.length > 0) {
            await axios.post(`${PRIMARY_URL}/primary/updates/ack`, { updateIds: completedUpdateIds });
            console.log(`[Replicator] Đã gửi ACK về Primary cho các update: ${completedUpdateIds.join(', ')}`);
        }
        
    } catch (error) {
        console.error(`[Replicator] Lỗi trong chu kỳ đồng bộ: ${error.message}`);
    }
}

// Chạy định kỳ
setInterval(replicateBatch, config.BATCH_INTERVAL_MS);

// Kích hoạt ngay lập tức lần đầu
setTimeout(replicateBatch, 1000);
