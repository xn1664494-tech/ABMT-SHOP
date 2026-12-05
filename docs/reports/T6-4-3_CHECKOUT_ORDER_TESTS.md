# T6-4-3 — TEST CHECKOUT/ORDER

- **Task ID:** T6-4-3 (WBS 3.6.12)
- **Nguồn:** `docs/ABMT_Phan_chia_cong_viec.xlsx`, sheet `02_WBS`, dòng 73
- **Phase:** Phase 3 – Nghiệp vụ thương mại; Dev 4, Reviewer Dev 3
- **Tuần:** 6
- **Sản phẩm:** `Test Checkout/Order (test + báo cáo)`
- **Tiêu chí WBS:** Giá snapshot, hủy đơn hoàn kho, IDOR đơn của người khác
- **DoD:** Test xanh
- **Phụ thuộc:** T6-2-2 — đã hoàn thành (`docs/reports/T6-2-2_DASHBOARD.md`)
- **Nhánh:** `feature/T6-4-3-test-checkout-order`
- **Trạng thái:** ĐẠT cho 3 tiêu chí WBS trên HEAD `a80db59` (WS0 2026-12-06: `npm test` 0 fail, `npm run test:integration` 0 fail); **giới hạn:** nhánh thông báo sắp hết hàng chưa được kiểm thử thực sự (mục 7). Đề xuất: "Đạt có giới hạn", không phải "Đạt" đầy đủ.
- **File phân việc:** giữ nguyên, không cập nhật theo yêu cầu

## 1. Kết quả

Đạt 3/3 tiêu chí WBS của T6-4-3. Không đổi source application; chỉ bổ sung test, script chạy suite và sửa 3 test CSRF có sẵn để integration suite hết fail.

| Tiêu chí | Trạng thái | Bằng chứng |
|---|---|---|
| Giá snapshot | PASS | `test/integration/checkout.order.integration.test.js:196`: bỏ qua `unitPrice/qty` giả từ client, lấy `249000` từ DB, lưu `name/image`, fallback `basePrice` khi `price=null`; giữ nguyên snapshot sau khi mutate product |
| Hủy đơn hoàn kho | PASS | `test/integration/checkout.order.integration.test.js:247`: stock `3 → 1 → 3`, `status='cancelled'`, có `stockRestoredAt`, ghi `statusHistory`, hủy lại `409` và stock không đổi |
| IDOR đơn người khác | PASS | `test/integration/checkout.order.integration.test.js:281`: user khác GET/cancel `403`, danh sách không lộ đơn, admin GET/cancel `200`, invalid id `400`, missing id `404` |

## 2. Thay đổi

| File | Nội dung |
|---|---|
| `test/integration/checkout.order.integration.test.js` | File mới: 3 test integration dùng MongoDB memory fallback; helper tạo user/cart/product/order, cookie access token, SKU hợp lệ `SP-AO-NNN-SIZE-COLOR` |
| `package.json:11` | Thêm `test/integration/checkout.order.integration.test.js` vào script `test:integration` trước `dashboard.integration.test.js` |
| `test/integration/change-password.integration.test.js` | Thêm helper `withCsrfEnforcement`; V2-2/V2-3 bật CSRF đúng request cần kiểm tra để nhận `403` thay vì `200` |
| `test/integration/mongodb.integration.test.js` | Thêm helper `withCsrfEnforcement`; IT-CSRF bật CSRF đúng request refresh để nhận `403` thay vì `200` |
| `docs/reports/T6-4-3_CHECKOUT_ORDER_TESTS.md` | Báo cáo nghiệm thu này |

Không sửa source application. Việc sửa 2 file integration CSRF là để dọn 3 fail có sẵn phát hiện khi chạy `npm run test:integration`; không phải lỗi từ test mới T6-4-3.

## 3. Ma trận assertion chính

| Hành vi | Assertion |
|---|---|
| `POST /api/orders` với `items[{unitPrice:1,qty:99}]` | Lưu `unitPrice=249000`, `qty=2`, `lineTotal=498000`, `subtotal=498000`, `total=528000` |
| Product `price=null`, `basePrice=199000` | Order dùng `unitPrice=199000`, `total=229000` |
| Mutate product sau khi đặt | Snapshot `name`, `image`, `unitPrice` trong order không đổi |
| `POST /api/orders/:id/cancel` lần 1 | `200`, `status='cancelled'`, `stockRestoredAt` truthy, stock hoàn lại đúng 1 lần |
| `POST /api/orders/:id/cancel` lần 2 | `409`, stock giữ nguyên |
| User khác `GET` / cancel đơn | `403`, `GET /api/orders` không chứa đơn đó |
| Admin `GET` / cancel đơn | `200`, stock được hoàn |
| Id sai định dạng / id không tồn tại | `400` / `404` |

