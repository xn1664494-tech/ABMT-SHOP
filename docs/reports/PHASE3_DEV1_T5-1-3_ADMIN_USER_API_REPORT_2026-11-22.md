# PHASE 3 — DEV 1 — T5-1-3: API ADMIN NGƯỜI DÙNG

- **Ngày:** 2026-11-22
- **Người thực hiện:** Dev 1 — Leader & Lead Backend Core
- **Task:** T5-1-3 — API Admin người dùng (WBS 3.5.03, Phase 3 Week 5, 4h)
- **Trạng thái:** **PASS** (unit/in-memory, 21/21 test mới + 128/128 regression)
- **Báo cáo Phase 2 tham chiếu:** `docs/reports/PHASE2_DEV1_AUDIT_AND_PHASE3_PLANNING_2026-11-22.md` (tồn tại, đã đọc)
- **Báo cáo này là file mới:** `docs/reports/PHASE3_DEV1_T5-1-3_ADMIN_USER_API_REPORT_2026-11-22.md` (chưa từng tồn tại, không ghi đè)

---

## 1. Task ID và mục tiêu

**T5-1-3 — API Admin người dùng.**

Mục tiêu theo WBS:

- Admin xem được danh sách người dùng.
- Admin đổi được vai trò người dùng.
- **Không cho phép Admin tự hạ quyền của chính mình.**
- DoD: "Có kiểm tra tự hạ quyền".

Phạm vi phiên này: **chỉ T5-1-3**. Không triển khai T5-1-1, T5-1-2, T6-1-1, T6-1-2, T6-1-3 hay bất kỳ task Phase 3 nào khác.

---

## 2. Branch thực hiện

| Mục | Giá trị |
|---|---|
| Branch | `feature/phase3-dev1-t5-1-3-admin-user-api` |
| Tạo từ | `main` |
| Trạng thái | Đang đứng tại branch này, giữ nguyên cho người dùng kiểm tra |
| Commit | **Không commit** |

Chi tiết: trước khi tạo branch, `git status` chỉ có untracked cũ (`docs/reports/*` và `test/scripts/`), không có file tracked bị sửa, không staged. Branch T5-1-3 chưa tồn tại trước đó nên tạo mới bằng `git checkout -b`, không ghi đè/xóa branch nào. Không checkout sang branch khác sau khi bắt đầu.

---

## 3. Branch nền và commit nền

| Mục | Giá trị |
|---|---|
| Branch nền | `main` (đúng trạng thái repository, chứa dependency T4-1-3) |
| Commit nền / HEAD trước | `b8911c2` |
| Upstream | `origin/main` = `b8911c2` |

Dependency T4-1-3 đã xác minh là ancestor của `main`:

- `e8e5af3` (T4-1-3 change-password) — ancestor OK.
- `b4be920` (T4-1-3 merge) — ancestor OK.
- Các file `src/routes/profile.route.js`, `src/services/profileService.js`, `src/middleware/authenticate.js`, `src/model/User.js` đều có trong index.

---

## 4. HEAD trước và sau khi triển khai

| Thời điểm | Branch | HEAD |
|---|---|---|
| Trước khi làm | `main` | `b8911c2` |
| Trước khi code (sau tạo branch) | `feature/phase3-dev1-t5-1-3-admin-user-api` | `b8911c2` |
| Sau khi code/test | `feature/phase3-dev1-t5-1-3-admin-user-api` | `b8911c2` (không commit nên không đổi) |

Không có commit mới; thay đổi nằm ở working tree.

---

## 5. Dependency đã xác minh

| Dependency | Trạng thái | Bằng chứng |
|---|---|---|
| T4-1-3 API Profile | PASS (theo audit Phase 2, đã xác minh commit là ancestor) | `e8e5af3`, `b4be920` ancestor của `main` |
| RBAC `authenticate` + `authorize('admin')` | Có sẵn, đáng tin | `src/middleware/authenticate.js:25-60,100-112`; đọc lại user từ DB, không tin role trong token |
| Role hợp lệ thực tế | `customer`, `admin` | `src/model/User.js:56-63` (enum), validator đăng ký chỉ cho `customer` |
| Validate Zod + middleware | Có sẵn | `src/middleware/validate.js`, `src/validators/authValidator.js`; zod v4 |
| Phân trang | Có sẵn `buildPagination` (page/limit, max 100) | `src/utils/productFilter.js:175-194` |
| Response convention | `{ success, message, data }` | `src/utils/sendResponse.js`; lỗi `{ success:false, error, details }` |
| CSRF double-submit | Có sẵn | `src/middleware/csrf.js` |
| Soft delete User | Có sẵn | `src/plugins/softDelete.js` |

