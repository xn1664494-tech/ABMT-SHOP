# Phase 4 Dev 2 — Báo cáo đợt sửa audit

- **Ngày:** 2026-12-02
- **Nhánh:** `fix/dev2-audit-batch` (tạo từ `origin/main`)
- **Trạng thái:** Hoàn thành, đã push nhánh `fix/dev2-audit-batch`
- **Phạm vi:** B#3, B#4, B#5, B#8, B#9, B#14, #12, #13 và đồng bộ tài liệu liên quan.

---

## 1. Kết quả tổng hợp

| Chỉ số | Giá trị |
|---|---|
| Commit trên nhánh | 10 commit nghiệp vụ + 3 commit tài liệu (xem §2) |
| Test baseline | 397 tests / 391 pass / 0 fail / 6 skip |
| Test cuối | **415 tests / 409 pass / 0 fail / 6 skip** |
| Push | Đã push `origin/fix/dev2-audit-batch` |

6 test skip là các test có điều kiện môi trường sẵn có từ baseline, không phát sinh từ đợt sửa này.

---

## 2. Commit trên nhánh

7 commit nghiệp vụ đầu tiên:

| Commit | Nội dung |
|---|---|
| `4b43593` | `fix: make cancelled-order restock retryable and idempotent` |
| `4506f4a` | `fix: guard checkout compensation with delete confirmation` |
| `89b00b3` | `fix: validate cart/order inputs and flag unavailable cart items` |
| `c841de0` | `fix: guard dev seeds against production databases` |
| `b59bb0b` | `fix: harden restoreStock idempotency and skip unavailable lines` |
| `33f6d53` | `fix: whitelist cart response and lock public user contracts` |
| `60cdb2c` | `fix: remove redundant product visibility prefix index` |

3 commit nghiệp vụ bổ sung sau rà soát:

| Commit | Nội dung |
|---|---|
| `17db1ab` | `fix: complete seed guard coverage` |
| `6563645` | `fix: make restock retry detection and object id validation exact` |
| `819c0ed` | `fix: preserve cart availability flags and mark empty cancelled orders` |

Commit tài liệu: `d5e94c3`, `c952fdb`, `85588b4` — đồng bộ báo cáo, commit count và ghi chú bàn giao.

---

## 3. Chi tiết theo nhóm

### Nhóm 1 — B#3: hoàn kho khi hủy đơn có thể retry và idempotent

- Thêm `src/services/orderRestockService.js` để điều phối hoàn kho.
- `src/model/Order.js`: thêm `stockRestoreLines`.
- `src/model/Products.js`: thêm `restockMarkers`.
- `ProductsServices.restoreStock` dùng `restoreKey`/`restockMarkers` và chỉ tác động product `isDeleted: false`.
- `OrderCancellationService`, `orderStatusService`, job `cancelOverdueOrders` dùng service hoàn kho mới.
- Job đối soát chỉ lấy đơn `cancelled` chưa có `stockRestoredAt`, bỏ qua đơn cũ đã có marker, giới hạn 50 đơn/lần chạy.
- Test: `400 / 394 pass / 0 fail / 6 skip`.

### Nhóm 2 — B#4: chặn compensation sai khi checkout thất bại

- `CheckoutService` dùng `try/finally`; chỉ gọi `restoreStock` khi thao tác xóa đơn xác nhận `deletedCount === 1`.
- Tránh hoàn kho khi đơn chưa được tạo hoặc đã bị xử lý bởi luồng khác.
- Test: `402 / 396 pass / 0 fail / 6 skip`.

### Nhóm 3 — B#9 + B#8: validate đầu vào và đánh dấu sản phẩm không khả dụng

- Tạo `src/utils/requestValidation.js` (re-export pagination helper, thêm `isValidObjectId`).
- `cart.route.js`: validate ObjectId cho POST `/items`, PUT/DELETE `/items/:id`.
- `order.route.js`: bỏ import `mongoose`, dùng helper chung; `PRODUCT_ORDER_LOOKUP_FIELDS` thêm `isActive`; checkout chặn sản phẩm `isActive === false`.
- `CartService.refreshItemPrices`: gắn `unavailable`/`priceStale` cho product đã xóa, ngừng bán hoặc thiếu variant.
- `CartService.buildSummary`: thêm `unavailableCount`.
- Test: `406 / 400 pass / 0 fail / 6 skip`.

### Nhóm 4 — B#5: chặn seed chạy nhầm production

- Tạo `src/utils/seedGuard.js` với `getDbName`, `isProductionDbName`, `assertSeedAllowed`.
- `scripts/seed.js`: bỏ mật khẩu hardcode, dùng `SEED_ADMIN_PASSWORD` (tối thiểu 12 ký tự), yêu cầu `SEED_CONFIRM=<dbName>`.
- `src/scripts/seed-staff.js`: dùng `SEED_HR_PASSWORD`/`SEED_PR_PASSWORD` (tối thiểu 12 ký tự), yêu cầu `SEED_CONFIRM=<dbName>`.
- `scripts/seedCategories.js`: thêm `assertSeedAllowed`, yêu cầu `SEED_CONFIRM=<dbName>`, từ chối production.
- Guard từ chối dbName `abmt_shop_prod` hoặc tên chứa `prod`.
- Sửa lỗi `seed.js` dùng biến `uri` chưa khai báo và bỏ log URI; chỉ log dbName.
- Cập nhật `T8-2-1_ATLAS_PRODUCTION_CHECKLIST.md`, `T8-2-2_SEED_AND_PROD_CHECK.md`.
- Test: `408 / 402 pass / 0 fail / 6 skip` (bổ sung guard seed: `415 / 409 pass`).

