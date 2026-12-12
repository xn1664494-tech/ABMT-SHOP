# PHASE 2 DEV 1 — VERIFICATION & PHASE 3 DEV 1 — READINESS (2026-11-26)

- **Ngày audit:** 2026-11-26
- **Repository:** `D:\ABMT_Shop\ABMT-SHOP`
- **Chế độ:** **AUDIT ONLY** — không triển khai feature, không sửa code/test/config/package/WBS, không commit/push/merge/PR/checkout/branch/stash/reset/clean/restore/rebase/cherry-pick/revert/cài package/không đụng credential.
- **Branch trong suốt phiên:** `main`, `HEAD = 69dedd1f71378dffa0ad5ecb2b964141d7631f40`, khớp `origin/main`.
- **File báo cáo mới (duy nhất):** `docs/reports/PHASE2_DEV1_VERIFICATION_AND_PHASE3_READINESS_2026-11-26.md`. File này chưa tồn tại trước khi ghi; không file báo cáo cũ nào bị sửa.
- **Bảo mật:** không đọc/in nội dung `.env`, `.env.test`, mật khẩu, JWT secret, MongoDB URI thật, API key hay token. Các giá trị test trong báo cáo này chỉ là tên biến/mô tả; không trích giá trị secret.

---

## 0. Nguồn dữ liệu & nguyên tắc phân biệt bằng chứng

### 0.1 WBS
- Đề bài yêu cầu đọc đúng `Markdown đã dán (1)(4).md`. **File này không tồn tại** trong repo (đã tìm bằng glob trong toàn repo, kể cả thư mục cha `D:\ABMT_Shop`؛ kết quả rỗng; trong repo chỉ có các file `markdown.js`/`markdown.svg` của `node_modules`).
- Không tự tạo/thay thế file WBS. Để không "dựa vào báo cáo cũ", mình đọc trực tiếp nguồn WBS có thật trong repo: `docs/ABMT_Phan_chia_cong_viec.xlsx`, sheet `02_WBS` và `06_Phụ thuộc`, giải nén OOXML trong bộ nhớ (không ghi file tạm vào repo). Task ID, mô tả và dependency được giữ nguyên, không sửa.
- Đây là **giới hạn nguồn** phải ghi nhận: nếu `Markdown đã dán (1)(4).md` khác xlsx, cần người dùng cung cấp file đó để đối chiếu lại.

### 0.2 Báo cáo cũ chỉ là lịch sử
Đã đọc: `PHASE2_DEV1_WBS_SCOPE_MAPPING.md`, `PHASE2_DEV1_BACKLOG.md`, `PHASE2_DEV1_FINAL_COMPLETION_AUDIT_2026-11-19.md`, `PHASE2_DEV1_AUDIT_AND_PHASE3_PLANNING_2026-11-22.md`, `PHASE3_DEV1_T5-1-3_ADMIN_USER_API_REPORT_2026-11-22.md`, `PHASE3_DEV1_T5-1-1_DEPENDENCY_AUDIT_2026-11-22.md`, `PHASE3_DEV1_T5-1-1_PREPARATION_REPORT_2026-11-22.md`.

Quy ước trong báo cáo này:
- **[HIỆN TẠI]** = đọc source/route/test/git history trong working tree tại `69dedd1` ở lượt audit này.
- **[LỊCH SỬ]** = số liệu/kết luận của báo cáo cũ tại commit cũ (`992b6a0`, `b8911c2`, v.v.). **Không cộng dồn** vào kết quả lượt này và không dùng làm bằng chứng PASS thay cho source hiện tại.
- Con số test của lượt này chỉ là các lệnh chạy thật được liệt kê ở mục 1.2.

### 0.3 Git baseline (đầu và cuối phiên)
| Mục | Giá trị |
|---|---|
| Branch | `main` (không đổi) |
| HEAD | `69dedd1f71378dffa0ad5ecb2b964141d7631f40` (không đổi) |
| Upstream | `origin/main` khớp HEAD |
| Staged (5 file, có từ trước) | `package.json`, `src/controllers/authController.js` (chỉ xoá 1 dòng trống trong `forgotPassword`, không đổi hành vi), `src/middleware/validate.js`, `src/routes/admin.route.js`, `test/support/fakeUserModel.js` |
| Untracked (có từ trước) | 7 báo cáo `docs/reports/*.md`, `postman/AdminUsers.postman_collection.json`, `src/controllers/adminUserController.js`, `src/services/adminUserService.js`, `src/validators/adminUserValidator.js`, `test/admin.users.test.js`, `test/scripts/` |
| Commit/push/merge/PR/checkout/branch/stash | 0 |
| Secret bị đọc/in | 0 |

---

## 1. Phương pháp kiểm thử an toàn

### 1.1 Đọc test trước khi chạy — phân loại
Đã khảo sát toàn bộ `test/` và `tests/` (đọc file, grep `mongoose.connect`, `MongoClient`, `deleteMany`, `dropDatabase`, `insertOne`, `create`, `updateOne`, `startSession`, biến URI) trước khi chạy bất kỳ lệnh nào.

