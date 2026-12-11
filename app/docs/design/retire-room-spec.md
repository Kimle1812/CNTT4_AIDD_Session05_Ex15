# Thiết kế tính năng: Ngừng dùng phòng mà không mất lịch sử

## 1. Bối cảnh & Rủi ro khi giao cho AI

- Công ty muốn bỏ một phòng họp khỏi danh sách đặt mới (ví dụ phòng đang sửa chữa hoặc chuyển đổi công năng).
- Mockup bản 1 có nút **"Xóa phòng"**, nhưng **kế toán vẫn cần tra cứu đầy đủ lịch sử đặt phòng cũ** (kể cả các lịch đã hủy).
- **Rủi ro lớn nhất nếu thiết kế mơ hồ**: Agent có thể hiểu "xóa phòng" là `DELETE FROM rooms` (gây lỗi khóa ngoại hoặc xóa luôn các dòng trong `bookings` nếu thêm `ON DELETE CASCADE`), hoặc chỉ ẩn phòng trên giao diện mà không chặn `POST /api/bookings` ở backend.

## 2. Quy tắc nghiệp vụ bắt buộc

1. **Không mất một dòng lịch nào**, kể cả lịch đã hủy (`cancelled_at IS NOT NULL`). Tuyệt đối không dùng `DELETE FROM rooms` hay `DELETE FROM bookings`.
2. **Phòng đã ngừng sử dụng không thể đặt mới được** (bị loại khỏi danh sách đặt trên UI **và** bị chặn ở tầng API `POST /api/bookings` với mã `409 Conflict`).
3. **Có xác nhận rõ ràng trước khi thực hiện** (xác nhận 2 bước ngay trên thẻ phòng, không dùng `window.confirm()`).

## 3. Tự quyết các câu hỏi còn bỏ ngỏ

| Câu hỏi bỏ ngỏ | Quyết định chốt | Lý do |
|---|---|---|
| **1. Gọi thao tác là gì để không bị hiểu nhầm thành `DELETE`?** | Dùng thuật ngữ **`Ngừng sử dụng`** (UI) và **`retire`** (`PATCH /api/rooms/:id/retire`, cột `rooms.retired_at`). Tuyệt đối không tạo endpoint `DELETE /api/rooms/:id`. | Loại bỏ hoàn toàn sự mơ hồ giữa "xóa" và "ngừng sử dụng" ở cả tên nút, tên API và tên cột DB. |
| **2. Lịch đang hoạt động (`cancelled_at IS NULL`) của phòng đó xử lý thế nào?** | **Chặn ngừng sử dụng (`409 Conflict`)** nếu phòng vẫn còn bất kỳ lịch nào có `cancelled_at IS NULL`. Báo rõ số lịch đang hoạt động để người dùng chủ động hủy/dời lịch trước. | Tránh thao tác nguy hiểm âm thầm hủy hàng loạt cuộc họp của đồng nghiệp khác (như `Phỏng vấn` của Hà). Đảm bảo chủ sở hữu biết và chủ động xử lý trước khi đóng phòng. |
| **3. Lịch đã hủy (`cancelled_at IS NOT NULL`) của phòng đó có chặn ngừng phòng không?** | **Không chặn**, và giữ nguyên toàn bộ các bản ghi đã hủy trong DB. | Kế toán cần tra lại cả lịch đã hủy; lịch đã hủy không còn chiếm phòng nên không cần chặn việc ngừng sử dụng. |
| **4. Phòng đã ngừng hiển thị ở đâu để kế toán tra lịch cũ?** | - **Màn `Đặt phòng`**: Ẩn hoàn toàn khỏi dropdown chọn phòng.<br>- **Màn `Phòng họp`**: Chuyển từ lưới phòng hoạt động xuống mục riêng **`Phòng đã ngừng sử dụng`** (gắn badge `Đã ngừng sử dụng` + thời điểm ngừng, **không có nút `Đặt phòng này`**).<br>- **Màn `Tổng quan`**: Vẫn hiển thị toàn bộ lịch sử đặt (cả hoạt động & đã hủy) của phòng đã ngừng, gắn nhãn `Đã ngừng sử dụng`, **không có nút `Đặt phòng này`**. | Tách biệt rõ giữa "phòng có thể đặt" và "lịch sử kế toán cần tra cứu". Tải lại trang vẫn phản ánh đúng dữ liệu DB. |
| **5. Nếu gọi `PATCH /api/rooms/:id/retire` lần thứ 2 trên phòng đã ngừng?** | Trả về **`409 Conflict`** (`Phòng đã ngừng sử dụng trước đó`) và **không ghi đè** giá trị `retired_at` cũ. | Giữ nguyên dấu thời gian ngừng sử dụng ban đầu (audit trail không bị sai lệch). |
| **6. Nếu gọi `PATCH /api/bookings/:id/reschedule` cho lịch thuộc phòng đã ngừng?** | Chặn **`409 Conflict`** (`Phòng này đã ngừng sử dụng, không thể đổi giờ`). | Đảm bảo không thể tạo bản ghi đặt phòng mới cho phòng đã ngừng qua bất kỳ nhánh API nào. |

