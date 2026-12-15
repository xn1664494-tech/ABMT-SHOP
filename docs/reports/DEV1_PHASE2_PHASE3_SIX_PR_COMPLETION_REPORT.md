# DEV1 — PHASE 2 HARDENING + PHASE 3 — SIX-PR COMPLETION REPORT

| Item | Giá trị |
|---|---|
| Base chung | `main` @ `79d9920135ad8970074d75968a2c76659814e3b5` |
| `main` sau khi merge đủ 6 PR | `5099afae66e6389a8613bb2eae46539e87550d24` |
| `main` sau PR #105 (sửa CI) | `fd32a8ecb3c37f6cbfb9e094dfa14b8ba48baa0a` |
| `main` sau PR #106 (audit hardening) | `86ebf370590c621b9eba0780d9a7357032b2b566` |
| Ngày | 2026-11-27 |
| GitHub PR | #99 → #104 **đều đã MERGED**; #105 (sửa CI đỏ), #106 (audit hardening) cũng **đã MERGED** |
| Regression cuối trên `main` | **269 tests — 269 pass — 0 fail — 0 skipped — exit 0** |
| CI trên `main` sau #106 | run `45976351087` — **SUCCESS toàn bộ** (seed, verify, unit, integration, postman, jest) |

> Trạng thái ban đầu là "chỉ push branch, không merge / không tạo PR". Lead sau đó **approve rõ** việc tạo PR và merge — báo cáo này phản ánh trạng thái cuối cùng.

---

## 1. Tổng hợp 6 PR

| PR | Task | Branch | Head commit | Merge commit vào `main` | Focused | Regression riêng |
|---|---|---|---|---|---|---|
| #99 | T4-1-2 Phase 2 hardening | `fix/T4-1-2-csrf-forgot-reset` | `4a9fb49` | `a8fdcfb` | 44/44 | 213/213 |
| #100 | T5-1-2 order state machine | `feat/T5-1-2-order-state-machine` | `8a8d824` | `e0dc89e` | 8/8 | 21/21 |
| #101 | T6-1-2 audit log | `feat/T6-1-2-audit-log` | `9c78e09` | `1f31b14` | 9/9 | 36/36 |
| #102 | T6-1-1 admin order status | `feat/T6-1-1-admin-order-status` | `3bfc959` | `8d9f6db` | 8/8 | 21/21 + 8/8 |
| #103 | T6-1-3 overdue orders | `feat/T6-1-3-overdue-orders` | `9e4bbd4` | `bfcd34d` | 18/18 | 43/43 |
| #104 | T5-1-1 login cart merge | `feat/T5-1-1-login-cart-merge` | `d6693af` | `5099afa` | 8/8 | 37/38 (1 skip có sẵn trước PR-1) |

> T5-1-3 (admin user API) **đã có trên `main`** từ trước, được tái sử dụng, không làm lại. Cộng 6 PR này, toàn bộ Phase 3 Dev 1 được phủ.

---

## 2. PR-1 (#99) — T4-1-2 Phase 2 security hardening

**Merge commit** `a8fdcfb`.

- Thêm `csrfProtection` vào `POST /api/auth/forgot-password` và `POST /api/auth/reset-password`: `authLimiter → csrfProtection → validate → controller`, khớp register/login.
- `src/middleware/rateLimiters.js`: giữ `MemoryStore`, **không thêm dependency**; ghi rõ limitation (per-process, không distributed — T7-1-3).
- `test/auth.login.test.js`: thay `test.skip` bằng test production chạy thật (`Secure`/`HttpOnly`/`SameSite=Strict`); bổ sung test response body không chứa token.
- `test/auth.csrf.test.js`: +4 test forgot/reset thiếu CSRF → 403, có CSRF → xử lý bình thường.
- **Staged whitespace edit** trong `forgotPassword` được giữ và đưa vào commit đầu `978d9cb`, message có dòng `keep existing staged whitespace edit in forgotPassword`. Không sang PR-6.
- **Commit bổ sung `4a9fb49`**: CI phát hiện `FP-4: production khong tra token` trả **403 thay vì 202** do test integration cũ không gửi CSRF. Đã sửa test lấy token từ `GET /api/auth/csrf` trước khi đổi `NODE_ENV=production`, rồi gửi cả cookie + header. Không dùng `test.skip`. Không chạy integration tại máy.

