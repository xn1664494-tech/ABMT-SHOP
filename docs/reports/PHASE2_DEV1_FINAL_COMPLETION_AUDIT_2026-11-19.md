# PHASE 2 DEV 1 — FINAL WBS COMPLETION AUDIT

- **Ngày audit:** 2026-11-19
- **Repository:** `D:\ABMT_Shop\ABMT-SHOP`
- **Vai trò:** Senior Backend Auditor / Technical Lead (kiểm toán độc lập)
- **Chế độ:** **AUDIT ONLY** — không sửa code, không commit/push/merge, không đổi branch, không đụng credential hay file untracked
- **Nguồn WBS:** `docs/ABMT_Phan_chia_cong_viec.xlsx`, sheet `02_WBS` (đọc trực tiếp OOXML, không dùng báo cáo cũ) + sheet `09_Kiểm thử & DoD`
- **Branch trong lúc audit:** `main` @ `992b6a0d76e50518b9ce882648051c1bb2a2e66a` (khớp `origin/main`)
- **Branch tích hợp:** `origin/feature/post-phase2-hardening` @ `4319b952fa13d54b9f1f0306d499fb39aa36b1f3`
- **File báo cáo mới (duy nhất):** `docs/reports/PHASE2_DEV1_FINAL_COMPLETION_AUDIT_2026-11-19.md`
- **Ghi chú bảo mật:** báo cáo này không chứa giá trị secret, token, password hay MongoDB URI thật; chỉ nêu tên file/loại vấn đề.

---

## A. Executive Summary

| Câu hỏi | Kết luận |
|---|---|
| Phase 2 Dev 1 đã hoàn thành toàn bộ công việc theo WBS chưa? | **Đã hoàn thành về mặt kỹ thuật theo 6 task WBS.** Cả 6 task đều có code trên `main`, DoD đạt, và có test chạy thật trong lượt audit này. |
| Tỷ lệ PASS thực tế | **6/6 (100%)** theo đúng 6 task Phase 2 / Dev 1 / Leader & Lead Backend Core. |
| Task còn thiếu | **Không có task WBS nào ở mức PARTIAL / ON BRANCH / FAIL / BLOCKED / NOT VERIFIED / NOT STARTED.** Các hạng mục còn thiếu nằm ngoài mẫu số 6 task (xem mục H). |
| Blocker lớn nhất | Trạng thái PR trên GitHub **NOT VERIFIED** (`gh` không cài, không được dùng credential/API ẩn). Bằng chứng tích hợp thay thế là merge commit có trong Git history và `git merge-base --is-ancestor` — mức này đã xác minh được. Ngoài ra R7 (review chéo con người) và R9 (staging/reverse proxy, V3) **NOT VERIFIED**. |
| Có đủ điều kiện nghiệm thu không? | **Đủ điều kiện nghiệm thu kỹ thuật WBS. Chưa đủ điều kiện "đóng gói nghiệm thu chính thức"** vì 3 cổng ngoài WBS chưa có bằng chứng: PR state trên GitHub, R7, R9/V3. Không có quyết định Lead bằng văn bản chấp thuận ngoại lệ, nên **không** dùng `COMPLETE WITH ACCEPTED EXCEPTIONS`. |

Kết quả test chạy thật: `npm test` 186/186, `npm run test:integration` 45/45 (MongoDB thật, đích `abmt_shop_test`), `npm run test:jest` 3 suites/8 tests, cộng 4 lệnh test chuyên biệt 10/10, 14/14, 3/3, 8/8 — tất cả exit 0.

---

## B. WBS Scope

Trích trực tiếp sheet `02_WBS` (cột C=Task ID, D=Phase, H=Dev, I=Vai trò, K=Công việc chi tiết, M=DoD). Cả 6 dòng đều thỏa mãn đồng thời `Phase 2 - CRUD, Auth, Catalog` + `Dev 1` + `Leader & Lead Backend Core`:

| STT | Dòng WBS | Task ID | Công việc (cột K) | DoD (cột M) |
|---|---|---|---|---|
| 1 | 26 | `T3-1-1` | Đăng ký: Zod, email trùng → 409, bcrypt, role mặc định Customer, không nhận role từ client | Đăng ký đúng luồng |
| 2 | 27 | `T3-1-2` | Đăng nhập: thông báo chung "Email hoặc mật khẩu không đúng"; JWT ngắn hạn trong cookie HttpOnly + Secure + SameSite | Cookie không đọc được bằng JS |
| 3 | 28 | `T3-1-3` | Đăng xuất và cơ chế refresh token; thời hạn token cấu hình qua env | Refresh token chạy |
| 4 | 38 | `T4-1-1` | Middleware `authenticate`, `authorize(...roles)`, helper kiểm tra quyền sở hữu (chống IDOR) | Customer vào route Admin → 403 |
| 5 | 39 | `T4-1-2` | Giới hạn tần suất đăng nhập/quên mật khẩu; bật CSRF cho mọi form POST | POST thiếu CSRF bị từ chối |
| 6 | 40 | `T4-1-3` | Xem, cập nhật hồ sơ, đổi mật khẩu (không trả trường mật khẩu) | Không lộ mật khẩu |

**Loại khỏi mẫu số (theo đúng yêu cầu):**

