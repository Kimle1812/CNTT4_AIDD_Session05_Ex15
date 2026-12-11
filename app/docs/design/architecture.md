# Kiến trúc Dữ liệu, API & Luồng Dữ liệu — Ngừng sử dụng phòng

## 1. Sơ đồ dữ liệu (Mermaid ERD)

Bổ sung cột `retired_at TEXT` vào bảng `rooms` (mặc định `NULL`). Khởi tạo trong `server/db.js` phải có bước migration kiểm tra `PRAGMA table_info(rooms)` và chạy `ALTER TABLE rooms ADD COLUMN retired_at TEXT` nếu cột chưa tồn tại (tương thích dữ liệu cũ).

```mermaid
erDiagram
    ROOMS ||--o{ BOOKINGS : "has (NO CASCADE DELETE)"
    ROOMS {
        INTEGER id PK "Mã phòng"
        TEXT name "Tên phòng (vd: Phòng Sen)"
        INTEGER capacity "Sức chứa (số người)"
        TEXT retired_at "NULL nếu đang hoạt động; ISO timestamp nếu đã ngừng sử dụng"
    }
    BOOKINGS {
        INTEGER id PK "Mã lịch đặt"
        INTEGER room_id FK "Tham chiếu rooms.id — không bao giờ xóa"
        TEXT owner "Người đặt phòng"
        TEXT title "Nội dung cuộc họp"
        TEXT date "Ngày họp (YYYY-MM-DD)"
        TEXT start_time "Giờ bắt đầu (HH:MM)"
        TEXT end_time "Giờ kết thúc (HH:MM)"
        TEXT cancelled_at "NULL nếu đang hoạt động; ISO timestamp nếu đã hủy/đổi giờ"
    }
```

### Quy tắc bất biến ở tầng DB
- **Không có câu lệnh `DELETE`** trên `rooms` hoặc `bookings` ở bất kỳ đâu trong codebase.
- `rooms.retired_at IS NULL`: phòng đang hoạt động, có thể đặt mới.
- `rooms.retired_at IS NOT NULL`: phòng đã ngừng sử dụng, bị cấm đặt mới, nhưng bản ghi vẫn tồn tại vĩnh viễn để `JOIN` lịch sử `bookings`.

---

## 2. Đặc tả API

### 2.1. `GET /api/rooms`
- Query tùy chọn: `includeRetired=true`.
- Mặc định (không truyền hoặc `false`): chỉ trả về phòng đang hoạt động (`WHERE retired_at IS NULL ORDER BY id ASC`).
- Khi `includeRetired=true`: trả về tất cả các phòng (`ORDER BY id ASC`).
- Mỗi phần tử trả về:
  ```json
  {
    "id": 3,
    "name": "Phòng Mai",
    "capacity": 20,
    "retiredAt": null
  }
  ```

### 2.2. `PATCH /api/rooms/:id/retire`
Ngừng sử dụng một phòng (soft-retire). **Không có endpoint `DELETE /api/rooms/:id`**.

- **Kiểm tra theo thứ tự**:
  1. Tìm phòng theo `id`. Nếu không tồn tại -> `404 Not Found` `{"error": "Không tìm thấy phòng"}`.
  2. Nếu `room.retired_at !== null` -> `409 Conflict` `{"error": "Phòng đã ngừng sử dụng trước đó"}` (không ghi đè `retired_at`).
  3. Đếm số lịch đang hoạt động của phòng:
     `SELECT COUNT(*) AS total FROM bookings WHERE room_id = ? AND cancelled_at IS NULL`
     Nếu `total > 0` -> `409 Conflict`:
     ```json
     {
       "error": "Phòng còn 1 lịch đang hoạt động, vui lòng hủy lịch trước khi ngừng sử dụng",
       "activeBookingsCount": 1
     }
     ```
  4. Thực hiện cập nhật trong transaction / điều kiện an toàn:
     `UPDATE rooms SET retired_at = ? WHERE id = ? AND retired_at IS NULL`
  5. Trả về `200 OK`:
     ```json
     {
       "ok": true,
       "room": {
         "id": 3,
         "name": "Phòng Mai",
         "capacity": 20,
         "retiredAt": "2026-12-11T08:10:00.000Z"
       }
     }
     ```