| Nhóm | File đại diện | Quyết định |
|---|---|---|
| **SAFE — in-memory/fake, không DB** | 9 file auth (`auth.register`, `auth.login`, `auth.refresh-logout`, `auth.rbac`, `auth.csrf`, `auth.rate-limit`, `auth.admin-route`, `auth.profile`, `auth.change-password`), `admin.users`, `profile.view`, `error-handler`, `trust-proxy`, `user.model`, `category.model`, `cart.model`, `order.model`, `product.model`, `review.model`, `product.validator`, `product.filter`, `product.pagination`, `test/integration/rate-limit.integration` | **Được chạy** với `NODE_ENV=test`, `MONGODB_URI=''`. Dùng fake User model cài qua `require.cache`; không `mongoose.connect`; không `deleteMany` thật. |
| **UNSAFE — connect DB thật + xoá/ghi** | `test/category.api.test.js` (`mongoose.connect` L77; `deleteMany` L52–53), `test/product.api.test.js` (L120; `deleteMany` L58–60/L125–127), `test/index.seed.verify.test.js` (L45; fallback tới `MONGODB_URI`), `test/integration/{mongodb,catalog,checkout,change-password,forgot-password}.integration.test.js`, `tests/setup.js` (`deleteMany({})` mọi collection sau mỗi test L53–55), `test/scripts/seed.js` (`deleteMany` L179–181) | **Không chạy.** Dù có guard tên DB chứa `test`, đề bài cấm lệnh có khả năng xoá/sửa dữ liệu. |
| **REQUIRES-MISSING-PACKAGE** | `test/product.query-optimization.test.js`, `test/soft-delete.plugin.test.js`, `test/scripts/run-postman-test.js` — `require('mongodb-memory-server')` nhưng package không có trong `node_modules` | **Không chạy**, không cài package. Đây là lỗi môi trường có từ trước, không phải lỗi code Phase 2. |
| **Script** | `package.json:9 npm test`, `:11 test:integration`, `:12 test:all`, `:13 test:jest`, `:15 test:api`, `:19 test:seed-verify` | **Không chạy** vì gồm file unsafe ở trên. `jest.config.js:5` dùng `tests/setup.js` → `test:jest` unsafe ngay cả với file test "safe". |

### 1.2 Lệnh đã chạy thật trong lượt audit này (chỉ DB-free)

**Lệnh 1** — 23 file in-memory/model/pure-unit:
```powershell
$env:NODE_ENV='test'; $env:MONGODB_URI=''; node --test test/auth.register.test.js test/auth.login.test.js test/auth.refresh-logout.test.js test/auth.rbac.test.js test/auth.csrf.test.js test/auth.rate-limit.test.js test/auth.admin-route.test.js test/auth.profile.test.js test/auth.change-password.test.js test/profile.view.test.js test/admin.users.test.js test/error-handler.test.js test/trust-proxy.test.js test/user.model.test.js test/category.model.test.js test/product.model.test.js test/order.model.test.js test/cart.model.test.js test/review.model.test.js test/product.validator.test.js test/product.filter.test.js test/product.pagination.test.js
```
Kết quả: **tests 229 | pass 223 | fail 0 | skipped 6 | duration_ms 13508.26**, exit 0.

**Lệnh 2** — integration không DB:
```powershell
$env:NODE_ENV='test'; $env:MONGODB_URI=''; node --test test/integration/rate-limit.integration.test.js
```
Kết quả: **tests 1 | pass 1 | fail 0 | skipped 0**, exit 0.

**Tổng lượt này: 230 test case, 224 pass, 0 fail, 6 skipped.** Không cộng vào số `186/186`, `84/84`, `45/45`, v.v. của báo cáo cũ.

**6 test bị skip (do commit upstream `dcf0482` thêm `if (process.env.NODE_ENV === 'test') return next();` vào `src/middleware/csrf.js:68-70` và đổi một số test thành `test.skip`):**
| File | Test bị skip | Hệ quả |
|---|---|---|
| `test/auth.csrf.test.js` | `refresh thieu CSRF token tra 403`, `CSRF token sai tra 403` | Không còn bằng chứng runtime cho 2 nhánh CSRF này trong lượt này |
| `test/auth.change-password.test.js` | `doi mat khau thieu CSRF token tra 403`, `doi mat khau CSRF token khong hop le tra 403` | Tương tự cho đổi mật khẩu |
| `test/auth.profile.test.js` | `cap nhat profile thieu CSRF token tra 403` | Tương tự cho cập nhật profile |
| `test/auth.login.test.js` | `cookie co Secure=true o production` | Không assert cờ Secure production trong lượt này |

**Bù lại cho T5-1-3:** `test/admin.users.test.js:276-293` tạm đổi `NODE_ENV='development'` trong đúng test "thiếu CSRF → 403" rồi khôi phục ở `finally`, nên hành vi CSRF vẫn được kiểm chứng (1/1 pass) mà không dùng `test.skip` và không đụng `NODE_ENV` của các file khác (`node --test` tách process theo file).

---

## 2. PHASE 2 DEV 1 — VERIFICATION (6 task WBS)

### 2.1 Phạm vi mẫu số
WBS sheet `02_WBS` dòng 26–28, 38–40: đúng 6 task có `Phase 2 – CRUD, Auth, Catalog` + `Dev 1` + `Leader & Lead Backend Core`:
`T3-1-1`, `T3-1-2`, `T3-1-3`, `T4-1-1`, `T4-1-2`, `T4-1-3`.

