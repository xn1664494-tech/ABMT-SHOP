---
marp: true
theme: default
paginate: true
size: 16:9
title: ABMT Shop — Demo tổng hợp T8-4-2
description: Slide demo và kịch bản tập dượt toàn nhóm; base main @ 6b6410a
---

<!-- _class: lead -->
<!-- _paginate: false -->

# ABMT Shop — Demo tổng hợp

**T8-4-2 · Slide & kịch bản demo · Tập dượt toàn nhóm**

WBS `4.8.11` · Sản phẩm: Slide & demo (tài liệu)  
Người trình bày: `<điền>` · Ngày demo: `<điền>` · Base: `main @ 6b6410a`

<!-- MC mở đầu: “Hôm nay chúng tôi demo luồng mua hàng đầu đến đầu, phần quản trị và các lớp bảo vệ. Mọi con số chiếu ra đều có link tới báo cáo minh chứng; phần chưa có minh chứng sẽ được nói rõ là chưa.” -->

---

## Lộ trình 15 phút

| Phút | Nội dung | Người |
|---:|---|---|
| 0–2 | Tổng quan hệ thống & bản đồ demo | MC |
| 2–7 | Khách hàng: duyệt → lọc → giỏ → đăng nhập → đặt hàng | Customer |
| 7–11 | Admin: vòng đời đơn, tài khoản, RBAC, audit | Admin |
| 11–14 | Bảo mật & hiệu năng: CSRF/IDOR, tồn kho, cache, test | MC |
| 14–15 | Hạn chế & Q&A | MC |

**Nguyên tắc:** không chiếu secret · không dùng DB production · không thao tác ngoài kịch bản.

---

## Hệ thống trong một nhìn

- MVC: `routes → middleware → controllers → services → model`
- EJS cho HTML; JSON API dưới `/api`
- Auth: JWT trong cookie `HttpOnly`, refresh rotation, `tokenVersion`
- 4 phân hệ: Xác thực & Bảo mật · Danh mục sản phẩm · Giỏ hàng & Đơn hàng · Quản trị

![Kiến trúc tổng thể](<../thiet-ke-csdl/Kiến trúc tổng thể.png>)

*Nguồn: [`Kiến trúc tổng thể.png`](<../thiet-ke-csdl/Kiến trúc tổng thể.png>), [`README.md`](../../README.md) §1, §13.*

---

## Bản đồ điểm chạm demo

| # | Điểm chạm | URL / API | Vai trò |
|---:|---|---|---|
| 1 | Trang chủ + catalog | `/`, `/catalog?category=nam&size=M&sort=price_asc` | Guest |
| 2 | Chi tiết + giỏ hàng | `/products/:slug`, `/cart`, `POST /api/cart/items` | Guest |
| 3 | Đăng ký/đăng nhập + gộp giỏ | `/register`, `/login`, `POST /api/cart/merge` | Customer |
| 4 | Thanh toán + tạo đơn | `/checkout`, `POST /api/orders` | Customer |
| 5 | Quản trị đơn | `/admin/orders`, `/admin/orders/:code` | Admin |
| 6 | Tài khoản + phân quyền | `/admin/accounts`, `/api/admin/access-check` | Admin / HR / PR |
| 7 | Kiểm tra bảo mật | `postman/AdminOrders...`, `Cart`, `AdminAuditLogs` | MC |

---

## Scene 1 — Khách vắng lai duyệt sản phẩm

- `/` → banner, danh mục nổi bật.
- `/catalog` → chọn **Nam**, size **M**, sort **Giá tăng dần**.
- Quan sát: URL mang `category`, `size`, `sort`; danh sách có phân trang.
- `/products/ao-thun-co-tay` → chọn biến thể **M / Đen**.

> Điểm nhấn: lọc dùng `$elemMatch` trên **cùng một biến thể** (size + màu + còn hàng), không ghép chéo.

*Căn cứ: [`README.md`](../../README.md) §13, [`T4-2-1_PRODUCT_FILTER.md`](../reports/T4-2-1_PRODUCT_FILTER.md).*

---

## Scene 2 — Giỏ guest → đăng nhập → gộp giỏ