### 2.3. Bảo vệ `POST /api/bookings` (Chống đặt vào phòng đã ngừng)
- Trước khi kiểm tra trùng giờ và `INSERT`, truy vấn `SELECT id, retired_at FROM rooms WHERE id = ?`.
- Nếu phòng không tồn tại -> `404 Not Found` `{"error": "Không tìm thấy phòng"}`.
- Nếu `room.retired_at !== null` -> `409 Conflict` `{"error": "Phòng này đã ngừng sử dụng, không thể đặt mới"}`.

### 2.4. Bảo vệ `PATCH /api/bookings/:id/reschedule`
- Kiểm tra phòng của lịch cần đổi giờ (`SELECT retired_at FROM rooms WHERE id = ?`).
- Nếu `room.retired_at !== null` -> `409 Conflict` `{"error": "Phòng này đã ngừng sử dụng, không thể đổi giờ"}`.

### 2.5. Cập nhật `GET /api/overview`
- Đọc toàn bộ `rooms` (gồm `retired_at AS retiredAt`) và toàn bộ `bookings` (gồm cả `cancelled_at IS NOT NULL` và lịch thuộc phòng đã ngừng).
- Mỗi phần tử trong `rooms[]` có thêm `retiredAt` (`null` hoặc ISO string) và `status`:
  - `"retired"` nếu `retiredAt !== null`
  - `"busy"` nếu `retiredAt === null && activeCount > 0`
  - `"free"` nếu `retiredAt === null && activeCount === 0`
- Mỗi phần tử trong `bookings[]` có thêm `roomRetiredAt` (`r.retired_at AS roomRetiredAt`) để giao diện hiển thị nhãn `(Đã ngừng)` bên cạnh tên phòng khi kế toán tra cứu.
- `summary.totalRooms`: số phòng đang hoạt động (`retiredAt === null`), kèm `summary.retiredRoomsCount`: số phòng đã ngừng sử dụng.

---

## 3. Luồng dữ liệu (Mermaid Sequence & Flowchart)

### Luồng ngừng sử dụng phòng (`PATCH /api/rooms/:id/retire`)

```mermaid
sequenceDiagram
    actor User as Quản trị / Người dùng
    participant UI as Rooms.jsx (React)
    participant API as server/index.js (:5191)
    participant DB as SQLite (server/data.db)

    User->>UI: Bấm "Ngừng sử dụng" trên thẻ phòng
    UI-->>User: Hiện hộp xác nhận ngay trên thẻ ("Chắc chắn ngừng dùng" / "Giữ lại")
    User->>UI: Bấm "Chắc chắn ngừng dùng"
    UI->>API: PATCH /api/rooms/:id/retire
    API->>DB: SELECT id, name, capacity, retired_at FROM rooms WHERE id = ?
    alt Không tìm thấy phòng
        API-->>UI: 404 { error: "Không tìm thấy phòng" }
    else Đã ngừng trước đó (retired_at != NULL)
        API-->>UI: 409 { error: "Phòng đã ngừng sử dụng trước đó" }
    else Đang hoạt động
        API->>DB: SELECT COUNT(*) FROM bookings WHERE room_id = ? AND cancelled_at IS NULL
        alt Còn lịch đang hoạt động (total > 0)
            API-->>UI: 409 { error: "Phòng còn X lịch đang hoạt động...", activeBookingsCount: X }
            UI-->>User: Hiện thông báo lỗi ngay trên thẻ, giữ nguyên trạng thái phòng
        else Không còn lịch hoạt động (total == 0)
            API->>DB: UPDATE rooms SET retired_at = <ISO> WHERE id = ? AND retired_at IS NULL
            API-->>UI: 200 { ok: true, room: { ..., retiredAt } }
            UI-->>User: Chuyển thẻ phòng xuống mục "Phòng đã ngừng sử dụng" (không có nút đặt)
        end
    end
```

### Luồng chống phá khi đặt mới vào phòng đã ngừng

```mermaid
flowchart TD
    A["Client hoặc script gọi POST /api/bookings { roomId }"] --> B["Server kiểm tra dữ liệu đầu vào"]
    B --> C["Truy vấn rooms WHERE id = roomId"]
    C --> D{"Phòng có tồn tại?"}
    D -->|"Không"| E["Trả 404: Không tìm thấy phòng"]
    D -->|"Có"| F{"rooms.retired_at IS NULL?"}
    F -->|"Không (đã ngừng)"| G["Trả 409: Phòng này đã ngừng sử dụng, không thể đặt mới"]
    F -->|"Có (đang hoạt động)"| H["Kiểm tra trùng giờ & INSERT bookings"]
    H --> I["Trả 201 { ok: true }"]
```
