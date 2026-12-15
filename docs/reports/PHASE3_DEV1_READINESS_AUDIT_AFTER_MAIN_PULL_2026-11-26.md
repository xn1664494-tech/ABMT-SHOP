# PHASE 3 DEV 1 — READINESS AUDIT AFTER MAIN PULL (2026-11-26)

> **AUDIT ONLY.** Mọi kết luận dưới đây lấy từ code/git snapshot hiện tại tại `main` `4503220`. Báo cáo cũ chỉ dùng để định hướng vị trí kiểm tra, **không** dùng làm bằng chứng trạng thái. Không có sửa code, tạo branch, chuyển branch, stage, commit, push, merge, PR, cài package hay sửa WBS/CI/file của dev khác trong quá trình audit.

---

## 1. Git snapshot (đọc ở đầu và cuối audit)

| Kiểm tra | Kết quả |
|---|---|
| `git branch --show-current` | `main` |
| `git rev-parse HEAD` | `45032200e70c9cb4ca2ec519a21fc787cf7bce71` |
| `git rev-parse origin/main` | `45032200e70c9cb4ca2ec519a21fc787cf7bce71` |
| Đồng bộ local/origin | **CÓ** — `Your branch is up to date with 'origin/main'` |
| `git log -5` | `4503220` (merge PR #73 dev3 address) → `a1546c7` → `69dedd1` (merge PR #72 dev4 QA) → `dcf0482` → `1c7501b` |
| `git diff` (working tree) | **Trống** |
| `git diff --cached` | 1 file: `src/controllers/authController.js` — bỏ 1 dòng trắng trong `forgotPassword`. **Có từ trước, không phải audit tạo ra**, không liên quan Phase 3. |
| Untracked | 8 mục: 7 báo cáo cũ trong `docs/reports/` + `test/scripts/` (3 file). Giữ nguyên. |
| `git remote -v` | `origin` → `https://github.com/xn1664494-tech/ABMT-SHOP.git` (fetch/push), không có credential |
| Worktree | `D:/ABMT_Shop/ABMT-SHOP` @ `4503220` [main]; `D:/ABMT_Shop/ABMT-SHOP-dev1-current-user` @ `c309879` [`fix/T2-1-1-current-user-api`] |
| Worktree phụ | **Sạch** (`git status --short --branch` chỉ hiện branch, không diff/staged/untracked). Không chuyển sang worktree này. |
| Branch Dev 1 còn tồn tại | `fix/phase2-dev1-hardening` @ `45ab020`; `feature/phase3-dev1-t5-1-3-admin-user-api-2026-11-26` @ `88a8e91`; `feature/phase3-dev1-t5-1-3-admin-user-api` @ `b8911c2` (stale); `fix/T2-1-1-current-user-api` @ `c309879` |
| Branch Dev 2 còn tồn tại | `origin/feature/T2-2-1-order-cart-review` @ `12cefd9` — **tree bằng main**, không có code Phase 3 mới. Không có branch remote `T5-2-x` / `T6-2-x`. |
| Phase 2 hardening đã vào main? | **CHƯA** — `git merge-base --is-ancestor 45ab020 main` = 1. Bằng chứng: `src/routes/profile.route.js:34` vẫn đặt `/:userId` trước `/addresses`; 5 test CSRF vẫn `test.skip`. |
| T5-1-3 đã vào main? | **CHƯA** — `git merge-base --is-ancestor 88a8e91 main` = 1; `git grep` trên HEAD không tìm thấy `admin/users`, `validatedQuery`, `auditEvent`. |

**Kết luận Git:** working tree ổn định để audit, nhưng có 3 nhánh công việc của Dev 1 **chưa được tích hợp vào main** (Phase 2 hardening, T5-1-3, currentUser mount fix). Đây là rủi ro tích hợp, không phải rủi ro mất code.

---

## 2. WBS mapping (`docs/ABMT_Phan_chia_cong_viec.xlsx`, sheet `02_WBS` + `06_Phụ thuộc`)

| Task | WBS | Tên | Owner | Reviewer | Ưu tiên | Giờ | Dependency WBS | Trạng thái WBS (cũ, chỉ đối chiếu) |
|---|---|---|---|---|---|---|---|---|
| T5-1-1 | 3.5.01 | Gộp giỏ hàng (Guest session → Customer DB ngay khi login) | Dev 1 | Dev 2 | Cao | 6 | T3-1-2, T3-2-2 | Chưa bắt đầu |
| T5-1-2 | 3.5.02 | Máy trạng thái đơn (Confirmed → Shipping → Delivered; hủy ở 2 trạng thái đầu; chặn lùi) | Dev 1 | Dev 2 | Cao | 8 | T5-1-1 | Chưa bắt đầu |
| T5-1-3 | 3.5.03 | API Admin người dùng (danh sách, đổi role, không tự hạ quyền) | Dev 1 | Dev 2 | TB | 4 | T4-1-3 | Chưa bắt đầu |
| T6-1-1 | 3.6.01 | Quản lý đơn (Admin đổi status theo máy trạng thái; Customer hủy đơn của mình) | Dev 1 | Dev 2 | Cao | 6 | T5-1-2 | Chưa bắt đầu |
| T6-1-2 | 3.6.02 | Audit log (ghi thao tác Admin: đổi trạng thái đơn, đổi vai trò) | Dev 1 | Dev 2 | TB | 4 | T5-1-3 | Chưa bắt đầu |
| T6-1-3 | 3.6.03 | Tác vụ định kỳ (hủy đơn chưa thanh toán quá hạn; hoàn kho) | Dev 1 | Dev 2 | TB | 4 | T6-1-1 | Chưa bắt đầu |
| T5-2-1/2/3 | 3.5.04–06 | API Cart / Kiểm tra tồn kho / Hai chế độ giỏ | **Dev 2** | Dev 1 | Cao | 6/6/6 | T3-2-2 → T5-2-1 → ... | Chưa bắt đầu |
| T6-2-1/2/3 | 3.6.04–06 | Checkout & kho / Tạo Order / Dashboard | **Dev 2** | Dev 1 | Cao/TB | 8/6/6 | T5-2-1 + T5-1-2 → T6-2-1 → ... | Chưa bắt đầu |

**Chênh lệch WBS vs code thực tế:** WBS ghi T5-1-3 "Chưa bắt đầu" nhưng code đã hoàn chỉnh trên branch chưa merge; WBS ghi T5-2-x/T6-2-x "Chưa bắt đầu" nhưng đã có model Cart/Order và API cart/order do commit của Dev 3 (không phải Dev 2). Ưu tiên code thực tế, giữ nguyên dependency WBS.

### Đối chiếu báo cáo cũ

| Báo cáo | Vị trí | Đối chiếu với code hiện tại |
|---|---|---|
| `PHASE2_DEV1_VERIFICATION_AND_PHASE3_READINESS_2026-11-26.md` | Untracked trên disk | Ghi baseline `69dedd1`; current main là `4503220`. Kết luận "5 CSRF skip" vẫn đúng. |
| `PHASE2_DEV1_HARDENING_REPORT_2026-11-26.md` | Chỉ có trong commit `45ab020` | Nội dung đúng với branch, nhưng **không áp dụng cho main** vì chưa merge. |
| `PHASE3_DEV1_T5-1-3_ADMIN_USER_API_REPORT_2026-11-26.md` | Chỉ có trong commit `88a8e91` | Code tương ứng `18272b5`; **không có trên main**. |
| `PHASE3_DEV1_T5-1-1_*_2026-11-22.md`, `PHASE3_DEV1_T5-1-3_ADMIN_USER_API_REPORT_2026-11-22.md` | Tracked/untracked cũ | Chỉ định hướng; không dùng làm bằng chứng. |

---

## 3. Audit từng task (code thực tế trên `main`)

### 3.1 T5-1-1 — Cart Merge: **BLOCKED**

**Có gì rồi**
- `src/model/Cart.js:3,8-40,49-79,81-137`: `user` XOR `sessionId`, `sku/size/color/qty/unitPrice`, TTL guest 30 ngày (`expiresAt` + `expireAfterSeconds`), unique partial index 1 cart/user + 1 cart/session, chặn SKU trùng lúc validate.
- `src/routes/cart.route.js:21-33` `resolveCart`, `:41-57` `GET /api/cart`, `:63-126` `POST /api/cart/items`, `:132-168` `PUT /api/cart/items/:id`, `:173-200` `DELETE /api/cart/items/:id`, `:205-243` **`GET /api/cart/merge`**.
- Merge trong HTML (copy logic): `src/routes/index.js:137-183` (`/cart`) và `:312-377` (`/checkout`).
- Guest/customer cart **đều lưu trong MongoDB collection `carts`**; `cartId` là cookie HttpOnly do HTML route set (`src/routes/index.js:27-43,182,376`), **không phải Express session** (`package.json` không có `express-session`).

**Blocker đã verify**
1. `src/app.js:46` mount `/api` **trước** `app.use(currentUser)` ở `:48` → `res.locals.currentUser` luôn `undefined` trong `/api/cart/*`. Hệ quả `GET /api/cart/merge` luôn trả **401** (`cart.route.js:208-211`) và user đã login vẫn bị coi là guest (`resolveCart` `:25-30`).
2. Không có trigger sau login: `src/public/js/login.js:134-145`, `src/controllers/authController.js:33-44`, `src/services/authService.js:53-79`, `register.js` đều không gọi `/api/cart/merge`; merge chỉ xảy ra khi user tự vào `/cart` hoặc `/checkout`.
3. Hợp đồng FE↔BE lệch: `src/public/js/cart.js:177-179` gửi `PATCH { quantity }`; BE chỉ có `PUT { qty }` (`cart.route.js:129-134`) → 404. Item `_id` bị tắt (`Cart.js:40` `{_id:false}`) nhưng `cart.route.js:145,184` tra cứu `it._id.toString()` → 500.
4. Mất giỏ guest: `product-detail.js:184` gọi `POST /api/cart/items`; API tạo `sessionId` random (`cart.route.js:31-33`) nhưng **không set cookie `cartId`** → request sau không thấy giỏ.
5. Merge không an toàn: `cart.route.js:223-228` **bỏ qua** SKU trùng thay vì cộng dồn, không check stock/`isDeleted`/refresh giá, không cờ idempotency (`Cart.js` không có `mergedAt/mergedFrom`), xoá guest vô điều kiện `:231`, không transaction. Race: hai merge cùng lúc → E11000 (unique user) hoặc trùng SKU.
6. `src/routes/cart.route.js:1-8,41,63,132,173,205` **không dùng `authenticate` hay `csrfProtection`**; FE `public/js/api.js:88-93` vẫn gửi header CSRF. Soft middleware `currentUser.js:9-54` không check `tokenVersion` (khác `authenticate.js:53-55`) và không nhận Bearer.
7. Resolve không thống nhất: HTML checkout có fallback/merge (`index.js:317-342`) nhưng `POST /api/orders` chỉ đọc `Cart.findOne({user})` (`order.route.js:28-32`) → một nguồn dữ liệu nhưng hai cách resolve.

**Branch liên quan:** `c309879` trong worktree phụ chỉ đổi `src/app.js` (mount `currentUser` trước `/api`) + thêm `test/current-user.api.test.js`; **chưa nằm trên main** (`git merge-base --is-ancestor c309879 main` = false). Dù lấy commit này, các blocker 2–7 vẫn còn. Không merge cả branch (diverge ~55 file).

**Kết luận:** không thể triển khai/đóng T5-1-1 ngay. Cần contract cart (method/body/item id) + quyết định ai sửa cart route/model với Dev 2.

---

### 3.2 T5-1-2 — Order State Machine: **BLOCKED** (mới có primitives)

- `src/model/Order.js:4-10` enum: `pending, confirmed, shipping, delivered, cancelled`.
- `:12-18` `ORDER_STATUS_FLOW`: `pending→[confirmed,cancelled]`, `confirmed→[shipping,cancelled]`, `shipping→[delivered]`, terminal `delivered/cancelled`.
- `:20-21` `PAYMENT_METHODS=['cod','bank_transfer']`, `PAYMENT_STATUSES=['unpaid','paid','refunded']`.
- `:80-131` item snapshot (`product,name,image,sku,size,color,unitPrice,qty,lineTotal`); `:133-152` `statusHistorySchema` `{status,at,by,note}`.
- `:306-316` export `ORDER_STATUSES`, `ORDER_STATUS_FLOW`, `canTransition(from,to)`.

**Chưa có enforcement:** `git grep canTransition` trong `src` chỉ trả định nghĩa tại `Order.js:315`; không có `assertTransition`, không có `src/services/orderStateMachine.js`, không có `pre('save')/pre('updateOne')/pre('findOneAndUpdate')` trên Order. Mọi ghi status hiện tại chỉ là khởi tạo: `Order.js:295` và `order.route.js:204,210-212`. Không có route/service nào đổi status, không có kiểm tra role, không có append history lúc transition, không có endpoint hủy. `test/order.model.test.js:202-209` chỉ test static `canTransition`, không chứng minh enforcement runtime.

**Đánh giá:** contract model đủ để **thiết kế** service thuần trong file mới, nhưng WBS chặn bởi T5-1-1 và enforcement vô nghĩa khi chưa có caller (T6-1-1/T6-1-3 chưa tồn tại). Không đánh dấu COMPLETED.

---

### 3.3 T5-1-3 — Admin User API: **NOT VERIFIED trên main** (code có trên branch chưa merge)

Trên `main`, `git ls-tree HEAD` chỉ thấy `src/routes/admin.route.js`; 7 file còn lại vắng mặt:

`src/controllers/adminUserController.js`, `src/services/adminUserService.js`, `src/validators/adminUserValidator.js`, `src/services/auditEvent.js`, `test/admin.users.test.js`, `test/admin.audit-event.test.js`, `postman/AdminUsers.postman_collection.json`.

`src/routes/admin.route.js:12,29-41` trên main chỉ có `GET /api/admin/access-check` và `GET /api/admin/stats`. `src/middleware/validate.js:27` vẫn `req[source] = result.data` → lỗi Express 5 (`req.query` getter只读) chưa được sửa. `package.json:9` script `test` không chứa admin tests. Do đó trên main **không có** GET/PATCH user, pagination/search, CSRF, self-demotion guard hay whitelist response để kiểm chứng.

Trên branch `18272b5`/`88a8e91` (khác nhau đúng 1 file docs) code đáp ứng req:
- `admin.route.js`: `GET /users` (`authenticate`, `authorize('admin')`, `validate(listUsersQuerySchema,'query')`), `PATCH /users/:userId/role` (`authenticate`, `authorize('admin')`, `csrfProtection`, `validate(updateUserRoleSchema)`).
- `adminUserService.js:21-29` whitelist 7 field (không password/hash/token); `:37-45` search escape regex; `:66-72` phân trang; `:86-92` chặn tự hạ quyền; `:101-113` idempotent; `:118-131` gọi audit hook.
- `adminUserValidator.js:27-32` `z.enum(['customer','admin']).strict()` chặn field ngoài.
- `validate.js` branch sửa `req.validatedQuery` cho Express 5.
- `test/admin.users.test.js` (25 case) + `test/admin.audit-event.test.js` (2 case) + collection Postman token placeholder trống.

**Kết luận:** code sẵn sàng nhưng **chưa tích hợp vào main**; theo định nghĩa "COMPLETED = code đã tích hợp và có bằng chứng kiểm thử", T5-1-3 trên main là **NOT VERIFIED**, không tính hoàn thành.

---

### 3.4 T6-1-1 — Order Management: **BLOCKED / chưa có contract**

- `src/routes/order.route.js` chỉ có `POST /` (`:20-23`), `GET /` (`:234-237`), `GET /:id` (`:277-280`); `module.exports` ở `:320`. **Không có** `PATCH /api/admin/orders/:id/status` hay `POST /api/orders/:id/cancel`.
- `src/routes/admin.route.js` chỉ `access-check` + `stats`; `src/services/adminService.js:21-64` chỉ aggregate/đọc. Không có `orderController`.
- Ownership khi đọc đã có: `order.route.js:243-250` (`Order.find({user})`) và `:290-294` (403 nếu không owner/admin). **Chưa có test cross-user cho `GET /api/orders/:id`**.
- RBAC sẵn: `authenticate.js:25-60,100-113,118-134`, `requireAdmin.js:3-8`. CSRF sẵn `csrf.js:59-80`, đã gắn cho `POST /api/orders` nhưng chưa có mutation status để bảo vệ.
- Trừ kho có CAS theo variant: `order.route.js:158-175` `Product.updateOne({_id, 'variants.sku', 'variants.stock':{$gte:qty}}, {$inc:{'variants.$.stock':-qty}})`, `modifiedCount===0 → 409`. Compensation thủ công `:125-171`. **Không có transaction** (`withTransaction/startSession` rỗng), **không có CAS trên `Order.status`**, **không có đường hoàn kho khi hủy**.

**Kết luận:** cần T5-1-2 + quyết định owner restock + chốt contract 2 endpoint mới. Không bắt đầu được ngay.

---

### 3.5 T6-1-2 — Audit Log: **BLOCKED / NOT VERIFIED**

- Trên main: `git grep -i 'AuditLog|audit-log|/logs'` → 0 match. Không có model/service/route audit; không có utility sanitize/redact tổng quát. Các comment "audit" trong `Order.js:156`, `Review.js:5`, `errorHandler.js:13`, `resetPasswordService.js:48` không phải ghi log sự kiện.
- `Order.js:133-152` `statusHistory` chỉ seed entry đầu lúc tạo (`Order.js:293-295`, `order.route.js:210-212`) và trả về cho khách (`:307`) — **không phải audit hệ thống** (thiếu actorId/actorRole/before/after).
- `src/services/auditEvent.js` **chỉ tồn tại ở branch `18272b5`**: `:25-40` `buildAuditEvent` trả đúng 7 field `{actorId,actorRole,action,targetType,targetId,before,after}`; `:45-52` **publisher mặc định là no-op** (`noopPublisher = async()=>{}`), comment `:3-4,43-44` xác nhận defer sang T6-1-2. Snapshot hook `adminUserService.js:127-128` chỉ chứa `{role}` nên an toàn, nhưng không có sanitize tổng quát và không ghi DB.
- Không có API xem log, không có phân quyền admin/customer cho log.

**Kết luận:** no-op publisher **không phải** AuditLog hoàn chỉnh. Bị chặn bởi T5-1-3 chưa merge (không có điểm gắn) và T6-1-1 chưa có (không có sự kiện đổi status đơn).

---

### 3.6 T6-1-3 — Scheduled Task: **BLOCKED / chưa có**

- `src/model/Order.js:158-250` **không có `expiresAt`/`paymentDueAt`**; `expiresAt` chỉ có ở `Cart.js:63-65,93-97,136-137` (TTL giỏ guest) và `resetPasswordService.js:36-50`.
- Không có config timeout/TTL thanh toán (`ORDER_*TTL|CANCEL_*TTL|CRON` rỗng trong `src`).
- `package.json:6-20` scripts không có job; dependencies `:26-47` không có `node-cron/cron`; không có `src/jobs/` hay script overdue; `.github/workflows/api-test-gates.yml:3-10` trigger chỉ PR/push/workflow_dispatch (không có `schedule:`). `setInterval` duy nhất là UI carousel `public/js/home.js:181-187`.
- `cancelOverdueOrders` chỉ xuất hiện trong docs, không có trong source. Không có logic auto-cancel, không có xử lý đơn đã thanh toán (`paymentStatus` chỉ default `unpaid` tại `Order.js:193-200`), không có restock khi hủy, không có idempotency marker/lock, không có transaction.

**Kết luận:** cần T6-1-1 + policy (TTL, điều kiện hoàn kho, paid handling, idempotency, dryRun, multi-scheduler) + hạ tầng cron + phối hợp restock với Dev 2.

---

## 4. Ownership matrix Dev 1 / Dev 2

> Owner theo **WBS** là căn cứ chính; tác giả git chỉ là bằng chứng hỗ trợ. Nếu WBS và code hiện tại khác nhau → ghi UNKNOWN/đang tranh chấp, không tự cấp quyền.

| File / Module | Chức năng | Owner hiện tại | Dev 1 có thể sửa? | Nguy cơ conflict |
|---|---|---|---|---|
| `src/model/Cart.js` | Schema cart, SKU, TTL, unique index | **Dev 2** (WBS T2-2-2/T5-2-3; git `12cefd9` Ng Tr Quang Minh) | Không trực tiếp; T5-1-1 nên dùng service/file mới | **HIGH** — merge cần đọc/ghi cart, dễ đụng model |
| `src/routes/cart.route.js` | API cart + `GET /api/cart/merge` | **UNKNOWN** — WBS gán Dev 2 (T5-2-1), code do `ae9f5a5/b083f76` Tran anh thu (Dev 3) | Không trước khi chốt contract | **CRITICAL** — 3 bên cùng quan tâm; FE/BE lệch method/body/id |
| `src/controllers/cartController.js`, `cartService.js` | — | Không tồn tại | Dev 1 có thể tạo file mới sau khi chốt contract | LOW |
| `src/routes/checkout.route.js`, `checkoutController.js` | — | Không tồn tại; logic nằm trong `order.route.js`/`index.js` | Chưa | MEDIUM |
| `src/model/Order.js` | Status enum/flow, snapshot, `statusHistory`, `canTransition` | **Dev 2** (WBS T2-2-2; git `12cefd9`, cập nhật address `a1546c7` Dev 3) | Chỉ additive field (`expiresAt`) sau khi thống nhất | **HIGH** — T6-1-3 cần sửa field; T6-2-2 cũng đụng |
| `src/routes/order.route.js` | Tạo đơn, list, detail, trừ kho CAS | **WBS Dev 2** (T6-2-2), **code Dev 3** (`ae9f5a5`, `a1546c7`) | Không trước khi bàn giao | **CRITICAL** — thêm cancel/status route vào đây dễ xung đột |
| `src/services/adminService.js` | Stats/aggregate Order (read-only) | Dev 2/Dev 3 code, WBS dashboard Dev 2 (T6-2-3) | Không | MEDIUM |
| `src/model/Products.js`, `ProductsServices.js` | Variant stock, query helper | **Dev 2** (git `94ed049`, `09b1c18`, `61e622b`) | Không | **HIGH** — restock/decrement |
| Stock decrement | `order.route.js:158-175` | Code Dev 3, WBS Dev 2 (T6-2-1) | Không | **CRITICAL** — ownership mơ hồ |
| Stock restoration | Chưa có | WBS Dev 2 (T6-2-2 hủy hoàn kho) **+** Dev 1 (T6-1-3 auto-cancel) | Chỉ khi chốt ranh giới | **CRITICAL** — double-restock |
| `src/middleware/authenticate.js` | JWT, RBAC, `req.user`, tokenVersion | **Dev 1** (T4-1-1 `e02b10f`) | Có (cẩn trọng với commit Dev 2 `5428ca7`) | LOW–MEDIUM |
| `src/middleware/csrf.js` | Double-submit CSRF | **Dev 1** (`cf91b13`) + Dev 4 hardening (`dcf0482`) | Có, nhưng giữ thay đổi Dev 4 | MEDIUM |
| `src/middleware/currentUser.js` | Soft auth cho EJS/cart | **Dev 1** (T2-1-1, branch `c309879` chưa merge) | Có | MEDIUM — branch diverge 55 file |
| `src/routes/admin.route.js` | access-check/stats + (branch) user API | Dev 1 (RBAC `75c30db`, T5-1-3 branch) + Dev 3 (`ae9f5a5`) | Có, nhưng chỉ sau khi merge T5-1-3 | MEDIUM |

**Dev 2 chưa commit Phase 3 backend trên remote** (`origin/feature/T2-2-1-order-cart-review` tree = main). Kết luận: dependency thực tế **vẫn còn thiếu**, không phải chỉ là thủ tục WBS.

---

## 5. Dependency graph & readiness

```text
WBS:  T3-1-2 ─┬─> T5-1-1 ─> T5-1-2 ─> T6-1-1 ─> T6-1-3
      T3-2-2 ─┘        ^          ^          ^
                       │          │          └── policy TTL/restart/idempotency
                       │          └───────────── restock owner (Dev 2 T6-2-2)
                       └──────────────────────── cart contract (Dev 2 T5-2-1/2/3)

      T4-1-3 ─> T5-1-3 ─> T6-1-2 ─(cần thêm T6-1-1 để log đổi status đơn)

      Dev 2: T5-2-1 ─> T5-2-2 / T5-2-3
             T5-2-1 + T5-1-2 ─> T6-2-1 ─> T6-2-2 ─> T6-2-3
```

| Task | Trạng thái | Dependency còn thiếu | File conflict | Có thể bắt đầu? |
|---|---|---|---|---|
| T5-1-1 | **BLOCKED** | Contract cart FE/BE, currentUser mount (`c309879`), trigger sau login, merge idempotent/stock | `app.js`, `cart.route.js`, `index.js`, `Cart.js`, `login.js` | **KHÔNG** |
| T5-1-2 | **BLOCKED** | T5-1-1 (WBS) + caller để enforcement có nghĩa | `model/Order.js` (Dev 2), file service mới thì không conflict | Chỉ **thiết kế/contract**, không implement theo WBS |
| T5-1-3 | **NOT VERIFIED on main** | Merge/PR branch `18272b5`→main + chạy test trên main | `admin.route.js`, `package.json`, `validate.js` | Không tính hoàn thành; chờ tích hợp |
| T6-1-1 | **BLOCKED** | T5-1-2, quyết định restock, contract 2 endpoint | `order.route.js`, `admin.route.js`, `Products.js` | **KHÔNG** |
| T6-1-2 | **BLOCKED / NOT VERIFIED** | T5-1-3 merge + T6-1-1; model/service/route audit; sanitize | `adminUserService.js` (hook), file audit mới | **KHÔNG** |
| T6-1-3 | **BLOCKED** | T6-1-1, `expiresAt`, TTL/policy, cron infra, chống double-restock | `Order.js`, `Products.js`, `package.json`, CI | **KHÔNG** |

### Trả lời 8 câu hỏi chỉ định

1. **Dev 1 bắt đầu T5-1-1 ngay được không?** Không. `/api/cart/merge` luôn 401 trên main, FE không gọi merge sau login, hợp đồng `PATCH/quantity` vs `PUT/qty` và `_id:false` vs tra cứu `_id` bị lệch, merge mất dữ liệu/không idempotent, cart route không auth/CSRF.
2. **Cần Dev 2 cung cấp gì?** (a) xác nhận owner `cart.route.js`/`Cart.js` (WBS Dev 2 nhưng code Dev 3); (b) contract cuối: method/body (`PUT /items/:id` với `qty` hay đổi FE), item identity (SKU hay `_id`), ai set cookie `cartId` từ API; (c) semantics merge SKU trùng (cộng dồn + check stock + refresh giá), flag idempotency; (d) trạng thái T5-2-1/2/3 và bàn giao file; (e) chấp nhận mount `currentUser` trước `/api` (commit `c309879`) hoặc cung cấp giải pháp thay thế.
3. **T5-1-2 thiết kế/triển khai độc lập?** Có thể **thiết kế** service thuần (`canTransition/assertTransition`, actor/role, append history) trong file mới + test unit DB-free. **Không triển khai enforcement/tích hợp** cho đến khi T5-1-1 xong và có caller; không đổi WBS.
4. **T5-1-3 tích hợp/hoàn thành chưa?** Chưa trên main. Code đầy đủ ở `18272b5` (đã push), `88a8e91` chỉ thêm docs. Cần PR/merge hợp lệ do người có quyền thực hiện — audit này không merge.
5. **T6-1-1 bắt đầu sau T5-1-2 được không?** Chưa đủ. Ngoài T5-1-2 cần chốt ai hoàn kho (Dev 1 T6-1-3 vs Dev 2 T6-2-2), actor cho `statusHistory.by`, CAS/idempotency trên status, và contract `PATCH /api/admin/orders/:id/status` + `POST /api/orders/:id/cancel`.
6. **T6-1-2 cần T5-1-3/T6-1-1 mức nào?** Cần T5-1-3 **đã merge vào main** để có điểm gắn đổi role; cần T6-1-1 để có sự kiện đổi status đơn. Hook no-op hiện tại chỉ là contract, không phải audit log; vẫn cần model append-only + sanitize + API xem log + RBAC.
7. **T6-1-3 cần thống nhất policy nào?** Thời hạn thanh toán (đơn `pending` + `unpaid` nào bị hủy), xử lý đơn đã `paid/refunded`, điều kiện hoàn kho (chỉ khi chưa có transaction/hoàn từ T6-2-2), idempotency marker/lock, dryRun (log dự kiến không mutate), timezone, cơ chế chạy (in-process cron vs external scheduler), chống 2 scheduler xử lý cùng đơn.
8. **Task nào chạy song song không conflict?** Chỉ các công việc **thiết kế/tài liệu/test contract trên file mới**: spec T5-1-2, contract audit event T6-1-2, ma trận policy T6-1-3. Mọi implementation đều đụng file đang tranh chấp (`cart.route.js`, `order.route.js`, `Order.js`, `Products.js`) → không chạy song song khi chưa chốt owner.

---

## 6. Test & verification (bằng chứng audit mới)

**Đã chạy** (DB-free, đã xác minh source trước khi chạy; không đụng MongoDB thật, không destructive, không secret thật):

```powershell
$env:NODE_ENV='test'; $env:MONGODB_URI=''; node --test `
 test/auth.register.test.js test/auth.login.test.js test/auth.refresh-logout.test.js `
 test/auth.rbac.test.js test/auth.csrf.test.js test/auth.rate-limit.test.js `
 test/auth.admin-route.test.js test/auth.profile.test.js test/auth.change-password.test.js `
 test/profile.view.test.js test/error-handler.test.js test/trust-proxy.test.js `
 test/user.model.test.js test/category.model.test.js test/cart.model.test.js `
 test/order.model.test.js test/product.model.test.js test/review.model.test.js `
 test/product.validator.test.js test/product.filter.test.js test/product.pagination.test.js `
 test/integration/rate-limit.integration.test.js
```

**Kết quả:** `tests 209 | pass 203 | fail 0 | skipped 6 | exit 0 | duration_ms 13099.59`.

6 skip gồm 5 CSRF trong `auth.csrf.test.js:64,75`, `auth.change-password.test.js:60,72`, `auth.profile.test.js:192` và 1 Secure-cookie production `auth.login.test.js:74` — đúng là hardening Phase 2 **chưa có trên main**. Không cộng số test từ lần chạy/báo cáo cũ.

**Phân loại 32 file test trong `test/`:**

| Nhóm | Số | Ví dụ / bằng chứng |
|---|---|---|
| DB-free an toàn (đã chạy ở trên) | 22 | Auth dùng fake User qua `require.cache`; model test dùng `doc.validate()` + `mongoose.deleteModel` (chỉ registry, không xóa collection); `src/app.js:1-63` không gọi `connectDB` (`src/server.js:10-21` mới gọi); 3 file util thuần; `integration/rate-limit.integration.test.js` comment `:4` "Khong can MongoDB" |
| Cần MongoDB thật + có `deleteMany/create` | 8 | `test/category.api.test.js:52-53,77`, `test/product.api.test.js:58-60,120,125-127`, `test/index.seed.verify.test.js:12,23-24,45` (fallback `MONGODB_URI` thật — rủi ro cao nhất), `test/integration/{mongodb,catalog,checkout,change-password,forgot-password}.integration.test.js` |
| Cần `mongodb-memory-server` (chưa cài) + destructive | 2 | `test/product.query-optimization.test.js:4,54-55,81`, `test/soft-delete.plugin.test.js:4,19-29` |

**Không chạy / NOT VERIFIED:** `npm test` (`package.json:9` gồm file destructive + file thiếu package), `test:all` (auto-discover toàn bộ), `test:integration`, `test:api`, `test:postman`, `test:seed-verify`, Jest, mọi file nhóm B/C.

**Newman:** `Get-Command newman` = NOT FOUND; `node_modules/newman` = False; `node_modules/.bin` chỉ có jest. → **NOT VERIFIED**, không cài package. Live MongoDB verification: **NOT VERIFIED**.

---

## 7. Kết luận & kế hoạch hành động

### A. Overall Readiness

# **NOT READY — BLOCKED BY DEPENDENCIES**

Lý do: 5/6 task Phase 3 Dev 1 chưa có implementation có thể verify trên main; T5-1-3 có code nhưng chưa merge; T5-1-1/T5-1-2/T6-1-1/T6-1-2/T6-1-3 bị chặn bởi contract cart, state machine enforcement, ownership restock và policy scheduler. Phase 2 hardening cũng chưa có trên main.

### B. Việc Dev 1 có thể làm ngay (an toàn, không đụng file tranh chấp)

1. Soạn **contract T5-1-1** gửi Dev 2 (bảng C1–C9 mục 3.1): method/body cart update, item identity, cookie `cartId`, merge semantics, auth/CSRF.
2. **Thiết kế** (không implement tích hợp) `orderStateMachine` trong file/service mới: `assertTransition(from,to,actorRole)`, append `statusHistory.by`, chặn terminal; kèm test unit DB-free.
3. **Soạn policy T6-1-3**: TTL thanh toán, điều kiện hoàn kho, paid handling, idempotency key, dryRun, chống 2 scheduler — chờ Dev 2 phản hồi.
4. Chuẩn bị PR/merge T5-1-3 và Phase 2 hardening vào main theo quy trình có phê duyệt (audit này **không** thực hiện).
5. Đối chiếu/đề xuất cách lấy commit `c309879` (mount `currentUser`) mà không merge cả branch diverge 55 file.

### C. Việc cần Dev 2 phối hợp

| Hạng mục | Cụ thể cần thống nhất |
|---|---|
| Contract cart | `PUT /api/cart/items/:id` `{qty}` hay đổi FE sang `PATCH {quantity}`; item ID dùng `_id` hay `sku` (`Cart.js:40` tắt `_id`); ai set cookie `cartId` từ API; merge SKU trùng cộng dồn + check stock + refresh giá; flag idempotency (`mergedAt`) |
| Bàn giao module | Xác nhận owner `src/routes/cart.route.js`, `src/model/Cart.js`; trạng thái T5-2-1/2/3; không để Dev 1 sửa trực tiếp các file này |
| Stock / restock | Ai sở hữu hoàn kho khi hủy: Dev 2 T6-2-2 hay Dev 1 T6-1-3; chốt CAS/transaction trên `Products.js` variant; chống double-restock |
| Order | Dev 2 T6-2-2 có ghi status trực tiếp hay đi qua service T5-1-2; đồng ý dùng `statusHistory` + actor role; bàn giao `src/routes/order.route.js` trước khi Dev 1 thêm cancel/status route |
| Dependency | Cập nhật tiến độ T5-2-x/T6-2-x (hiện **không có branch/commit Phase 3** trên remote); xác nhận có chấp nhận commit `c309879` mount `currentUser` trước `/api` không |
| Scheduler | Chọn hạ tầng cron (in-process vs external), policy TTL/timezone/dryRun, chống 2 job xử lý cùng đơn |

### D. Execution Plan (đề xuất — chưa thực hiện)

| Thứ tự | Task / việc | Branch đề xuất (khi được phép tạo) | Base | Files dự kiến | Test cần chạy | Điều kiện hoàn thành / sang task tiếp |
|---|---|---|---|---|---|---|
| 0 | Tích hợp T5-1-3 + Phase 2 hardening vào main | PR từ `feature/phase3-dev1-t5-1-3-admin-user-api-2026-11-26`, `fix/phase2-dev1-hardening` | `origin/main` `4503220` | `admin.route.js`, `adminUser*.js`, `validate.js`, `package.json`, `profile.route.js`, auth tests | 22 file DB-free + `admin.users.test.js`, `admin.audit-event.test.js` | Merge hợp lệ, test xanh trên main, không conflict |
| 1 | Chốt contract cart + lấy mount fix | `fix/t5-1-1-cart-contract` (đề xuất) | `origin/main` sau bước 0 | `src/app.js`, file contract/test mới; **không sửa** `cart.route.js`/`Cart.js` khi chưa có owner | DB-free + test current-user (từ `c309879`) | Dev 2 ký contract; `/api/cart/merge` hết 401; trigger login được xác nhận |
| 2 | T5-1-1 Cart merge | Branch riêng từ main sau bước 1 | main cập nhật | File service merge mới + FE login trigger + (có phép) cart route theo owner | DB-free + integration cart có MongoDB riêng | Giỏ không mất sau login, idempotent, check stock, CSRF/auth đúng |
| 3 | T5-1-2 State machine | `feat/t5-1-2-order-state-machine` | sau T5-1-1 | `src/services/orderStateMachine.js`, `test/order.state-machine.test.js` (tránh `Order.js` nếu có thể) | DB-free + `order.model.test.js` | `assertTransition` có caller, chặn lùi, append history, có role |
| 4 | T6-1-1 Order management | `feat/t6-1-1-order-management` | sau T5-1-2 | Route/controller mới, `order.route.js` (sau bàn giao), test ownership | DB-free + integration order riêng | 2 contract endpoint chạy đúng, RBAC/CSRF/IDOR pass, restock có owner |
| 5 | T6-1-2 Audit log | `feat/t6-1-2-audit-log` | sau T5-1-3 + T6-1-1 | `AuditLog` model/service/route + thay no-op publisher, sanitize | DB-free + integration audit | Ghi append-only được cả 2 sự kiện, không lộ secret, API xem log có RBAC |
| 6 | T6-1-3 Scheduled job | `feat/t6-1-3-overdue-orders` | sau T6-1-1 + policy | `Order.js` (additive `expiresAt`), job file, config, test dryRun/idempotency | DB-free + job test với DB riêng | `cancelOverdueOrders` chạy dryRun được, hoàn kho đúng 1 lần, paid không bị hủy |

### E. Rủi ro

| Mức | Rủi ro | Giảm thiểu |
|---|---|---|
| **CRITICAL** | Ownership mơ hồ của `cart.route.js`/`order.route.js` (WBS Dev 2, code Dev 3, Dev 1 cần sửa) → ghi đè lẫn nhau | Chốt owner bằng văn bản trước khi sửa; Dev 1 dùng file/service mới |
| **CRITICAL** | Double-restock giữa T6-1-3 (Dev 1) và T6-2-2 (Dev 2) | Quyết định một đầu mối hoàn kho + idempotency marker + transaction |
| **CRITICAL** | Dữ liệu giỏ mất khi thêm hàng từ PDP (API tạo cart không set cookie) và merge convert trong HTML render rỗng | Fix cookie/merge flow trước khi đóng T5-1-1 |
| **HIGH** | 3 nhánh Dev 1 (Phase 2 hardening, T5-1-3, currentUser) chưa vào main → test xanh trên branch nhưng main vẫn đỏ 5 CSRF + route shadowing | PR/merge từng nhánh, chạy lại test trên main |
| **HIGH** | `NODE_ENV=test` bypass CSRF (`csrf.js:68-70`) nên test bảo mật dễ trở thành false-positive | Bật CSRF tạm trong phạm vi request như pattern Phase 2; không xóa bypass production |
| **HIGH** | `authLimiter` MemoryStore; không phù hợp multi-instance | Ghi nhận, cân nhắc store dùng chung trước deploy |
| **MEDIUM** | FE/BE lệch `PATCH/quantity` vs `PUT/qty`, `_id:false` vs tra cứu `_id` | Thống nhất contract trong bước 1 |
| **MEDIUM** | `test/index.seed.verify.test.js:24` fallback sang `MONGODB_URI` thật | Không chạy; tách env test riêng trước khi đưa vào CI |
| **MEDIUM** | `currentUser.js` không check `tokenVersion`, khác `authenticate.js` | Dùng `authenticate` cho route API có mutation; chỉ dùng `currentUser` để hydrate UI |
| **LOW** | WBS trạng thái lỗi thời (toàn Phase 3 "Chưa bắt đầu") | Cập nhật WBS bởi người quản lý; audit không sửa |

---

## 8. Điều kiện dừng / xác nhận audit-only

- Không sửa code, WBS, CI, báo cáo cũ; không tạo branch, checkout/switch, stage, commit, push, merge, PR; không cài package; không đọc `.env`; không ghi credential.
- Chỉ tạo **duy nhất** file báo cáo này: `docs/reports/PHASE3_DEV1_READINESS_AUDIT_AFTER_MAIN_PULL_2026-11-26.md` (tên mới, không ghi đè).
- Snapshot cuối vẫn `main` @ `4503220`, staged `src/controllers/authController.js` và 8 mục untracked giữ nguyên.
- Dừng lại chờ chỉ thị tiếp theo.