**Kết luận**: Phase 2 Dev 1 từ `COMPLETE WITH LIMITATIONS` → **FULL COMPLETE** về CSRF/test; chỉ còn limitation hạ tầng rate limiter.

---

## 3. PR-2 (#100) — T5-1-2 Order state machine

**Merge commit** `e0dc89e`.

- Service mới `src/services/orderStateMachine.js`, **không sửa `Order.js`**, dùng lại `Order.canTransition` / `ORDER_STATUS_FLOW`.
- Rule: admin `pending→confirmed|shipped`, `confirmed→shipping|cancelled`, `shipping→delivered`; customer/system chỉ `pending→cancelled`.
- Error: 404 `ORDER_NOT_FOUND`, 403 `ORDER_FORBIDDEN_ROLE`, 409 `ORDER_INVALID_TRANSITION`, 409 `ORDER_STATUS_CONFLICT` (CAS).
- CAS `{_id, status: from}` + `$push statusHistory`; conflict → không ghi history giả. Trả `{ order, from }` cho PR-4 build audit.
- Limitation ban đầu: schema chưa có `actorRole` → payload vẫn gửi kèm và `note` prefix `[role:<actorRole>]`; PR-5 đã thêm field riêng.

---

## 4. PR-3 (#101) — T6-1-2 Audit log

**Merge commit** `1f31b14`.

- Giữ nguyên 7 field `buildAuditEvent`; thêm `AUDIT_ACTIONS.ADMIN_ORDER_STATUS_CHANGED`, `TARGET_TYPES.ORDER`.
- `src/model/AuditLog.js`: append-only, 8 field lưu trữ (7 + `timestamp`), index action/actorId/target/timestamp, immutable, không soft-delete.
- `src/services/auditLogService.js`: sanitize đệ quy `before`/`after` (loại key `/password|token|secret|cookie|authorization|reset/i`), `installAuditLogPublisher()`, `listAuditLogs` phân trang.
- Publisher wired trong `src/app.js` **chỉ khi `NODE_ENV !== 'test'`** để preserve suite DB-free.
- `GET /api/admin/audit-logs`: admin only, phân trang, không CSRF, không route sửa/xoá.

---

## 5. PR-4 (#102) — T6-1-1 Admin order status API

**Merge commit** `8d9f6db` (sau commit resolve conflict `3bfc959`).

- `PATCH /api/admin/orders/:orderId/status`: `authenticate → authorize('admin') → csrfProtection → validate → controller`.
- Zod `adminOrderValidator`: status enum 4 giá trị, `note` optional ≤500, `.strict()`.
- Controller gọi lại `transitionOrderStatus`; **chỉ publish audit sau transition thành công** (`admin.order.status.changed` / `Order`, before/after status). Không refactor cancellation.
- Dùng literal string cho action/targetType (giá trị trùng constant PR-3) — vẫn chưa cleanup sang import constant.
- **Xung đột merge đã resolve**: PR-3 và PR-4 cùng sửa `src/routes/admin.route.js` ở khối import và đoạn trước `module.exports`. Giữ cả 4 import và cả 2 route (GET audit-logs trước, PATCH order-status sau), không đổi middleware. `git merge origin/main` trong worktree PR-4, test `46/46 pass` trước khi push.

---

## 6. PR-5 (#103) — T6-1-3 Overdue orders + restock

**Merge commit** `bfcd34d` (merge sạch).