## 4. Verification

| Lệnh | Kết quả |
|---|---|
| `node --check test/integration/checkout.order.integration.test.js; if ($?) { node --test test/integration/checkout.order.integration.test.js }` | Syntax OK; 3 tests, 3 pass, 0 fail, 0 skip |
| `node --test test/integration/change-password.integration.test.js` | 12 tests, 12 pass, 0 fail, 0 skip |
| `node --test test/integration/mongodb.integration.test.js` | 11 tests, 11 pass, 0 fail, 0 skip |

Xác minh lại trên HEAD `a80db59` (artifact WS0 2026-12-06, MongoDB test riêng):

| Lệnh | Kết quả (log thật) |
|---|---|
| `npm run test:integration` | 69 tests, 69 pass, 0 fail, 0 skip |
| `npm test` | 501 tests, 495 pass, 0 fail, 6 skip |
| `npm run test:e2e` | 1 test, 1 pass, 0 fail |
| `npm run test:security` | 6 tests, 6 pass, 0 fail |

Trong `npm run test:integration`, **2 test "admin-cancel" trước đây đỏ nay XANH**:
- `test/integration/checkout.order.integration.test.js` — "T6-4-3: hủy đơn hoàn kho đúng 1 lần, ghi stockRestoredAt và lịch sử" PASS.
- `test/integration/create-order.integration.test.js` — "IT-T6-2-1: owner huy pending - hoan kho mot lan, huy lai 409" PASS; kèm "admin huy confirmed cua user khac, customer bi 403" PASS (admin vẫn hủy được đơn confirmed của user khác, customer bị chặn 403).

6 skip của `npm test` là `test.skip` CSRF **cố ý** (5 ở `test/category.api.test.js`, 1 ở `test/product.api.test.js`), đã được phủ thay thế bởi `test/auth.csrf.test.js` và `test/integration/security.integration.test.js`. Không còn fail thuộc T6-4-1 trên HEAD này. Ghi nhận thêm: `npm test` có 45 dòng `buffering timed out` và 5 dòng `low stock hook failed`. Chạy `--test-concurrency=1` cho kết quả **giống hệt** (45 + 5), nên đây là giới hạn test-design (unit test không kết nối Mongo, không stub hết hook DB), không phải do chạy song song; service bắt lỗi nên test vẫn xanh (giới hạn hạ tầng test, không phải lỗi nghiệp vụ).

Các dòng `[ERROR 403]`, `[ERROR 409]`, `[ERROR 400]`, `[ERROR 404]` trong log integration là assert âm tính mong đợi, không phải test fail.

## 5. Reproduction

```powershell
git checkout feature/T6-4-3-test-checkout-order
node --check test/integration/checkout.order.integration.test.js
node --test test/integration/checkout.order.integration.test.js
npm run test:integration
npm test
```

Không có script lint/typecheck trong `package.json`.

## 6. Bàn giao Dev 3

Reviewer nên chạy riêng `node --test test/integration/checkout.order.integration.test.js` để thấy đủ 3 tiêu chí WBS, sau đó `npm run test:integration` để xác nhận integration suite 0 fail (69/69 trên HEAD `a80db59`). Trên HEAD này `npm test` cũng 0 fail (501 tests, 495 pass, 6 skip CSRF cố ý), nên không còn fail T6-4-1 phải đối chiếu. Đề xuất: **"Đạt có giới hạn"** cho T6-4-3: 3 tiêu chí WBS đạt; nhánh thông báo low-stock chưa được kiểm thử thực sự (mục 7).

## 7. Giới hạn đã quan sát (hạ tầng test, không sửa src)

Khi chạy `test/checkout.stock.test.js` **riêng lẻ với `--test-concurrency=1`** (cùng DB test), hiện tượng vẫn lặp lại:

