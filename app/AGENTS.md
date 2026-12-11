# Quy ước dự án — Meeting Room Booking

Tài liệu này là nguồn quy ước bắt buộc để mọi agent xây dựng và bảo trì ứng dụng `meeting-room-booking` mà không thể hiểu sai các thao tác nguy hiểm.

## 1. Cấu trúc & Công nghệ
- Frontend: React 19 + Vite 7 (`src/`), cổng dev `5190`, proxy `/api` sang backend `5191`.
- Backend: Node.js HTTP server (`server/index.js`) + `node:sqlite` (`server/db.js`, tệp `server/data.db`).
- Không cài thêm thư viện ngoài nếu không thật sự cần thiết; giữ code gọn, dễ đọc.

## 2. Quy tắc dữ liệu bắt buộc (KHÔNG ĐƯỢC LÀM MẤT THÔNG TIN)
- **TUYỆT ĐỐI KHÔNG DÙNG `DELETE`** trên bảng `rooms` hay `bookings` và **KHÔNG dùng `ON DELETE CASCADE`**.
- **Không tạo endpoint `DELETE /api/rooms/:id`** hay bất kỳ endpoint xóa cứng nào.
- Hủy lịch chỉ cập nhật `bookings.cancelled_at = new Date().toISOString()`.
- Đổi giờ phải đánh dấu bản ghi cũ `cancelled_at` và chèn bản ghi mới trong transaction.
- **Ngừng sử dụng phòng** chỉ cập nhật `rooms.retired_at = new Date().toISOString()` thông qua `PATCH /api/rooms/:id/retire`:
  - Phải chặn `409 Conflict` nếu phòng vẫn còn lịch đang hoạt động (`cancelled_at IS NULL`).
  - Phải chặn `409 Conflict` nếu phòng đã ngừng sử dụng trước đó (không ghi đè `retired_at`).
  - Toàn bộ lịch sử đặt phòng (kể cả lịch đã hủy) phải còn nguyên vẹn 100% trong `bookings` và luôn tra cứu được qua `GET /api/overview` và `npm run show:bookings`.
- **Phòng đã ngừng không được đặt mới**:
  - `GET /api/rooms` mặc định chỉ trả về phòng có `retired_at IS NULL` (chỉ trả thêm phòng đã ngừng khi có query `includeRetired=true`).
  - `POST /api/bookings` và `PATCH /api/bookings/:id/reschedule` **bắt buộc kiểm tra `rooms.retired_at IS NULL` ở server** và trả về `409 Conflict` nếu phòng đã ngừng (không chỉ ẩn ở UI).

## 3. Quy ước giao diện (UI & Design System)
- Khung nội dung căn giữa `max-width: 860px`, nền trang `#f6f8fa` (`--bg`), chữ chính `#1f2328` (`--text`), chữ phụ `#59636e` (`--muted`), viền `#e2e4e9` (`--border`).
- Màu nhấn chính: `#b3121b` (`--primary`), hover `#910e15` (`--primary-hover`).
- Bo góc: nút `8px`, thẻ `12px`.
- Hiển thị dữ liệu bằng **thẻ (`card`)**, không dùng `<table>`.
- Định dạng ngày tiếng Việt: `Thứ Hai, 14/12`; định dạng giờ: `09:00–10:00` (dấu en-dash `–`).
- **Xác nhận thao tác nguy hiểm**: Mọi thao tác hủy lịch hoặc ngừng sử dụng phòng phải có bước xác nhận 2 bước ngay trên thẻ (nút `Chắc chắn ngừng dùng` / `Giữ lại`), **không dùng `window.confirm()` hay `alert()`**.
- Phòng đã ngừng sử dụng không bao giờ có nút `Đặt phòng này` ở bất kỳ màn hình nào (`Phòng họp`, `Tổng quan`, `Đặt phòng`).

## 4. Điều hướng & Màn hình
- Thanh điều hướng chính (`.app-nav`) gồm 4 tab theo thứ tự: `Tổng quan`, `Phòng họp`, `Đặt phòng`, `Lịch của tôi`.
- Mọi chi tiết về quy tắc ngừng phòng, lược đồ DB (`retired_at`), đặc tả API và luồng dữ liệu nằm trong `docs/design/` (`README.md`, `retire-room-spec.md`, `architecture.md`, `retire-room-design.png`).

## 5. Kiểm tra trước khi hoàn thành
- Chạy `npm run build` thành công không lỗi.
- Không làm hỏng các màn hình hiện có (`Tổng quan`, `Phòng họp`, `Đặt phòng`, `Lịch của tôi`).
- Không tự ý `git commit`.