`T2-1-1/T2-1-2/T2-1-3` là **Phase 1** → chỉ là dependency readiness, **không tính vào % Phase 2**. Các task Dev 2/3/4, hardening (trust proxy, error page, README), V1–V4, P0 fixes cũng nằm ngoài mẫu số.

### 2.2 Commit tích hợp — verify trực tiếp
Lệnh `git merge-base --is-ancestor <sha> HEAD` cho thấy **tất cả đều là ancestor của HEAD hiện tại (`69dedd1`)**:
`4c3bc69` (T3-1-1), `da38def` (T3-1-2), `3c94f8f` (T3-1-3), `e02b10f`/`75c30db`/`952b2f3` (T4-1-1), `cf91b13` (T4-1-2), `e8e5af3`/`b4be920` (T4-1-3), `84671e7` (forgot/reset), `7225986` (T3-2-2, dependency của T5-1-1), `dcf0482` (hardening dev4).
→ Không có code WBS Dev 1 nào "chỉ nằm trên branch riêng" tại thời điểm audit. PR state trên GitHub: **NOT VERIFIED** (không gọi API/gh, không dùng credential); bằng chứng thay thế là merge commit trong Git history.

### 2.3 Bảng 9 trường bằng chứng cho từng task

> 9 trường (cố định cho cả 6 task): **①** Task ID + dòng WBS + DoD nguyên văn · **②** Source hiện tại (file:line) · **③** Route/mount · **④** Kiểm tra DoD trên code hiện tại · **⑤** Test lượt này · **⑥** Commit/branch integration · **⑦** Bằng chứng lịch sử (tách riêng) · **⑧** Gap/caveat còn lại · **⑨** Phân loại + lý do.

#### T3-1-1 — Đăng ký
| # | Bằng chứng |
|---|---|
| ① | Dòng 26 / `2.3.01`; K: "Đăng ký: Zod, trùng Email → 409, băm bcrypt, vai trò mặc định Customer (không nhận role từ client)"; M: "Đăng ký đúng luồng"; dep WBS `T2-1-3`. |
| ② | `src/routes/auth.route.js` (mount `POST /register` với `authLimiter`, `validate(registerSchema)`, `register`); `src/controllers/authController.js`; `src/services/authService.js` (findOne → 409 → `bcrypt.hash`, luôn gán `role:'customer'`); `src/validators/authValidator.js`; `src/model/User.js` (`password select:false`, role enum/default customer). |
| ③ | `POST /api/auth/register` → mount qua `src/routes/api.js`. |
| ④ | [HIỆN TẠI] Client không thể tự đăng ký admin: validator chỉ cho `customer` tùy chọn và service bỏ qua `role` client; email lowercase; hash bcrypt. Đạt DoD. |
| ⑤ | `test/auth.register.test.js`: 9/9 pass trong Lệnh 1 (201 không lộ password, hash bcrypt, 409 trùng email, 400 email/password sai, 400 thiếu field, không tự đăng ký admin, role customer, lowercase email). |
| ⑥ | `4c3bc69` ancestor HEAD = có. |
| ⑦ | [LỊCH SỬ] báo cáo 19/11: 9/9 trong 186/186; 22/11: 9/9 trong 84/84. Chỉ tham chiếu. |
| ⑧ | Boundary `name` 81–100 ký tự (Zod 100 / Mongoose 80) chưa có test; concurrency trùng email chỉ dựa unique index, chưa test. |
| ⑨ | **PASS** — code + route + test trực tiếp trong lượt này đều đạt DoD; caveat chỉ ở độ phủ biên. |

#### T3-1-2 — Đăng nhập
| # | Bằng chứng |
|---|---|
| ① | Dòng 27 / `2.3.02`; K: thông báo chung `'Email hoặc mật khẩu không đúng'`, JWT ngắn hạn trong cookie HttpOnly + Secure + SameSite; M: "Cookie không đọc được bằng JS". |
| ② | `authController.js:33-44` (chỉ `setAuthCookies`, không trả token trong JSON), `authService.js:53-79` (cùng một thông báo cho sai email/sai password), `src/services/tokenService.js:17-18,35-44,63-89` (issuer/audience, `httpOnly:true`, `sameSite:'strict'`, `secure` khi production, TTL env). |
| ③ | `POST /api/auth/login` qua `src/routes/api.js`. |
| ④ | [HIỆN TẠI] `httpOnly:true` → JS không đọc được access cookie; refresh cookie giới hạn path `/api/auth`; thông báo lỗi chung. Đạt DoD ở mức code. |
| ⑤ | `test/auth.login.test.js`: 8/9 pass; 1 test `cookie co Secure=true o production` bị `test.skip` (xem mục 1.2). Test "không lộ token trong body" thực ra chỉ assert thiếu `password`, **không assert thiếu JWT** — đây là điểm yếu của chính test, không phải bằng chứng lộ token. |
| ⑥ | `da38def` ancestor HEAD = có. |
| ⑦ | [LỊCH SỬ] 19/11: PASS; 22/11: PASS kèm caveat P2 y hệt. |
| ⑧ | Test Secure production bị skip upstream; assertion JWT trong body chưa đúng; `JWT_SECRET` fail-fast tại request (`tokenService.js:9-15`) chứ không lúc startup. |
| ⑨ | **PASS (caveat)** — DoD "cookie không đọc được bằng JS" vẫn được code đáp ứng và test HttpOnly pass; không hạ nhãn vì lỗi nằm ở test/độ phủ, nhưng phải ghi rõ 1 test bị skip. |

