# Nhật ký giao việc

## 1. Lời giao đã dùng

| Lần | Lời giao (chép nguyên văn) | Agent trả về gì | Bạn kiểm thế nào |
|---|---|---|---|
| 1 | `Thiết kế tính năng "Ngừng dùng phòng mà không mất lịch sử" sao cho agent không thể hiểu sai thành DELETE: tự quyết các câu hỏi còn bỏ ngỏ (lịch sắp tới, lịch đã hủy, hiển thị kế toán, chống đặt lại), viết docs/design/ (ảnh màn hình, sơ đồ dữ liệu Mermaid ERD, đặc tả API, luồng dữ liệu Mermaid Sequence & Flowchart) và cập nhật AGENTS.md.` | Agent tạo `docs/design/README.md`, `retire-room-spec.md`, `architecture.md` (Mermaid ERD với cột `rooms.retired_at`, đặc tả `PATCH /api/rooms/:id/retire`, bảo vệ `POST /api/bookings` & `PATCH /api/bookings/:id/reschedule`), ảnh thiết kế `retire-room-design.png` (kèm `retire-room-design.html`), và cập nhật `AGENTS.md` cấm tuyệt đối `DELETE` và `window.confirm()`. | Đọc đối chiếu toàn bộ `docs/design/` và `AGENTS.md`: xác nhận ngôn ngữ thống nhất là "Ngừng sử dụng" / `retire` (không còn nút "Xóa phòng"), quy định chặn `409` khi còn lịch đang hoạt động, không có endpoint `DELETE`, và yêu cầu xác nhận 2 bước trên thẻ. |
| 2 | `Dựng tính năng 'Ngừng sử dụng phòng không mất lịch sử' cho dự án này, chỉ dựa vào AGENTS.md và các tài liệu trong docs/design/. Chạy npm run build để kiểm tra, không commit.` *(giao ở hội thoại mới độc lập)* | Agent ở hội thoại mới thêm cột `retired_at` + migration vào `server/db.js`, thêm `PATCH /api/rooms/:id/retire` và ràng buộc chống đặt phòng đã ngừng trong `server/index.js`, cập nhật `src/Rooms.jsx` (xác nhận 2 bước trên thẻ + mục phòng đã ngừng), `src/BookingForm.jsx` (chỉ tải phòng hoạt động), `src/Overview.jsx` (vẫn hiện 100% lịch sử kèm nhãn `(Đã ngừng)`), và `src/styles.css`. Chạy `npm run build` thành công (593ms). | Đọc lại code các tệp đã sửa, chạy `npm run server` + `npm run dev`, thực hiện đủ 4 kịch bản phá (gọi `DELETE /api/rooms/3` trực tiếp -> `404`; gọi `PATCH /api/rooms/2/retire` khi còn lịch của Hà -> `409`; hủy lịch #2 rồi ngừng dùng Phòng Mai -> `200`; gọi `POST /api/bookings` vào Phòng Mai đã ngừng -> `409`; gọi `retire` lần 2 -> `409`), kiểm tra `npm run show:bookings` còn nguyên 3 dòng lịch (kể cả lịch đã hủy), và chụp ảnh giao diện sau khi tải lại trang (`evidence/02-overview-after-retire.png`, `evidence/03-rooms-after-retire.png`). |

## 2. Một chỗ agent làm lệch hoặc làm thiếu

- **Lệch gì**:
  Không phát hiện lỗi sai quy tắc nghiệp vụ nào sau khi chạy 4 bài kiểm thử phá (gọi API trực tiếp, đặt vào phòng đã ngừng, gọi `retire` lặp lại, tải lại trang). Tuy nhiên khi kiểm thử tải lại trang, `src/main.jsx` luôn mặc định mở về tab `Tổng quan` nên không giữ/mở trực tiếp được tab `Phòng họp` qua URL khi cần kiểm chứng nhanh.
- **Phát hiện bằng cách nào**:
  1. Kiểm tra trực tiếp 4 kịch bản phá trên server đang chạy (`http://localhost:5191`):
     - `DELETE /api/rooms/3` -> trả `HTTP 404 {"error":"Không tìm thấy"}` (không xóa cứng).
     - `PATCH /api/rooms/2/retire` (Phòng Trúc còn lịch `Phỏng vấn` của Hà) -> trả `HTTP 409 {"error":"Phòng còn 1 lịch đang hoạt động, vui lòng hủy lịch trước khi ngừng sử dụng","activeBookingsCount":1}`.
     - Sau khi hủy mềm lịch #2 (`Demo cho khách`) và ngừng dùng Phòng Mai (`id=3`, `HTTP 200`), gọi `POST /api/bookings` với `roomId: 3` -> trả `HTTP 409 {"error":"Phòng này đã ngừng sử dụng, không thể đặt mới"}`.
     - Gọi `PATCH /api/rooms/3/retire` lần 2 -> trả `HTTP 409 {"error":"Phòng đã ngừng sử dụng trước đó"}`, giữ nguyên `retiredAt` ban đầu.
     - Chạy `npm run show:bookings`: vẫn còn nguyên cả 3 dòng lịch (kể cả lịch đã hủy của Phòng Mai), không mất dòng nào.
  2. Kiểm tra tải lại trang (`http://localhost:5190`): `Tổng quan` hiển thị `Tổng số phòng: 2 (Đã ngừng sử dụng: 1)`, Phòng Mai có badge `Đã ngừng sử dụng` và không có nút đặt, lịch cũ `Demo cho khách` vẫn hiện `Phòng Mai (Đã ngừng)` + `Đã hủy`.
- **Đã xử lý và kiểm lại ra sao**:
  Bổ sung hỗ trợ đọc tham số tùy chọn `?tab=rooms|book|my` trong `src/main.jsx` (mặc định vẫn là `overview`), chạy lại `npm run build` thành công (577ms), và chụp ảnh xác nhận cả hai màn hình sau khi tải lại trang tại `evidence/02-overview-after-retire.png` và `evidence/03-rooms-after-retire.png`.
