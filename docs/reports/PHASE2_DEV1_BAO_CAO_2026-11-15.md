# BÁO CÁO TỔNG KẾT PHASE 2 – DEV 1

- Ngày: 2026-11-15
- Nhánh làm việc cuối: `feature/T4-1-3-profile-api`
- Base cuối: commit `8ea7f97`
- Phạm vi: 6 task Dev 1 (T3-1-1 → T4-1-3), không triển khai nghiệp vụ Dev 2.

---

## 1. Danh sách task và trạng thái

| Task | Tên | Branch | Commit | Push | Trạng thái |
|---|---|---|---|---|---|
| T3-1-1 | Register | `feature/T3-1-1-register` | `4c3bc69` | ✅ | PASS |
| T3-1-2 | JWT-cookie Login | `feature/T3-1-2-jwt-cookie-login` | `da38def` | ✅ | PASS |
| T3-1-3 | Logout / Refresh | `feature/T3-1-3-logout-refresh` | `3c94f8f` | ✅ | PASS |
| T4-1-1 | RBAC / IDOR | `feature/T4-1-1-rbac-idor` | `e02b10f` | ✅ | PASS |
| T4-1-2 | Rate limit / CSRF | `feature/T4-1-2-rate-limit-csrf` | `cf91b13` | ✅ | PASS |
| T4-1-3 | Profile API | `feature/T4-1-3-profile-api` | `8ea7f97` | ✅ | PASS |

Nhánh tiền đề (tách 10 file khôi phục có sẵn khỏi phạm vi task):
`feature/T2-1-2-restore-foundation` – commit `148ab68` – đã push.

Chuỗi kế thừa: `main → foundation → T3-1-1 → T3-1-2 → T3-1-3 → T4-1-1 → T4-1-2 → T4-1-3`.
Mỗi task một branch, một commit riêng; không merge, không force push, không xóa branch.

---

## 2. API đã hoàn thành

| Method | Endpoint | Bảo vệ |
|---|---|---|
| POST | `/api/auth/register` | Zod validation, rate limit |
| POST | `/api/auth/login` | Zod validation, rate limit, JWT cookie |
| POST | `/api/auth/refresh` | Rate limit, CSRF, refresh rotation |
| POST | `/api/auth/logout` | Rate limit, CSRF, cookie clear + revoke |
| GET | `/api/auth/csrf` | Cấp CSRF token (double-submit) |
| GET | `/api/auth/me` | authenticate |
| GET | `/api/profile/me` | authenticate, id lấy từ token |
| PATCH | `/api/profile/me` | authenticate, CSRF, Zod whitelist |
| GET | `/api/profile/:userId` | authenticate, self-or-admin (chống IDOR) |

Response thống nhất dạng `{ success, message?, data?, error?, details? }`.

---

## 3. Middleware đã hoàn thành

- `validate.js` – Zod validation, strip unknown keys, trả 400 kèm `details`.
- `authenticate.js` – xác thực access token từ cookie/Bearer; đọc lại user từ DB; kiểm tra `tokenVersion`; cung cấp `authorize(...roles)` và `requireSelfOrAdmin(...)`.
- `csrf.js` – double-submit cookie `csrfToken` + header `X-CSRF-Token`, kiểm tra Origin/Referer, so sánh constant-time.
- `rateLimiters.js` – giới hạn endpoint auth, trả 429.
- `errorHandler.js` – bổ sung `details`, duplicate key trả 409.

---

## 4. Bảo mật đã xử lý

- Password hash bằng bcrypt (bcryptjs, 10 rounds); `passwordHash` có `select: false` và bị loại khỏi `toJSON`.
- Không trả password/hash/token trong body.
- JWT access 15 phút + refresh 7 ngày; cookie `HttpOnly`, `SameSite=Strict`, `Secure` ở production; refresh cookie giới hạn `Path=/api/auth`.
- Refresh rotation bằng `tokenVersion` tăng nguyên tử; token cũ bị thu hồi, chống replay.
- Logout tăng `tokenVersion`, xóa cookie; access token cũ cũng bị vô hiệu.
- Role luôn đọc từ DB, không tin `role`/`userId` client gửi; chống IDOR bằng so sánh owner ở server.
- Register luôn gán `customer`; `role: admin` bị từ chối 400; profile PATCH chỉ whitelist `name`, `email`, từ chối `role`, `status`, `passwordHash`.
- Rate limit login/register/refresh/logout; CSRF cho request thay đổi dữ liệu dùng cookie auth.
- Không commit `.env`; không có credential thật trong diff `main..HEAD`.
- Lỗi trùng email trả 409, không lộ tồn tại tài khoản ở login (cùng thông báo 401).

---

## 5. Kiểm thử

- Runner: Node built-in test + supertest.
- Tổng: **63 test case** (node báo 64 entry vì `test/support/fakeUserModel.js` nằm dưới `test/`).
- Kết quả cuối: **64 pass / 0 fail** (bao gồm entry helper).
- Phân bổ:
  - Register + User model: 12
  - Login: 9
  - Refresh/Logout: 9
  - RBAC/IDOR: 11
  - Rate limit: 3
  - CSRF: 7
  - Profile: 12
- Giới hạn: test thay model User bằng in-memory fake để không ghi MongoDB thật; chưa có integration test với MongoDB thật.

---

## 6. Vấn đề tồn tại / blocker

1. **T2-1-3 chưa hoàn thành trên main** (validate + CSRF rỗng). Đã triển khai phần tối thiểu cần thiết trong các task Dev 1.
2. **T2-2-1 User schema (Dev 2) chưa có**. Đã tạo model User tối thiểu (`name, email, passwordHash, role, status, tokenVersion`); Dev 2 cần mở rộng, không sửa phá vỡ contract này.
3. `.env` local malformed (thiếu `KEY=`, URI thật) – không đụng tới; cần sửa thủ công trước khi chạy.
4. Commit `6614096` trên nhánh local `errorHandler.js` có credential Atlas thật; **không** nằm trong lịch sử `main`, không push. **Cần rotate credential** và làm sạch lịch sử local nếu cần.
5. Rate limiter dùng memory store mặc định – không chia sẻ giữa nhiều instance; production nhiều instance cần Redis store.
6. Chưa cấu hình CORS; nếu frontend khác origin cần bổ sung `cors` + `credentials`, và cân nhắc `SameSite` phù hợp.
7. `APP_ORIGIN` mặc định `http://localhost:3000`; production phải đặt biến môi trường.
8. Access token stateless chỉ bị thu hồi khi `tokenVersion` thay đổi (logout/refresh); không có blacklist riêng.
9. Một số test in log lỗi 4xx/5xx ra console do errorHandler log ở môi trường không phải production.

---

## 7. Việc còn lại cho Dev 2 / giai đoạn sau (chỉ liệt kê)

- Schema Category/Product/Order/Cart đầy đủ; nối route/controller/service Product.
- Admin CRUD người dùng, quản lý role/status; bổ sung endpoint admin thực tế.
- Chuẩn hóa `nodemon` sang devDependencies, bổ sung ESLint/Prettier.
- Bổ sung test với MongoDB thật hoặc `mongodb-memory-server`.
- Bổ sung CORS, helmet, logging tập trung, Redis rate-limit store cho production.
- Xử lý `errorHandler` không trả `error.message` thô cho 500 ở production.
- Sửa `Products.js` dùng `ValidationError` thay vì `Error`, và bổ sung model Category còn thiếu.