- `Order.expiresAt` (default null), index `{status, paymentStatus, expiresAt}` **không sparse**, static `PENDING_TTL_MINUTES` (default 30), `statusHistory.actorRole` additive — đóng limitation PR-2.
- Checkout gán TTL, giữ nguyên thứ tự trừ kho → tạo order → xoá cart → compensation.
- `cancelOrder` nhận `expectedPaymentStatus` tùy chọn; chỉ actor `system` khoá `paymentStatus` trong CAS cùng `{_id, status, stockRestoredAt: null}`. Customer/admin giữ nguyên.
- Job `cancelOverdueOrders`, runner `--dry-run|--batch`, migration mặc định dry-run / chỉ ghi với `--apply`.
- Bằng chứng concurrency: chạy 2 lần chỉ hoàn kho 1 lần; hai worker cùng thấy 1 đơn chỉ 1 CAS thắng.

**Limitation**: legacy cần chạy tay `node scripts/migrate-order-expires-at.js --apply`; cron đề xuất `*/5 * * * *` ngoài web process; `expiresAt` là hạn giữ kho, **không phải TTL index xoá document**.

---

## 7. PR-6 (#104) — T5-1-1 Login cart merge

**Merge commit** `5099afa`.

- `authController.login` gọi `CartService.resolveCartForRequest({ userId: user._id || user.id, cartId: req.cookies && req.cookies.cartId, res, mergeOnConflict: 'clamp' })` sau `setAuthCookies`.
- Phải lấy `user._id || user.id` vì `loginUser()` trả public user chỉ có `id`.
- Merge lỗi → `try/catch`, chỉ log `error.message`, vẫn trả 200; không trả cờ `cartMergeAdjusted`.
- `forgotPassword` không đổi; staged whitespace edit của PR-1 không lặp sang branch này.
- Merge vào `main` sạch dù PR-1 đã đổi `authController.js` (khác hàm).

---

## 8. Tiến trình merge và regression trên `main`

| Bước | PR | Sau merge `main` @ | Regression DB-free | Kết quả |
|---|---|---|---|---|
| 1 | #99 | `a8fdcfb` | 25 file gốc | 213/213, 0 skip, exit 0 |
| 2 | #100 | `e0dc89e` | + `order.state-machine` | 221/221, 0 skip, exit 0 |
| 3 | #101 | `1f31b14` | + `audit-log` | 230/230, 0 skip, exit 0 |
| 4 | #102 | `8d9f6db` | + `admin.order-status` | 238/238, 0 skip, exit 0 |
| 5 | #103 | `bfcd34d` | + `cancel-overdue-orders` | 256/256, 0 skip, exit 0 |
| 6 | #104 | `5099afa` | + `auth.cart-merge-on-login` | **264/264, 0 skip, exit 0** |

Lệnh regression dùng `node --test <30 file DB-free>`, không bao gồm `test/integration/*`. Mỗi bước `git pull --ff-only origin main` trước khi chạy.

---

## 8.1 PR #105 — sửa CI đỏ trên `main` (sau 6 PR)

Merge commit `fd32a8e`. Chi tiết: `docs/reports/PR105_CI_SEED_FIX.md`.