Không có dependency nào thiếu. Không có quyết định D1–D11 nào là điều kiện bắt buộc cho T5-1-3 (D10 chỉ là lựa chọn quy ước; đã dùng `authorize('admin')` theo đa số route hiện có; D11 Postman — đã tạo collection).

---

## 6. Các file đã tạo

| File | Mô tả |
|---|---|
| `src/validators/adminUserValidator.js` | Zod schema `listUsersQuerySchema` (page/limit/q) và `updateUserRoleSchema` (chỉ `role`, enum `customer|admin`, `.strict()`) |
| `src/services/adminUserService.js` | `listUsers` (phân trang + tìm kiếm name/email), `updateUserRole` (guard tự hạ quyền), `toAdminUser` whitelist |
| `src/controllers/adminUserController.js` | 2 handler mỏng: `list`, `updateRole` |
| `test/admin.users.test.js` | 21 test HTTP in-memory (không DB) |
| `postman/AdminUsers.postman_collection.json` | 15 request kèm assertion cho 2 endpoint |
| `docs/reports/PHASE3_DEV1_T5-1-3_ADMIN_USER_API_REPORT_2026-11-22.md` | Báo cáo này |

---

## 7. Các file đã sửa

| File | Thay đổi | Lý do |
|---|---|---|
| `src/routes/admin.route.js` | Thêm `GET /api/admin/users`, `PATCH /api/admin/users/:userId/role` + import | Đăng ký endpoint |
| `src/middleware/validate.js` | Với `source === 'query'`, gán kết quả vào `req.validatedQuery` thay vì `req.query` | **Express 5**: `req.query` là getter chỉ đọc; gán trực tiếp bị bỏ qua âm thầm (đã kiểm chứng bằng script: `req.query = {...}` không lỗi nhưng không thay đổi). Không đổi hành vi body/params; chỉ route T5-1-3 dùng `'query'` |
| `test/support/fakeUserModel.js` | Hỗ trợ `find`, `countDocuments`, sort/skip/limit/lean, `$or`/`$ne`/`$regex`, so sánh ID không phân biệt hoa/thường | Test cần truy vấn danh sách như Mongoose thật; mô phỏng đúng ObjectId hex không phân biệt hoa/thường |
| `package.json` | Thêm `test/admin.users.test.js` vào script `npm test` | Đưa test mới vào bộ unit test chuẩn |

**Không sửa:** User schema, Cart, Order, state machine, scheduler, Audit Log, profile, auth service, hay file thuộc Dev khác. Không thêm dependency.

---

## 8. Các API đã triển khai

### 8.1 `GET /api/admin/users`

- **Quyền:** `authenticate` → `authorize('admin')`.
- **Query:** `page`, `limit` (số nguyên dương; `limit` bị ép tối đa 100), `q` (tìm theo name/email, tối đa 100 ký tự).
- **Thành công 200:**

```json
{
  "success": true,
  "message": "Lay danh sach nguoi dung thanh cong",
  "data": {
    "items": [
      { "id": "...", "name": "...", "email": "...", "role": "customer", "status": "active", "phone": null, "createdAt": "..." }
    ],
    "pagination": { "page": 1, "limit": 20, "total": 2, "totalPages": 1, "itemCount": 2 }
  }
}
```

- **Lỗi:** 401 guest; 403 customer; 400 query không hợp lệ (kèm `details`).
- **Bảo mật dữ liệu:** chỉ select `name email role status phone createdAt`, map qua whitelist `toAdminUser`; không trả `password`, `passwordHash`, `tokenVersion`, `resetPassword*`, cookie/token.
- **Danh sách rỗng:** 200 với `items: []`, `total: 0`, `totalPages: 0`, `itemCount: 0`.
- **Tìm kiếm:** `q` được escape regex trước khi dùng `$regex` (chống regex injection), không phân biệt hoa/thường.
- **Thứ tự:** `createdAt desc, _id desc` (ổn định giữa các trang).