### Nhóm 5 — B#14: hardening `restoreStock`

- `restoreStock` bỏ qua dòng không hợp lệ với lý do `invalid_line` thay vì throw toàn bộ.
- `orderRestockService` coi các lý do skip khác `already_restored` là thất bại; log chỉ `ly_do=` và không in SKU/product id.
- Bổ sung test idempotency và skip trong `test/order.cancel.test.js`.
- Test: `410 / 404 pass / 0 fail / 6 skip`.

### Nhóm 6 — #12: whitelist response giỏ hàng và khóa contract user

- `src/utils/cartItems.js`: thêm `toCartItemResponse`/`toCartItemsResponse`.
- Cart item response chỉ còn `id`, `product`, `sku`, `size`, `color`, `qty`, `unitPrice` và optional `unavailable`/`priceStale`.
- `cart.route.js`: dùng serializer cho GET, POST, PUT, DELETE item; route merge vẫn trả thô.
- Khóa contract test: public user 8 key, admin user 7 key, cart item không còn `_id`/`mergedAt`/`mergedFrom`.
- Test clean: `411 / 405 pass / 0 fail / 6 skip`.
- Ghi nhận: một lần chạy full test gặp `MongooseServerSelectionError` của MongoMemoryServer làm 17 test `category.api` bị skip; chạy lại file riêng và full rerun đều pass. Không phải lỗi logic.

### Nhóm 7 — #13: bỏ index prefix dư thừa của Product

- Đo bằng `explain('executionStats')`: query visibility + sort newest dùng trọn index compound `{ isActive: 1, isDeleted: 1, createdAt: -1, _id: -1 }`, không `COLLSCAN`, không `SORT`.
- Xóa index prefix `{ isActive: 1, isDeleted: 1 }` khỏi `src/model/Products.js`.
- Cập nhật test `query.explain.test.js`, `product.query-optimization.test.js` để khóa việc index prefix không còn và query vẫn dùng compound.
- Test: `415 / 409 pass / 0 fail / 6 skip`.

### Rà soát bổ sung sau Group 4

- `restoreStock`: khi marker đã tồn tại nhưng filter `$ne` làm `matchedCount = 0`, dùng `Product.exists` để phân biệt `already_restored` với `unavailable`; tránh retry báo lỗi sai.
- `isValidObjectId`: dùng `mongoose.isObjectIdOrHexString` để chặn cả chuỗi 12 ký tự không phải ObjectId hợp lệ.
- `toCartItemResponse`: đọc cờ `unavailable`/`priceStale` từ subdocument gốc vì `toObject()` của Mongoose bỏ field tạm; trước đó API thật không trả cờ dù `unavailableCount` vẫn đếm.
- `restoreCancelledOrderStock`: đơn `cancelled` không có item vẫn được đánh dấu `stockRestoredAt` (không phụ thuộc `$size: 0`).
- Bổ sung test hồi quy cho retry marker, id 12 ký tự, cờ unavailable trên subdocument và đơn không có item.
- Kết quả test bổ sung: `cart.api` 13/13 pass, `order.cancel` 12/12 pass. Lần chạy full sau bổ sung bị `EACCES: permission denied 127.0.0.1` khi supertest bind cổng trên Windows ở nhiều suite; không có assertion fail. Lần full sạch gần nhất trước bổ sung là 415/409 pass.

---

## 4. Ghi chú bàn giao

### Dev 1

- `src/model/Order.js` có thêm field `stockRestoreLines` (thuộc thay đổi nhóm 1). Cần Dev 1 rà soát vì đây là file schema do Dev 1 phụ trách.

### Dev 3 / Dev 4

- Cart item response đã đổi sang whitelist; client không còn nhận `_id`, `mergedAt`, `mergedFrom`.
- Cart summary có thêm `unavailableCount`; cart item có thêm `unavailable` và `priceStale`.
- Contract public/admin user đã được khóa bằng test, cần đối chiếu lại nếu frontend/Postman đang đọc field ngoài danh sách.

### Vận hành production

- Schema đã bỏ index Product `{ isActive: 1, isDeleted: 1 }`; script index **không tự drop** index.
- Trước khi gỡ index cũ trên production, chạy `explain('executionStats')` cho query danh sách mặc định để xác nhận không `COLLSCAN`/`SORT`.
- Sau đó gỡ index cũ thủ công trên Atlas/`mongosh`; không thêm script xóa index tự động.
- Seed production cần đặt `SEED_CONFIRM=<dbName>` và mật khẩu seed tối thiểu 12 ký tự qua env; không dùng mật khẩu hardcode cũ.

---

## 5. Phạm vi và việc còn lại

- Đã push nhánh; chưa tạo PR (máy không có `gh` CLI).
- Không sửa `.env`, `src/views/**`, auth/profile, `decrementStock`.
- Không xử lý ERD sign-off, raw Postman T3/T4, mapping report ID ngoài phạm vi docs, log `connectDB`, dashboard admin-only.
- Không xoay vòng/kiểm tra `.env` production và các khuyến nghị ngoài phạm vi #12/#13.
