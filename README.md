# Đồ án Cơ sở dữ liệu phân tán - Topic 47: Lazy Replication Inconsistency Window

Đồ án này thực hiện mô phỏng và đo lường **Cửa sổ bất nhất quán (Inconsistency Window)** và hiện tượng **Đọc dữ liệu cũ (Stale Read)** của giải thuật **Lazy Replication** (sao chép lười) dạng **Primary-Copy** ứng dụng cho tính năng đếm lượt thích bài viết ("Social Likes") trên mạng xã hội.

Dự án được xây dựng dựa trên các lý thuyết phân tán trong giáo trình *Principles of Distributed Database Systems* (M. Tamer Özsu & Patrick Valduriez).

---

## 1. Thành phần hệ thống

Hệ thống bao gồm:
1. **Primary Node (Cổng 3000):** Cổng tiếp nhận duy nhất mọi yêu cầu ghi lượt thích. Cập nhật dữ liệu ngay lập tức và lưu các update vào hàng đợi `pendingUpdates`.
2. **Secondary Node 1 (Cổng 3001):** Bản sao phụ thứ nhất phục vụ đọc dữ liệu và nhận đồng bộ.
3. **Secondary Node 2 (Cổng 3002):** Bản sao phụ thứ hai phục vụ đọc dữ liệu và nhận đồng bộ. Hỗ trợ tắt/bật giả lập sự cố sập node.
4. **Replication Service:** Dịch vụ chạy ngầm định kỳ mỗi 5 giây kéo dữ liệu cập nhật từ Primary và truyền không đồng bộ (batch) sang các Secondary. Đo lường cửa sổ bất nhất quán và ghi log.

---

## 2. Công nghệ sử dụng

* **Môi trường chạy:** Node.js (Version $\ge$ 20)
* **Framework Web:** Express (đối với các node)
* **HTTP Client:** Axios (giao tiếp chéo giữa các node và replicator)
* **Lưu trữ dữ liệu:** Cơ sở dữ liệu in-memory đồng bộ hóa ra file JSON cục bộ (`data/*_db.json`)

---

## 3. Cấu trúc thư mục

CSDLPT_TranDucAnh
├── src/
│   ├── config.js          # Định nghĩa hằng số cổng, tần suất đồng bộ và đường dẫn file
│   ├── database.js        # Helper đọc/ghi dữ liệu JSON an toàn
│   ├── primary.js         # Mã nguồn của Primary Node
│   ├── secondary.js       # Mã nguồn của Secondary Node
│   └── replicator.js      # Mã nguồn của Replication Service
├── scripts/
│   ├── init_db.js         # Script khởi tạo cơ sở dữ liệu mẫu ban đầu
│   ├── run_all.js         # Script khởi chạy đồng thời tất cả các node trong cụm
│   ├── run_demo_normal.js # Kịch bản Demo 1: Đồng bộ điều kiện bình thường
│   ├── run_demo_stale.js  # Kịch bản Demo 2: Minh họa hiện tượng Stale Read
│   └── run_demo_failure.js# Kịch bản Demo 3: Giả lập sập node phụ & tự động khôi phục
├── docs/
│   ├── project_proposal.md# Đề xuất dự án (Project Proposal)
│   ├── design_document.md # Tài liệu thiết kế hệ thống (Design Document)
│   ├── report.md          # Báo cáo học thuật chi tiết (tiếng Việt)
│   └── demo_script.md     # Kịch bản thuyết trình quay video demo
├── results/
│   ├── replication_log.csv       # Nhật ký đo lường Inconsistency Window thực tế
│   └── inconsistency_summary.json# File tổng kết các chỉ số hiệu năng (Avg, Min, Max)
├── package.json
└── README.md
```

---

## 4. Hướng dẫn cài đặt và chạy thử nghiệm

### 4.1. Chuẩn bị môi trường
Yêu cầu máy tính đã cài đặt sẵn **Node.js** và **npm**.

Mở terminal tại thư mục gốc của dự án (`d:\CSDLPT_TranDucAnh`) và cài đặt các thư viện cần thiết:
```bash
npm install
```

### 4.2. Khởi tạo cơ sở dữ liệu mẫu
Chạy lệnh sau để tạo dữ liệu ban đầu cho 20 bài viết mẫu:
```bash
node scripts/init_db.js
```

### 4.3. Khởi chạy toàn bộ cụm hệ thống phân tán
Để chạy toàn bộ hệ thống giả lập trên cùng một cửa sổ terminal (sử dụng child processes điều phối tự động):
```bash
node scripts/run_all.js
```
*Lưu ý: Giữ nguyên cửa sổ terminal này để hệ thống tiếp tục hoạt động.*

---

## 5. Các kịch bản thử nghiệm (Chạy trên Terminal khác)

Khi cụm hệ thống đang chạy ở terminal thứ nhất, mở thêm một terminal thứ hai tại thư mục gốc của dự án để chạy các kịch bản demo:

### Kịch bản 1: Đồng bộ trong điều kiện bình thường
Mô phỏng hành vi like bài viết, kiểm tra dữ liệu lệch pha trong vài giây và đạt nhất quán cuối cùng sau khi batch đồng bộ chạy qua. Đo lường cửa sổ bất nhất quán thông thường.
```bash
node scripts/run_demo_normal.js
```

### Kịch bản 2: Mô phỏng hiện tượng Stale Read (Đọc dữ liệu cũ)
Thực hiện like liên tục tại Primary và thực hiện truy vấn đọc từ Secondary mỗi 1.2 giây trong vòng 6 giây để chỉ ra các thời điểm người dùng đọc phải dữ liệu cũ, tính toán chỉ số Staleness.
```bash
node scripts/run_demo_stale.js
```

### Kịch bản 3: Chịu lỗi và Tự động phục hồi (Catch-up)
Hạ gục Secondary Node 2, thực hiện cập nhật like tại Primary, kiểm tra thấy dữ liệu trên Node 2 không thay đổi và báo lỗi 503. Bật lại Node 2, Replication Service tự động nhận diện và gửi bù cập nhật. Đo lường Inconsistency Window bị kéo dài lên đến hơn 7 giây do thời gian sập node.
```bash
node scripts/run_demo_failure.js
```

---

## 6. Đọc kết quả đo lường hiệu năng
Sau khi chạy xong các kịch bản, các file kết quả sẽ tự động được cập nhật tại thư mục `/results`:
* **Nhật ký đồng bộ:** `results/replication_log.csv` ghi nhận chi tiết thời gian ghi tại Primary, thời gian áp dụng tại từng Secondary và chỉ số Inconsistency Window của mỗi update.
* **Tóm tắt chỉ số:** `results/inconsistency_summary.json` cung cấp thống kê số lượng update, Inconsistency Window trung bình, lớn nhất và nhỏ nhất.

---