### 8.2 `PATCH /api/admin/users/:userId/role`

- **Middleware:** `authenticate` → `authorize('admin')` → `csrfProtection` → `validate(updateUserRoleSchema)`.
- **Body:** đúng một field `role` (`customer` hoặc `admin`). `.strict()` từ chối field ngoài phạm vi.
- **Thành công 200:**

```json
{
  "success": true,
  "message": "Cap nhat vai tro nguoi dung thanh cong",
  "data": { "user": { "id": "...", "name": "...", "email": "...", "role": "admin", "status": "active", "phone": null, "createdAt": "..." }, "changed": true }
}
```

- **Lỗi:** 401 guest; 403 customer; 403 thiếu/sai CSRF; 400 `userId` không phải ObjectId; 400 role không hợp lệ; 400 field ngoài phạm vi; 403 admin tự hạ quyền; 404 user không tồn tại/đã xóa mềm.
- **Trùng role hiện tại:** 200 với `changed: false` (idempotent, không ghi DB).
- **Không đổi field khác:** chỉ `$set: { role }`; email/password/status không bị tác động.
- **Tự hạ quyền:** so sánh actor với target sau khi chuẩn hóa `trim().toLowerCase()` → chặn cả trường hợp ID viết hoa. Khi target là chính mình và role trùng role hiện tại → 200 `changed:false` (không phải "hạ quyền").

---

## 9. Middleware và cơ chế bảo vệ

| Lớp | Cơ chế | Bằng chứng |
|---|---|---|
| Xác thực | Cookie `accessToken`/Bearer → verify JWT → đọc lại user từ DB, kiểm tra `tokenVersion` | `authenticate.js:25-60` |
| Phân quyền | `authorize('admin')` đọc `req.user.role` từ DB, không đọc role client gửi | `authenticate.js:100-112` |
| CSRF | Double-submit cookie + header cho PATCH | `csrf.js` |
| Validate body | Zod `.strict()` chỉ nhận `role` | `adminUserValidator.js` |
| Validate query | Zod strip unknown + kiểm tra kiểu, kết quả ở `req.validatedQuery` | `validate.js`, `adminUserValidator.js` |
| ID | Regex ObjectId 24 hex | `productFilter.js:28-29` (`isObjectId`) |
| Chống lộ dữ liệu | Select whitelist + map whitelist | `adminUserService.js` |
| Chống regex injection | `escapeRegex` cho `q` | `productFilter.js:25-26` |
| Soft delete | Plugin User tự loại bản ghi đã xóa | `softDelete.js:12-32` |

**Không tin role client:** test giả token có `role: 'admin'` nhưng user DB là customer → 403.

---

## 10. Các test đã viết

`test/admin.users.test.js` — 21 test, in-memory fake User model, không kết nối MongoDB:

**Danh sách người dùng**

1. Guest → 401.
2. Customer → 403.
3. Token khai `role: admin` nhưng DB là customer → 403 (không tin token).
4. Admin → 200, items + pagination đúng.
5. Danh sách rỗng (q không khớp) → 200, items `[]`, total 0, totalPages 0.
6. Phân trang hợp lệ `page=2&limit=2` → đúng trang, total 4, itemCount 2.
7. `page=0` và `limit=abc` → 400.
8. `limit=9999` → bị ép 100.
9. Response không chứa `password`, `passwordHash`, `tokenVersion`, `resetPasswordTokenHash`, `resetPasswordExpires`; không chứa chuỗi hash.

**Thay đổi role**