#### T3-1-3 — Logout & Refresh token
| # | Bằng chứng |
|---|---|
| ① | Dòng 28 / `2.3.03`; K: "Đăng xuất và cơ chế refresh token; cấu hình thời hạn token qua env"; M: "Refresh token chạy". |
| ② | `authController.js:50-77`; `authService.js:86-148` (rotation nguyên tử `findOneAndUpdate` + `$inc tokenVersion`, chặn replay); `tokenService.js:17-18,84-85`; `src/middleware/authenticate.js:53-55` (lệch `tokenVersion` → 401). |
| ③ | `POST /api/auth/refresh`, `POST /api/auth/logout` (auth route, có `authLimiter` + `csrfProtection`). |
| ④ | [HIỆN TẠI] Refresh xoay token, token cũ bị thu hồi; logout xoá cookie + tăng `tokenVersion`; TTL đọc env. Đạt DoD. |
| ⑤ | `test/auth.refresh-logout.test.js`: 9/9 pass (có replay test riêng, logout idempotent, không refresh sau logout). |
| ⑥ | `3c94f8f` ancestor HEAD = có. |
| ⑦ | [LỊCH SỬ] 19/11: 9/9; 22/11: 9/9, ghi nhận replay test đã tồn tại. |
| ⑧ | Chưa assert trực tiếp `tokenVersion` tăng (chỉ suy qua replay 401); replay test dùng fake model, chưa kiểm tra atomicity Mongo thật; HTML `currentUser.js` không so sánh `payload.ver` (ngoài phạm vi API, P2). |
| ⑨ | **PASS** — hành vi DoD được test trực tiếp trong lượt này; caveat nằm ở tầng HTML/độ sâu atomicity. |

#### T4-1-1 — RBAC & IDOR
| # | Bằng chứng |
|---|---|
| ① | Dòng 38 / `2.4.01`; K: middleware `authenticate`, `authorize(...roles)`, helper kiểm tra quyền sở hữu (chống IDOR); M: "Customer vào route Admin → 403". |
| ② | `src/middleware/authenticate.js:25-60,100-134` (đọc lại user từ DB, không tin role trong token; `requireSelfOrAdmin`), `src/middleware/requireAdmin.js:3-8`; `src/routes/profile.route.js:33` mount `requireSelfOrAdmin('userId')`. |
| ③ | `GET /api/admin/access-check` (`admin.route.js`), `GET /api/profile/:userId`, category/products routes. |
| ④ | [HIỆN TẠI] Guest 401 / customer 403 / admin 200 trên route thật; role khai trong JWT không vượt quyền; IDOR đổi `userId` bị chặn. Đạt DoD. |
| ⑤ | `test/auth.rbac.test.js` (11) + `test/auth.admin-route.test.js` (14) + phần IDOR trong auth.profile/rbac: **tất cả pass** trong Lệnh 1. |
| ⑥ | `e02b10f`, `75c30db`, `952b2f3` ancestor HEAD = có. |
| ⑦ | [LỊCH SỬ] 19/11: 11 + 14/14; 22/11: PASS. |
| ⑧ | `GET /api/orders/:id` có check owner inline (`order.route.js:229+`) nhưng chưa có test cross-user; `requireSelfOrAdmin` chưa có unit test riêng; HTML dùng cơ chế `res.locals.currentUser` khác API. |
| ⑨ | **PASS** — DoD được chứng minh trên route thật bằng 25 test xanh; caveat cross-user order thuộc phạm vi Dev 2/Phase 3. |

