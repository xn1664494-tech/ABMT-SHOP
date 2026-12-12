# DEV1 — INTEGRATION SEAM REVIEW & MERGE PLAN

| Item | Giá trị |
|---|---|
| Ngày | 2026-11-27 |
| Phạm vi | 6 branch đã push, so với `main` @ `79d9920` |
| Hình thức | **Chỉ đọc** — không merge, không tạo PR, không chạy DB thật, không sửa code |
| Kết luận ngắn | 1 xung đột merge chắc chắn, 2 quyết định thiết kế cần Lead, các seam còn lại an toàn |
| Cập nhật sau approve | Kế hoạch đã thực hiện: 6 PR #99–#104 merged vào `main` @ `5099afa`; Seam A resolve tại PR-4 (commit `3bfc959`); Seam E/F vẫn mở. Regression cuối 264/264. |

---

## 1. Ma trận file chồng lấn

| File | PR-1 | PR-2 | PR-3 | PR-4 | PR-5 | PR-6 | Đánh giá |
|---|---|---|---|---|---|---|---|
| `src/controllers/authController.js` | ✅ | | | | | ✅ | Khác hàm, **không xung đột** |
| `src/routes/admin.route.js` | | | ✅ | ✅ | ✅(thừa kế) | | **Xung đột chắc chắn** |
| `src/services/orderStateMachine.js` | | ✅ | | ✅(thừa kế) | ✅(thừa kế, không sửa) | | Chỉ tồn tại trên nhánh PR-2→4→5 |
| `src/services/auditEvent.js` | | | ✅ | | | | An toàn |
| `src/model/Order.js` | | | | | ✅ | | An toàn |
| `package.json` / lock | | | | | | | **Không branch nào đổi dependency** |

PR-5 là hậu duệ của PR-4, PR-4 là hậu duệ của PR-2 — nên các file xuất hiện lại ở `git diff main..PR5` chỉ là thừa kế, không phải sửa thêm. Kiểm tra bằng `git diff PR4..PR5`: PR-5 **không** đụng `orderStateMachine.js`, `admin.route.js`, `adminOrderController.js`, `adminOrderValidator.js`.

---

## 2. Seam A — `src/routes/admin.route.js` (xung đột chắc chắn)

Cả PR-3 và PR-4 đều xuất phát từ `main` và sửa **cùng 2 vị trí**:

1. **Khối import** sau `} = require('../validators/adminUserValidator');`:
   - PR-3 thêm `AuditLogController` + `auditLogsQuerySchema`.
   - PR-4 thêm `updateOrderStatusSchema` ngay sau cùng một dòng đó.
2. **Cuối file** trước `module.exports`:
   - PR-3 thêm `router.get('/audit-logs', ...)`.
   - PR-4 thêm `router.patch('/orders/:orderId/status', ...)`.

PR-5 thừa kế bản của PR-4 nên khi merge PR-3 vào sau PR-4 (hoặc ngược lại) sẽ conflict ở cả 2 đoạn.

**Cách resolve đề xuất** (giữ cả hai, không bỏ route nào):
- import: giữ 4 dòng — `AdminOrderController`, `updateOrderStatusSchema`, `AuditLogController`, `auditLogsQuerySchema`;
- cuối file: giữ `GET /audit-logs` **trước** `PATCH /orders/:orderId/status` (đọc trước ghi, dễ đọc log sau khi đổi status);
- không đổi thứ tự middleware của route nào:
  - audit-log: `authenticate → authorize('admin') → validate(schema,'query') → list` (GET, không CSRF);
  - order-status: `authenticate → authorize('admin') → csrfProtection → validate(schema) → updateStatus`.

`main` đã có sẵn `csrfProtection` import sẵn trong `admin.route.js` → PR-4 không cần thêm import. `validate(schema, 'query')` đã được `src/middleware/validate.js` hỗ trợ → PR-3 đúng contract.

---

## 3. Seam B — `src/controllers/authController.js` (an toàn, nhưng chọn thứ tự)

- PR-1: **duy nhất** xoá 1 dòng trắng trong `forgotPassword` (staged edit của Lead).
- PR-6: **duy nhất** thêm `require('../services/CartService')` + khối merge trong `login`.

Hai hunk cách nhau (~40 dòng), không chung dòng → merge sạch. **Nên merge PR-1 trước**:
- PR-1 thay `test.skip` production Secure cookie bằng test chạy thật.
- PR-6 base trên `main` trước PR-1 nên vẫn giữ `test.skip` ở `test/auth.login.test.js:88` (đã kiểm chứng bằng `git grep`). Nếu merge PR-6 trước rồi PR-1,PR-1 vẫn sửa được file này (PR-6 không đụng file) — nhưng merge PR-1 trước giúp trạng thái `main` luôn không có skip.

Xác nhận: `forgotPassword` trên PR-6 **không đổi**; staged whitespace edit không bị nhân bản sang PR-6.

---

## 4. Seam C — audit constant: literal vs constant (an toàn, cần cleanup)

PR-4 (base trước PR-3) dùng literal `'admin.order.status.changed'` và `'Order'` trong `adminOrderController.js`. PR-3 định nghĩa:
- `AUDIT_ACTIONS.ADMIN_ORDER_STATUS_CHANGED = 'admin.order.status.changed'`
- `TARGET_TYPES.ORDER = 'Order'`

**Giá trị trùng hoàn toàn** → không sai behaviour khi merge. Sau khi PR-3 vào `main`, nên đổi 2 literal sang import constant (1 file, ~3 dòng) để tránh drift. Đây là cleanup, không phải blocker.

---

## 5. Seam D — `actorRole` trong status history (an toàn, dư marker)

