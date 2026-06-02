const fs = require('fs');
const path = require('path');

/**
 * Đọc dữ liệu từ file JSON an toàn
 */
function readDB(filePath) {
    try {
        if (!fs.existsSync(filePath)) {
            const dir = path.dirname(filePath);
            if (!fs.existsSync(dir)) {
                fs.mkdirSync(dir, { recursive: true });
            }
            fs.writeFileSync(filePath, JSON.stringify({ posts: {}, updates: [] }, null, 2), 'utf8');
        }
        const content = fs.readFileSync(filePath, 'utf8');
        return JSON.parse(content);
    } catch (error) {
        console.error(`Lỗi khi đọc file DB ${filePath}:`, error);
        return { posts: {}, updates: [] };
    }
}

/**
 * Ghi dữ liệu vào file JSON an toàn
 */
function writeDB(filePath, data) {
    try {
        const dir = path.dirname(filePath);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
    } catch (error) {
        console.error(`Lỗi khi ghi file DB ${filePath}:`, error);
    }
}

/**
 * Lấy số lượt like của một bài viết
 */
function getLikes(filePath, postId) {
    const db = readDB(filePath);
    return db.posts[postId] !== undefined ? db.posts[postId] : 0;
}

/**
 * Tăng/giảm lượt like của bài viết
 */
function incrementLikes(filePath, postId, delta) {
    const db = readDB(filePath);
    if (db.posts[postId] === undefined) {
        db.posts[postId] = 0;
    }
    db.posts[postId] += delta;
    if (db.posts[postId] < 0) db.posts[postId] = 0; // Tránh lượt like âm
    writeDB(filePath, db);
    return db.posts[postId];
}

module.exports = {
    readDB,
    writeDB,
    getLikes,
    incrementLikes
};