- EXIT 0 | 11 tests | 11 pass | 0 fail | 0 skip | duration 61900.017 ms (chạy lại 2026-12-06).
- 1 dòng `buffering timed out` và **5 dòng** `[notification] low stock hook failed: MongooseError`.
- Các test chạm hook low-stock chậm ~10s mỗi test: "checkout: thành công...", "Order.create lỗi...", "xóa giỏ thất bại...", "B#4 xoa don compensation...", "B#4 deletedCount=0...".

Nguyên nhân: đây là **unit test không kết nối Mongo** và không stub toàn bộ `notificationService.notifyStaff`; hook low-stock gọi `users.find()` nên buffer 10s rồi bị catch (nuốt lỗi) tại `src/services/ProductsServices.js:123` và `src/services/notificationService.js:94`. Vì lỗi bị nuốt nên test vẫn xanh, chỉ tốn thời gian. Đây là giới hạn test-design, không phải lỗi nghiệp vụ; không sửa `src/` (đề xuất cải thiện ở WS3: stub `notifyStaff` cho các test này).

Chạy lại xác nhận ngày 2026-12-06 (MongoDB test riêng, `--test-concurrency=1`): kết quả **không đổi** — 11/11 pass, exit 0, 61900.017 ms, 1 `buffering timed out`, 5 `low stock hook failed`. Log: `docs/reports/artifacts/WS0-2026-12-06/concurrency1-checkout-stock-rerun.txt`. Nhóm login/cart-merge chạy lại: 29/29 pass, exit 0, 79522.5501 ms, 3 `buffering timed out` (3 `cart merge skipped`), log `concurrency1-login-cartmerge-rerun.txt`.

### 7.1. Phân bổ cảnh báo trong `npm test`

Log `docs/reports/artifacts/WS3-2026-12-06/npm-test.txt` có **45** dòng `buffering timed out` và **5** dòng `low stock hook failed`; log `npm-test-concurrency1.txt` cho **đúng cùng số**. Phân bổ theo file test (đối chiếu tiêu đề test ngay sau mỗi cảnh báo):

| File test | `buffering timed out` | `low stock hook failed` | Nguồn |
|---|---:|---:|---|
| `test/auth.change-password.test.js` | 10 | 0 | Login mở đầu test gọi cart-merge (`carts.findOne()`) |
| `test/auth.profile.test.js` | 11 | 0 | Cùng lý do cart-merge khi login |
| `test/auth.csrf.test.js` | 6 | 0 | Cùng lý do cart-merge khi login |
| `test/auth.rbac.test.js` | 6 | 0 | Cùng lý do cart-merge khi login |
| `test/auth.refresh-logout.test.js` | 5 | 0 | Cùng lý do cart-merge khi login |
| `test/auth.login.test.js` | 3 | 0 | Chính luồng login |
| `test/profile.view.test.js` | 3 | 0 | Login trước khi xem `/profile` (gồm 2 test `T-phone`) |
| `test/checkout.stock.test.js` | 1 | 5 | `notifyStaff` → `users.find()` trong hook low-stock |
| **Tổng** | **45** | **5** | |

### 7.2. Hệ quả với kết luận "Đạt"

- Hàm nuốt lỗi: `src/controllers/authController.js:61-66` (cart-merge khi login) và `src/services/ProductsServices.js:123` (hook low-stock) → `src/services/notificationService.js:93-96` (`notifyStaff`).
- Thiếu mock/kết nối: unit test **không kết nối Mongo** và không stub `CartService.resolveCartForRequest`, `notificationService.notifyStaff` hay `User.find`; vì vậy mỗi lần gọi phải chờ buffer 10s rồi lỗi bị nuốt.
- Vì lỗi bị nuốt nên test vẫn xanh, nhưng **nhánh thông báo sắp hết hàng chưa được kiểm thử thực sự**: các test `low-stock: ...` chỉ kiểm tra hàm phân loại mức tồn, không assert việc gửi thông báo cho staff.
- Hệ quả: "Đạt" chỉ đúng cho 3 tiêu chí WBS (giá snapshot, hủy đơn hoàn kho, IDOR đơn người khác). Không được tuyên bố T6-4-3 đã kiểm chứng thông báo low-stock; muốn "Đạt" đầy đủ phải bổ sung test stub `notifyStaff`/`User.find` (đề xuất, chưa làm vì không sửa `src/`).