- PR-2: do không được sửa `Order.js`, ghi `actorRole` vào payload `$push` **và** prefix `note` bằng `[role:<actorRole>]`.
- PR-5: thêm field `actorRole` vào `statusHistorySchema` → giờ field được lưu thật.

Comment cũ trong `orderStateMachine.js` vẫn nói schema chưa có field (PR-5 không đụng file này do scope). Marker trong `note` trở nên dư thừa nhưng **vô hại và giữ tương thích dữ liệu cũ**. Không cần sửa ngay; có thể dọn comment trong branch cleanup.

---

## 6. Seam E — lỗi ghi audit làm failed cả request đã đổi trạng thái ⚠️ cần Lead quyết

`publishAuditEvent` (`src/services/auditEvent.js`) chỉ `return publisher(event)` — **error lan ra ngoài**. Sau khi PR-3 wire publisher thật (`AuditLog.create`), 2 nơi gọi đều đang `await`:

| Nơi | Sau hành động ghi DB chính | Hệ quả nếu `AuditLog.create` lỗi |
|---|---|---|
| `adminOrderController.updateStatus` (PR-4) | CAS đổi status thành công | Trả 500 dù đơn đã đổi status |
| `adminUserService.updateUserRole` (T5-1-3 trên `main`, PR-3 cấp publisher thật) | `findByIdAndUpdate` role thành công | Trả 500 dù role đã đổi |

Đây là **tính nhất quán giữa mutation và audit**, không phải lỗi test (DB-free dùng no-op/fake publisher nên không lộ ra).

**Lựa chọn cần Lead chốt**:
1. Giữ nguyên: audit là một phần giao dịch ở tầng app → lỗi audit = lỗi request (đơn đã đổi thì vẫn đổi, nhưng client thấy 500). Cần document rõ.
2. Bọc `publishAuditEvent` bằng safe wrapper: log an toàn + swallow lỗi DB → request vẫn 200, audit có thể thiếu (cần cảnh báo/đếm để retry).

Không tự đổi trong phase này.

---

## 7. Seam F — huỷ đơn quá hạn chưa có audit event ⚠️ cần Lead quyết

PR-5 job gọi `cancelOrder({ actorRole: 'system', ... })`; `OrderCancellationService` **không** gọi `publishAuditEvent`. PR-3 mới chỉ có 2 action: `admin.user.role.changed`, `admin.order.status.changed` — không có action cho hệ thống.

Hệ quả: đơn bị job huỷ vẫn có `statusHistory` (có `actorRole: 'system'`), nhưng **không xuất hiện trong `AuditLog`**. Nếu yêu cầu audit trail đầy đủ, cần thêm action (ví dụ `system.order.expired`) + publish từ job/service. Đây là quyết định scope, không tự mở rộng.

---

## 8. Thứ tự merge đề xuất (chưa thực hiện)

| Bước | Branch | Lý do | Verify sau bước |
|---|---|---|---|
| 1 | PR-1 `fix/T4-1-2-csrf-forgot-reset` | Triệt tiêu `test.skip` sớm nhất; không đụng nhánh khác | Full DB-free 25 file (kỳ vọng 213/213, 0 skip) |
| 2 | PR-2 `feat/T5-1-2-order-state-machine` | Nền của PR-4/PR-5 | 21/21 regression |
| 3 | PR-3 `feat/T6-1-2-audit-log` | Đưa constant + publisher vào trước khi PR-4 cleanup | 36/36 regression |
| 4 | PR-4 `feat/T6-1-1-admin-order-status` | **Resolve Seam A tại đây** khi merge PR-3↔PR-4 | 21/21 + 8/8; kiểm tra 2 route vẫn cùng tồn tại |
| 5 | PR-5 `feat/T6-1-3-overdue-orders` | Đã chứa PR-4; chỉ thêm file mới + 3 file service/model | 43/43; xác nhận `actorRole` field có trong schema |
| 6 | PR-6 `feat/T5-1-1-login-cart-merge` | Base `main` cũ; merge cuối để kế thừa PR-1 | 8/8 + 38 test, xác nhận không còn skip |

Tuỳ chọn: merge PR-3 trước PR-2 cũng được, nhưng Seam A vẫn phải resolve như nhau.

**Sau khi đủ 6**: chạy 1 lần full DB-free suite trên `main`, rồi (khi có `TEST_MONGO_URI` riêng + xác nhận) chạy integration cho checkout/stock, cancel CAS, overdue job, audit log, cart merge. Migration legacy `node scripts/migrate-order-expires-at.js --apply` **không** tự chạy.

---

## 9. Checklist trước khi Lead merge

- [ ] Chốt Seam E (audit fail → 500 hay swallow).
- [ ] Chốt Seam F (có audit cho system expiry hay không).
- [ ] Chuẩn bị resolve đoạn import + 2 route trong `admin.route.js` (Seam A).
- [ ] Quyết định cleanup Seam C (literal → constant) và Seam D (comment stale) — nên gộp vào 1 commit nhỏ sau merge.
- [ ] Xác nhận cron ngoài web process `*/5 * * * *` cho `scripts/run-overdue-orders.js`.
- [ ] Xác nhận T7-1-3 (shared rate-limit store) được lên backlog riêng.

---

## 10. Kết luận rà soát

Không có thay đổi code, không merge, không tạo PR, không chạy DB. Cả 6 branch vẫn ở trạng thái đã push, `main` vẫn `79d9920`. Rủi ro lớn nhất là xung đột cơ học ở `admin.route.js` (đã có cách resolve rõ ràng); rủi ro thiết kế lớn nhất là audit failure propagation (Seam E) cần Lead chốt trước khi đưa lên production.