| Đối tượng | Lý do loại |
|---|---|
| `T2-1-1`, `T2-1-2`, `T2-1-3` | Phase 1 – Nền tảng (dòng 14–16), dù Dev = Dev 1 |
| `T2-2-1` Category Schema (dòng 17) | Dev 2 – Backend Business & Database |
| PR4 Category Dependency Review, PR5 Error Hardening, PR6 Trust Proxy Hardening, PR7 README/Completion Report | Công việc bổ sung/hardening, không phải 6 task WBS trên |
| V1–V4, Category verification, P0 fixes, CI workflow, forgot-password | Hardening/khắc phục bổ sung; ghi ở mục G, không cộng vào tỷ lệ 6 task |

---

## C. Task-by-Task Audit

### C.1 — `T3-1-1` Đăng ký

- **Yêu cầu WBS:** Zod validate; email trùng → HTTP 409; bcrypt hash; role mặc định Customer; không nhận role từ client; đúng luồng.
- **File/endpoint thực tế:** `POST /api/auth/register` → `src/routes/auth.route.js:26` (`authLimiter`, `validate(registerSchema)`, `register`) → `src/controllers/authController.js:17-26` → `src/services/authService.js:26-45` → `src/model/User.js`.
- **Commit / branch:** tip feature `origin/feature/T3-1-1-register` @ `4c3bc69` (`feat(auth): implement user registration with zod validation and bcrypt`); merge kỹ thuật qua PR #21 `aca4478` vào `main`.
- **Tích hợp:** Có — `4c3bc69` là ancestor của `main` và của `origin/feature/post-phase2-hardening` (đã kiểm tra `git merge-base --is-ancestor`).
- **Test đã chạy:** `test/auth.register.test.js` (9 case, nằm trong `npm test`): 201 không lộ password, bcrypt hash, 409 email trùng, 400 email sai, 400 password yếu, 400 thiếu field, **không tự đăng ký admin**, role customer luôn lưu customer, lowercase email. Kết quả lượt audit: xanh trong 186/186.
- **DoD:** "Đăng ký đúng luồng" — đạt. `registerUser` luôn gán `role: 'customer'`, bỏ qua role client (`authService.js:36-42`); `registerSchema` dùng `z.literal('customer').optional()` (`authValidator.js:24-26`).
- **Trạng thái cuối:** **PASS**
- **Bằng chứng cụ thể:** `authService.js:29-34` (`findOne` → 409 → `bcrypt.hash`), `User.js:49-62` (`password select:false`, role enum/default customer), `authController.js:21-25` (201, `toPublicUser`).

### C.2 — `T3-1-2` Đăng nhập

- **Yêu cầu WBS:** Thông báo chung; JWT ngắn hạn trong cookie; HttpOnly/Secure/SameSite đúng; không trả token trong body.
- **File/endpoint thực tế:** `POST /api/auth/login` → `src/routes/auth.route.js:27` → `authController.js:33-44` → `authService.js:53-79` → `tokenService.js`.
- **Commit / branch:** `origin/feature/T3-1-2-jwt-cookie-login` @ `da38def`; trên `main` qua PR #21 `aca4478`.
- **Tích hợp:** Có — ancestor của `main` và integration branch.
- **Test đã chạy:** `test/auth.login.test.js` (9 case): 200 + cookie HttpOnly + không lộ token trong body, Secure=true ở production, sai email/sai password cùng thông báo 401, 400 thiếu dữ liệu, 403 tài khoản khoá, token hết hạn/bị sửa bị từ chối, thiếu `JWT_SECRET` fail-fast. Xanh trong 186/186.
- **DoD:** "Cookie không đọc được bằng JS" — đạt. `accessCookieOptions()` đặt `httpOnly:true`, `secure: NODE_ENV==='production'`, `sameSite:'strict'`, `path:'/'` (`tokenService.js:63-68`); refresh cookie giới hạn `path:'/api/auth'` (`tokenService.js:73-78`). `toPublicUser` loại password. Thông báo lỗi dùng chung `'Email hoac mat khau khong chinh xac'` cho cả 2 nhánh (`authService.js:61-68`).
- **Trạng thái cuối:** **PASS**
- **Bằng chứng cụ thể:** `authService.js:65` (`bcrypt.compare`), `tokenService.js:35-58` (JWT ký/verify có issuer+audience), `authController.js:37` (chỉ `setAuthCookies`, không đưa token vào JSON).

### C.3 — `T3-1-3` Đăng xuất và Refresh Token

- **Yêu cầu WBS:** Logout; refresh token; TTL cấu hình qua env; refresh chạy (rotation/thu hồi).
- **File/endpoint thực tế:** `POST /api/auth/refresh`, `POST /api/auth/logout` → `src/routes/auth.route.js:30-31` (`authLimiter`, `csrfProtection`) → `authController.js:50-77` → `authService.js:86-148` → `tokenService.js:17-18, 46-55`.
- **Commit / branch:** `origin/feature/T3-1-3-logout-refresh` @ `3c94f8f`; trên `main` qua PR #21 `aca4478`.
- **Tích hợp:** Có — ancestor của `main` và integration branch.
- **Test đã chạy:** `test/auth.refresh-logout.test.js` (9 case): refresh + xoay vòng token, thiếu cookie 401, token sai/hết hạn 401, access token không dùng làm refresh, tài khoản khoá 401, logout xoá cookie + thu hồi token, logout idempotent, không refresh sau logout. Xanh trong 186/186.
- **DoD:** "Refresh token chạy" — đạt. `refreshSession` dùng `findOneAndUpdate` với điều kiện `tokenVersion: payload.ver` + `$inc tokenVersion` nguyên tử → token cũ không dùng lại (chống replay) (`authService.js:102-115`). TTL đọc `JWT_ACCESS_EXPIRES_IN` / `JWT_REFRESH_EXPIRES_IN` (`tokenService.js:17-18`), mặc định `15m`/`7d`, cookie `maxAge` cùng TTL (`tokenService.js:84-85`).
- **Trạng thái cuối:** **PASS**
- **Bằng chứng cụ thể:** `authService.js:128-148` (`logoutSession` tăng `tokenVersion`), `authenticate.js:53-55` (lệch `tokenVersion` → 401), `User.js:93-97` (field `tokenVersion`).

