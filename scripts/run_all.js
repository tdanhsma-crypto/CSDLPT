const { spawn } = require('child_process');
const path = require('path');

const processes = [];

function startProcess(name, command, args) {
    const child = spawn(command, args, { stdio: 'pipe', shell: true });
    processes.push({ name, child });
    
    child.stdout.on('data', (data) => {
        const lines = data.toString().trim().split('\n');
        lines.forEach(line => {
            if (line) console.log(`[${name}] ${line}`);
        });
    });
    
    child.stderr.on('data', (data) => {
        const lines = data.toString().trim().split('\n');
        lines.forEach(line => {
            if (line) console.error(`[${name} ERROR] ${line}`);
        });
    });
    
    child.on('close', (code) => {
        console.log(`[System] Tiến trình ${name} đã dừng với mã thoát ${code}`);
    });
}

console.log('=== KHỞI ĐỘNG HỆ THỐNG MÔ PHỎNG LAZY REPLICATION ===');

// Khởi chạy Primary
startProcess('Primary', 'node', [path.join(__dirname, '../src/primary.js')]);

// Khởi chạy Secondary 1 (Port 3001)
startProcess('Secondary 1', 'node', [
    path.join(__dirname, '../src/secondary.js'),
    '--id', '1',
    '--port', '3001',
    '--db', path.join(__dirname, '../data/secondary_1_db.json')
]);

// Khởi chạy Secondary 2 (Port 3002)
startProcess('Secondary 2', 'node', [
    path.join(__dirname, '../src/secondary.js'),
    '--id', '2',
    '--port', '3002',
    '--db', path.join(__dirname, '../data/secondary_2_db.json')
]);

// Đợi 2 giây cho các node khởi động xong mới chạy Replicator
setTimeout(() => {
    startProcess('Replicator', 'node', [path.join(__dirname, '../src/replicator.js')]);
}, 2000);

// Xử lý dọn dẹp khi tắt terminal (Ctrl+C)
process.on('SIGINT', () => {
    console.log('\n[System] Đang đóng tất cả các tiến trình con...');
    processes.forEach(p => {
        p.child.kill();
    });
    process.exit();
});
