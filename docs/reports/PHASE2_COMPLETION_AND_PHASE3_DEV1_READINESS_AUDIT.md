# PHASE 2 COMPLETION & PHASE 3 DEV 1 READINESS — INDEPENDENT CODE AUDIT

| Item | Giá trị |
|---|---|
| Ngày audit | 2026-11-27 11:00 +07:00 |
| Phạm vi | `main` local, so với `origin/main`; **audit-only**, không sửa code/WBS/CI |
| Mục tiêu | Verify 6 task Phase 2 Dev 1 đã hoàn thành chưa; đánh giá 6 task Phase 3 Dev 1 sẵn sàng đến mức nào |
| Nguồn quyền lực | `docs/ABMT_Phan_chia_cong_viec.xlsx` → sheet `02_WBS`, `06_Phụ thuộc` (cột Owner/Reviewer/DoD/Phụ thuộc) |
| Nguyên tắc evidence | Chỉ dùng code/test hiện có trên `main` + test chạy mới trong audit này. **Không** dùng báo cáo cũ, branch chưa merge, commit không phải ancestor, hay test `skip` làm bằng chứng hoàn thành. |
| Dữ liệu nhạy cảm | Không đọc/in `.env`, secret, token, Mongo URI thật; không chạy test integration/DB. |

---

## 1. Git snapshot

| Trường | Giá trị |
|---|---|
| Branch hiện tại | `main` |
| HEAD | `79d9920135ad8970074d75968a2c76659814e3b5` |
| `origin/main` | `79d9920135ad8970074d75968a2c76659814e3b5` (bằng HEAD) |
| Working tree | `M  src/controllers/authController.js` (**staged**, thay đổi của người dùng — audit không đụng vào); 11 file untracked dưới `docs/reports/`, `scripts/create-admin.js`, `test/scripts/` (giữ nguyên) |
| Worktree khác | `D:/ABMT_Shop/ABMT-SHOP-dev1-current-user` trên `fix/T2-1-1-current-user-api` @ `c309879` — **không phải ancestor của main**, không tính vào evidence |
| Trạng thái WBS | Cột `Trạng thái`/`% xong` của 12 task dưới đây đều là `Chưa bắt đầu`, `0` → **stale**, không dùng làm bằng chứng |