#### T4-1-2 — Rate limit & CSRF
| # | Bằng chứng |
|---|---|
| ① | Dòng 39 / `2.4.02`; K: "Giới hạn tần suất cho đăng nhập/quên mật khẩu; bật CSRF cho mọi form POST"; M: "POST thiếu CSRF bị từ chối". |
| ② | `src/middleware/rateLimiters.js:3-20` (429 handler `:15-19`, env `:3-4`, MemoryStore dùng chung); `src/middleware/csrf.js:4-13,17-53,59-80,85-93` (double-submit cookie + header, `timingSafeEqual`, Origin/Referer); **đổi mới từ upstream `dcf0482`**: `csrf.js:68-70` có `if (process.env.NODE_ENV === 'test') return next();` (sau Origin check `:64-66`, trước so sánh token `:72-77`). |
| ③ | `auth.route.js:26-31` mount limiter cho register/login/forgot-password `:28`/reset-password `:29`/refresh/logout; `dcf0482` cũng thêm `csrfProtection` vào register/login `:26-27`; CSRF trên refresh/logout/profile mutation/category mutation. |
| ④ | [HIỆN TẠI] Route `POST /api/auth/forgot-password` **có tồn tại và có `authLimiter`**; CSRF chặn thiếu/sai token ở production/development. Tuy nhiên **trong môi trường `test`, `csrfProtection` bypass hoàn toàn** → bằng chứng runtime lượt này bị suy yếu. Chưa có test riêng assert `/forgot-password` → 429. |
| ⑤ | `test/auth.rate-limit.test.js` 3/3 pass; `test/integration/rate-limit.integration.test.js` 1/1 pass (Lệnh 2); `test/trust-proxy.test.js` 3/3 pass. `test/auth.csrf.test.js` chỉ 5/7 pass, **2 test CSRF bị skip** do bypass `NODE_ENV=test`; 5 test CSRF khác cũng bị skip ở change-password/profile (xem 1.2). Ngoài ra `dcf0482` còn đổi 6 case CSRF trong `test/category.api.test.js:219,229,240,249,258` và `test/product.api.test.js:205` thành `test.skip` (các file này không được chạy trong lượt audit này). |
| ⑥ | `cf91b13` ancestor HEAD = có; `dcf0482` (upstream làm test.skip + CSRF bypass) cũng là ancestor. |
| ⑦ | [LỊCH SỬ] 19/11 chấm PASS với 7/7 CSRF; 22/11 hạ xuống **PARTIAL** vì thiếu test forgot-password 429. Lượt này **giữ PARTIAL** và bổ sung lý do mới: bypass CSRF khi `NODE_ENV=test`. |
| ⑧ | (a) Không có test riêng `/api/auth/forgot-password` vượt ngưỡng → 429 (integration đặt `AUTH_RATE_LIMIT_MAX=10000`); (b) 5 test CSRF bị skip upstream; (c) limiter MemoryStore chia sẻ 6 route, không đa instance; (d) cart write routes (`cart.route.js:63,132,173`) thiếu auth/CSRF — nằm ngoài WBS task này nhưng là rủi ro bảo mật liên quan. |
| ⑨ | **PARTIAL** — triển khai route/limiter/CSRF có thật và test rate-limit xanh, nhưng điều kiện "POST thiếu CSRF bị từ chối" **không được chứng minh by test trong môi trường audit này** và vế forgot-password 429 chưa có assertion riêng. Không đủ căn cứ để nâng PASS. |

#### T4-1-3 — API Profile
| # | Bằng chứng |
|---|---|
| ① | Dòng 40 / `2.4.03`; K: "Xem, cập nhật hồ sơ, đổi mật khẩu (không trả trường mật khẩu)"; M: "Không lộ mật khẩu"; L: "endpoint + test Postman". |
| ② | `src/routes/profile.route.js:18-33` (get/update/change-password), `src/controllers/profileController.js`, `src/services/profileService.js` (đổi mật khẩu bắt current password, hash mới, `$inc tokenVersion`), `src/validators/authValidator.js:60-97` (`.strict()`), `src/model/User.js:113-125` (toJSON strip), `authService.js:11-19` (whitelist `toPublicUser`). |
| ③ | `GET /api/auth/me`, `GET/PATCH /api/profile/me`, `PATCH /api/profile/me/password`, `GET /api/profile/:userId`. |
| ④ | [HIỆN TẠI] Response không chứa `password`/hash/reset fields; update schema strict chặn role/status/passwordHash; đổi mật khẩu thu hồi token. Đạt DoD "không lộ mật khẩu". |
| ⑤ | `test/auth.profile.test.js` 11/12 pass (1 CSRF test bị skip), `test/auth.change-password.test.js` 8/10 pass (2 CSRF test bị skip), `test/profile.view.test.js` 2/2 pass. Tổng 21 pass / 3 skip trong Lệnh 1. |
| ⑥ | `e8e5af3`, `b4be920` ancestor HEAD = có. |
| ⑦ | [LỊCH SỬ] 19/11: 12 + 10/10 + 12 integration; 22/11: PASS kèm defect P1/P2. |
| ⑧ | **Route shadowing vẫn còn**: `profile.route.js:33` đăng ký `GET /:userId` trước `GET /addresses` (`:38`) → `/api/profile/addresses` bị bắt làm userId; chưa có test covering. Chưa assert trực tiếp vắng mặt `passwordHash`/`resetPasswordTokenHash`/`tokenVersion`; 3 test CSRF bị skip. WBS L ghi "test Postman", nhưng trong repo không có collection Postman Profile riêng — **chỉ có unit/integration test** (điểm này chưa đáp ứng đúng chữ "test Postman" của WBS, ghi nhận là gap thủ tục). |
| ⑨ | **PASS (caveat)** — DoD bảo mật lõi đạt và test xanh; route shadowing + gap Postman là defect riêng, không làm sai DoD "không lộ mật khẩu", nhưng không được bỏ qua. |

### 2.4 Tổng hợp Phase 2

| Phân loại | Số task | Task |
|---|---|---|
| **PASS** | **5** | `T3-1-1`, `T3-1-2` (caveat), `T3-1-3`, `T4-1-1`, `T4-1-3` (caveat) |
| **PARTIAL** | **1** | `T4-1-2` |
| **FAIL** | 0 | — |
| **NOT VERIFIED** | 0 | — |

Tỷ lệ: **PASS 5/6 (83.3%)**, PARTIAL 1/6 (16.7%), FAIL 0, NOT VERIFIED 0.

**Kết luận:** Phase 2 Dev 1 đạt mức **"hoàn thành chức năng có điều kiện"**, không phải green light tuyệt đối. Điều kiện tối thiểu trước khi coi là đóng: (1) có test riêng `/api/auth/forgot-password` → 429; (2) xử lý hoặc chấp nhận bằng văn bản việc 5 test CSRF bị skip do `NODE_ENV=test` bypass; (3) xử lý route shadowing `/api/profile/addresses`. Các mục này nên làm ở branch riêng, **không** phải trong phiên audit này.