10. Guest → 401.
11. Customer → 403, role target không đổi.
12. Thiếu CSRF → 403, role target không đổi.
13. Admin đổi role user khác → 200, `changed:true`, DB đổi, không lộ hash.
14. Admin tự hạ quyền → 403, role giữ nguyên.
15. Admin tự hạ quyền bằng ID viết hoa → 403 (chống bypass chuẩn hóa).
16. Admin gửi role hiện tại của chính mình → 200 `changed:false`.
17. Role mới trùng role cũ (user khác) → 200 `changed:false`.
18. User ID không tồn tại → 404.
19. User ID sai định dạng → 400.
20. Role không hợp lệ (`superadmin`) → 400, DB không đổi.
21. Field ngoài phạm vi (`email`, `status`) → 400; email/status target không đổi.

---

## 11. Kết quả từng lệnh test

### 11.1 Test mới T5-1-3

```powershell
$env:NODE_ENV='test'; $env:MONGODB_URI='';
node --test test/admin.users.test.js
```

Kết quả: **tests 21 / pass 21 / fail 0 / cancelled 0 / skipped 0 / todo 0**, `duration_ms ~1949`.

### 11.2 Regression (13 file, không DB)

```powershell
$env:NODE_ENV='test'; $env:MONGODB_URI='';
node --test test/auth.register.test.js test/auth.login.test.js test/auth.refresh-logout.test.js `
  test/auth.rbac.test.js test/auth.admin-route.test.js test/auth.csrf.test.js test/auth.rate-limit.test.js `
  test/auth.profile.test.js test/auth.change-password.test.js test/admin.users.test.js `
  test/error-handler.test.js test/trust-proxy.test.js test/user.model.test.js
