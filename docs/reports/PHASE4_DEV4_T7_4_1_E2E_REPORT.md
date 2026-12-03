# T7-4-1 — Test E2E — Báo cáo (Dev 4, Phase 4)

| Mục | Giá trị |
|---|---|
| Mã công việc | `T7-4-1` / `4.7.10` |
| WBS | `02_WBS!A83:T83` — `docs/ABMT_Phan_chia_cong_viec.xlsx` |
| Nghiệm thu | `E2E xanh` |
| Deliverable | Test E2E (test + báo cáo) |
| Phụ thuộc | `T6-4-1`, `T6-4-2` — đã hoàn thành theo báo cáo Phase 3/Dev 4 |
| Branch kiểm chứng | `docs/t7-t8-audit-fixes` (báo cáo bổ sung); test gốc merge qua PR #119 |
| Base kiểm chứng | `main` @ `f08e407` |

---

## 1. Phạm vi kịch bản

Kịch bản E2E đi qua luồng mua hàng thực tế bằng HTTP (`supertest`) với DB test:

1. **Tạo khách**: lấy CSRF, đăng ký `POST /api/auth/register`, xác minh `phoneVerified` trong DB test (điều kiện đặt hàng), đăng nhập.
2. **Lọc/mua**: tạo category/product test, `GET /api/products` với filter `category/keyword/size/color/inStock/minPrice/maxPrice/sort`; thêm vào giỏ `POST /api/cart/items`.
3. **Đặt hàng**: `POST /api/orders` với địa chỉ + COD; kiểm tra order `pending`, snapshot item/giá/địa chỉ, tồn kho giảm, giỏ trống.
4. **Admin xác nhận**: tạo admin test, `PATCH /api/admin/orders/:id/status` → `confirmed`.
5. **Kiểm tra trạng thái & tồn kho**: `GET /api/orders/:id`, `GET /api/orders` cho thấy `confirmed`, `statusHistory` có actor `admin`; tồn kho sau confirm không đổi so với sau checkout.

## 2. Thay đổi / bằng chứng mã nguồn

| File | Vai trò |
|---|---|
| `test/integration/customer-order-e2e.integration.test.js` | Test E2E T7-4-1 (1 test, full flow). |
| `package.json` | Script `test:e2e`: `node --test --test-concurrency=1 test/integration/customer-order-e2e.integration.test.js`. |
| Commit gốc | `75ca52b` `test(T7-4-1): add E2E customer order flow` |
| PR merge | `#119` merge commit `d0443f6` (2026-11-28, Tran Gia Bao) |

Không có thay đổi logic ứng dụng trong đợt bổ sung báo cáo này.

## 3. Kết quả kiểm thử

Chạy lại trên `main @ f08e407` (2026-11-30):

| Lệnh | Kết quả |
|---|---|
| `npm run test:e2e` | **1/1 pass, 0 fail, 0 skip** — `T7-4-1 E2E: dang ky khach -> loc/mua -> admin xac nhan -> kiem tra ton kho va trang thai` |

Môi trường: Node `node:test`, `supertest`, MongoDB Memory Server fallback khi không có `MONGODB_URI_TEST`/`TEST_MONGODB_URI`; `JWT_SECRET` test, `APP_ORIGIN=http://localhost:3000`, `AUTH_RATE_LIMIT_MAX=10000`.

## 4. Ghi chú phạm vi

- Test chạy ở tầng HTTP integration/E2E API, không phải browser E2E (Playwright/Cypress chưa dùng trong repo).
- Test tự tạo/xóa dữ liệu theo `RUN_ID`; không dùng DB production.
- Bước xác minh SĐT được set trực tiếp trong DB test (`phoneVerified=true`) vì luồng OTP SMS không nằm trong phạm vi E2E này.
- Kịch bản xác nhận đơn qua API admin; UI admin/view được cover bởi các test/view report khác.

## 5. Kết luận

Kịch bản E2E T7-4-1 chạy xanh trên base hiện tại. Deliverable gồm test, script `test:e2e`, và báo cáo này. Cần Dev 3 review chéo trước khi cập nhật trạng thái WBS.