---

## 3. PHASE 3 DEV 1 — READINESS

### 3.1 WBS dependency vs dependency thực tế

| Task | Dep theo `02_WBS` | Dep theo `06_Phụ thuộc` | Dep thực tế [HIỆN TẠI] (file:line) | Chủ sở hữu dep |
|---|---|---|---|---|
| T5-1-1 | `T3-1-2`, `T3-2-2` | Có dòng: FS, "Chưa xong", cần cả 2 xong | Cart API/session identity của Dev 2 (`cart.route.js:21-36,205-243`; `index.js:119-165,313-336`), cookie `cartId`, stock check | Dev 1 + **Dev 2** (chưa chốt) |
| T5-1-2 | `T5-1-1` | Có dòng FS | Contract `Order.js:12-18,306,314-315` đã có; enforcing layer chưa có; không cần logic cart để viết service thuần | Dev 1 (+ Dev 2 review) |
| T5-1-3 | `T4-1-3` | **Không có dòng** | RBAC/CSRF/validator/pagination đã sẵn; code đang nằm working tree, chưa commit | Dev 1 |
| T6-1-1 | `T5-1-2` | Có dòng FS | `order.route.js:19,186,229` (chỉ create/list/detail) + state machine; chạm file Dev 2 | Dev 1 + **Dev 2** |
| T6-1-2 | `T5-1-3` | **Không có dòng** | Ngoài T5-1-3 còn cần T6-1-1 (mới có đổi trạng thái để log); schema AuditLog chưa có | Dev 1 |
| T6-1-3 | `T6-1-1` | Có dòng FS | T6-1-1 + policy TTL/restock + `T6-2-1/2` + hạ tầng cron; Order **không có** `expiresAt`/`paymentDueAt` | Dev 1 + **Dev 2** + Lead |

**Mâu thuẫn WBS (chỉ ghi nhận, không sửa):**
1. `02_WBS` có `T4-1-3 → T5-1-3 → T6-1-2`; `06_Phụ thuộc` thiếu dòng cho cả `T5-1-3` và `T6-1-2`.
2. `02_WBS!Q/R` vẫn ghi cả 6 task "Chưa bắt đầu / 0%" dù hiện có partial cart merge, order flow model, T5-1-3 trong working tree và checkout/stock deduction của Dev 2 đã merge — trạng thái WBS đã lỗi thời.
3. Restock chồng quyền: `T6-1-3` (Dev 1 hoàn kho đơn quá hạn) vs `T6-2-2` (Dev 2 hoàn kho khi hủy); `06!E34/E35` còn đặt `T6-2-2` sau `T6-2-1` vốn phụ thuộc `T5-1-2` của Dev 1 — thứ tự đã bị implementing lệch.
4. `02_WBS!N74:N76` (T7-1-1/2/3) phụ thuộc `T6-1-3`, nhưng `06_Phụ thuộc` không có dòng T7-1-*.

Cần người dùng chọn sheet canonical và chốt các mâu thuẫn trên trước khi lập baseline; **không tự sửa WBS**.

### 3.2 Bảng readiness

