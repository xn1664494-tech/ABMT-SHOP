# T6-4-2 — 5 view quản trị — Báo cáo (Dev 4, Phase 4)

| Mục | Giá trị |
|---|---|
| Mã công việc | `T6-4-2` |
| WBS | `02_WBS` — `docs/ABMT_Phan_chia_cong_viec.xlsx` (dòng `T6-4-2`) |
| Nghiệm thu | 5 màn quản trị render đúng, chặn khách/chặn quyền, hiển thị đúng dữ liệu |
| Deliverable | View + test + báo cáo |
| Phụ thuộc | `T6-2-2` (dashboard API), `T5-1-3` (quản lý tài khoản), `T6-1-2` (audit) |
| Branch gốc | `feature/T6-4-2-view-admin` (PR #96) |
| Base kiểm chứng | `main` @ `a80db59` (2026-12-06) |

---

## 1. Phạm vi: 5 view quản trị

| # | View | Route | File EJS |
|---|---|---|---|
| 1 | Tổng quan | `GET /admin` | `src/views/pages/admin-dashboard.ejs` |
| 2 | Sản phẩm (danh sách + form) | `GET /admin/products`, `/admin/products/new`, `/admin/products/:id/edit` | `admin-products.ejs`, `admin-product-form.ejs` |
| 3 | Danh mục | `GET /admin/categories` | `admin-categories.ejs` |
| 4 | Đơn hàng (danh sách + chi tiết + hoàn trả) | `GET /admin/orders`, `/admin/orders/:code` | `admin-orders.ejs`, `admin-order-detail.ejs` |
| 5 | Tài khoản | `GET /admin/accounts` | `admin-accounts.ejs` |

Ngoài 5 view lõi còn có inventory, inbox, notifications, reports — không nằm trong phạm vi nghiệm thu T6-4-2 nhưng dùng chung khung admin.

## 2. Bằng chứng mã nguồn

| File | Vai trò |
|---|---|
| `src/routes/pages/admin.js:36` | Dashboard: `getStats`, doanh thu/donut, tồn kho thấp, top seller. |
| `src/routes/pages/admin.js:73` | Danh sách sản phẩm: tab selling/hidden/deleted, tìm kiếm, lọc danh mục/tồn kho, phân trang. |
| `src/routes/pages/admin.js:174,186` | Form thêm/sửa sản phẩm. |
| `src/routes/pages/admin.js:238` | Danh mục: `categoryService.list`. |
| `src/routes/pages/admin.js:253` | Đơn hàng: tab trạng thái, tab hoàn trả + subtab, tìm kiếm, phân trang. |
| `src/routes/pages/admin.js:341` | Chi tiết đơn theo `code`, kèm khối hoàn trả. |
| `src/routes/pages/admin.js:387` | Tài khoản: tab customers/staff/blocked/deleted/roles, ma trận quyền. |
| `src/routes/pages/admin.js:17` | `requirePageSection`: chưa đăng nhập → redirect login; thiếu quyền → `403`. |
| `src/middleware/adminLocals.js` | Nạp menu theo quyền, `adminActiveKey`, badge đơn chờ/hoàn trả. |
| `src/config/adminMenu.js` | Cấu hình menu + `section` cho phân quyền. |
| `src/views/partials/admin/shell-start.ejs` | Khung + nav quản trị dùng chung. |
| `src/services/adminService.js`, `adminOrderService.js`, `adminUserService.js`, `categoryService.js`, `permissionService.js` | Nguồn dữ liệu cho 5 view. |

## 3. Hành vi kiểm chứng được

- Mọi route admin yêu cầu đăng nhập (302 về login) và đúng `section` (403 nếu thiếu quyền); role lấy từ DB, không tin token tự khai.
- Dashboard và form sản phẩm hiển thị đủ **5 liên kết quản trị** lõi.
- Danh mục hiển thị danh sách từ service và có form quản lý.
- Đơn hàng lọc theo trạng thái, nút hủy chỉ hiện khi hợp lệ; tab hoàn trả gộp `return_requested` + `returned`, có subtab và hành động; chi tiết đơn `return_requested` hiện khối hoàn trả.
- Tài khoản hiển thị kết quả tìm kiếm + CRUD UI, ma trận quyền; `q` chứa `</script>` không xuất thô (regression XSS).
- Đổi trạng thái đơn phát đúng 1 audit event; lỗi publish audit fail-open, không rollback trạng thái.

## 4. Bằng chứng test (base `a80db59`)

### 4.1. Test kiểm tra view (assert HTML)

| File | Số test | Nội dung |
|---|---:|---|
| `test/admin.view.test.js` | 8 | Yêu cầu đăng nhập/quyền, 5 link, danh mục, đơn hàng, hoàn trả, tài khoản, XSS `admin-accounts`. |

### 4.2. Test backend liên quan

| File | Số test | Nội dung |
|---|---:|---|
| `test/auth.admin-route.test.js` | 14 | `T4-1-1`: chặn guest/customer, role DB quyết định, IDOR. |
| `test/admin.users.test.js` | 21 | `T5-1-3`: danh sách user, đổi role, chống tự hạ quyền, validate. |
| `test/admin.accounts-features.test.js` | 5 | Che/reveal thông tin + audit, CRUD, ma trận quyền, switcher. |
| `test/admin.order-status.test.js` | 10 | `PR-4`: đổi trạng thái + audit, CAS conflict, CSRF. |
| `test/admin-return-process.test.js` | 10 | Luồng approve/reject/pickup/shipping/receive/refund. |
| `test/admin.audit-event.test.js` | 4 | Contract audit event, fail-open. |
| `test/audit-log.test.js` | 9 | `T6-1-2`: sanitize, phân trang, filter, không endpoint sửa/xóa log. |
| `test/dashboard.service.test.js` | 7 | Doanh thu tuần/7 ngày/tháng, top danh mục, tồn kho, clamp. |
| `test/integration/dashboard.integration.test.js` | 5 | `IT-T6-2-2`: dashboard 3 chart, top-categories, low-stock, phân quyền. |

Tất cả pass trên HEAD (xem `docs/reports/artifacts/WS0-2026-12-06/`); 0 fail.

Tổng **93 test** = 8 + 14 + 21 + 5 + 10 + 10 + 4 + 9 + 7 + 5: trong đó **8 test view** (`admin.view.test.js`) và **85 test backend** = 14 + 21 + 5 + 10 + 10 + 4 + 9 + 7 + 5 (quyền/service/audit/dashboard của 5 view).

## 5. Ảnh chụp giao diện

Không kèm ảnh chụp theo quyết định của nhóm; bằng chứng là mã nguồn + test.

- Mã nguồn: `src/views/pages/admin-dashboard.ejs`, `src/views/pages/admin-products.ejs`, `src/views/pages/admin-product-form.ejs`, `src/views/pages/admin-categories.ejs`, `src/views/pages/admin-orders.ejs`, `src/views/pages/admin-order-detail.ejs`, `src/views/pages/admin-accounts.ejs`, cùng các partial trong `src/views/partials/admin/`.
- Test: `test/admin.view.test.js`, `test/admin.users.test.js`, `test/admin.audit-event.test.js`, `test/auth.admin-route.test.js`, `test/admin.accounts-features.test.js`, `test/admin.order-status.test.js`, `test/admin-return-process.test.js`, `test/audit-log.test.js`, `test/dashboard.service.test.js`, `test/integration/dashboard.integration.test.js`.

## 6. Kết luận

5 view quản trị có mã nguồn đầy đủ, phân quyền theo section, được phủ bởi **8 test view** và **85 test backend** (quyền/service/audit/dashboard) đều xanh trên HEAD. Deliverable **Đạt**; không kèm ảnh chụp theo quyết định của nhóm, bằng chứng là mã nguồn + test nêu ở mục 5.
