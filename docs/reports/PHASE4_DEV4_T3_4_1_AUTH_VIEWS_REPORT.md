# T3-4-1 — View đăng nhập / đăng ký — Báo cáo (Dev 4, Phase 4)

| Mục | Giá trị |
|---|---|
| Mã công việc | `T3-4-1` |
| WBS | `02_WBS` — `docs/ABMT_Phan_chia_cong_viec.xlsx` (dòng `T3-4-1`) |
| Nghiệm thu | Trang `/login`, `/register` render đúng; đăng ký/đăng nhập hoạt động qua API; lỗi hiển thị đúng |
| Deliverable | View + test + báo cáo |
| Phụ thuộc | `T3-1-1` (đăng ký), `T3-1-2` (đăng nhập) |
| Branch gốc | `feature/T3-4-1-auth-views` (PR #65) |
| Base kiểm chứng | `main` @ `a80db59` (2026-12-06) |

---

## 1. Phạm vi

Hai trang xác thực cho khách:

1. `GET /login` — form email/mật khẩu, hiển thị lỗi qua query `error`, giữ `next` an toàn, có nút hiện/ẩn mật khẩu, có khối "chuyển nhanh tài khoản" (`data-asw-login`) khi có vault.
2. `GET /register` — form họ tên/email/mật khẩu/nhập lại mật khẩu, gợi ý chính sách mật khẩu, hiện/ẩn mật khẩu.

Form gửi tới API tương ứng; API là nguồn xác thực thật.

## 2. Bằng chứng mã nguồn

| File | Vai trò |
|---|---|
| `src/routes/pages/home.js:11` | `GET /login`: redirect nếu đã đăng nhập, sanitize `next`, render `pages/login`. |
| `src/routes/pages/home.js:33` | `GET /register`: render `pages/register`. |
| `src/views/pages/login.ejs` | Form `#loginForm`, input email/password, `#loginError`, hidden `next`, toggle mật khẩu. |
| `src/views/pages/register.ejs` | Form `#registerForm`, name/email/password/confirmPassword, hint "Ít nhất 8 ký tự, gồm chữ và số". |
| `src/routes/auth.route.js:21-22` | `POST /api/auth/register`, `POST /api/auth/login` (auth rate limit + CSRF + validate). |
| `src/controllers/authController.js:25` | `register`: trả `201`, body `{ success, message, data: { user } }`, không lộ mật khẩu. |
| `src/controllers/authController.js:41` | `login`: đặt cookie HttpOnly qua `setAuthCookies`, lưu vault, gộp giỏ khách, trả `200` không chứa token trong body. |
| `src/validators/authValidator.js` | `registerSchema`: name 2–100, email lowercase + hợp lệ ≤254, password 8–72 có chữ + số, role chỉ `customer`; `loginSchema`: email + password. |
| `src/middleware/csrf.js:59` | `csrfProtection`: bỏ qua `NODE_ENV=test`; production kiểm Origin + double-submit cookie/header. |
| `src/middleware/rateLimiters.js` | `authLimiter` chặn dò mật khẩu / spam đăng ký. |

## 3. Hành vi kiểm chứng được

- Đăng ký thành công trả `201`, không trả `passwordHash`; email chuẩn hóa lowercase; mật khẩu hash bcrypt trước khi lưu.
- Đăng ký trùng email `409`; email sai `400`; mật khẩu yếu `400`; thiếu trường `400`; không thể tự đăng ký `admin`.
- Đăng nhập đúng trả `200`, đặt cookie HttpOnly, body không chứa access/refresh token; sai email/mật khẩu đều `401` cùng thông báo chung; tài khoản bị khóa `403`.
- Token hết hạn/bị sửa bị từ chối; thiếu `JWT_SECRET` không đăng nhập được.
- Rate limit: vượt ngưỡng login/register trả `429`.

## 4. Bằng chứng test (base `a80db59`)

### 4.1. Test kiểm tra view (assert HTML)

| File | Số test | Nội dung |
|---|---:|---|
| `test/auth.view.test.js` | 4 | WS3: render `login.ejs`/`register.ejs`, lỗi từ query + escape HTML, giữ `next` an toàn, form đăng ký. |

### 4.2. Test backend liên quan

| File | Số test | Nội dung |
|---|---|---|
| `test/auth.register.test.js` | 9 | `T3-1-1`: đăng ký, hash, trùng, validate, chống tự nâng quyền, chuẩn hóa email. |
| `test/auth.login.test.js` | 10 | `T3-1-2`: cookie HttpOnly, không lộ token, sai thông tin, khóa tài khoản, token giả/hết hạn. |
| `test/auth.csrf.test.js` | 11 | `T4-1-2`: cấp CSRF, refresh/forgot/reset thiếu token `403`; login không phụ thuộc cookie auth cũ. |
| `test/auth.rate-limit.test.js` | 3 | `T4-1-2`: rate limit login/register. |

Kết quả gộp trong `docs/reports/artifacts/WS0-2026-12-06/npm-test.txt`: toàn bộ test trên **pass**, 0 fail.

Tổng **33 test backend** = 9 + 10 + 11 + 3. Đây là **số test của 4 file API/security**, **không phải test view**: 4 file trên kiểm chứng hành vi API mà view gọi tới, không assert trực tiếp HTML của `login.ejs`/`register.ejs`; 4 test HTML nằm riêng ở `test/auth.view.test.js` (mục 4.1, bổ sung ở WS3).

## 5. Ảnh chụp giao diện

Không kèm ảnh chụp theo quyết định của nhóm; bằng chứng là mã nguồn + test.

- Mã nguồn: `src/views/pages/login.ejs`, `src/views/pages/register.ejs`, `src/routes/pages/home.js`, `src/routes/pages/_helpers.js` (`isSafeNext`).
- Test: `test/auth.register.test.js`, `test/auth.login.test.js`, `test/auth.csrf.test.js`, `test/auth.rate-limit.test.js`, và `test/auth.view.test.js` (4 test HTML bổ sung ở WS3).

## 6. Kết luận

Mã nguồn view và API xác thực đầy đủ, được phủ bởi **33 test backend** thuộc 4 file liên quan và **4 test view** của `test/auth.view.test.js` bổ sung ở WS3, tất cả đều xanh trên HEAD. Deliverable **Đạt**; không kèm ảnh chụp theo quyết định của nhóm, bằng chứng là mã nguồn + test nêu ở mục 5.

## 7. Bổ sung WS3 (2026-12-06)

Đã thêm `test/auth.view.test.js` (4 test) để phủ trực tiếp phần HTML của DoD "hiển thị lỗi đăng nhập/đăng ký":

1. `/login` render `#loginForm`, có `email`/`password`, ẩn `#loginError` khi không có lỗi.
2. `/login?error=...&email=...` hiện lỗi từ query, escape HTML (`<script>` thành `&lt;script&gt;`) và giữ lại email.
3. `/login?next=...` giữ `next` nội bộ hợp lệ, loại `next` protocol-relative (`//evil.example`).
4. `/register` render `#registerForm` đủ `name`, `email`, `password`, `confirmPassword` và khối `#registerError`.

Kết quả chạy thật (MongoDB test riêng, override `MONGODB_URI_TEST`/`TEST_MONGODB_URI`):

- `npm test`: **508 test, 502 pass, 0 fail, 6 skip**, 226047.9737 ms.
- `npm test -- --test-concurrency=1`: **508 test, 502 pass, 0 fail, 6 skip**, 231221.3326 ms.
- Baseline trước WS3: 501 test, 495 pass, 0 fail, 6 skip → +7 test mới, không hồi quy.

Minh chứng: `docs/reports/artifacts/WS3-2026-12-06/npm-test.txt` và `npm-test-concurrency1.txt`. Không thay đổi file nào trong `src/`.