```

Kết quả: **tests 128 / pass 128 / fail 0 / cancelled 0 / skipped 0 / todo 0**, `duration_ms ~9824`.

### 11.3 Kiểm tra hợp lệ Postman collection

```powershell
node -e "const c=require('./postman/AdminUsers.postman_collection.json'); console.log(c.info.name, c.item.length)"
```

Kết quả: `T5-1-3 Admin Users API | items: 15 | vars: 8` (JSON hợp lệ).

### 11.4 Test KHÔNG chạy (và lý do)

- **Không chạy `npm test` đầy đủ:** script vẫn chứa `test/category.api.test.js` và `test/product.api.test.js` có `deleteMany` trên DB test.
- **Không chạy `npm run test:integration` / `test:jest`:** cần `MONGODB_URI_TEST`; không đọc `.env.test`/URI để tránh lộ secret.
- **Không chạy `npm run postman`:** runner `test/scripts/run-postman-test.js` đang untracked và hardcode `Category` collection; không sửa file ngoài phạm vi.
- **Không chạy newman cho collection mới:** chưa có runner wiring an toàn; collection đã được kiểm tra cấu trúc JSON.

---

## 12. Kết quả kiểm tra regression

- 128/128 test trong bộ an toàn pass, gồm toàn bộ auth unit + RBAC + CSRF + profile + change-password + error-handler + trust-proxy + User model + T5-1-3.
- Không phát hiện regression ở `validate` body/params: chỉ nhánh `source === 'query'` thay đổi, các route hiện tại không dùng `'query'` (grep xác nhận chỉ `admin.route.js:56`).
- `fakeUserModel` vẫn giữ nguyên hành vi cũ cho `findOne` (không đổi nhánh này), chỉ bổ sung `find`/`countDocuments` và chuẩn hóa ID cho `findById`/`updateOne`/`findOneAndUpdate`/`findByIdAndUpdate`.
- Change-password, refresh rotation, CSRF, RBAC, profile đều pass lại.

---

## 13. Các vấn đề còn tồn tại

1. **Chưa chạy trên MongoDB thật:** test dùng fake model in-memory. Các đặc tính thật như unique index, soft-delete hook, `.lean()` + `.select()` của Mongoose chưa được kiểm chứng tích hợp. Đề xuất chạy integration trên DB test riêng khi có môi trường an toàn.
2. **Postman collection chưa được thực thi:** đã tạo và validate JSON nhưng chưa wire vào `test/scripts/run-postman-test.js` (file untracked, ngoài phạm vi; runner hiện hardcode Category).
3. **Không chặn "admin cuối cùng":** WBS chỉ yêu cầu chặn tự hạ quyền; hiện một admin có thể hạ quyền admin khác, và admin cuối cùng có thể bị admin khác hạ (nếu có ≥2 admin). Nếu muốn chặn mất admin cuối cùng, cần quyết định nghiệp vụ bổ sung.
4. **Không ghi Audit Log:** thay đổi role chưa được ghi log — thuộc T6-1-2, không làm trong task này.
5. **`GET /api/admin/users` chưa lọc theo role/status:** WBS không yêu cầu; có thể bổ sung sau nếu UI cần.
6. **Thay đổi `validate.js` là thay đổi dùng chung:** có lợi về đúng đắn cho Express 5, nhưng cần reviewer xác nhận. Chỉ nhánh query bị ảnh hưởng và hiện chỉ route mới dùng.

---

## 14. Các thay đổi ngoài dự kiến (nếu có)

- **`src/middleware/validate.js`:** phát hiện `req.query` chỉ đọc trong Express 5 → bổ sung `req.validatedQuery`. Đây là sửa tối thiểu bắt buộc để validate query có hiệu lực; đã ghi rõ và không đổi hành vi route khác.
- **`test/support/fakeUserModel.js`:** mở rộng test support để mô phỏng truy vấn danh sách và ID không phân biệt hoa/thường. Chỉ ảnh hưởng test.
- **`package.json`:** chỉ thêm 1 file test vào script `npm test`.
- **Lỗ hổng tự hạ quyền bằng ID viết hoa:** phát hiện trong quá trình test, đã sửa bằng chuẩn hóa `toLowerCase()` và thêm test.
- Không có thay đổi schema, migration, dependency, config hay file của Dev khác.

---

## 15. Trạng thái: PASS

Đối chiếu điều kiện hoàn thành:

| Điều kiện | Kết quả |
|---|---|
| Có API danh sách người dùng hoạt động | Đạt |
| Có API thay đổi role hoạt động | Đạt |
| Chỉ Admin truy cập được | Đạt (401/403/200 có test) |
| Admin không thể tự hạ quyền | Đạt (kể cả ID viết hoa) |
| Không có dữ liệu nhạy cảm trong response | Đạt (whitelist + test) |
| Validate đầy đủ input | Đạt (Zod strict, ObjectId, page/limit, role enum) |
| Test các trường hợp quan trọng pass | Đạt (21/21) |
| Không làm hỏng chức năng hiện tại | Đạt (128/128 regression) |
| Không thay đổi ngoài phạm vi task | Đạt (diff liệt kê ở mục 7) |
| Không có lỗi bảo mật nghiêm trọng mới | Đạt (đã đóng bypass ID viết hoa) |

---

## 16. Việc chưa thực hiện

- **Không commit.**
- **Không push.**
- **Không merge.**
- **Không tạo PR.**
- **Không deploy.**
- Không reset/rebase/cherry-pick/revert/force push/xóa branch.

Branch `feature/phase3-dev1-t5-1-3-admin-user-api` được giữ nguyên cho người dùng kiểm tra.

---

## 17. Xác nhận không triển khai task Phase 3 khác

Đã **không** triển khai:

- T5-1-1 Gộp giỏ hàng.
- T5-1-2 Máy trạng thái đơn.
- T6-1-1 Quản lý đơn.
- T6-1-2 Audit log.
- T6-1-3 Tác vụ định kỳ.

Không sửa Cart, Order, state machine, scheduler, audit log, profile, User schema hay auth service. Không tạo migration, không cài/gỡ package, không đọc `.env`/secret.

---

## Phụ lục — Bằng chứng nhanh

| Nội dung | File:line |
|---|---|
| Route mới | `src/routes/admin.route.js:48-71` |
| Validator | `src/validators/adminUserValidator.js:1-38` |
| Service list/update | `src/services/adminUserService.js:1-123` |
| Controller | `src/controllers/adminUserController.js:1-42` |
| Validate query Express 5 | `src/middleware/validate.js:27-35` |
| RBAC | `src/middleware/authenticate.js:100-112` |
| Role enum | `src/model/User.js:56-63` |
| Phân trang | `src/utils/productFilter.js:175-194` |
| CSRF | `src/middleware/csrf.js:4-13,59-89` |
| Test mới | `test/admin.users.test.js:1-425` |
| Postman | `postman/AdminUsers.postman_collection.json` |
