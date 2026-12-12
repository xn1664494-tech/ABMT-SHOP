# PHASE 2 DEV 1 — AUDIT & PHASE 3 DEV 1 — PLANNING

- **Ngày:** 2026-11-22
- **Người thực hiện:** Dev 1 — Leader & Lead Backend Core
- **Chế độ:** **AUDIT & PLANNING ONLY** — không viết code Phase 3, không sửa code Phase 2, không checkout/branch/commit/push/merge/PR, không migration/schema/package/config, không đụng secret.
- **Repository:** `D:\ABMT_Shop\ABMT-SHOP`
- **File báo cáo duy nhất được tạo:** `docs/reports/PHASE2_DEV1_AUDIT_AND_PHASE3_PLANNING_2026-11-22.md` (file này)
- **Nguồn WBS:** `docs/ABMT_Phan_chia_cong_viec.xlsx`, sheet `02_WBS` + `06_Phụ thuộc` + `09_Kiểm thử & DoD`, đọc trực tiếp OOXML trong bộ nhớ (giải nén vào bộ đệm, không ghi vào repo), **không chỉ dựa vào báo cáo cũ**.
- **Báo cáo cũ chỉ dùng để đối chiếu:** `PHASE2_DEV1_WBS_SCOPE_MAPPING.md`, `PHASE2_DEV1_FINAL_COMPLETION_AUDIT_2026-11-19.md`, v.v. Không file báo cáo cũ nào bị sửa.
- **Bảo mật:** không đọc/in nội dung `.env`, `.env.test`, mật khẩu, JWT secret, MongoDB URI thật, token hay credential. Chỉ nêu tên biến/tên file.

---

## PHẦN A — GIT STATE

### A.1 Trạng thái tại thời điểm audit

| Mục | Giá trị |
|---|---|
| Branch hiện tại | `main` (không checkout trong suốt phiên) |
| HEAD | `b8911c2` (`Merge pull request #67 from .../docs/T3-workbook-status`) |
| Upstream | `origin/main` = `b8911c2`, `origin/HEAD` → `origin/main` (khớp, không ahead/behind) |
| File modified (tracked) | **0** |
| File staged | **0** |
| File untracked | **4 mục**: `docs/reports/FINAL_SECURITY_CLEANUP_REPORT.md`, `docs/reports/PHASE2_DEV1_BAO_CAO_2026-11-15.md`, `docs/reports/PHASE2_DEV1_FINAL_COMPLETION_AUDIT_2026-11-19.md`, `test/scripts/` (chứa `check-env.js`, `run-postman-test.js`, `seed.js`) |
| Thay đổi chưa commit | Chỉ các mục untracked ở trên; không có diff tracked nào |
| Lệnh đã chạy (read-only) | `git status`, `git branch --show-current`, `git log -5 --oneline`, `git branch --list`, `git log --oneline --decorate -25`, `git cat-file -e`, `git merge-base --is-ancestor`, `git ls-files --error-unmatch`, `git log --all --grep=...` |

### A.2 Branch liên quan

- **Phase 2 (đã tồn tại, local):** `feature/T3-1-1-register`, `feature/T3-1-2-jwt-cookie-login`, `feature/T3-1-3-logout-refresh`, `feature/T4-1-1-rbac-idor`, `feature/T4-1-1-rbac-route-integration`, `feature/T4-1-2-rate-limit-csrf`, `feature/T4-1-2-trust-proxy-hardening`, `feature/T4-1-3-profile-api`, `feature/T4-1-3-change-password`, `feature/post-phase2-hardening`, `feat/forgot-password`, `fix/P0-1-category-api-test`, `fix/P0-2-category-csrf`, `ci/github-actions-test-gates`, v.v.
- **Phase 3:** **không có branch nào**; `git log --all --oneline --grep='phase3|T5-1-1|T5-1-2|T5-1-3|T6-1-1|T6-1-2|T6-1-3'` trả về **rỗng**.
- **`docs/reports/PHASE2_DEV1_AUDIT_AND_PHASE3_PLANNING_2026-11-22.md`:** chưa tồn tại trước khi viết báo cáo này → dùng đúng tên, không cần hậu tố, không ghi đè file cũ.

### A.3 Ancestry của các commit Phase 2 trên HEAD hiện tại

Tất cả đều là **ancestor của `HEAD`** (kiểm tra bằng `git merge-base --is-ancestor`):

| Commit | Mốc |
|---|---|
| `4c3bc69` | T3-1-1 Registration |
| `da38def` | T3-1-2 Login |
| `3c94f8f` | T3-1-3 Logout/Refresh |
| `e02b10f` / `75c30db` / `952b2f3` | T4-1-1 RBAC/IDOR + route integration |
| `cf91b13` | T4-1-2 rate limit/CSRF |
| `e8e5af3` / `b4be920` | T4-1-3 change-password + merge |
| `84671e7` | forgot/reset password |
| `992b6a0` | HEAD cũ (19/11) |
| `7225986` | T3-2-2 API Product (Dev 2) — dependency của T5-1-1 |