Lưu ý quan trọng: `main` đã tiến xa hơn giả thiết ban đầu của đề bài — Phase 3 Dev 2 (cart API, checkout/stock, order create/cancel, dashboard) và T6-4-x (UI) đã được merge (merge PR gần nhất là #98). Do đó phải audit theo code thực tế, không theo giả thiết "Phase 3 chưa có gì".

---

## 2. Phase 2 Dev 1 — Task matrix (6 task)

| Task | WBS DoD | Evidence trên `main` | Kết luận |
|---|---|---|---|
| **T3-1-1** Đăng ký | Zod, trùng email → 409, bcrypt, default `customer`, không nhận `role` từ client | `src/services/authService.js` (`registerUser`: lowercase/trim email, `findOne` → 409, `bcrypt.hash(...,10)`, force `role: 'customer'`); `src/validators/authValidator.js` (`registerSchema` strip unknown); `src/routes/auth.route.js` (`authLimiter`, `csrfProtection`). Test `auth.register.test.js` xanh. | **DONE** |
| **T3-1-2** Đăng nhập | Thông báo chung; JWT ngắn trong cookie HttpOnly + Secure + SameSite | `authService.login` trả 401 chung; `tokenService` set `accessToken`/`refreshToken` HttpOnly, `SameSite=strict`, `Secure` khi `NODE_ENV=production`; TTL `JWT_ACCESS_EXPIRES_IN` mặc định `15m`; không trả token trong body. Test `auth.login.test.js` có 1 case `Secure` bị `test.skip` → **không tính**, nhưng code inspection xác nhận có `secure`. | **DONE** (với lưu ý skipped test) |
| **T3-1-3** Logout / refresh | Refresh chạy, TTL cấu hình qua env | `authService.refreshSession` CAS `$inc tokenVersion` theo `{_id, tokenVersion}`; `logoutSession` tăng `tokenVersion`; xoá cookie; TTL env-based. `auth.refresh-logout.test.js` xanh. | **DONE** |
| **T4-1-1** RBAC & IDOR | Customer vào route admin → 403; helper kiểm tra ownership | `src/middleware/authenticate.js` (`authenticate`, `authorize(...roles)`, `requireSelfOrAdmin`); `admin.route.js`, `products.route.js`, `category.route.js` đều `authenticate + authorize('admin')`; profile route đặt `/addresses` trước `/:userId` để tránh shadowing; order detail kiểm tra owner/admin. `auth.rbac.test.js`, `auth.admin-route.test.js` xanh. | **DONE** |
| **T4-1-2** Bảo mật | Rate limit login/quên mật khẩu; **bật CSRF cho mọi form POST** | `authLimiter` + `forgotPasswordLimiter` tồn tại; `csrfProtection` double-submit + kiểm tra Origin/Referer; trust-proxy đã xử lý (`trust-proxy.test.js` xanh). **GAP:** `POST /api/auth/forgot-password` và `POST /api/auth/reset-password` trong `src/routes/auth.route.js` **không có** `csrfProtection` (các POST/PATCH khác có). Ngoài ra rate limiter dùng `MemoryStore` mặc định → không chia sẻ giữa nhiều instance. | **PARTIAL** — không đạt trọn DoD "mọi form POST" |
| **T4-1-3** API Profile | Xem/sửa profile, đổi mật khẩu, không trả password | `GET/PATCH /api/profile/me`, `PATCH /api/profile/me/password`, CRUD `/api/profile/addresses`, `GET /api/profile/:userId`; whitelist field; `User.toJSON` loại `password`. `auth.profile.test.js`, `auth.change-password.test.js`, `profile.view.test.js` xanh. | **DONE** |

**Tổng Phase 2 Dev 1: 6/6 task có code trên `main`; 5 đạt DoD trọn vẹn, T4-1-2 còn gap CSRF.**

---

## 3. Test verification (fresh evidence trong audit này)

Lệnh chạy (chỉ file unit/route dùng fake model, **không** `mongoose.connect`, không `.env` thật):

```powershell
node --test test/auth.register.test.js test/auth.login.test.js test/auth.refresh-logout.test.js `
  test/auth.rbac.test.js test/auth.csrf.test.js test/auth.profile.test.js `
  test/auth.rate-limit.test.js test/auth.forgot-password-rate-limit.test.js `
  test/auth.admin-route.test.js test/auth.change-password.test.js test/profile.view.test.js `
  test/admin.users.test.js test/admin.audit-event.test.js test/user.model.test.js `
  test/error-handler.test.js test/trust-proxy.test.js test/cart.merge.test.js `
  test/cart.api.test.js test/cart.view.test.js test/order.cancel.test.js `
  test/order.view.test.js test/checkout.stock.test.js test/admin.view.test.js `
  test/order.model.test.js test/cart.model.test.js
```

Kết quả: **tests 208 — pass 207 — fail 0 — skipped 1 — cancelled 0 — todo 0 — ~105s.**

| Nhóm | Test | Kết quả | Ghi chú |
|---|---|---|---|
| Auth Phase 2 | register, login, refresh/logout, rbac, csrf, rate-limit, forgot-password-rate-limit, admin-route, change-password, profile | Xanh | 1 skipped: `T3-1-2: cookie co Secure=true o production` (`test.skip` cố định) → không dùng làm evidence; đã thay bằng code inspection |
| Profile / view | profile.view, user.model, error-handler, trust-proxy | Xanh | trust-proxy có log ValidationError mong đợi của express-rate-limit |
| Phase 3 Dev 1 liên quan | admin.users, admin.audit-event, cart.merge, order.cancel, order.model, checkout.stock | Xanh | `admin.audit-event` chỉ test contract no-op publisher, **không** chứng minh AuditLog persistence |
| Phase 3 Dev 2/4 có sẵn trên main | cart.api, cart.view, order.view, admin.view | Xanh | dùng để đối chiếu ownership, không thay thế DoD Dev 1 |

**Không chạy / không verify:** `test/integration/*` và mọi test có `mongoose.connect`, `TEST_URI`, `deleteMany`, `dropDatabase`, `.env` thật — theo ràng buộc audit-only, không đụng DB. Các test này được đánh dấu **NOT VERIFIED**, không phải FAIL.

---

## 4. Feature branch integration status

| Branch / commit | Vai trò | Ancestor của `main`? | Đánh giá |
|---|---|---|---|
| `032b947` `fix(phase2): harden auth rate limit csrf and profile routes` | Code hardening Phase 2 | **Có** | Tính vào Phase 2 |
| `45ab020` / branch `fix/phase2-dev1-hardening` | Báo cáo verification Phase 2 | **Có** (merge qua PR #77 `67be29a`) | Chỉ là báo cáo cũ — **không** dùng làm evidence, nhưng branch đã merge |
| `952b2f3` merge PR #15 `feature/T4-1-1-rbac-route-integration` | RBAC route integration | **Có** | Tính vào T4-1-1 |
| `b4be920` merge PR #20 `feature/T4-1-3-change-password` | Change password | **Có** | Tính vào T4-1-3 |
| `101c990` merge PR #24 `feature/T4-1-2-trust-proxy-hardening` | Trust proxy | **Có** | Tính vào T4-1-2 |
| `18272b5` / branch `feature/phase3-dev1-t5-1-3-admin-user-api-2026-11-26` | Code T5-1-3 | **Có** | Tính vào T5-1-3 |
| `88a8e91` / branch `feature/phase3-dev1-t5-1-3-admin-user-api` | Báo cáo T5-1-3 | **Có** | Báo cáo cũ, không dùng làm evidence |
| `78943be`, `68554b2`, `fea115b`, `a2b7542` (Dev 2 cart) | Cart API/merge | **Có** | Đây là code giúp T5-1-1 phần nào, nhưng owner là Dev 2 |
| `bc121bc`, `1384ba0`, `baaea81` (Dev 2 checkout/order/stock) | Checkout + restore/cancel CAS | **Có** | Phần hạ tầng cho T6-1-1/T6-1-3, không phải DoD Dev 1 |
| `823ef4a` (Dev 4 T6-4-1) | Order views + `canCancelOrder` helper | **Có** | UI đã có trước khi T6-1-1 hoàn chỉnh |
| `fix/T2-1-1-current-user-api` @ `c309879` | Current-user API WIP | **Không** | **Không tính**; user đang có worktree riêng cho branch này |

Kết luận integration: mọi evidence được dùng ở bảng 2 và 5 đều nằm trên `main`; không có task nào được đánh giá "xong" chỉ vì tồn tại ở branch khác.

---

## 5. Phase 3 Dev 1 — Task matrix (6 task)

| Task | WBS DoD + phụ thuộc | Evidence trên `main` | Trạng thái |
|---|---|---|---|
| **T5-1-1** Gộp giỏ hàng (deps `T3-1-2`, `T3-2-2`) | Giỏ không mất sau đăng nhập | `CartService.mergeGuestIntoUser` tồn tại (dedupe theo SKU, clamp theo stock, 409 khi hết hàng, bỏ variant inactive/deleted, refresh giá, xoá guest cart + clear cookie); `POST /api/cart/merge` có `authenticate + csrfProtection`; HTML `/cart` và `/checkout` gọi `resolveCartForRequest({mergeOnConflict:'clamp'})`. **GAP:** `authController.login` không gọi merge và FE `login.js` không gọi `/api/cart/merge` → chưa đúng "ngay khi đăng nhập"; chỉ gộp khi vào trang cart/checkout hoặc client gọi API. | **PARTIAL** (chức năng merge có, trigger login thiếu) |
| **T5-1-2** Máy trạng thái đơn (dep `T5-1-1`) | Chuyến sai thứ tự bị từ chối | `Order.ORDER_STATUS_FLOW` + `Order.canTransition` + `statusHistory` đã có và được test. **GAP:** chưa có service chuyển trạng thái dùng chung cho `confirmed → shipping → delivered` (không tìm thấy `orderStateMachine.js`/`assertTransition` trong `src/`); file design `docs/design/PHASE3_DEV1_T5-1-2_ORDER_STATE_MACHINE_SPEC_...md` ghi rõ **DESIGN ONLY, chờ Dev 2 chốt**. | **PARTIAL** (model primitive có, service chưa) |
| **T5-1-3** API Admin người dùng (dep `T4-1-3`) | Có kiểm tra tự hạ quyền | `GET /api/admin/users` (pagination/search), `PATCH /api/admin/users/:userId/role` (`authenticate + authorize('admin') + csrfProtection + Zod`), chặn tự demote, không trả password; `auditEvent` contract 7 field + `setAuditPublisher` no-op; `admin.users.test.js` xanh. | **DONE** — **READY / ĐÃ XONG**, không làm lại |
| **T6-1-1** Quản lý đơn (dep `T5-1-2`) | Đúng quyền, đúng trạng thái | Customer cancel có thật: `OrderCancellationService.cancelOrder` CAS `{_id, status: from, stockRestoredAt:null}` → `cancelled`, push `statusHistory`, gọi `restoreStock`; route kiểm tra ownership; test xanh. **GAP:** **không có API Admin đổi trạng thái** theo máy trạng thái; `admin.route.js` chỉ có stats/dashboard/users, `admin-orders.ejs` chỉ đọc/tab. | **PARTIAL** (nửa customer xong, nửa admin thiếu) |
| **T6-1-2** Audit log (dep `T5-1-3`) | Log đầy đủ | Chỉ có `src/services/auditEvent.js` no-op + contract được test. **Không có** `AuditLog` model/service/route, không có publisher wiring, không có cách truy vấn log. | **NOT STARTED** (chỉ contract) |
| **T6-1-3** Tác vụ định kỳ (dep `T6-1-1`) | Đơn quá hạn được hoàn kho | Không có scheduler/cron/`setInterval` trong `src/` hoặc `scripts/`; `Order` **không có** `expiresAt`/`paymentDueAt` (`expiresAt` chỉ có ở `Cart` guest TTL và reset-password token). Hạ tầng hoàn kho CAS đã có (`ProductsServices.restoreStock`, marker `stockRestoredAt`) nhưng chưa có policy "quá hạn" hay runner. File design `PHASE3_DEV1_T6-1-3_OVERDUE_ORDER_POLICY_...md` cũng là **DESIGN ONLY, chờ Dev 2 chốt policy + owner hoàn kho**. | **NOT STARTED** |

### Ghi chú hạ tầng liên quan (không thay thế DoD Dev 1)

- `ProductsServices.decrementStock`: CAS trên `{_id, 'variants.sku', 'variants.stock': {$gte: qty}, isDeleted:false}` + `$inc('variants.$.stock', -qty)`, tự rollback các dòng đã trừ nếu một dòng lỗi → tránh oversell.
- `ProductsServices.restoreStock`: `$inc` theo SKU; **caller phải chặn double-restore** bằng `Order.stockRestoredAt` (hiện chỉ `cancelOrder` làm đúng).
- `CheckoutService.createOrder`: trừ kho → tạo order → xoá/pull cart; compensation xoá order còn `pending` + hoàn kho khi lỗi. Chưa có transactionMongo thật; compensation là cơ chế hiện tại.

---

## 6. Ownership matrix (WBS + thực tế trên `main`)

| File / khu vực | Owner WBS | Người sửa gần nhất trên `main` | Dev 1 được đụng? |
|---|---|---|---|
| `src/model/Cart.js`, `src/routes/cart.route.js`, `src/services/CartService.js` | Dev 2 (`T5-2-1/2/3`) | Ng Tr Quang Minh (`3edaa7b`, `a2b7542`) | **Không** khi chưa có uỷ quyền/PR Dev 2; chỉ gọi API/đề xuất thay đổi |
| `src/services/CheckoutService.js`, `src/model/Order.js`, `src/routes/order.route.js`, `src/services/ProductsServices.js` | Dev 2 (`T6-2-1/2`) | Ng Tr Quang Minh / Anhthw | **Không** sửa trực tiếp; phối hợp qua Dev 2 |
| `src/services/OrderCancellationService.js` | Dev 4 (`T6-4-1` dùng helper) + Dev 2 (cancel API) | Tran Gia Bao (`823ef4a`) | Chỉ mở rộng qua PR có review |
| `src/middleware/authenticate.js` (incl. `requireSelfOrAdmin`) | Dev 1 (`T4-1-1`) | Ng Tr Quang Minh (`5428ca7`) | Có, nhưng cần phối hợp vì Dev 2/4 cũng dùng chung |
| `src/middleware/currentUser.js` + `src/app.js` mount | Dev 3/4 (HTML), Dev 1 (API auth) | Tran anh thu (`0628fd3`) | Có khi cần login-merge, **phải review Dev 3/4** |
| `src/middleware/csrf.js` | Dev 1 (`T4-1-2`) / Dev 4 hardening | Tran Gia Bao (`dcf0482`) | Có — đây là chỗ sửa CSP/CSRF gap |
| `src/routes/admin.route.js`, `src/controllers/adminUserController.js`, `src/services/adminUserService.js`, `src/services/auditEvent.js` | Dev 1 (`T5-1-3`, `T6-1-2`) | Nguyen Tuan Anh (`18272b5`) / Ng Tr Quang Minh (`ec1e89b`) | **Có** — phần của Dev 1 |
| `src/views/pages/admin-orders.ejs`, `src/public/js/admin.js` | Dev 4 (`T6-4-2`) | Dev 4 | Không sửa UI; chỉ thống nhất contract API |

Kết luận ownership: Dev 1 có thể làm T6-1-2 (audit log) và phần admin của T6-1-1 trong `admin.route.js` mà không đụng file Dev 2; T5-1-1 (login-trigger merge), T5-1-2 (service), T6-1-3 (scheduler/expiresAt) đều chạm file/owner của Dev 2 hoặc cần policy chốt từ Dev 2.

---

## 7. Dependency graph (theo `06_Phụ thuộc` + cột `Phụ thuộc` của `02_WBS`)

```text
Phase 2 (đã integration)
T3-1-1 ──► T3-4-1
T3-1-2 ──► T3-4-3, T4-1-1, T5-1-1
T3-1-3 ──► T4-1-2, T4-1-3
T4-1-3 ──► T4-4-2, T5-1-3

Phase 3 Dev 1
T3-1-2 + T3-2-2 ──► T5-1-1 ──► T5-1-2 ──► T6-1-1 ──► T6-1-3
T4-1-3 ───────────────────────► T5-1-3 ──► T6-1-2
T5-1-2 + T5-2-1 ──► T6-2-1 (Dev 2) ──► T6-2-2 ──► T6-2-3 (Dev 2)
T6-1-1 ──► T6-4-1, T6-4-2 (Dev 4) ──► T7-4-2
```

Đọc graph: T5-1-2/T6-1-1/T6-1-3 nằm trên cùng một chuỗi; do T5-1-2 mới chỉ có primitive trong model, chuỗi này **chưa đóng**. T6-1-2 nằm trên nhánh riêng từ T5-1-3 (đã xong) → đây là điểm starting sạch nhất.

---

## 8. Security risks

| Mức | Rủi ro | Vị trí | Khuyến nghị |
|---|---|---|---|
| **Cao** | Forgot/reset-password POST thiếu CSRF, dù cookie auth + Origin check được dùng ở nơi khác | `src/routes/auth.route.js` | Thêm `csrfProtection` vào 2 route này (thuộc T4-1-2, Dev 1) |
| **Cao** | Rate limiter dùng `MemoryStore` mặc định → giới hạn không chia sẻ giữa instances/restart | `src/middleware/rateLimiters.js` | Đưa store dùng chung (Redis/Mongo) khi deploy multi-instance; thuộc T7-1-3 |
| **Trung bình** | `authLimiter` kiểm tra lock **sau** khi verify password (vẫn trả 401 chung nên không lộ user, nhưng vẫn tốn bcrypt) | `authService.login` | Đánh giá lại thứ tự nếu cần giảm tải CPU |
| **Trung bình** | CSRF bypass khi `NODE_ENV=test`; test dùng `test` nên không chứng minh được production path | `src/middleware/csrf.js` | Giữ bypass nhưng thêm test chạy với env `production` riêng (hiện `Secure` cookie test đang `skip`) |
| **Trung bình** | `restoreStock` là `$inc` không CAS; nếu caller quên marker `stockRestoredAt` sẽ hoàn kho trùng | `ProductsServices.restoreStock` | Mọi path hoàn kho phải dùng CAS marker; include scheduler T6-1-3 khi làm |
| **Trung bình** | Audit chưa có persistence → đổi role/đổi trạng thái không có bằng chứng truy vết được | `src/services/auditEvent.js` | Hoàn thiện T6-1-2 trước khi mở rộng admin status API |
| **Thấp** | HTML routes đọc `/admin*`, `/orders*` chỉ check `res.locals.currentUser`/role; CSRF chỉ áp cho API writes | `src/routes/index.js` | Đảm bảo mọi write HTML đi qua API có CSRF |
| **Thấp** | Repo có file `scripts/create-admin.js` untracked (user work) | working tree | Không đụng; khi audit bảo mật tổng thể cần rà soá riêng |

---

## 9. Overall Phase 2 status

**COMPLETE WITH LIMITATIONS (6/6 integrated; 5/6 full DoD).**

- Tất cả 6 task Dev 1 đều có code trên `main`, ancestor rõ ràng, và được bao phủ bởi unit/route test xanh trong lần chạy audit này (207 pass / 0 fail).
- Không có task nào chỉ "xong trên branch"; branch chưa merge (`c309879`) bị loại khỏi evidence.
- Điều kiện để nâng lên **FULL COMPLETE**: sửa CSRF cho `forgot-password`/`reset-password` (T4-1-2) + thay rate-limit store dùng chung khi deploy multi-instance + thay thế/enable test `Secure` cookie production.
- WBS status 0% là stale; không dùng để phủ định kết luận này.

---

## 10. Overall Phase 3 Dev 1 readiness

**READY WITH CONDITIONS — nhưng chỉ 1/6 task thực sự xong; không nên mở đồng loạt 6 task.**

| Nhóm | Task | Sẵn sàng? |
|---|---|---|
| Xong, không làm lại | **T5-1-3** | **READY** — đã trên `main`, test xanh; chỉ cần guard chống regression |
| Có thể start ngay (độc lập, không đụng Dev 2) | **T6-1-2** | **READY** — nhánh dependency từ T5-1-3 đã xong; contract `auditEvent` có sẵn để mở rộng thành persistence + wiring |
| Cần chốt contract/policy với Dev 2 trước khi code | **T5-1-2**, **T6-1-1 (nửa admin)** | **BLOCKED (điều kiện)** — design doc đang "chờ Dev 2 chốt"; file chạm thuộc Dev 2 |
| Cần policy + owner + schema chốt | **T6-1-3** | **BLOCKED** — chưa có `expiresAt`/scheduler; `restoreStock` cần CAS marker |
| Cần uỷ quyền/PR Dev 2 | **T5-1-1 (trigger login)** | **BLOCKED (điều kiện)** — merge function đã có nhưng login/FE chưa gọi; `currentUser.js`/`authController.js` có người khác dùng |

**Không bắt đầu T6-1-2 bằng cách chỉ test no-op publisher và coi là xong** — DoD là "ghi log thao tác Admin + log đầy đủ", cần model/storage/query thực.

---

## 11. Execution roadmap (đề xuất, chưa thực hiện)

| Thứ | Hành động | Owner | Điều kiện |
|---|---|---|---|
| 0 | Giữ nguyên staged `src/controllers/authController.js` + 11 file untracked; không commit/push/reset trong audit này | Người dùng | Bắt buộc |
| 1 | Đóng gap T4-1-2: thêm `csrfProtection` cho forgot/reset-password; cấu hình rate-limit store dùng chung; enable lại test `Secure` cookie production | Dev 1 | Review Dev 2/4 vì chạm `auth.route.js`/`csrf.js` dùng chung |
| 2 | **Bắt đầu T6-1-2**: thêm `AuditLog` model/service/query + wire `auditEvent` publisher vào đổi role (T5-1-3) và (sau này) đổi trạng thái đơn; test unit + route fake model, không DB thật | Dev 1 | Dependency T5-1-3 đã xong; tự do bắt đầu |
| 3 | Chốt với Dev 2 3 quyết định cho T5-1-2: (a) service `transitionOrderStatus` nằm ở đâu, (b) ai là actor hợp lệ cho từng transition, (c) có thêm marker/idempotency vào `Order` không | Dev 1 + Dev 2 | Trước khi viết code T5-1-2/T6-1-1-admin |
| 4 | Sau khi chốt (3): implement service chuyển trạng thái dùng `Order.canTransition` + CAS theo `status` + `statusHistory` + audit event; thêm API Admin trong `admin.route.js` | Dev 1 | Không sửa `order.route.js`/`Order.js` nếu chưa có PR Dev 2 |
| 5 | Chốt policy T6-1-3 với Dev 2: field hết hạn (`expiresAt` hay `paymentDueAt`), nguồn gán giá trị, worker chạy ở đâu (không thêm dependency), CAS hoàn kho với `stockRestoredAt` | Dev 1 + Dev 2 | Trước khi viết scheduler |
| 6 | T5-1-1: chọn 1 trong 2 — (a) gọi `/api/cart/merge` từ `login.js` sau đăng nhập, hoặc (b) gọi `CartService.mergeGuestIntoUser` trong auth flow có review Dev 2 | Dev 1 + Dev 2/3 | Cần uỷ quyền vì đụng `currentUser.js`/`authController.js` |
| 7 | Chạy lại full suite (unit + integration trên DB **riêng biệt**, có migration TTL/collection sạch) và bổ sung test security `T7-4-2` | Dev 4 + Dev 1 | Không dùng DB thật trong audit này |

---

## 12. Kết luận ngắn

- **Phase 2 Dev 1: HOÀN THÀNH CÓ GIỚI HẠN** — 6/6 task có code trên `main`, 207 test pass; còn gap CSRF ở forgot/reset-password và rate-limit MemoryStore.
- **Phase 3 Dev 1: SẴN SÀNG CÓ ĐIỀU KIỆN** — T5-1-3 đã xong; T6-1-2 start ngay được; T5-1-1/T5-1-2/T6-1-1/T6-1-3 bị chặn bởi uỷ quyền file hoặc policy của Dev 2.
- Bắt đầu ngay được: **T6-1-2**, và đóng gap bảo mật T4-1-2.
- Cần phối hợp Dev 2: **T5-1-1 (login merge), T5-1-2 (service), T6-1-1 (admin status API), T6-1-3 (expiresAt + restock policy)**.
- Không được dùng báo cáo cũ, branch chưa merge, hay test skipped làm bằng chứng; WBS `%` đang stale.

---

*Report này được tạo bởi audit độc lập ngày 2026-11-27. Không có file code, WBS, CI, git index hay worktree nào bị thay đổi trong quá trình audit.*