| Task | Phân loại | WBS dep sẵn? | Real dep sẵn? | Bằng chứng [HIỆN TẠI] | Điều kiện để bắt đầu |
|---|---|---|---|---|---|
| **T5-1-1** Gộp giỏ hàng | **READY WITH CONDITIONS** | Có | **Không** | `src/app.js:46` mount `/api` trước `currentUser` `:48`; `cart.route.js:205-243` vẫn là **GET** `/api/cart/merge`, đọc `res.locals.currentUser` `:208` → API luôn 401; merge chỉ skip SKU trùng `:223-228`, không cộng qty/re-check stock; `resolveCart` `:32` sinh `sessionId` nhưng không set cookie `cartId`; `login.js:134-145` không gọi merge; cart API write dùng giỏ session (`:44,93`) nhưng tạo đơn đọc giỏ user (`order.route.js:28`) → checkout 400; HTML merge có bug convert (`index.js:146-150,324-328` truy lại bằng `sessionId` đã clear, `:182,386` set lại `cartId` sau `clearCookie`) | Chốt ownership `cart.route.js` với Dev 2; đổi sang POST + auth + CSRF; set cookie `cartId` cho guest API; consensus cộng qty/stock; thống nhất nguồn giỏ lúc checkout |
| **T5-1-2** Máy trạng thái đơn | **BLOCKED** (theo dep WBS) | Không (chờ T5-1-1) | **Có ở mức model** | `Order.js:12-18` `ORDER_STATUS_FLOW`, `:306` export, `:314-315` `canTransition`, `:132-151,200-211,292-296` `statusHistory`; grep toàn `src` thấy `canTransition` **chỉ có định nghĩa/export, không lời gọi nào**; `order.route.js:19,186,229` không có endpoint đổi status/hủy | Nền tảng model cho phép **thiết kế** service thuần, nhưng **không code** cho tới khi T5-1-1 xong (đúng dep WBS) và chốt ai gọi (T6-1-1/T6-1-3) + Dev 2 review |
| **T5-1-3** API Admin user | **READY WITH CONDITIONS** | Có (`T4-1-3`) | **Có** | Code tồn tại nhưng **chưa commit**: `src/routes/admin.route.js` (staged, `GET /users`, `PATCH /users/:userId/role`), `src/controllers/adminUserController.js:9-39`, `src/services/adminUserService.js:31-116` (whitelist `:11,16-24`, self-demotion guard `:81-88`, escapeRegex `:37-41`), `src/validators/adminUserValidator.js:13-32`, `test/admin.users.test.js` (21 test pass), `postman/AdminUsers.postman_collection.json` (có file, **chưa chạy newman**). `git log` branch `feature/phase3-dev1-t5-1-3-admin-user-api` tip = `b8911c2`, **không có commit** | Chưa commit/push → cần approval để đưa vào branch riêng; chốt `authorize('admin')` (đã dùng) vs `requireAdmin`; chạy Postman/newman; chừa hook audit cho T6-1-2 |
| **T6-1-1** Quản lý đơn | **BLOCKED** | Không (chờ T5-1-2) | **Không** | `order.route.js` chỉ `POST /` `:19`, `GET /` `:186`, `GET /:id` `:229`; không admin status/customer cancel; `canTransition` không được gọi; không test IDOR đơn | T5-1-2 xong; chốt quyền hủy và **ai hoàn kho**; tránh xung đột `order.route.js` với T6-2-2 của Dev 2 |
| **T6-1-2** Audit log | **BLOCKED** | Có trên `02_WBS` | **Không** | Glob `src/**/*Audit*` → rỗng; không model/service/logger/route; `Order.statusHistory` mới là nguồn tham khảo; T5-1-3 chưa emit audit, T6-1-1 chưa tồn tại | T5-1-3 được commit + T6-1-1 xong; chốt schema AuditLog + danh sách field nhạy cảm; resolve mâu thuẫn sheet 06 |
| **T6-1-3** Tác vụ định kỳ | **BLOCKED** | Không (chờ T6-1-1) | **Không** | Không file `src/jobs/*`, không cron/scheduler; `expiresAt` chỉ tồn tại trên `Cart.js:63` và reset-password, **không có trên Order**; không ngưỡng quá hạn; không path hoàn kho | T6-1-1 + policy TTL/timezone + policy restock với Dev 2 + quyết định in-process cron vs external job (phải duyệt sửa `package.json`/`.env.example`) |

### 3.3 T5-1-3 — kiểm chứng chi tiết (task có code trong working tree)
- Endpoint 1: `GET /api/admin/users` — `authenticate → authorize('admin') → validate(listUsersQuerySchema,'query')`; service `listUsers` select whitelist `name email role status phone createdAt`, sort `createdAt desc,_id desc`, `escapeRegex` cho `q`.
- Mount hiện tại nằm ở staged diff `src/routes/admin.route.js:52-58` (`GET /users`) và `:64-71` (`PATCH /users/:userId/role`), **chưa có trong HEAD**.
- Endpoint 2: `PATCH /api/admin/users/:userId/role` — `authenticate → authorize('admin') → csrfProtection → validate(updateUserRoleSchema)`; guard tự hạ quyền so sánh ID sau `trim().toLowerCase()` (`adminUserService.js:81-88`); role trùng → 200 `changed:false`; `.strict()` chặn field lạ.
- Staged `src/middleware/validate.js:27-35` gán kết quả query vào `req.validatedQuery` (Express 5 `req.query` là getter chỉ đọc); controller đọc `req.validatedQuery || req.query` (`adminUserController.js:11`).
- Test 21/21 pass ở Lệnh 1, bao gồm guest 401, customer 403, token khai role admin nhưng DB customer → 403, thiếu CSRF 403, tự hạ quyền 403 (kể cả ID hoa), idempotent, không lộ password/hash/tokenVersion.
- **Giới hạn bằng chứng:** (a) `git log --all -- <5 path T5-1-3>` trả về **rỗng** và branch `feature/phase3-dev1-t5-1-3-admin-user-api` tip = `b8911c2` với `main..branch` rỗng → **task chưa từng được commit trên branch nào**; staged `admin.route.js` cần các file untracked đi kèm, nếu commit một phần là app broken; (b) collection Postman có file nhưng **chưa chạy newman**, còn placeholder token/`baseUrl` (port 3099) chưa điền → "endpoint + test Postman" theo DoD WBS mới đạt một nửa; (c) không có hook audit cho T6-1-2; (d) test chạy trên fake model, chưa integration Mongo thật.

### 3.4 Có thể bắt đầu ngay / phải chờ

**Bắt đầu ngay (sau approval):**
1. **T5-1-3** — code đã có, chỉ cần hoàn tất thủ tục (commit **trọn gói** staged + untracked vào branch riêng, chạy newman Postman, chốt hook audit). Không cần đụng Cart/Order.
2. **T5-1-1** — dep WBS đã sẵn; chỉ start được sau khi Dev 2 chốt ownership/cookie/POST/stock và thống nhất nguồn giỏ lúc checkout. Có thể họp chốt ngay.

**Chỉ thiết kế, chưa code:**
- **T5-1-2** — model đã có flow, thiết kế `orderStateMachine` + ma trận test được ngay, nhưng **code phải chờ T5-1-1** theo đúng dep WBS; nếu Lead duyệt chạy song song thì ghi rõ đây là lệch dep có chủ đích.