### C.4 — `T4-1-1` RBAC và IDOR

- **Yêu cầu WBS:** `authenticate`, `authorize(...roles)`, helper quyền sở hữu; Customer vào Admin route → 403.
- **File/endpoint thực tế:** `src/middleware/authenticate.js` (`authenticate`, `authorize`, `requireSelfOrAdmin`); mount thật tại `src/routes/admin.route.js:17` (`GET /api/admin/access-check`: `authenticate, authorize('admin')`), `src/routes/profile.route.js:15-30`, `src/routes/category.route.js:15-18`, `src/routes/index.js:10-13`.
- **Commit / branch:** `origin/feature/T4-1-1-rbac-idor` @ `e02b10f`; route integration `origin/feature/T4-1-1-rbac-route-integration` @ `75c30db7f727aa9741593f90a5ba214562b37cf2` (PR1) → merge `952b2f31cb1669e653eaf5ec9acd343377acfb04` (PR #15). Cả hai trên `main`.
- **Tích hợp:** Có — cả `75c30db` và `952b2f3` đều là ancestor của integration branch và `main` (đã verify bằng `git merge-base --is-ancestor`).
- **Test đã chạy:** `test/auth.rbac.test.js` (11 case) + `test/auth.admin-route.test.js` (14 case, chạy riêng trong lượt audit: 14/14, exit 0). Bao gồm: không token 401, token sai/hết hạn 401, customer → admin route 403, admin 200, role tự khai trong JWT không vượt quyen (DB quyết định), refresh token không dùng làm access, `tokenVersion` lệch 401, khoá/xoá mềm 401, IDOR đổi `userId` trên URL 403, admin xem profile người khác 200.
- **DoD:** "Customer vào route Admin → 403" — đạt, và được chứng minh trên route thật (`admin.route.js:17`) chứ không chỉ mini-app test. `authenticate.js:47` luôn đọc user từ DB; `authorize` so sánh `req.user.role` (`authenticate.js:73-75`); `requireSelfOrAdmin` chặn IDOR (`authenticate.js:95-99`).
- **Trạng thái cuối:** **PASS**
- **Bằng chứng cụ thể:** `profile.route.js:30` mount `requireSelfOrAdmin('userId')` trước `getProfile`; `test/auth.admin-route.test.js` 14/14.

### C.5 — `T4-1-2` Rate Limit và CSRF

- **Yêu cầu WBS:** Giới hạn tần suất đăng nhập **và quên mật khẩu**; CSRF cho mọi form POST; POST thiếu CSRF bị từ chối.
- **File/endpoint thực tế:**
  - Rate limit: `src/middleware/rateLimiters.js` (`authLimiter`, window/limit từ `AUTH_RATE_LIMIT_WINDOW_MS` / `AUTH_RATE_LIMIT_MAX`, handler 429). Mount tại `auth.route.js:26-31`: **register, login, forgot-password, reset-password, refresh, logout** — trong đó `forgot-password` nằm đúng route `auth.route.js:28`.
  - CSRF: `src/middleware/csrf.js` — double-submit cookie `csrfToken` (`httpOnly:false` để JS đọc, `sameSite:'strict'`, `secure` ở production) + header `x-csrf-token`, so sánh `crypto.timingSafeEqual`, kiểm tra Origin/Referer theo `APP_ORIGIN`. Sinh token tại `GET /api/auth/csrf` (`auth.route.js:24`). Mount trên `refresh`, `logout` (`auth.route.js:30-31`), `PATCH /api/profile/me`, `PATCH /api/profile/me/password` (`profile.route.js:19,26`), và mọi POST/PUT/PATCH/DELETE category (`category.route.js:15-18`).
- **Commit / branch:** `origin/feature/T4-1-2-rate-limit-csrf` @ `cf91b13`; P0-2 bổ sung category CSRF PR #37 `2131f56`; trên `main` qua PR #21 `aca4478`.
- **Tích hợp:** Có — ancestor của `main` và integration branch.
- **Test đã chạy:** `test/auth.rate-limit.test.js` (3 case: login vượt ngưỡng 429, register bị áp dụng, endpoint không nhạy cảm không bị ảnh hưởng); `test/auth.csrf.test.js` (7 case: cấp token/cookie đọc được, refresh thiếu CSRF 403, token sai 403, token đúng 200, Origin sai 403 dù token đúng, Origin đúng 200, login không bắt CSRF); `test/trust-proxy.test.js` 3/3 (rate limit trên app thật vẫn hoạt động); integration `IT-RATE-LIMIT: vuot nguong login tra 429` trong 45/45. Tất cả xanh.
- **Forgot-password rate limit — xác minh riêng:** Flow tồn tại (`POST /api/auth/forgot-password`, `auth.route.js:28`) và `authLimiter` được mount trực tiếp trên route này; bản thân limiter đã được chứng minh trả 429 qua test login/register và integration. **Khoảng trống:** chưa có case test riêng gọi `/forgot-password` lớp ngưỡng để assert 429 (các integration forgot-password đặt `AUTH_RATE_LIMIT_MAX=10000` để tránh nhiễu). Đây là P1 về độ phủ test, không phải thiếu triển khai.
- **Store CSRF:** Không dùng `MemoryStore`/`csurf`; double-submit stateless (token trong cookie + header, so sánh constant-time) nên không phát sinh rủi ro đa instance do bộ nhớ chia sẻ. Origin/Referer được kiểm tra bổ sung.
- **DoD:** "POST thiếu CSRF bị từ chối" — đạt (403, có test). Giới hạn tần suất đăng nhập và quên mật khẩu — đạt ở mức triển khai + mount route.
- **Trạng thái cuối:** **PASS**
- **Bằng chứng cụ thể:** `auth.route.js:26-31`, `rateLimiters.js:10-19`, `csrf.js:59-88`, `test/auth.csrf.test.js` 7/7.

### C.6 — `T4-1-3` API Profile

- **Yêu cầu WBS:** Xem hồ sơ; cập nhật hồ sơ; đổi mật khẩu; không trả trường mật khẩu.
- **File/endpoint thực tế:**
  - Xem: `GET /api/auth/me` (`auth.route.js:32`), `GET /api/profile/me` (`profile.route.js:15`), `GET /api/profile/:userId` (`profile.route.js:30`, có `requireSelfOrAdmin`).
  - Cập nhật: `PATCH /api/profile/me` (`profile.route.js:16-22`: `authenticate → csrfProtection → validate(updateProfileSchema) → updateMyProfile`).
  - Đổi mật khẩu: `PATCH /api/profile/me/password` (`profile.route.js:23-29`), commit `e8e5af354e228747b92da20a72d8b9c6d1482723`, merge `b4be920e6112ff41b241d2a3feca919dd30476a4` — merge message `Merge pull request #20 from .../feature/T4-1-3-change-password`.
  - Service: `src/services/profileService.js` (`getProfileById`, `updateProfile`, `changePassword`).
- **Commit / branch:** `origin/feature/T4-1-3-profile-api` @ `8ea7f97` (xem/sửa profile); `origin/feature/T4-1-3-change-password` @ `e8e5af3` (đổi mật khẩu, PR #20 merge `b4be920`).
- **Tích hợp:** Có — `e8e5af3` và `b4be920` đều là ancestor của integration branch và `main` (đã verify).
- **Test đã chạy:** `test/auth.profile.test.js` (12 case: xem/cập nhật profile, 400 input xấu/body rỗng, **không tự đổi role/status/passwordHash**, 409 email trùng, 401, 403 thiếu CSRF, không sửa profile người khác qua URL); `test/auth.change-password.test.js` chạy riêng 10/10 exit 0; integration `test/integration/change-password.integration.test.js` 12 case V2-1…V2-12 trong 45/45.
- **DoD:** "Không lộ mật khẩu" — đạt. `toPublicUser` (`authService.js:11-19`) trả field công khai; `User.js:112-124` xoá `password`, `passwordHash`, `resetPasswordTokenHash`, `resetPasswordExpires`, `isDeleted` khỏi JSON; `password` và reset fields đều `select:false` (`User.js:53,99-108`). `updateProfileSchema` `.strict()` chỉ cho `name`/`email` (`authValidator.js:60-79`). Đổi mật khẩu bắt buộc current password, hash mới, `$inc tokenVersion`, xoá cookie (`profileService.js:60-93`, `profileController.js:63-71`).
- **Trạng thái cuối:** **PASS**
- **Bằng chứng cụ thể:** `profile.route.js:15-30`, `profileService.js:71-83`, integration V2-8/V2-10/V2-11 xanh với MongoDB thật.

### C.7 — Bảng tổng hợp trạng thái 6 task

| Task | Trạng thái | Code trên `main` | Test trong lượt audit | DoD |
|---|---|---|---|---|
| `T3-1-1` | **PASS** | Có | 9/9 (trong 186) | Đạt |
| `T3-1-2` | **PASS** | Có | 9/9 (trong 186) | Đạt |
| `T3-1-3` | **PASS** | Có | 9/9 (trong 186) | Đạt |
| `T4-1-1` | **PASS** | Có | 11 + 14/14 | Đạt |
| `T4-1-2` | **PASS** | Có | 3 + 7 + 3 + 1 | Đạt (thiếu test riêng forgot 429 → P1) |
| `T4-1-3` | **PASS** | Có | 12 + 10/10 + 12 | Đạt |

**Tỷ lệ bắt buộc (Phần 8):**

1. **Tỷ lệ hoàn thành theo WBS:** PASS 6/6 = 100%; PARTIAL 0/6; ON BRANCH 0/6; FAIL 0/6; BLOCKED 0/6; NOT VERIFIED 0/6; NOT STARTED 0/6.
2. **Tỷ lệ tích hợp:** 6/6 commit WBS nằm trong `main` và `origin/feature/post-phase2-hardening` (100%, verify bằng `git merge-base --is-ancestor`). Trạng thái PR trên GitHub: **NOT VERIFIED** (không có `gh`, không dùng credential/API ẩn) — nhưng merge commit là bằng chứng Git trực tiếp.
3. **Tỷ lệ kiểm thử:** 6/6 task có test chạy thật trong lượt audit (100%); 186 unit + 45 integration + 8 jest + 35 test chuyên biệt, tổng cộng 274 test case xanh, 0 fail.
4. **Tỷ lệ hardening bổ sung:** 8/9 hạng mục có bằng chứng trên `main` (~89%); V3 `BLOCKED/NOT VERIFIED`. Chi tiết mục G — **không cộng vào 6 task WBS**.

---

## D. Git & PR Integration

### D.1 Trạng thái repository

| Mục | Giá trị |
|---|---|
| Branch trước & sau audit | `main` → `main` (không checkout) |
| `HEAD` | `992b6a0d76e50518b9ce882648051c1bb2a2e66a` |
| `origin/main` | `992b6a0d76e50518b9ce882648051c1bb2a2e66a` (khớp) |
| `origin/feature/post-phase2-hardening` | `4319b952fa13d54b9f1f0306d499fb39aa36b1f3` |
| Fetch | `git fetch origin --no-tags` thực hiện thành công; working tree không đổi sau fetch |
| Working tree trước audit | 5 file untracked: `docs/reports/FINAL_SECURITY_CLEANUP_REPORT.md`, `docs/reports/PHASE2_DEV1_BAO_CAO_2026-11-15.md`, `test/scripts/` (3 file) |
| Branch integration thay thế | Không cần — `feature/post-phase2-hardening` vẫn tồn tại và là integration branch đúng |

### D.2 Mốc tích hợp đã verify bằng Git history

| Mốc | SHA | Nằm trong integration branch | Nằm trong `main` |
|---|---|---|---|
| PR1 commit | `75c30db7f727aa9741593f90a5ba214562b37cf2` | Có | Có |
| PR1 merge (#15) | `952b2f31cb1669e653eaf5ec9acd343377acfb04` | Có | Có |
| PR2 change-password commit | `e8e5af354e228747b92da20a72d8b9c6d1482723` | Có | Có |
| PR2 merge (#20) | `b4be920e6112ff41b241d2a3feca919dd30476a4` | Có | Có |

Tất cả được kiểm tra bằng `git merge-base --is-ancestor <sha> origin/feature/post-phase2-hardening` (và với `origin/main`), không dựa vào tên branch/commit.

### D.3 PR liên quan

`gh` **NOT installed** theo policy không cài đặt/không lấy credential/không gọi API ẩn → trạng thái mở/đóng trên GitHub = **NOT VERIFIED** cho mọi PR. Bằng chứng thay thế là merge commit trong history:

| PR | Merge commit | Bằng chứng Git | GitHub state |
|---|---|---|---|
| #19 PR1 investigation | `54ae102` | Trong history | NOT VERIFIED |
| #20 T4-1-3 Change Password | `b4be920` | Trong history + ancestor verify | NOT VERIFIED |
| #21 hardening → main | `aca4478` | Trong history, user đã duyệt resolve conflict + merge | NOT VERIFIED |
| #22 Category Dependency Review | `cfc2b60` | Trong history | NOT VERIFIED |
| #23 Error Page Hardening | `3b790ca` | Trong history | NOT VERIFIED |
| #24 Trust Proxy Hardening | `101c990` | Trong history | NOT VERIFIED |
| #25 README / Completion Report | `7d888d9` | Trong history | NOT VERIFIED |
| #27 V1 Jest fix | `491f9a4` | Trong history | NOT VERIFIED |
| #28 V4 test env fix | `7985e9e` | Trong history | NOT VERIFIED |
| #29 V2 password integration | `f6fbc23` | Trong history | NOT VERIFIED |
| #30 final reports | `79c6d1d` | Trong history | NOT VERIFIED |
| #35 P0-1 category API test | `9a0d7ea` | Trong history | NOT VERIFIED |
| #37 P0-2 category CSRF | `2131f56` | Trong history | NOT VERIFIED |
| #38 P0 docs | `c4487ca` | Trong history | NOT VERIFIED |
| #39 API test gates CI | `09832b1` | Trong history | NOT VERIFIED |
| #41 forgot/reset password | `84671e7` | Trong history | NOT VERIFIED |
| #43 fix seed product schema | `992b6a0` | HEAD hiện tại | NOT VERIFIED |

Không PR nào được tạo/đóng/thay đổi trong lượt audit. Không có PR nào ở trạng thái "code chỉ trên branch riêng chưa tích hợp" trong phạm vi 6 task Dev 1.

### D.4 Commit chưa tích hợp / sai lệch branch

- `git diff origin/feature/post-phase2-hardening HEAD -- src test tests package.json package-lock.json jest.config.js` chỉ ra **5 file**, đều thuộc UI/Dev 3, ngoài scope Dev 1: `src/controllers/HomeController.js`, `src/public/css/app.css`, `src/public/js/api.js`, `src/public/js/ui.js`, `src/views/pages/home.ejs`. **Không có file code/test WBS Dev 1 nào sai lệch giữa 2 branch.**
- Các file then chốt (`src/services/resetPasswordService.js`, `test/integration/forgot-password.integration.test.js`, `.github/workflows/api-test-gates.yml`) tồn tại trên cả integration branch và `main`.
- Conflict `src/server.js` (delegate sang `src/app.js`) đã được user duyệt và merge trong PR #21; hiện `src/app.js:8,58` export app dùng chung, không có conflict flag nào trong working tree.

### D.5 Branch theo tên prompt không tồn tại (đã đối chiếu remote refs)

| Tên tham chiếu trong prompt | Thực tế |
|---|---|
| `origin/chore/V1-jest-diagnosis` | Không tồn tại — thay bằng `origin/fix/V1-jest-vm-modules` (`ce40b05`), đã merge |
| `origin/test/V2-change-password-mongo-integration` | Không tồn tại — thay bằng `origin/test/V2-change-password-integration` (`bff3a5a`), đã merge |
| `origin/test/V3-trust-proxy-staging-verification` | **Không tồn tại**, không có branch thay thế → V3 BLOCKED |
| `origin/fix/V4-test-env-variable-consistency` | Không tồn tại — thay bằng `origin/fix/V4-test-env-consistency` (`97d7293`), đã merge |
| `origin/test/T2-2-1-category-dependency-verification` | Không tồn tại — artifact verification nằm trên `main` (`docs/reports/PHASE2_DEV1_CATEGORY_VERIFICATION.md`) |

Các branch leftovers/noise khác được user chọn "Giữ nguyên, không làm gì" sau bước kiểm tra commit chưa push; local `main` không còn behind 66 commit, không có work code bị sót.

---

## E. Test Results

Tất cả lệnh dưới đây đều **chạy thật trong lượt audit này**, không đọc từ báo cáo cũ. Biến môi trường test chỉ set trong shell tạm; **không đọc/in `.env` hay secret**; `MONGODB_URI` để trống, `TEST_MONGODB_URI` legacy bị remove, `MONGODB_URI_TEST` trỏ `abmt_shop_test`. Trước integration test đã check tên DB chứa `test` → PASS.

| Lệnh | Môi trường | DB test | Pass/Fail/Skip | Exit | Thời gian | Chạy thật? |
|---|---|---|---|---|---|---|
| `npm test` | shell mặc định | Không dùng DB ngoài test nội bộ | 186 / 0 / 0 | 0 | `duration_ms 13094.6666` (~14.1s wall) | Có |
| `node --test test/auth.change-password.test.js` | test | mock/in-memory | 10 / 0 / 0 | 0 | `duration_ms 4988.3594` (~5.2s wall) | Có |
| `node --test test/auth.admin-route.test.js` | test | mock/in-memory | 14 / 0 / 0 | 0 | `duration_ms 1629.9819` | Có |
| `node --test test/trust-proxy.test.js` | test | mock/in-memory | 3 / 0 / 0 | 0 | `duration_ms 1711.468` | Có |
| `node --test test/error-handler.test.js` | test | mock/in-memory | 8 / 0 / 0 | 0 | `duration_ms 1708.6263` | Có |
| `npm run test:integration` | `NODE_ENV=test`, `MONGODB_URI_TEST` → `abmt_shop_test` | **`abmt_shop_test`** (đã guard tên DB) | 45 / 0 / 0 | 0 | `duration_ms 8955.6123` (~9.9s wall) | Có |
| `npm run test:jest` | `NODE_ENV=test`, `MONGODB_URI_TEST` → `abmt_shop_test`, `MONGODB_URI=''` | `abmt_shop_test` (Jest tự gán URI test) | 3 suites/8 tests, 0 fail | 0 | `Time: 4.905 s` (~6.6s wall) | Có |

Ghi chú về V1/V2:

- **V1 Jest:** script hiện tại đã có `cross-env NODE_ENV=test NODE_OPTIONS=--experimental-vm-modules ...` ngay trong `package.json:13` → chạy `npm run test:jest` **không cần set tay**, exit 0. Không sửa `package.json`. Quyết định V1 đã ghi nhận trong code/merge PR #27.
- **V2 Change Password MongoDB Integration:** có `test/integration/change-password.integration.test.js` với 12 case V2-1…V2-12 chạy trên MongoDB thật, xanh trong 45/45. Không phải test chỉ đọc báo cáo.

Log thô được lưu tại `%TEMP%\audit_*.txt` (ngoài repo, không phải file tracked/untracked trong working tree dự án).

---

## F. Security Audit

| Kiểm tra | Kết quả | Bằng chứng / ghi chú |
|---|---|---|
| Không trả password/hash | Đạt | `toPublicUser` (`authService.js:11-19`), `User.js:112-124` xoá `password`, `passwordHash`, reset fields; 0 response test nào lộ |
| Không lộ JWT/refresh token | Đạt | Login chỉ `setAuthCookies`, body không chứa token (`authController.js:37-43`); test `T3-1-2` xác nhận |
| Reset token production | Đạt | `forgotPassword` chỉ đính kèm `resetToken` khi `NODE_ENV !== 'production'` (`authController.js:92-97`); FP-4 xanh |
| Reset token lưu dạng hash | Đạt | `resetPasswordService.js:15,42` SHA-256; FP-5 xác nhận không lưu token thô |
| Cookie flags | Đạt | `httpOnly:true`, `secure` theo production, `sameSite:'strict'` (`tokenService.js:63-78`); CSRF cookie `httpOnly:false` có chủ đích để JS đọc |
| CSRF áp dụng thực tế | Đạt | Double-submit + timing-safe + Origin check (`csrf.js`); mount trên refresh/logout/profile/category; test thiếu/sai/đúng 403/200 |
| Rate limit mount đúng route | Đạt (code) | `auth.route.js:26-31`; login có test 429; forgot-password mount nhưng **chưa có test 429 riêng** → P1 |
| Không nhận role từ client | Đạt | `registerSchema` literal customer + `registerUser` hardcode customer; `updateProfileSchema` strict; test chuyên biệt xanh |
| IDOR | Đạt | `requireSelfOrAdmin` mount trên `GET /api/profile/:userId`; 14/14 admin-route test gồm đổi ID |
| Không lộ stack trace/error.message nội bộ ở 500 production | Đạt | `errorHandler.js:63-67,71-78,96-99`: production trả `GENERIC_SERVER_ERROR`, không đính `details` cho 5xx; 8/8 error-handler test xanh |
| TokenVersion / thu hồi session | Đạt | `authenticate.js:53-55`, `refreshSession`, `logoutSession`, `changePassword`, resetPassword đều tăng `tokenVersion` |
| Trust proxy | Đạt (cấu hình) / NOT VERIFIED (staging) | `app.js:18-33` chỉ bật khi `TRUST_PROXY` được set tường minh; 3/3 trust-proxy test xanh; **R9/V3 chưa verify trên staging thật** |
| Secret trong source/history | Không phát hiện credential thật | Scan tracked files: chỉ placeholder trong `.env.example`/`.env.test.example`, JWT test constant, đoạn đã redacted trong báo cáo cũ. `.env`/`.env.test` **không được track**. Không in giá trị nào ra báo cáo. |

---

## G. Supplementary Hardening (không cộng vào WBS 6 task)

| Hạng mục | Branch thực tế / artifact | Bằng chứng | Trạng thái |
|---|---|---|---|
| PR4 Category Dependency Review | `origin/feature/T2-2-1-category-dependency-review` @ `26b0ac9` | Merge `cfc2b60` (PR #22); doc `docs/reports/T2-2-1_CATEGORY_DEPENDENCY_REVIEW.md`; `test/category.api.test.js` 21 test | **MERGED / VERIFIED** |
| PR5 Error Page Hardening | `origin/feature/T5-error-page-hardening` @ `6e9063a` | Merge `3b790ca` (PR #23); `errorHandler.js`; 8/8 test | **MERGED / VERIFIED** |
| PR6 Trust Proxy Hardening | `origin/feature/T4-1-2-trust-proxy-hardening` @ `5527481` | Merge `101c990` (PR #24); `app.js:18-33`; 3/3 test | **MERGED / VERIFIED** |
| PR7 README / Completion Report | `origin/docs/phase2-dev1-readme` @ `1a5fb6f` | Merge `7d888d9` (PR #25) | **MERGED / VERIFIED** |
| V1 Jest Diagnosis | `origin/fix/V1-jest-vm-modules` @ `ce40b05` (tên prompt không tồn tại) | Merge `491f9a4` (PR #27); `npm run test:jest` exit 0 | **MERGED / VERIFIED** |
| V2 Change Password Mongo Integration | `origin/test/V2-change-password-integration` @ `bff3a5a` (tên prompt không tồn tại) | Merge `f6fbc23` (PR #29); 12 case integration xanh | **MERGED / VERIFIED** |
| V3 Trust Proxy Staging | `origin/test/V3-trust-proxy-staging-verification` — **không tồn tại** | Không có staging/reverse proxy; không có artifact verify | **BLOCKED / NOT VERIFIED** |
| V4 Test Env Consistency | `origin/fix/V4-test-env-consistency` @ `97d7293` (tên prompt không tồn tại) | Merge `7985e9e` (PR #28); `tests/setup.js:10-17` chuẩn `MONGODB_URI_TEST`, fail-fast, legacy `TEST_MONGODB_URI` chỉ hỗ trợ 1 sprint | **MERGED / VERIFIED**, còn nợ kế (xem H) |
| Category Verification | `origin/test/T2-2-1-category-dependency-verification` — **không tồn tại** | `docs/reports/PHASE2_DEV1_CATEGORY_VERIFICATION.md` có trên `main` + 21 test category | **VERIFIED theo artifact trên main**; branch **NOT VERIFIED** |
| P0-1 / P0-2 / CI / forgot-password (bổ sung sau WBS) | `fix/P0-1-category-api-test`, `fix/P0-2-category-csrf`, `ci/github-actions-test-gates`, `feat/forgot-password` | Merge `9a0d7ea`, `2131f56`, `09832b1`, `84671e7`; category CSRF + CI gates + 13 FP integration test xanh | **MERGED / VERIFIED** |

**CI notes:** `.github/workflows/api-test-gates.yml` chỉ trigger `pull_request`/`push` trên `feature/post-phase2-hardening` (+ `workflow_dispatch`), chưa trigger trên `main` — đề xuất bổ sung, chưa được duyệt/thực hiện. Trạng thái check-run trên GitHub **NOT VERIFIED** (không có `gh`).

---

## H. Outstanding Work

### P0 — Chặn nghiệm thu chính thức (ngoài 6 task WBS, nhưng là cổng thủ tục)

1. **PR state trên GitHub** — `gh` không cài; không được lấy credential/API ẩn. Cần Lead tự xác nhận trạng thái mở/đóng của các PR trong mục D.3. Hiện **NOT VERIFIED**; bằng chứng thay thế (merge commit trong Git history) đã đầy đủ.
2. **R7 — Review chéo con người** — không tìm thấy bằng chứng review độc lập bằng văn bản trong repo. **NOT VERIFIED**.
3. **R9 — Staging/V3** — không có branch, không có staging/reverse proxy để verify `TRUST_PROXY`, cookie `Secure`, rate limit sau proxy. **BLOCKED/NOT VERIFIED**.

### P1 — Cần hoàn thành để nâng độ tin cậy DoD

4. **Test riêng cho forgot-password rate limit 429** — route đã mount `authLimiter` nhưng chưa có case assert trực tiếp; thêm trong 1 branch test riêng.
5. **V4 debt:** `test/integration/catalog.integration.test.js` và `test/integration/checkout.integration.test.js` vẫn dùng legacy `TEST_MONGODB_URI` với default localhost. Nằm ngoài 6 task WBS; cần chuyển sang `MONGODB_URI_TEST` fail-fast theo chuẩn đã merge.
6. **CI trigger trên `main`** — workflow hiện chỉ chạy trên `feature/post-phase2-hardening`; đề xuất thêm `main` sau khi Lead duyệt (không tự sửa trong audit này).

### P2 — Hardening bổ sung

7. Gắn artifact CI check-run vào PR vào `main` sau khi có trigger; cân nhắc limiter dùng store tập trung nếu scale nhiều instance (hiện dùng in-memory `express-rate-limit`, CSRF thì stateless nên không affected).
8. Bổ sung tài liệu vận hành `TRUST_PROXY`, `APP_ORIGIN`, `RESET_PASSWORD_TTL_MS` trong `.env.example` (không đụng file `.env` thật).

### P3 — Tài liệu / cải thiện sau Phase 2

9. Dọn dẹp branch noise theo quyết định Lead (user hiện chọn giữ nguyên).
10. Chuẩn hoá đặt tên branch theo đúng tên trong kế hoạch (V1/V2/V3/V4/Category verification) để tránh lệch tên tham chiếu như mục D.5.

---

## I. Final Verdict

### **COMPLETE**

**Lý do:** Cả 6 task WBS Phase 2 / Dev 1 (`T3-1-1`, `T3-1-2`, `T3-1-3`, `T4-1-1`, `T4-1-2`, `T4-1-3`) đều có (1) source code triển khai đúng yêu cầu, (2) code nằm trên `main` và integration branch — verify bằng `git merge-base --is-ancestor`, (3) test chạy thật trong lượt audit với 0 fail, (4) DoD đạt. Không có task nào ở mức PARTIAL, ON BRANCH, FAIL, BLOCKED, NOT VERIFIED hay NOT STARTED. Tỷ lệ PASS = **6/6 (100%)**.

**Vì sao không chọn phương án khác:**

- `COMPLETE WITH ACCEPTED EXCEPTIONS` — **không dùng**: không có quyết định Lead chấp thuận ngoại lệ bằng văn bản trong repository; R7/R9/V3 được ghi nhận là chưa verify chứ không phải được chấp thuận miễn trừ.
- `PARTIALLY COMPLETE` — không đúng: không có task PARTIAL/ON BRANCH trong 6 task.
- `NOT COMPLETE` — không đúng: không có task FAIL/BLOCKED/NOT STARTED trong 6 task.
- `INSUFFICIENT EVIDENCE` — không đúng: bằng chứng về 6 task là đầy đủ (source + ancestry + test thật + DoD). Các mục NOT VERIFIED (PR state GitHub, R7, R9/V3) nằm **ngoài mẫu số WBS** và đã được ghi rõ tại mục D.3/H; chúng chặn nghiệm thu thủ tục, không làm thay đổi kết luận về mức độ hoàn thành công việc WBS.

**Ranh giới của verdict:** "COMPLETE" ở đây nghĩa là **hoàn thành kỹ thuật theo WBS 6 task**. Để nghiệm thu chính thức, Lead cần đóng 3 cổng P0 tại mục H (xác minh PR state, R7, R9/V3). Không có hành vi khắc phục nào được thực hiện sau khi phát hiện các khoảng trống này — đúng chế độ AUDIT ONLY.

---

## J. Handoff (thứ tự công việc tiếp theo, mỗi việc một branch riêng, không làm song song nhánh phụ thuộc)

1. `docs/lead-pr-state-confirmation-2026-11-19` — Lead xác nhận state GitHub của PR #19/#20/#21/#22–#41 bằng công cụ có credential hợp lệ (không phải auditor); đóng P0-1.
2. `review/r7-cross-review-phase2-dev1` — reviewer khác Dev 1 thực hiện review chéo, ghi artifact; đóng P0-2.
3. `test/v3-trust-proxy-staging-verification` — tạo branch mới (tên cũ không tồn tại), dựng staging có reverse proxy, verify `TRUST_PROXY`, cookie `Secure`, rate limit sau proxy; đóng P0-3. **Làm sau bước 2** vì cần artifact review trước khi cấu hình production-like.
4. `test/forgot-password-rate-limit-429` — bổ sung case assert `/api/auth/forgot-password` trả 429 khi vượt ngưỡng; đóng P1-4. Độc lập với 1–3 nhưng không trộn vào branch khác.
5. `fix/v4-legacy-env-integration-tests` — đổi `catalog.integration.test.js`, `checkout.integration.test.js` sang `MONGODB_URI_TEST` fail-fast; đóng P1-5.
6. `ci/add-main-trigger-api-test-gates` — sau khi bước 5 xong, thêm trigger `main` vào workflow và gắn check-run; đóng P1-6. **Làm sau bước 5** để CI xanh trên cả hai DB script.
7. `docs/env-and-proxy-operations` — cập nhật `.env.example`, hướng dẫn vận hành `TRUST_PROXY`/`APP_ORIGIN`/`RESET_PASSWORD_TTL_MS` (P2/P3).

---

## Phụ lục — Git Safety Snapshot

| Kiểm tra | Trước audit | Sau audit |
|---|---|---|
| Branch | `main` | `main` (không đổi) |
| `HEAD` | `992b6a0d76e50518b9ce882648051c1bb2a2e66a` | `992b6a0d76e50518b9ce882648051c1bb2a2e66a` |
| Working tree | 5 untracked | 6 untracked (+1 file báo cáo này) |
| Tracked files bị sửa | 0 | 0 |
| Commit | 0 | 0 |
| Push | 0 | 0 |
| Merge | 0 | 0 |
| Branch/file/worktree bị xoá | 0 | 0 |
| Package cài thêm | 0 | 0 |
| `.env`/credential đọc hoặc in | 0 | 0 |
| PR tạo/đóng/sửa | 0 | 0 |
| File untracked bị ghi đè/di chuyển/xoá | 0 | 0 |

**Kết thúc audit. Không thực hiện công việc khắc phục nào.**