1. Thêm vào giỏ ở trang chi tiết; badge giỏ tăng.
2. `/cart` → kiểm tra dòng hàng, số lượng, tạm tính/phí ship/tổng.
3. `/register` → tài khoản **customer** dùng cho demo (đã xác minh SĐT ở bước chuẩn bị).
4. `/login` → hệ thống gộp giỏ guest vào giỏ user; thông báo điều chỉnh số lượng nếu vượt tồn.

> Điểm nhấn: hai chế độ giỏ (guest/customer) + merge, không mất hàng khi đăng nhập.

*Căn cứ: [`T5-2-3_TWO_CART_MODES.md`](../reports/T5-2-3_TWO_CART_MODES.md), [`PR6_T5-1-1_LOGIN_CART_MERGE.md`](../reports/PR6_T5-1-1_LOGIN_CART_MERGE.md).*

---

## Scene 3 — Thanh toán & tạo đơn

- `/account?tab=overview` → địa chỉ mặc định đã lưu.
- `/checkout` → chọn địa chỉ, phương thức **COD**, kiểm tra tạm tính + phí ship + tổng.
- Bấm đặt hàng → nhận **mã đơn** (`order.code`) và trạng thái `pending`.
- `/account?tab=orders` → đơn xuất hiện ở đầu danh sách.

**Điều kiện:** tài khoản customer phải `phoneVerified = true`; nếu không, API trả `403 PHONE_NOT_VERIFIED`.

*Mã nguồn: [`order.route.js`](../../src/routes/order.route.js):30–45, [`checkout.js`](../../src/routes/pages/checkout.js):11–86.*

---

## Scene 4 — Vòng đời đơn hàng

`pending → confirmed → shipping → delivered → completed`  
Nhánh hủy: `pending | confirmed → cancelled` (hoàn kho, ghi `stockRestoredAt`)  
Nhánh hoàn trả: `delivered | completed → return_requested → returned` (admin duyệt, hoàn kho) hoặc `return_requested → completed` (admin từ chối)

| Tác nhân | Hành động | Kết quả |
|---|---|---|
| Admin | Xác nhận / bàn giao vận chuyển | `confirmed` / `shipping` |
| Hệ thống | Giả lập carrier (dev) | `delivered` |
| Customer | “Đã nhận hàng” | `completed` |
| Customer | Yêu cầu hoàn trả trong hạn 7 ngày | `return_requested` |
| Admin | Duyệt / từ chối hoàn trả | `returned` / `completed` |
| Admin/Customer | Hủy ở trạng thái cho phép | `cancelled` + hoàn kho |

*Nguồn: `ORDER_STATUSES`/`ORDER_STATUS_FLOW` tại [`Order.js`](../../src/model/Order.js):4–13,15–26 và `ACTOR_PERMISSIONS` tại [`orderStatusService.js`](../../src/services/orderStatusService.js):15–33. [`Bảng 6`](../reports/PHASE4_DEV4_T8_4_1_FINAL_REPORT.md) của T8-4-1 đã cập nhật đủ 8 trạng thái.*

---

## Scene 5 — Quản trị & phân quyền theo section

| Section | Admin | HR | PR |
|---|:---:|:---:|:---:|
| `dashboard` | ✓ | xem | xem |
| `products`, `categories` | ✓ | — | ✓ |
| `orders` | ✓ | — | — |
| `accounts.customers` | ✓ | xem | — |
| `accounts.staff` | ✓ | xem + khóa/mở | — |

- `/admin/accounts?tab=customers` → danh sách khách.
- `/admin/accounts?tab=staff` → HR vào được, PR bị **403**.
- `/admin/orders` → HR bị **403** (kiểm tra phủ quyền cả API lẫn trang HTML).

*Nguồn: [`permissions.js`](../../src/config/permissions.js):25–37, [`pages/admin.js`](../../src/routes/pages/admin.js):10–23.*

---

## Scene 6 — Audit & dashboard

- `/admin` → thống kê, đơn gần đây, sản phẩm sắp hết hàng, top bán chạy.
- Thao tác nhạy cảm (đổi role, trạng thái nhân sự, chuyển trạng thái đơn) → ghi **audit log**.
- `GET /api/admin/audit-logs` → danh sách log; chỉ đọc, không có route sửa/xóa.