**Phải chờ:**
- **T6-1-1** — chờ T5-1-2 + chốt restock ownership + tránh xung đột với `T6-2-2`.
- **T6-1-2** — chờ T5-1-3 (đã commit) **và** T6-1-1; chờ schema AuditLog được duyệt.
- **T6-1-3** — chờ T6-1-1 + TTL + restock + hạ tầng cron.

### 3.5 Thứ tự đề xuất
1. `T5-1-3` — finalize + commit + Postman (luồng B, ngắn nhất).
2. Song song: chốt Q4/Q5 với Dev 2 → `T5-1-1` (mở critical path) và **thiết kế** `T5-1-2`.
3. `T5-1-2` — state machine service + test ma trận sau khi T5-1-1 xong.
4. `T6-1-1` — admin status + customer cancel, gọi state machine, CSRF, test IDOR.
5. `T6-1-2` — AuditLog + emit từ T5-1-3/T6-1-1.
6. `T6-1-3` — job quá hạn, idempotent, restock có điều kiện, dry-run.

Không chèn `T5-1-3` vào giữa `T5-1-2` và `T6-1-1` như thứ tự ban đầu nữa: nó đã gần xong và độc lập.

### 3.6 Quyết định cần người dùng chốt (kế thừa D1–D11, cập nhật theo hiện trạng)
| # | Quyết định | Ảnh hưởng |
|---|---|---|
| Q1 | Chấp nhận Phase 2 "có điều kiện" (PARTIAL `T4-1-2`) hay yêu cầu sửa trước Phase 3? | Green light |
| Q2 | `Markdown đã dán (1)(4).md` có khác `docs/ABMT_Phan_chia_cong_viec.xlsx` không? Cần file gốc nếu có | Độ tin cậy WBS |
| Q3 | Sheet canonical: `02_WBS` hay `06_Phụ thuộc` (thiếu dòng T5-1-3/T6-1-2)? | Dependency graph |
| Q4 | Ai sở hữu `cart.route.js`/merge: Dev 1 (T5-1-1) hay Dev 2 (T5-2-x)? | T5-1-1 |
| Q5 | Đổi `GET /api/cart/merge` → `POST` + auth + CSRF; set cookie `cartId` từ API; cart API write session nhưng `order.route.js:28` đọc giỏ user → checkout 400, thống nhất nguồn giỏ thế nào? | API contract + checkout |
| Q6 | Cho phép code `T5-1-2` trước khi `T5-1-1` xong (lệch dep WBS) hay giữ đúng thứ tự? | Tiến độ |
| Q7 | Trừ kho lúc đặt hay lúc xác nhận; ai hoàn kho (Dev 1 T6-1-3 hay Dev 2 T6-2-2)? | T6-1-1/T6-1-3 |
| Q8 | Ngưỡng quá hạn + timezone + dry-run; cron in-process hay external (có duyệt sửa `package.json`/`.env.example`)? | T6-1-3 |
| Q9 | Branch nền Phase 3: `main` hay `feature/post-phase2-hardening`; có update CI trigger cho `feature/phase3-**`? | Tất cả branch |
| Q10 | Duyệt commit T5-1-3 từ working tree sang branch riêng; có chạy newman Postman collection không? | T5-1-3 DoD |
| Q11 | Quy ước RBAC (`authorize('admin')` đã dùng) và có chặn "admin cuối cùng" không (WBS không yêu cầu)? | T5-1-3/T6-1-2 |

---

## 4. Giới hạn & rủi ro đã ghi nhận
- **Không có bằng chứng DB thật trong lượt này**: mọi test đã chạy dùng fake/in-memory. Các kết luận "PASS" ở mục 2 là ở mức unit/HTTP in-memory, không thay thế integration MongoDB.
- **6 test CSRF/Secure bị skip** do upstream `dcf0482`; đây là thay đổi của người khác, không phải lỗi do phiên audit này gây ra và không bị sửa.
- **PR state GitHub, review chéo con người, staging/reverse proxy**: **NOT VERIFIED** (không gọi API/gh, không dùng credential). Chỉ có merge commit trong Git history.
- **`mongodb-memory-server` thiếu trong `node_modules`** → 2 file test không chạy được; không cài package theo scope.
- **Working tree có sẵn thay đổi của người/dev khác**: mình **không sửa, không stash, không dọn**; báo cáo này là file duy nhất được tạo mới.

---

## 5. Kiểm tra bảo toàn sau audit
| Kiểm tra | Trước | Sau |
|---|---|---|
| Branch | `main` | `main` |
| HEAD | `69dedd1f71378dffa0ad5ecb2b964141d7631f40` | `69dedd1f71378dffa0ad5ecb2b964141d7631f40` |
| `git status --short` | 5 staged + 14 untracked mục | **y hệt** + 1 file báo cáo mới này |
| Source/test/config/package | Không ai sửa trong phiên này | Không ai sửa trong phiên này |
| Commit/push/merge/PR/checkout/branch/stash/reset/clean/restore/rebase/cherry-pick/revert/xoá branch | 0 | 0 |
| File báo cáo cũ bị ghi đè | 0 | 0 |
| Secret bị đọc/in | 0 | 0 |

**KẾT THÚC AUDIT. Không code Phase 3 nào được triển khai; chờ người dùng phê duyệt Q1–Q11.**