## 4. Thiết kế chi tiết giao diện (Màn hình)

### 4.1. Màn hình `Phòng họp` (`src/Rooms.jsx`) — xem ảnh `retire-room-design.png`
- Tải dữ liệu từ `GET /api/rooms?includeRetired=true`.
- **Khu vực 1 — Phòng đang hoạt động** (`retiredAt === null`):
  - Hiển thị dạng lưới thẻ `.room-grid`.
  - Mỗi thẻ hiển thị: Tên phòng, `Sức chứa: X người`, nút chính `#b3121b` **`Đặt phòng này`** và nút phụ **`Ngừng sử dụng`**.
  - Khi bấm **`Ngừng sử dụng`**: mở khối xác nhận ngay trong thẻ (không dùng `window.confirm()`):
    - Thông điệp cảnh báo: *"Phòng sẽ không thể đặt mới nữa. Toàn bộ lịch sử đặt phòng vẫn được giữ nguyên cho kế toán tra cứu."*
    - Hai nút: **`Chắc chắn ngừng dùng`** (`.btn-primary`) và **`Giữ lại`** (`.btn-secondary`).
    - Nếu server trả lỗi (ví dụ `409` do phòng còn lịch đang hoạt động), hiển thị thông báo lỗi `.error-text` rõ ràng ngay trong khối xác nhận (không đóng đột ngột) để người dùng biết lý do bị chặn.
- **Khu vực 2 — Phòng đã ngừng sử dụng** (`retiredAt !== null`, chỉ hiển thị khi có ít nhất 1 phòng đã ngừng):
  - Tiêu đề phụ `Phòng đã ngừng sử dụng`.
  - Thẻ phòng nền nhạt hơn (`.room-card-retired`), gắn badge **`Đã ngừng sử dụng`**, hiển thị `Sức chứa: X người` và `Ngừng dùng lúc HH:MM DD/MM/YYYY`.
  - **Không có nút `Đặt phòng này` và không có nút `Ngừng sử dụng`**.

### 4.2. Màn hình `Đặt phòng` (`src/BookingForm.jsx`)
- Tải danh sách phòng từ `GET /api/rooms` (mặc định chỉ trả phòng `retired_at IS NULL`).
- Nếu `initialRoomId` không còn nằm trong danh sách phòng đang hoạt động, tự động chọn phòng hoạt động đầu tiên (nếu có).
- Nếu không còn phòng nào đang hoạt động, vô hiệu hóa nút đặt và hiện thông báo rõ ràng.

### 4.3. Màn hình `Tổng quan` (`src/Overview.jsx`)
- `summary.totalRooms`: đếm số phòng đang hoạt động (hoặc ghi chú kèm số phòng đã ngừng nếu > 0).
- Trong khu vực **Tình trạng theo phòng**:
  - Phòng đã ngừng hiển thị badge **`Đã ngừng sử dụng`** (màu xám) và **không hiển thị nút `Đặt phòng này`**.
- Trong khu vực **Toàn bộ lịch đặt phòng**:
  - Vẫn hiển thị **đầy đủ 100% lịch sử** (kể cả lịch của phòng đã ngừng và lịch đã hủy). Nếu phòng của lịch đó đã ngừng, hiển thị thêm nhãn `(Đã ngừng)` cạnh tên phòng để kế toán nhận biết ngay.