> Điểm nhấn: quyền được đọc từ DB, không tin `role` do client khai trong JWT.

*Căn cứ: [`PR3_T6-1-2_Audit_LOG.md`](../reports/PR3_T6-1-2_Audit_LOG.md), [`T4-4-3_RBAC_FILTER_TESTS.md`](../reports/T4-4-3_RBAC_FILTER_TESTS.md).*

---

## Bảo mật: bốn kiểm tra ngắn

| Kiểm tra | Cách làm | Kỳ vọng |
|---|---|---|
| CSRF | Gửi `POST` thiếu `X-CSRF-Token` | `403` |
| IDOR | Sửa địa chỉ của user khác | `404` |
| RBAC | Customer tự khai `role=admin` trong token | `403` |
| Rate limit | Liên tục đăng nhập sai quá ngưỡng | `429` |

Dùng collection trong [`postman/`](../../postman/) để chiếu request/response thật, không thử trên dữ liệu thật.

*Căn cứ: [`PHASE4_DEV4_T7_4_2_SECURITY_TEST_REPORT.md`](../reports/PHASE4_DEV4_T7_4_2_SECURITY_TEST_REPORT.md).*

---

## Hiệu năng & chống lỗi

- **Tồn kho:** 20 request đồng thời cho 1 biến thể còn 1 → đúng 1 đơn `201`, 19 đơn `409`, stock về 0 (3/3 vòng PASS).
- **Truy vấn:** `/api/cart` 7 → 3 read; `/admin/orders` 7 → 3; category tree 6 → 4.
- **Cache cây danh mục:** warm mean 36.24 ms → 2.138 ms; warm p95 38.613 ms → 2.716 ms (TTL 60 s).

*Căn cứ: [`T7-2-1_CONCURRENCY_STOCK.md`](../reports/T7-2-1_CONCURRENCY_STOCK.md), [`T7-2-2_QUERY_OPTIMIZATION.md`](../reports/T7-2-2_QUERY_OPTIMIZATION.md), [`T7-2-3_CATEGORY_CACHE.md`](../reports/T7-2-3_CATEGORY_CACHE.md).*

---

## Minh chứng kiểm thử (có điều kiện)

| Suite | Kết quả đại diện | Ghi chú |
|---|---|---|
| `npm test` | 390 pass / 0 fail / 6 skip (396 tests) | Cần `JWT_SECRET` test, chạy tuần tự |
| `npm run test:integration` | 55 pass / 0 fail / 14 skip | 14 skip khi thiếu `MONGODB_URI_TEST` |
| `npm run test:security` | 6/6 pass | T7-4-2 |
| `npm run test:coverage` | combined 81.43% lines · 65.76% branches · 77.12% functions | Artifact T7-4-3 |

*Nguồn: [`Bảng 11–13`](../reports/PHASE4_DEV4_T8_4_1_FINAL_REPORT.md). Không trình bày con số khi chưa có artifact đi kèm.*

---

## Hạn chế cần nói rõ

- Rate limit dùng bộ nhớ tiến trình → chưa chia sẻ nhiều instance.
- Audit log fail-open → downtime lâu có thể mất event.
- Cache danh mục in-process → stale tối đa 60 s nếu ghi trực tiếp DB.
- XSS mới có 8 test output-encoding ở mega menu; **chưa có browser E2E**.
- Một số báo cáo vẫn ghi “chờ Dev 3 review”; không tự nâng trạng thái workbook.

---

<!-- _class: lead -->
<!-- _paginate: false -->

## Kết thúc & Q&A

**Demo trơn tru = đúng luồng · đúng kỳ vọng · có fallback trong 30 giây.**

Tài liệu đi kèm:
- [`Kịch bản demo`](T8-4-2_DEMO_SCRIPT.md)
- [`Checklist tập dượt`](T8-4-2_REHEARSAL_CHECKLIST.md)
- [`Báo cáo T8-4-2`](../reports/PHASE4_DEV4_T8_4_2_DEMO_REHEARSAL_REPORT.md)

<!-- Backup slide: nếu lỗi, quay lại Scene 1 với catalog đã seed; không tự sửa code trên sân khấu. -->
