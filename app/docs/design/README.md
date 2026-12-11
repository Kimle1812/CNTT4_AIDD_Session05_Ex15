# Tài liệu thiết kế — Ngừng sử dụng phòng không mất lịch sử

Thư mục này mô tả đầy đủ các quyết định nghiệp vụ, thiết kế màn hình, lược đồ dữ liệu, đặc tả API và luồng dữ liệu cho tính năng **Ngừng sử dụng phòng (Retire Room)** sao cho bất kỳ agent nào triển khai cũng không thể hiểu nhầm thành xóa cứng dữ liệu.

## Danh mục tài liệu

1. [retire-room-spec.md](./retire-room-spec.md) — Bối cảnh, các quyết định cho câu hỏi còn bỏ ngỏ (lịch sắp tới, hiển thị kế toán, chống hiểu sai), và thiết kế chi tiết trên từng màn hình.
2. [architecture.md](./architecture.md) — Sơ đồ dữ liệu (Mermaid ERD), đặc tả API (`PATCH /api/rooms/:id/retire`, `GET /api/rooms`, bảo vệ `POST /api/bookings`, `GET /api/overview`), và sơ đồ luồng dữ liệu (Mermaid Sequence & Flowchart).
3. `retire-room-design.png` — Ảnh thiết kế màn hình **Phòng họp** có xác nhận 2 bước tại chỗ và khu vực **Phòng đã ngừng sử dụng**.
