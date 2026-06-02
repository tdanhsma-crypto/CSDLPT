const path = require('path');

module.exports = {
    PRIMARY_PORT: 3000,
    SECONDARY_NODES: [
        { id: 1, port: 3001, url: 'http://localhost:3001' },
        { id: 2, port: 3002, url: 'http://localhost:3002' }
    ],
    BATCH_INTERVAL_MS: 5000,
    
    // Đường dẫn lưu trữ dữ liệu
    DB_PATHS: {
        PRIMARY: path.join(__dirname, '../data/primary_db.json'),
        SECONDARY_1: path.join(__dirname, '../data/secondary_1_db.json'),
        SECONDARY_2: path.join(__dirname, '../data/secondary_2_db.json'),
    },
    
    // Đường dẫn kết quả đo lường
    RESULTS: {
        LOG_CSV: path.join(__dirname, '../results/replication_log.csv'),
        SUMMARY_JSON: path.join(__dirname, '../results/inconsistency_summary.json')
    }
};