→ Không có code WBS Dev 1 nào “chỉ nằm trên branch riêng”. Các commit mới hơn `992b6a0` trên `main` là merge UI/tài liệu (PR #59–#67), nằm ngoài phạm vi 6 task Dev 1.

### A.4 Bảo toàn trạng thái

| Kiểm tra | Trước | Sau |
|---|---|---|
| Branch | `main` | `main` (không đổi) |
| HEAD | `b8911c2` | `b8911c2` (không đổi) |
| File tracked bị sửa | 0 | 0 |
| Commit / push / merge / PR | 0 | 0 |
| Branch/tag/worktree bị tạo/xoá | 0 | 0 |
| Package cài/gỡ | 0 | 0 |
| File untracked bị ghi đè/di chuyển/xoá | 0 | 0 (chỉ thêm file báo cáo này) |
| Secret bị đọc/in | 0 | 0 |

---

## PHẦN B — PHASE 2 AUDIT (6 TASK DEV 1)

### B.1 Phương pháp & thang đánh giá

Với mỗi task: route → controller → service → model/schema → middleware → validation → test → đọc luồng thực tế → đối chiếu WBS/DoD. **Không** dùng tên file/hàm làm bằng chứng PASS.

- **PASS** = code triển khai đúng mọi tiêu chí WBS/đề bài, có by chứng trace được trong code hiện tại và có test chạy thật cho hành vi chính. Caveat nhỏ (test-quality, boundary) được ghi riêng thành mục việc còn thiếu, không tự động hạ nhãn.
- **PARTIAL** = có triển chíp nhưng thiếu một bằng chứng/điều kiện được đề bài yêu cầu rõ ràng.
- **FAIL / BLOCKED** = không đáp ứng / không thể xác minh.

### B.2 Môi trường & lệnh test đã chạy (an toàn)

| Lệnh | Môi trường | Kết quả |
|---|---|---|
| `$env:NODE_ENV='test'; $env:MONGODB_URI=''; node --test test/auth.register.test.js test/auth.login.test.js test/auth.refresh-logout.test.js test/auth.rbac.test.js test/auth.admin-route.test.js test/auth.csrf.test.js test/auth.rate-limit.test.js test/auth.profile.test.js test/auth.change-password.test.js` | Không kết nối DB thật (fake User model in-memory) | **tests 84 / pass 84 / fail 0 / skipped 0 / todo 0**, exit 0, `duration_ms 19097` |

**Giới hạn xác minh (ghi rõ, không cộng dồn kết quả các lần chạy khác):**

- **Không chạy toàn bộ `npm test`**: script `package.json:9` bao gồm `test/category.api.test.js` và `test/product.api.test.js`, các file này gọi `mongoose.connect(MONGODB_URI_TEST/TEST_MONGODB_URI)` và `deleteMany(...)` (`category.api.test.js:50-51,75`, `product.api.test.js:57-59,124-126`). Dù có guard tên DB chứa `test`, đề bài cấm chạy lệnh có khả năng xóa/sửa dữ liệu → tôi chọn chạy riêng 9 file auth không DB.
- **Không chạy `npm run test:integration` / `npm run test:jest`**: cần `MONGODB_URI_TEST`; tôi không đọc `.env.test`/giá trị URI. Các file integration có guard fail-fast và dọn dữ liệu test (`deleteMany`) → nằm ngoài ngưỡng an toàn của phiên này.
- **Không chạy `npm run postman`**: script `test/scripts/run-postman-test.js` kết nối Mongo qua URI và nằm trong thư mục untracked.
- Báo cáo cũ ghi `186/186`, `45/45`, v.v. tại commit `992b6a0` → **chỉ là tham khảo lịch sử**, không được tính là kết quả lượt audit này. Không cộng 84 với con số cũ.

### B.3 Bảng trạng thái 6 task

| Task ID | Tên task | Trạng thái | Bằng chứng | Việc còn thiếu |
|---|---|---|---|---|
| T3-1-1 | Registration | **PASS** | `auth.route.js:26`, `authValidator.js:10-27`, `validate.js:13-28`, `authService.js:27-42`, `User.js:39-63`, `auth.register.test.js:53-143`; 9 test chạy xanh | Boundary `name` 81–100 ký tự (Zod 100 vs Mongoose 80) chưa test; concurrency trùng email chỉ nhờ unique index, chưa test |
| T3-1-2 | Login | **PASS** (kèm caveat P2) | `auth.route.js:27`, `authService.js:53-79` (thông báo lỗi chung `:62,:67`), `tokenService.js:17,35-44,63-78`, `authController.js:33-44`, `auth.login.test.js:40-150`; test decode `exp-iat=900`, HttpOnly/SameSite=Strict/Secure production | Test tên “không lộ token trong body” (`auth.login.test.js:40-51`) thực ra chỉ assert thiếu `password`, **không assert thiếu JWT**; `JWT_SECRET` fail-fast tại request (`tokenService.js:9-15`) chứ không lúc startup |
| T3-1-3 | Logout & Refresh Token | **PASS** | `auth.route.js:30-31`, `authController.js:50-77`, `authService.js:86-148` (rotation nguyên tử `findOneAndUpdate` + `$inc tokenVersion`, replay bị chặn), `tokenService.js:17-18,84-85`, `authenticate.js:53-55`; **có test replay riêng** `auth.refresh-logout.test.js:56-81,148-210`; 9 test xanh | Chưa assert trực tiếp `tokenVersion` tăng sau refresh (chỉ suy qua replay 401); replay test dùng fake model, không kiểm tra atomicity Mongo thật; HTML `currentUser.js:31-33` **không so sánh `payload.ver`** → access token cũ vẫn populate EJS dù API đã thu hồi (ngoài phạm vi API, ghi nhận P2) |
| T4-1-1 | RBAC & IDOR | **PASS** | `authenticate.js:25-60,100-112,118-134`, `requireAdmin.js:3-8`, mount thật `admin.route.js:12,29`, `profile.route.js:33`, `category.route.js:15-18`, `products.route.js:18-21`; `auth.rbac.test.js`, `auth.admin-route.test.js` (Guest 401 / Customer 403 / Admin 200 / đổi userId 403 / role trong token không được tin) | `GET /api/orders/:id` có check owner inline (`order.route.js:237-246`) nhưng **chưa có test cross-user**; `requireSelfOrAdmin` chưa có unit test riêng; role check HTML dùng cơ chế khác (`res.locals.currentUser`) |
| T4-1-2 | Rate Limit & CSRF | **PARTIAL** | `rateLimiters.js:3-20` (429, env-driven), mount `auth.route.js:26-31` **kể cả forgot-password `:28`**; CSRF double-submit + Origin `csrf.js:4-13,17-53,59-89`; test thiếu/sai/đúng/Origin `auth.csrf.test.js:64-126`; rate-limit test + trust-proxy test xanh | **Không có test riêng assert `/api/auth/forgot-password` → 429** (đề bài yêu cầu ghi nhận rõ): `forgot-password.integration.test.js:22` đặt `AUTH_RATE_LIMIT_MAX='10000'`, toàn bộ call chỉ assert 202/400, grep `429` trong `test/` chỉ thấy ở login/register/limiter-generic. Ngoài ra limiter dùng **in-memory MemoryStore dùng chung cho 6 route** → đếm theo IP, không chia sẻ đa instance; cart write routes thiếu CSRF/authenticate (`cart.route.js:63,132,173`) |
| T4-1-3 | API Profile | **PASS** (kèm defect P1/P2) | `profile.route.js:18-33`, `profileController.js:10-71`, `profileService.js:11-95`, `authValidator.js:60-97` (strict), `User.js:50-55,113-125`, `authService.js:11-19` whitelist; đổi mật khẩu bắt current password + bcrypt + `$inc tokenVersion` (`profileService.js:73-85`); `auth.profile.test.js`, `auth.change-password.test.js` xanh | **Route shadowing:** `profile.route.js:33` đăng ký `GET /:userId` **trước** `GET /addresses` (`:38`) → `/api/profile/addresses` bị bắt làm userId (customer 403, admin CastError 404) và không có test nào covering. Chưa có assert trực tiếp `passwordHash`/`resetPasswordTokenHash`/`tokenVersion` vắng mặt trong response profile (đã có assert `password` và model JSON) |

**Tỷ lệ lượt audit này:** PASS 5/6, PARTIAL 1/6, FAIL 0, BLOCKED 0. Không có task nào ở trạng thái “chỉ có file tên đúng”.

### B.4 Kết luận tổng thể Phase 2

- Về **chức năng WBS**: 6 task đều có code trên `main`, commit là ancestor của HEAD, test unit chạy thật 84/84.
- Về **bằng chứng**: có 1 hạng mục PARTIAL bắt buộc phải ghi nhận (forgot-password 429), 3 caveat đáng kể (login body assertion, profile route shadowing, HTML tokenVersion) và 1 rủi ro vận hành (in-memory limiter).
- → **Chưa nên coi là “green light tuyệt đối” cho Phase 3.** Có thể triển khai Phase 3 với điều kiện user chấp nhận các caveat này hoặc chỉ định sửa riêng (trong phase/branch riêng, không phải trong phiên audit này).

---

## PHẦN C — PHASE 3 DEPENDENCY READINESS

### C.1 Phạm vi đúng theo WBS (không tự thêm task)

| Task | WBS | Giờ | DoD | Dependency WBS (`02_WBS`) | Trạng thái WBS |
|---|---|---|---|---|---|
| T5-1-1 Gộp giỏ hàng | 3.5.01 | 6 | Giỏ không mất sau đăng nhập | `T3-1-2`, `T3-2-2` | Chưa bắt đầu, 0% |
| T5-1-2 Máy trạng thái đơn | 3.5.02 | 8 | Chuyển sai thứ tự bị từ chối | `T5-1-1` | Chưa bắt đầu, 0% |
| T5-1-3 API Admin người dùng | 3.5.03 | 4 | Có kiểm tra tự hạ quyền | `T4-1-3` | Chưa bắt đầu, 0% |
| T6-1-1 Quản lý đơn | 3.6.01 | 6 | Đúng quyền, đúng trạng thái | `T5-1-2` | Chưa bắt đầu, 0% |
| T6-1-2 Audit log | 3.6.02 | 4 | Log đầy đủ | `T5-1-3` | Chưa bắt đầu, 0% |
| T6-1-3 Tác vụ định kỳ | 3.6.03 | 4 | Đơn quá hạn được hoàn kho | `T6-1-1` | Chưa bắt đầu, 0% |

**Tổng 32 giờ.** Reviewer WBS của cả 6 task là **Dev 2**.

**Mâu thuẫn WBS cần user chốt:** sheet `06_Phụ thuộc` có dòng dependency cho `T5-1-1` (ghi “Chưa xong”), `T5-1-2`, `T6-1-1`, `T6-1-3`, `T6-2-1`, `T6-2-2`, nhưng **không có dòng cho `T5-1-3` và `T6-1-2`**. Sheet `02_WBS` lại có `T4-1-3 → T5-1-3 → T6-1-2`. Cần chọn sheet canonical trước khi lập基线.

### C.2 T5-1-1 — Gộp giỏ hàng

| Hạng mục | Thực tế | Chủ sở hữu |
|---|---|---|
| `T3-1-2` Login | **Sẵn** (PARTIAL nhẹ về test): `authController.js:33-44` chỉ set cookie, **không ghi session/cart** | Dev 1 |
| `T3-2-2` API Product | **Sẵn**: merge `7225986` là ancestor HEAD; Product/variant/SKU (`Products.js:14-63,193-209`), report PASS | Dev 2 |
| Session middleware | **Không có `express-session`**; `app.js` chỉ có `cookie-parser` (`:2,43`), `package.json` không có dependency session | Dev 1 (Phase 1) |
| Guest cart | **Không phải session/localStorage**: là document Mongo `Cart` keyed bởi cookie `cartId` (`cart.route.js:21-36`, `index.js:27-43`, `Cart.js:47-67,81-138`). Grep `localStorage|sessionStorage` trong `src` → 0 kết quả | Dev 2 (`T5-2-3`) |
| Customer cart | `Cart.user` unique partial index (`Cart.js:117-138`); identity lấy từ `req.user` trong HTML, nhưng `/api` mount **trước** `currentUser` (`app.js:46,48`) → `res.locals.currentUser` undefined cho API | Dev 1 (app.js) / Dev 2 (cart) |
| Merge hiện tại | **Đã có code nhưng hỏng luồng API**: `cart.route.js:202-243` (`GET /api/cart/merge`) đọc `res.locals.currentUser` (`:208`) → luôn 401; inline trong `index.js:119-165,261-336`; client `login.js:134-145` **không gọi merge** | Dev 1/Dev 2 chồng lấn |
| Giá/số lượng/tồn kho | Giá lấy từ DB; `cart.route.js:72-103` (404/409 theo stock), `:150-155` PUT; `summarize` `:10-16`; merge hiện **chỉ skip SKU trùng, không cộng qty/không re-check stock** (mâu thuẫn `T2-2-1_..._REVIEW.md:165`) | Dev 2 |
| Khác | `resolveCart` tạo `sessionId` nhưng **không set lại cookie `cartId`** cho API; `Cart.js:40` `_id:false` nhưng `cart.route.js:145,184` gọi `item._id.toString()` → risk TypeError; cart write thiếu auth/CSRF; `GET` thực hiện mutation | Dev 2 |

**Kết luận readiness:** dependency WBS (`T3-1-2`, `T3-2-2`) **đã sẵn**, nhưng dependency thực tế (`T5-2-1/2/3` của Dev 2) **chưa sẵn**. T5-1-1 có thể thiết kế ngay, **không thể coi là “xong chỉ bằng sửa login”**. Cần user chốt ai sở hữu `cart.route.js` trong Phase 3.

### C.3 T5-1-2 — Máy trạng thái đơn

- **Có sẵn hơn WBS giả định:** `Order.js:4-10` `ORDER_STATUSES = pending, confirmed, shipping, delivered, cancelled`; `Order.js:12-18` `ORDER_STATUS_FLOW` = `pending→[confirmed,cancelled]`, `confirmed→[shipping,cancelled]`, `shipping→[delivered]`, `delivered/cancelled→[]`; `Order.canTransition` tại `:313-315`, export `:306`; `statusHistory` `:132-151,208-211`; thiết kế `order-lifecycle.svg` khớp (hủy từ 2 trạng thái đầu, hoàn kho).
- **Chưa có:** service transition tập trung; **`canTransition` không được gọi ở đâu trong `src`** → chặn chuyển lùi chưa có hiệu lực; không route đổi trạng thái/hủy đơn (`order.route.js` chỉ có `POST /`, `GET /`, `GET /:id`); hoàn kho khi hủy chưa tồn tại.
- **Có thể đặt service ở đâu:** tầng `src/services/orderStateMachine.js` (dự kiến tạo mới), dùng chung cho T6-1-1 và T6-1-3; không sửa schema nếu dùng lại `ORDER_STATUS_FLOW`.
- **API sẽ dùng:** PATCH status (admin) và POST cancel (customer) ở T6-1-1; job ở T6-1-3.
- **Readiness:** **PARTIAL — nền tảng model đã sẵn, enforcing layer chưa có**. Phụ thuộc T5-1-1 theo WBS nhưng về mặt code có thể thiết kế độc lập.

### C.4 T5-1-3 — API Admin người dùng

- **Có:** `User.js:56-63` role `customer|admin`, `:85-92` status, `:113-125` toJSON strip nhạy cảm; `authenticate.js:100-112` `authorize`, `requireAdmin.js:3-8`; `admin.route.js:12-40` (access-check/stats); `toPublicUser` (`authService.js:11-19`); `buildPagination` (`productFilter.js:172-192`) + mẫu response phân trang (`ProductsServices.js:81,116-132`, `order.route.js:191-220`); soft-delete auto filter (`softDelete.js:12-32`).
- **Chưa có:** GET list user, PATCH role, guard tự hạ quyền, validator role change, controller/service admin-user, Postman collection (`postman/` chỉ có Category/Product/ProductFilter/QueryHelper).
- **Readiness:** dependency `T4-1-3` **sẵn**; task **có thể start ngay** sau approval. Cần chốt: tự hạ quyền → 403; có chặn “admin cuối cùng” không (WBS không yêu cầu, đề xuất thêm nhưng phải được duyệt). Quy ước RBAC đang có 2 kiểu (`requireAdmin` vs `authorize('admin')`) → chọn một.

### C.5 T6-1-1 — Quản lý đơn

- **Có:** tạo đơn `order.route.js:19-181` (`authenticate` + `csrfProtection` `:21-22`), kiểm tra ownership cho list (`:190-201`) và detail (`:242-246`), payment `cod|bank_transfer`, trừ kho **tại thời điểm đặt** bằng `updateOne` điều kiện `stock ≥ qty` + `$inc` (`:110-116`) và compensation (`:77-125`), `Order.canTransition` (chưa dùng).
- **Chưa có:** endpoint admin đổi status, endpoint customer hủy, list admin cross-user, optimistic locking/version, transaction `Order+Product`, test IDOR/cancel.
- **Concurrency:** hiện là compare-and-set trên tồn kho, **không phải version optimistic locking**; khi đổi status cần `findOneAndUpdate({_id, status: expectedFrom}, ...)` để tránh double transition.
- **Readiness:** phụ thuộc T5-1-2; **chưa sẵn**. Đồng thời chạm vào `order.route.js` — file Dev 2 sẽ sửa ở `T6-2-2` (tạo đơn) → nguy cơ xung đột cao.

### C.6 T6-1-2 — Audit log

- **Có:** `Order.statusHistory` với `by: User ref`, `at`, `note` (`Order.js:132-151,208-211`); actor id/role có trong `req.user` (`authenticate.js:57`); log thô trong `errorHandler.js:72-77`; tiền lệ không log token/hash (`resetPasswordService.js:48-49`).
- **Chưa có:** model/schema AuditLog, service audit, logger dependency (không có winston/pino/morgan), route truy xuất log, và không có endpoint nào để log (T5-1-3/T6-1-1 chưa làm).
- **Dữ liệu nhạy cảm phải loại:** `password`, `passwordHash`, `resetPasswordTokenHash/Expires`, cookie `accessToken`/`refreshToken`/`csrfToken`, PII `shippingAddress`, `note`.
- **Readiness:** phụ thuộc WBS `T5-1-3`; **thực tế còn phụ thuộc cả `T6-1-1`** (mới có thao tác đổi trạng thái đơn để log). Đây là điểm mâu thuẫn WBS cần user chốt.

### C.7 T6-1-3 — Tác vụ định kỳ

- **Có:** `paymentMethod cod|bank_transfer`, `paymentStatus unpaid|paid|refunded` default `unpaid` (`Order.js:20-21,183-199`), tạo đơn luôn `unpaid` + `pending` (`order.route.js:155-156`), `createdAt` từ timestamps (`Order.js:251`); ngữ nghĩa “trừ kho khi đặt” **đã đúng với code hiện tại**; primitive idempotency (unique orderCode, `$gte + $inc`, partial index).
- **Chưa có:** field hết hạn trên Order (`expiresAt`/`paymentDueAt`), **không có ngưỡng “quá hạn” được định nghĩa** trong code/docs text (`business-rules.png`/`data-rules.png` là ảnh, không đọc được dạng text), không có cron/scheduler dependency hay job file, không có flow đặt `paid`, không có path hoàn kho khi hủy, không có marker idempotent cho job.
- **Chính sách hoàn kho (phải chốt trước khi code):** WBS `T6-1-3` viết “hủy đơn chưa thanh toán quá hạn (**nếu** nhầm chốt trừ kho khi đặt)”; `T6-2-1` (Dev 2) trừ kho nguyên tử có điều kiện; `T6-2-2` (Dev 2) “hủy đơn thì cộng trả kho”. Code hiện tại **đã trừ khi đặt** → về mặt nghiệp vụ cần hoàn kho, nhưng **quyền sở hữu đoạn hoàn kho** thuộc Dev 2 hay Dev 1 phải do user quyết để tránh double-restock.
- **Readiness:** **BLOCKED** cho đến khi có (1) T6-1-1, (2) ngưỡng quá hạn, (3) quyết định restock/Dev 2.

### C.8 Bảng readiness tổng hợp

| Task | Dep WBS sẵn? | Dep thực tế | Chủ sở hữu dep | Mức sẵn sàng |
|---|---|---|---|---|
| T5-1-1 | Có (`T3-1-2`, `T3-2-2`) | `T5-2-1/2/3` (Cart API, stock, 2 chế độ) chưa làm | Dev 2 | **PARTIAL — thiết kế được, code chờ phối hợp** |
| T5-1-2 | Chờ T5-1-1 | Model/Flow đã có, enforcing chưa | Dev 1 | **PARTIAL — nền tảng có sẵn** |
| T5-1-3 | Có (`T4-1-3`) | Postman collection chưa có | Dev 1 | **READY** (sau approval) |
| T6-1-1 | Chờ T5-1-2 | Chạm `order.route.js` của Dev 2 | Dev 1 + Dev 2 | **NOT READY** |
| T6-1-2 | Có (`T5-1-3`) trên `02_WBS` | Cần thêm T6-1-1; `06` thiếu dòng dep | Dev 1 | **NOT READY / ambiguity** |
| T6-1-3 | Chờ T6-1-1 | Policy restock + `T6-2-1/2`, chưa có timeout | Dev 1 + Dev 2 | **BLOCKED** |

---

## PHẦN D — KẾ HOẠCH TRIỂN KHAI PHASE 3 DEV 1 (CHƯA THỰC HIỆN)

> Quy ước nhãn file: **[CÓ]** = đã tồn tại trong repo; **[MỚI]** = dự kiến tạo (chưa tồn tại); **[SỬA]** = dự kiến chỉnh sửa (chưa ai sửa trong phiên này). Tên file **[MỚI]** chỉ là đề xuất thiết kế, **không phải cấu trúc hiện có**.

### D.1 T5-1-1 — Gộp giỏ hàng (WBS 6h; ước lượng điều chỉnh 8–10h)

1. **Mục tiêu:** giỏ guest (cookie `cartId` → document Mongo) được gộp đúng vào giỏ customer ngay sau đăng nhập, không mất item, không vượt tồn kho, gọi được cả từ HTML lẫn API.
2. **Phạm vi:** identity resolution, merge service, endpoint merge, gọi merge sau login, test. **Không** sửa Product model/schema.
3. **Dependency:** `T3-1-2` (xong), `T3-2-2` (xong); phối hợp `T5-2-1/2/3` (Dev 2).
4. **Điều kiện bắt đầu:** user chốt (a) ai sở hữu `cart.route.js`, (b) chấp nhận caveat Phase 2 của login, (c) merge là **POST** có auth+CSRF thay vì GET hiện tại.
5. **Các bước:** (i) thống nhất resolve identity: API dùng `authenticate` → `req.user`, guest dùng cookie `cartId`; (ii) tách logic merge vào service; (iii) cộng qty theo SKU có chặn `stock`, bỏ SKU không còn hợp lệ (`isDeleted`/variant missing) kèm response cảnh báo; (iv) idempotent bằng marker/transaction-friendly update; (v) gọi từ `login.js` sau redirect; (vi) test.
6. **Kiến trúc đề xuất:** route mỏng → `cartMergeService` → `Cart`/`Products`; error 409 khi vượt kho; trả `{merged, skipped, warnings}`; không tin giá client.
7. **File dự kiến:** **[CÓ]** `src/app.js`, `src/routes/cart.route.js`, `src/routes/index.js`, `src/routes/auth.route.js`, `src/public/js/login.js`, `src/model/Cart.js`, `src/model/Products.js`; **[MỚI]** `src/services/cartMergeService.js`, `test/cart.merge.test.js`, `test/integration/cart-merge.integration.test.js`; **[SỬA]** `cart.route.js`, `index.js`, `login.js`, `app.js` (thứ tự mount identity), `package.json` (chỉ nếu cần script test riêng — phải duyệt).
8. **API dự kiến:** `POST /api/cart/merge` (`authenticate → csrfProtection`), thay thế `GET /api/cart/merge` hiện tại; response 200/409.
9. **Logic nghiệp vụ:** cộng dồn qty theo SKU, tối đa `min(stock, 99)`, giữ `unitPrice` từ DB, xoá cart guest sau merge thành công, clear cookie `cartId`, không xoá nếu có lỗi.
10. **Test cần viết:** guest→customer merge; item trùng SKU; SKU hết hàng/xoá; gọi 2 lần (idempotent); thiếu CSRF 403; guest không có cart; API có `req.user` (hiện tại failing → test regression).
11. **Acceptance criteria:** sau login, tổng số lượng và giá trị giỏ không mất; không item nào vượt tồn kho; test xanh; không còn endpoint GET mutation.
12. **Rủi ro:** đụng code Dev 2; `_id:false` vs `item._id.toString()`; resolveCart không set cookie; UI/API identity split; merge cũ skip SKU thay vì cộng.
13. **Phối hợp:** Dev 2 (cart API/stock/variant), Dev 3 (`login.js`/`cart.js`), Dev 4 (test view cart).
14. **Ước lượng điều chỉnh:** 8–10h (WBS 6h) do phải sửa identity + align Dev 2.

### D.2 T5-1-2 — Máy trạng thái đơn (WBS 8h; ước lượng 6–8h)

1. **Mục tiêu:** mọi đổi trạng thái đơn đi qua một nguồn luật duy nhất; chuyển sai thứ tự bị từ chối.
2. **Phạm vi:** service transition + guard + test; **không** đổi schema nếu dùng lại `ORDER_STATUS_FLOW`.
3. **Dependency:** WBS `T5-1-1`; thực tế chỉ cần contract Order model (đã có) + sau này T6-1-1/T6-1-3 gọi vào.
4. **Điều kiện bắt đầu:** chốt bảng trạng thái (đã khớp giữa `Order.js:12-18` và `order-lifecycle.svg`) và chốt ai gọi service.
5. **Các bước:** (i) đọc flow từ model, không hardcode duplicate; (ii) hàm `assertTransition(from,to, actorRole)` trả lỗi 409 kèm lý do; (iii) chuẩn hoá `statusHistory` (`by`, `note`); (iv) hook audit (thiết kế chỗ cắm để T6-1-2 dùng); (v) test mọi cặp chuyển hợp/lệ.
6. **Kiến trúc đề xuất:** pure service/stateless, không route riêng; gọi từ T6-1-1 và job T6-1-3; lỗi `AppError(409)`.
7. **File dự kiến:** **[CÓ]** `src/model/Order.js`, `src/utils/appError.js`, `docs/thiet-ke-csdl/order-lifecycle.svg`; **[MỚI]** `src/services/orderStateMachine.js`, `test/order.state-machine.test.js`; **[SỬA]** không bắt buộc `Order.js` (chỉ nếu cần export bổ sung).
8. **API dự kiến:** không có endpoint mới ở task này (nội bộ).
9. **Logic nghiệp vụ:** `pending→confirmed|cancelled`; `confirmed→shipping|cancelled`; `shipping→delivered`; terminal không chuyển; mọi thao tác ghi history.
10. **Test cần viết:** ma trận 5×5 cặp chuyển; role guest/customer/admin; history được ghi; chặn revert `confirmed→pending`.
11. **Acceptance criteria:** “chuyển sai thứ tự bị từ chối” (DoD WBS) có assertion 409 cho mọi cặp sai.
12. **Rủi ro:** code cũ có thể tự gán `status` trực tiếp (hiện mới chỉ có creation); nếu Dev 2 thêm status write ở `T6-2-2` phải đi qua service.
13. **Phối hợp:** Dev 2 (reviewer + T6-2-2), Dev 4 (view trạng thái T6-4-1).
14. **Ước lượng điều chỉnh:** 6–8h (WBS 8h) nhờ model đã có sẵn flow.

### D.3 T5-1-3 — API Admin người dùng (WBS 4h; ước lượng 5–6h)

1. **Mục tiêu:** admin liệt kê user và đổi role, không tự hạ quyền chính mình; có Postman test theo WBS.
2. **Phạm vi:** GET list phân trang + PATCH role; guard tự hạ quyền; serialization an toàn.
3. **Dependency:** `T4-1-3` PASS; RBAC PASS; không chờ T5-1-1/T5-1-2.
4. **Điều kiện bắt đầu:** user chốt quy ước `authorize('admin')` **hoặc** `requireAdmin`, và có/chấp nhận tạo Postman collection.
5. **Các bước:** route → controller → service → validator → test unit → Postman; dùng `toPublicUser` để không lộ field nhạy cảm; soft-deleted user chỉ hiện với flag được duyệt.
6. **Kiến trúc đề xuất:** `admin.route.js` mount controller; service dùng `buildPagination` + `toPublicUser`; so sánh ObjectId string khi chặn self-demotion; gọi hook audit (thiết kế) cho T6-1-2.
7. **File dự kiến:** **[CÓ]** `src/routes/admin.route.js`, `src/routes/api.js`, `src/services/adminService.js`, `src/services/authService.js`, `src/utils/productFilter.js`, `src/model/User.js`, `src/middleware/authenticate.js`, `src/middleware/requireAdmin.js`, `src/middleware/csrf.js`; **[MỚI]** `src/controllers/adminUserController.js`, `src/services/adminUserService.js`, `src/validators/adminUserValidator.js`, `postman/AdminUsers.postman_collection.json`, `test/admin.users.test.js`; **[SỬA]** `admin.route.js`, `adminService.js` (chỉ phần cần thiết).
8. **API dự kiến:** `GET /api/admin/users?page=&limit=&q=`, `PATCH /api/admin/users/:id/role` (`authenticate → authorize('admin') → csrfProtection → validate`).
9. **Logic nghiệp vụ:** role chỉ `customer|admin`; self-demotion → 403; target không tồn tại → 404; ghi audit `before/after`; không trả password/reset fields/tokenVersion.
10. **Test cần viết:** admin 200; customer 403; guest 401; self-demotion 403; đổi user khác 200; role lạ 400; phân trang; thiếu CSRF 403; Postman collection chạy newman.
11. **Acceptance criteria:** DoD “có kiểm tra tự hạ quyền”; endpoint + Postman test có trong artifact.
12. **Rủi ro:** `06_Phụ thuộc` thiếu dòng dependency; role đổi có thể làm stale JWT (cần làm rõ: authenticate đọc role từ DB mỗi request → đã an toàn).
13. **Phối hợp:** Dev 2 (reviewer), Dev 4 (view Admin users T6-4-2).
14. **Ước lượng điều chỉnh:** 5–6h (WBS 4h) do bổ sung Postman + guard.

### D.4 T6-1-1 — Quản lý đơn (WBS 6h; ước lượng 7–8h)

1. **Mục tiêu:** admin đổi trạng thái qua state machine; customer hủy đơn của chính mình đúng trạng thái; có audit hook và concurrency guard.
2. **Phạm vi:** PATCH status (admin), POST cancel (customer), ownership + state check, test IDOR.
3. **Dependency:** `T5-1-2`; hookới T6-1-2; chạm file của Dev 2 (`T6-2-2`).
4. **Điều kiện bắt đầu:** T5-1-2 xong; user chốt quyền hủy (customer chỉ `pending`/`confirmed` theo SVG) và chốt ai hoàn kho.
5. **Các bước:** route → controller → service gọi `orderStateMachine` → `findOneAndUpdate` với điều kiện `status` kỳ vọng → audit event → response.
6. **Kiến trúc đề xuất:** compare-and-set trên `status` (tránh double transition), ownership `req.user._id === order.user` hoặc admin; CSRF cho mọi mutation; phát event audit (interface do T6-1-2 định nghĩa).
7. **File dự kiến:** **[CÓ]** `src/routes/order.route.js`, `src/routes/api.js`, `src/model/Order.js`, `src/middleware/authenticate.js`, `src/middleware/csrf.js`; **[MỚI]** `src/controllers/orderManagementController.js`, `src/services/orderManagementService.js`, `test/order.management.test.js`; **[SỬA]** `order.route.js` (thêm route), có thể `Order.js` nếu cần field hỗ trợ concurrency (phải duyệt schema).
8. **API dự kiến:** `PATCH /api/admin/orders/:id/status` `{status, note}`; `POST /api/orders/:id/cancel`.
9. **Logic nghiệp vụ:** customer chỉ hủy đơn mình; both role chỉ hủy ở `pending|confirmed`; ghi statusHistory với `by`; hoàn kho theo policy đã chốt; conflict → 409.
10. **Test cần viết:** guest 401; customer huỷ đơn người khác 403; customer huỷ đơn mình 200; huỷ đơn `shipping` 409; admin confirmed→shipping 200; shipping→pending 409; two concurrent updates chỉ 1 thắng; thiếu CSRF 403; audit event được emit.
11. **Acceptance criteria:** DoD “đúng quyền, đúng trạng thái”; test IDOR đơn người khác pass.
12. **Rủi ro:** xung đột `order.route.js` với Dev 2; không có transaction giữa Order/Product; hoàn kho trùng với T6-2-2.
13. **Phối hợp:** Dev 2 (T6-2-1/2), Dev 3/4 (JS/EJS nút hủy, tab trạng thái).
14. **Ước lượng điều chỉnh:** 7–8h (WBS 6h) do concurrency test.

### D.5 T6-1-2 — Audit log (WBS 4h; ước lượng 5–6h)

1. **Mục tiêu:** ghi lại ai đổi trạng thái đơn / đổi role, đủ để truy vết.
2. **Phạm vi:** model AuditLog + service ghi + 2 điểm phát (T5-1-3, T6-1-1) + API đọc cho admin (nếu được duyệt).
3. **Dependency:** WBS `T5-1-3`; **thực tế cần cả `T6-1-1`**; user chốt mâu thuẫn `06_Phụ thuộc`.
4. **Điều kiện bắt đầu:** T5-1-3 xong; interface event/log đã chốt; danh sách field nhạy cảm đã chốt.
5. **Các bước:** định nghĩa schema (actorId/actorRole/action/targetType/targetId/before/after/createdAt) → service `record()` → gọi trong role-change/status-change → API đọc phân trang → test.
6. **Kiến trúc đề xuất:** collection riêng, **append-only**; lưu snapshot tối thiểu đã sanitize; không lưu raw body/headers/cookie; log lỗi ghi nhật ký hệ thống riêng (không nuốt lỗi nghiệp vụ).
7. **File dự kiến:** **[CÓ]** `src/middleware/authenticate.js`, `src/middleware/errorHandler.js`, `src/model/Order.js` (statusHistory tham khảo); **[MỚI]** `src/model/AuditLog.js`, `src/services/auditLogService.js`, `src/routes/auditLog.route.js` (nếu có API đọc), `test/audit.log.test.js`; **[SỬA]** `adminUserService.js` (T5-1-3) và `orderManagementService.js` (T6-1-1) để emit log — **chỉ sau khi các file đó tồn tại**.
8. **API dự kiến:** `GET /api/admin/audit-logs?actor=&action=&target=&page=&limit=` (đề xuất, cần duyệt).
9. **Logic nghiệp vụ:** ghi cả success/failure có ý nghĩa; `before/after` chỉ field được phép; actor lấy từ `req.user._id`/`role`; timestamps.
10. **Test cần viết:** log role change; log status change; không chứa password/token/hash; admin đọc được, customer 403; log vẫn ghi khi request audit fail? (quyết định: không block nghiệp vụ).
11. **Acceptance criteria:** DoD “log đầy đủ”; 2 thao tác bắt buộc đều có bản ghi truy xuất được.
12. **Rủi ro:** schema mới → cần migration/index (chỉ đề xuất, không làm ở phase audit); PII; trùng với statusHistory.
13. **Phối hợp:** Dev 2 (reviewer), Dev 4 (view Admin log nếu có).
14. **Ước lượng điều chỉnh:** 5–6h (WBS 4h).

### D.6 T6-1-3 — Tác vụ định kỳ (WBS 4h; ước lượng 6–8h)

1. **Mục tiêu:** tự động hủy đơn `pending` + `paymentStatus:unpaid` quá hạn, hoàn kho đúng chính sách, chạy lặp an toàn.
2. **Phạm vi:** job + cấu hình TTL + idempotency + restock theo policy + test; **không** tạo scheduler trong phiên này.
3. **Dependency:** T6-1-1; policy restock; `T6-2-1/T6-2-2` (Dev 2); timeout chưa tồn tại.
4. **Điều kiện bắt đầu:** (a) user chọn ngưỡng quá hạn và timezone; (b) user chốt trừ/hoàn kho và chủ sở hữu; (c) chọn in-process cron vs external job; (d) T6-1-1 xong.
5. **Các bước:** query `status:'pending', paymentStatus:'unpaid', createdAt < now-TTL` → transition qua state machine → `findOneAndUpdate` có điều kiện (idempotent) → hoàn kho có điều kiện “đã trừ” → audit log → thống kê; chạy thử trên DB test.
6. **Kiến trúc đề xuất:** job function thuần, gọi service (không tự sửa model trực tiếp); lock/idempotent bằng điều kiện trên `status` + marker; scheduled runner tách riêng để chạy manual `dryRun`.
7. **File dự kiến:** **[CÓ]** `src/model/Order.js`, `src/model/Products.js`, `src/services/orderStateMachine.js` (sau T5-1-2), `package.json`; **[MỚI]** `src/jobs/cancelOverdueOrders.js`, `scripts/run-overdue-job.js`, `test/overdue-order.test.js`, `test/integration/overdue-order.integration.test.js`; **[SỬA]** `package.json` (thêm script/dependency cron — **chỉ sau duyệt**), `.env.example` (tên biến TTL — **chỉ sau duyệt**), không đụng `.env` thật.
8. **API dự kiến:** không bắt buộc; đề xuất endpoint admin `POST /api/admin/orders/cancel-overdue/run` (dry-run) nếu user muốn trigger tay — cần duyệt.
9. **Logic nghiệp vụ:** chỉ hủy `pending/unpaid`; không đụng `confirmed` dù unpaid nếu chưa chốt; restock **có điều kiện** “stock đã bị trừ lúc đặt” và chỉ một lần; ghi audit.
10. **Test cần viết:** đơn đúng hạn không bị hủy; quá hạn bị hủy; chạy 2 lần chỉ hủy 1 lần; unpaid `confirmed` không bị hủy (hoặc theo policy đã chốt); restock đúng số; dry-run không ghi DB; concurrency với admin confirm.
11. **Acceptance criteria:** DoD “đơn quá hạn được hoàn kho” **chỉ khi policy trừ kho đã chốt**; job idempotent có test.
12. **Rủi ro:** không có timeout/payment confirmation flow; double-restock với Dev 2; job trùng lặp đa instance; migration/schema thay đổi (cần duyệt).
13. **Phối hợp:** Dev 2 (bắt buộc), Lead phê duyệt hạ tầng cron.
14. **Ước lượng điều chỉnh:** 6–8h (WBS 4h) + hạ tầng job nếu chọn external scheduler.

---

## PHẦN E — EXECUTION ORDER & BRANCH PLAN

### E.1 Đánh giá thứ tự đề xuất

Thứ tự trong đề bài: `T5-1-1 → T5-1-2 → T5-1-3 → T6-1-1 → T6-1-2 → T6-1-3`.

**Đánh giá: không tối ưu.** Bằng chứng: `T5-1-3` chỉ phụ thuộc `T4-1-3` (đã PASS) và **không** phụ thuộc T5-1-1/T5-1-2 (`02_WBS` dòng 52). Việc xếp nó thứ 3 bắt `T6-1-1` phải đợi thêm 8h dù WBS không quy định dependency đó. Đồ thị thực tế là **2 luồng**:

```text
Luồng A (critical path, 24h):
T5-1-1 (6-10h) → T5-1-2 (6-8h) → T6-1-1 (7-8h) → T6-1-3 (6-8h, BLOCKED policy)

Luồng B (8-12h, chạy song song):
T5-1-3 (5-6h) → T6-1-2 (5-6h, cần thêm T6-1-1)
```

**Khuyến nghị:** mở `T5-1-1` và `T5-1-3` song song sau phê duyệt; không chèn luồng B vào giữa `T5-1-2` và `T6-1-1`; `T6-1-3` xếp cuối cùng và chỉ sau khi chốt policy restock.

### E.2 Phân loại theo khả năng bắt đầu

| Nhóm | Task | Ghi chú |
|---|---|---|
| Có thể bắt đầu ngay sau approval | `T5-1-3` | Dep PASS, nhưng cần Postman collection + chốt quy ước RBAC |
| Bắt đầu được nhưng cần phối hợp ngay | `T5-1-1` | Dep WBS sẵn; dep thực tế là cart API của Dev 2; phải chốt ownership |
| Thiết kế được, code chờ | `T5-1-2` | Model/Flow có sẵn; chờ T5-1-1 theo WBS |
| Phải chờ dependency nội bộ | `T6-1-1`, `T6-1-2` | T6-1-1 chờ T5-1-2; T6-1-2 chờ T5-1-3 **+ T6-1-1** (mâu thuẫn WBS) |
| Phải chờ Dev khác + quyết định | `T6-1-3` | Chờ T6-1-1, Dev 2 (restock), ngưỡng quá hạn, hạ tầng cron |

### E.3 Branch đề xuất (CHỀ ĐỀ XUẤT — KHÔNG TẠO)

| Branch | Branch nền đề xuất | Dependency trước khi tạo | Tích hợp dự kiến | Xung đột có thể có | File nguy cơ xung đột |
|---|---|---|---|---|---|
| `feature/phase3-t5-1-1-merge-cart` | `main` (sau khi Phase 2 được nghiệm thu) hoặc `feature/post-phase2-hardening` nếu user vẫn dùng làm integration branch — **cần chốt** | Approval Phase 2 + chốt ownership cart | Trước T5-1-2 | Dev 2 `T5-2-1/2/3`, Dev 3 `login.js/cart.js` | `src/routes/cart.route.js`, `src/routes/index.js`, `src/app.js`, `src/public/js/login.js` |
| `feature/phase3-t5-1-2-order-state-machine` | Branch tích hợp sau T5-1-1 | T5-1-1 merge | Trước T6-1-1/T6-1-3 | Dev 2 `T6-2-2` nếu tự gán status | `src/model/Order.js`, `src/services/orderStateMachine.js` (mới) |
| `feature/phase3-t5-1-3-admin-user-api` | `main`/integration branch | `T4-1-3` PASS + quyết định Postman + RBAC convention | Có thể merge song song, trước T6-1-2 | T6-1-2 (audit hook) | `src/routes/admin.route.js`, `src/services/adminService.js`, `src/model/User.js` |
| `feature/phase3-t6-1-1-order-management` | Sau T5-1-2 | T5-1-2 + chốt restock ownership | Trước T6-1-2/T6-1-3/T6-4-x | Dev 2 `T6-2-1/2` | `src/routes/order.route.js`, `src/model/Order.js`, `src/public/js/checkout.js` |
| `feature/phase3-t6-1-2-audit-log` | Sau T5-1-3 **và T6-1-1** | Cả hai branch trên + schema audit được duyệt | Sau T6-1-1 | T5-1-3/T6-1-1 (sửa service để emit log) | `adminUserService.js`, `orderManagementService.js`, `src/model/AuditLog.js` (mới) |
| `feature/phase3-t6-1-3-scheduled-order-cancellation` | Sau T6-1-1 | T6-1-1 + policy TTL/restock + Dev 2 | Cuối cùng | Dev 2 restock, CI/config | `package.json`, `src/model/Order.js`, `src/model/Products.js`, `src/jobs/*` (mới) |

### E.4 Mốc tích hợp & hạ tầng

- **CI:** `.github/workflows/api-test-gates.yml:3-10` chỉ trigger trên `feature/post-phase2-hardening`. **Mọi branch Phase 3 sẽ không chạy gate** cho đến khi user duyệt cập nhật trigger (đề xuất thêm `main` + `feature/phase3-**`). Không tự sửa trong phiên này.
- **Postman:** `postman/` mới có 4 collection (Category, Product, ProductFilter, QueryHelper); T5-1-3 cần collection mới.
- **Test scripts:** `test/scripts/` đang **untracked**; cần user quyết định track hay giữ ngoài repo trước khi dùng làm bằng chứng CI.
- **DB test:** mọi test integration Phase 3 phải giữ guard tên DB chứa `test` như `tests/setup.js:25-39`; không đọc `.env` thật.

---

## PHẦN F — RECOMMENDATIONS (TRẢ LỜI 7 CÂU HỎI)

**1. Phase 2 Dev 1 hiện có thể xem là hoàn thành về mặt kỹ thuật hay chưa?**

**Có điều kiện.** 5/6 task PASS, 1/6 PARTIAL (`T4-1-2`), 84/84 unit test auth chạy xanh tại HEAD hiện tại, commit đều nằm trong `main`. Có thể gọi là “hoàn thành chức năng WBS”, **nhưng chưa sạch về bằng chứng/độ tin cậy**: thiếu assertion 429 riêng cho forgot-password, limiter in-memory, profile route shadowing, test login “không lộ token” assert nhầm, HTML không kiểm tra `tokenVersion`. Không nên dùng kết luận “100%, green light” của báo cáo cũ làm prerequisite không điều kiện.

**2. Những việc nào còn thiếu?**

- Bắt buộc ghi nhận theo đề bài: **test riêng chứng minh `/api/auth/forgot-password` → 429** (hiện middleware đã mount `auth.route.js:28` nhưng test đặt `AUTH_RATE_LIMIT_MAX=10000` và không assert 429).
- Nên xử lý riêng (không sửa trongphiên này): route shadowing `/api/profile/addresses` (`profile.route.js:33` trước `:38`); assertion thiếu JWT trong body (`auth.login.test.js:40-51`); `tokenVersion` không kiểm tra ở `currentUser.js`; limiter dùng MemoryStore chia sẻ; test cross-user cho `GET /api/orders/:id`.
- Thủ tục cũ còn mở: PR state GitHub/R7 review chéo/V3 staging (từ báo cáo 19/11) — **không phải 6 task WBS**, nhưng vẫn là cổng nghiệm thu thủ tục.

**3. Có thể chuẩn bị Phase 3 ngay không?**

**Có — ở mức audit/planning/design.** Đã có: WBS scope, dependency map, model primitives (`Order.ORDER_STATUS_FLOW`, `Cart`, `User`, `Products`), RBAC, CSRF. **Không** bắt đầu code trước khi user phê duyệt báo cáo này và chốt các điểm mở mục 7.

**4. Task nào có thể bắt đầu trước?**

`T5-1-3` (độc lập nhất, dep `T4-1-3` đã PASS) và `T5-1-1` (dep WBS đã sẵn, nhưng cần phối hợp Dev 2). Nếu chỉ có một Dev 1, ưu tiên `T5-1-1` trước để mở critical path, rồi `T5-1-3`, rồi quay lại `T5-1-2`.

**5. Task nào phải chờ Dev khác?**

- `T5-1-1`: chờ Dev 2 chốt quyền sở hữu `cart.route.js`/Cart API, stock (`T5-2-1/2/3`); Dev 3 cho `login.js`.
- `T6-1-1`: chạm `order.route.js` mà Dev 2 sửa ở `T6-2-2`.
- `T6-1-2`: chờ `T5-1-3` + `T6-1-1`.
- `T6-1-3`: chờ Dev 2 (`T6-2-1/2`) chốt trừ/hoàn kho; chờ quyết định hạ tầng cron.
- `T5-1-2`: về mặt WBS chờ T5-1-1; về mặt code nền tảng đã có sẵn, chỉ cần Dev 2 review không làm user-level code.

**6. T5-1-1 có đủ dependency để bắt đầu sau khi được phê duyệt không?**

**Có theo WBS, nhưng chưa đủ theo thực tế code.** `T3-1-2` PASS, `T3-2-2` đã merge (ancestor HEAD) → đúng 2 dependency WBS. Tuy nhiên: (a) không có session middleware, guest cart là DB document theo cookie `cartId`; (b) merge API hiện **luôn 401** do `/api` mount trước `currentUser`; (c) client không gọi merge sau login; (d) cart write thiếu auth/CSRF; (e) merge hiện bỏ qua cộng qty/re-check tồn kho. → Có thể bắt đầu thiết kế và branch, nhưng phải có quyết định ownership với Dev 2 trước khi viết code; nếu không, patch sẽ chồng lên code của Dev 2.

**7. Cần người dùng quyết định điều gì trước khi triển khai?**

| # | Quyết định | Tác động |
|---|---|---|
| D1 | Chấp nhận Phase 2 “có điều kiện” hay yêu cầu sửa 1–2 caveat trước Phase 3 | Green light hay block |
| D2 | Sheet WBS canonical: `02_WBS` hay `06_Phụ thuộc` (T5-1-3/T6-1-2 bị thiếu dòng) | Dependency graph |
| D3 | Ai sở hữu `cart.route.js`/merge: Dev 1 (T5-1-1) hay Dev 2 (T5-2-x) | Tránh xung đột T5-1-1 |
| D4 | Đổi `GET /api/cart/merge` thành `POST` + auth + CSRF? | API contract, idempotency |
| D5 | Chính sách tồn kho: trừ lúc đặt (code hiện tại) hay lúc xác nhận; ai hoàn kho (Dev 1 T6-1-3 hay Dev 2 T6-2-2) | T6-1-1/T6-1-3, tránh double-restock |
| D6 | Ngưỡng “đơn quá hạn” (phút/giờ), timezone, dry-run | T6-1-3 |
| D7 | Cron in-process hay external job; có duyệt sửa `package.json`/`.env.example` không | T6-1-3 |
| D8 | Branch nền Phase 3: `main` hay `feature/post-phase2-hardening` | Tất cả branch |
| D9 | Cập nhật CI trigger cho `main`/`feature/phase3-**` và track `test/scripts/`? | Test gate |
| D10 | Quy ước RBAC `authorize('admin')` hay `requireAdmin`; có chặn “admin cuối cùng” không | T5-1-3 |
| D11 | Có tạo Postman collection AdminUsers hay giao Dev 4? | T5-1-3 DoD |

---

## PHỤ LỤC — CHỈ SỐ BẰNG CHỨNG NHANH

| Chủ đề | File:line |
|---|---|
| Route auth + limiter + CSRF | `src/routes/auth.route.js:24-32` |
| Limiter 429/env/store | `src/middleware/rateLimiters.js:3-20` |
| CSRF double-submit | `src/middleware/csrf.js:4-13,17-53,59-89` |
| Rotation/tokenVersion | `src/services/authService.js:86-148`; `src/middleware/authenticate.js:53-55` |
| Cookie flags/TTL | `src/services/tokenService.js:17-18,63-89` |
| Profile routes/serializer | `src/routes/profile.route.js:18-51`; `src/services/authService.js:11-19`; `src/model/User.js:113-125` |
| RBAC/IDOR | `src/middleware/authenticate.js:100-134`; `src/routes/admin.route.js:12,29` |
| Cart identity/merge | `src/routes/cart.route.js:21-36,202-243`; `src/routes/index.js:27-43,119-165`; `src/app.js:46,48` |
| Order flow/state | `src/model/Order.js:4-18,132-151,192-211,313-315`; `docs/thiet-ke-csdl/order-lifecycle.svg` |
| Order create/stock | `src/routes/order.route.js:19-181` (đặc biệt `:110-125,150-165`) |
| Admin API hiện có | `src/routes/admin.route.js:12-40`; `src/services/adminService.js:11-117` |
| Pagination helper | `src/utils/productFilter.js:172-192`; `src/services/ProductsServices.js:81,116-132` |
| CI gate | `.github/workflows/api-test-gates.yml:3-10,32-39,68-78` |
| Test env guard | `tests/setup.js:25-39`; `test/integration/forgot-password.integration.test.js:22,31-35` |

---

**KẾT THÚC AUDIT & PLANNING. Không có code Phase 3 nào được tạo/sửa; không commit, push, merge, branch, migration, thay đổi schema hay cài đặt package. Chờ người dùng phê duyệt báo cáo và các quyết định D1–D11 trước khi triển khai.**