- Nguyên nhân có sẵn: `scripts/seed.js` tạo 2 category `Áo` → trùng slug `ao` → E11000 `slug_1` → integration bị SKIP hàng loạt; fixture SKU `SP-AO-001..006` trùng dải seed → jest fail; verify kỳ vọng 6/6 nhưng seed tạo 8/7.
- Sửa: tên category con unique (`ao-nam`, `ao-nu`, …), dời SKU fixture ra dải riêng, kỳ vọng verify đúng 8/7, tách DB riêng cho integration/jest trong workflow, và `--test-concurrency=1` cho `test:integration`.
- Ba lần lặp CI (#105) để lộ và fix các lỗi bị mass-SKIP che giấu; cuối cùng run `45971811074` **SUCCESS toàn bộ**. Sau merge, run `45972388513` trên `main` cũng **SUCCESS toàn bộ**.
- Không đụng code của 6 PR, không dùng `test.skip`, không đổi model/assertion logic.

---

## 8.2 PR #106 — audit hardening (sau PR #105)

Merge commit `86ebf37`. Chi tiết: `docs/reports/PR106_AUDIT_HARDENING.md`; ops handoff: `docs/reports/DEV1_OPS_RUNBOOK_HANDOFF.md`.

- Lead chọn chính sách **fail-open + log**: `publishAuditEvent` catch lỗi publisher, ghi 1 dòng JSON `scope=audit` (không log `before/after`) rồi trả về; mutation đã lưu DB không bị đổi thành 500.
- Job quá hạn phát `AUDIT_ACTIONS.SYSTEM_ORDER_EXPIRED` sau CAS cancel + hoàn kho thành công; actor/target `system`/`Order`; audit lỗi không tăng `summary.failed`.
- Dọn literal sang `AUDIT_ACTIONS`/`TARGET_TYPES` và comment stale; không đổi schema/workflow, không thêm dependency.
- Test mới: publisher fail-open (service + controller + job), event system expiry đúng `actor/target/before/after`. DB-free local **269/269 pass, 0 fail, 0 skip, exit 0** (targeted 63/63).
- CI PR #106: run `45975225124` (code) và `45975810520` (docs) đều **SUCCESS toàn bộ**; sau merge, run `45976351087` trên `main` cũng **SUCCESS toàn bộ**.

---

## 9. Ràng buộc kiểm chứng

- Tại máy **không chạy** integration/DB thật, không đọc `.env`, secret, token, Mongo URI, password. Không dùng `test.skip` làm bằng chứng PASS.
- CI GitHub đã chạy đầy đủ seed + verify + unit + integration + postman + jest cho PR #105, PR #106 và cho `main` sau mỗi merge — **đều success** (xem mục 8.1, 8.2). Trước PR #105 CI `main` đỏ sẵn do seed trùng slug/SKU; riêng PR-1 từng làm `FP-4` fail và đã được sửa ở `4a9fb49`.
- Không chạy migration legacy; không thêm dependency mới.
- Git: `git add` đích danh, `git merge origin/main` để resolve conflict PR-4 — **không** rebase, cherry-pick, force push, reset, clean, `git add .`.
- Chi tiết rà soát seam: `docs/reports/DEV1_INTEGRATION_SEAM_REVIEW_AND_MERGE_PLAN.md`.

---

## 10. Quyết định còn mở (không tự thực hiện)

1. ~~Audit failure propagation~~ — **đã xong ở PR #106**: fail-open + log theo lựa chọn của Lead. Còn backlog riêng: outbox/retry nếu yêu cầu compliance "không được mất audit".
2. ~~Audit cho system expiry~~ — **đã xong ở PR #106**: action `system.order.expired`, publish sau CAS cancel + hoàn kho.
3. ~~Cleanup literal/comment stale~~ — **đã xong ở PR #106**.
4. **Hạ tầng (vẫn chờ Lead)**: T7-1-3 shared rate-limit store (cần approve dependency); cron `*/5 * * * *` cho `scripts/run-overdue-orders.js`; migration legacy `--apply` trong môi trường có DB. Xem `docs/reports/DEV1_OPS_RUNBOOK_HANDOFF.md`.

---

## 11. Kết luận

Cả 6 PR (#99–#104) đã tạo, review bằng test, merge vào `main` theo thứ tự được approve. PR #105 sửa CI đỏ có sẵn; PR #106 hoàn tất audit hardening theo lựa chọn fail-open + log. Regression cuối **269/269 pass, 0 fail, 0 skip, exit 0**; CI trên `main` sau merge **xanh toàn bộ**. `main` @ `86ebf37`. Phase 2 hardening + Phase 3 Dev 1 hoàn tất về code và CI; chỉ còn hạ tầng/outbox (mục 10) chờ Lead.
