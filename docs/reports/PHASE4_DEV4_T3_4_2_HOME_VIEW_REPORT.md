# T3-4-2 — View trang chủ — Báo cáo (Dev 4, Phase 4)

| Mục | Giá trị |
|---|---|
| Mã công việc | `T3-4-2` |
| WBS | `02_WBS` — `docs/ABMT_Phan_chia_cong_viec.xlsx` (dòng `T3-4-2`) |
| Nghiệm thu | `GET /` render trang chủ đúng dữ liệu: danh mục, sản phẩm mới nam/nữ, khuyến mãi, bán chạy |
| Deliverable | View + test + báo cáo |
| Phụ thuộc | `T3-2-1` (danh mục), `T4-2-1` (lọc sản phẩm) |
| Branch gốc | `feature/T3-4-2-home-view` (PR #66) |
| Base kiểm chứng | `main` @ `a80db59` (2026-12-06) |

---

## 1. Phạm vi và luồng thực thi

`GET /` do `src/routes/pages/home.js:8` gắn thẳng vào `HomeController.index`. Controller dựng dữ liệu song song rồi render `pages/home`:

1. `getRootChildren('nam')` và `getRootChildren('nu')`: lấy danh mục gốc + tối đa 6 danh mục con (đang hiển thị).
2. `latest`: 8 sản phẩm active mới nhất → khối "bán chạy/best seller".
3. `saleProducts`: quét sản phẩm active có giá giảm (`isSaleProduct`) → tối đa 8 thẻ sale.
4. `productsNewMen` / `productsNewWomen`: 4 sản phẩm mới nhất trong cây danh mục nam/nữ.
5. `categories`: 2 nhóm nam/nữ kèm link con `/catalog?category=<slug>`.
6. `vouchers`: dùng bộ fallback tĩnh `getFallback()`.

## 2. Phát hiện: có hai implementation, chỉ một được route dùng

Có **hai** cách dựng dữ liệu trang chủ trong `src/`:

| File | Trạng thái |
|---|---|
| `src/controllers/HomeController.js` | **Đang dùng** — được `routes/pages/home.js:8` gọi trực tiếp. |
| `src/services/homeService.js` | **Không được route nào dùng** — không tìm thấy tham chiếu trong `src/`, `views/`, `scripts/`. Chỉ `test/soft-delete.plugin.test.js:8,176,194` require và gọi `homeService.getNavCategories()` để kiểm tra lọc danh mục đã xóa mềm. |

Kết quả grep toàn bộ `src/`, `test/`, `scripts/`, `views/` cho `homeService`:
- `test/soft-delete.plugin.test.js:8` — `require('../src/services/homeService')`
- `test/soft-delete.plugin.test.js:176` — test `homeService chi tra danh muc chua xoa`
- `test/soft-delete.plugin.test.js:194` — gọi `homeService.getNavCategories()`
- Không có kết quả trong `src/`, `views/`, `scripts/`.

Hệ quả: hành vi trang chủ thực tế là của `HomeController` (voucher tĩnh, best seller = sản phẩm mới nhất, `productsSale` lọc theo `presentation.isSaleProduct`). `homeService` không phục vụ route nào nhưng **không phải dead code hoàn toàn** (được test soft-delete dùng). Báo cáo ghi nhận theo implementation đang chạy; **không sửa `src/`**. Đề xuất tách riêng: hoặc wire `homeService` thay thế, hoặc chuyển test sang kiểm tra trực tiếp helper tương ứng.

## 3. Bằng chứng mã nguồn

| File | Vai trò |
|---|---|
| `src/routes/pages/home.js:8` | Mount `GET /` → `HomeController.index`. |
| `src/controllers/HomeController.js:70` | `index`: `Promise.all` danh mục nam/nữ + latest, tính sale, new, render `pages/home`. |
| `src/controllers/HomeController.js:8` | `buildCard`: shape thẻ `name/slug/image/categorySlug/price/salePrice/isNew/outOfStock`. |
| `src/controllers/HomeController.js:24` | `getRootChildren`: danh mục gốc + con, giới hạn 6. |
| `src/controllers/HomeController.js:34` | `getNewProducts`: lọc theo cây danh mục, sort `createdAt` mới nhất. |
| `src/utils/productPresentation.js` | `getSellingPrice/getListPrice/isNewProduct/isSaleProduct` quyết định giá và nhãn. |
| `src/views/pages/home.ejs` | Khung trang chủ: hero, voucher, danh mục, 4 khối sản phẩm. |
| `src/views/partials/product-card.ejs` | Render thẻ sản phẩm dùng chung. |

## 4. Test tương ứng

| File test | Số test của **cả file** | Liên quan |
|---|---:|---|
| `test/product.query-optimization.test.js` | 6 | Serializer tính `inStock`/`totalStock` mà `buildCard` dùng để gắn `outOfStock`. |
| `test/product.api.test.js` | 31 (1 skip CSRF) | `GET /catalog`, `GET /products/:slug` render — **không** phải `/`. |
| `test/category.cache.test.js` | 7 | Dữ liệu danh mục (nguồn cho khối danh mục trang chủ). |

Cả 3 con số trên là **số test của toàn file**, không phải test dành riêng cho view trang chủ; không file nào gọi `GET /`. Khoảng trống này đã được bổ sung ở WS3 bằng `test/home.view.test.js` (stub model/service, gọi `GET /`, assert `200` + sự hiện diện các khối `productsNewMen`, `productsNewWomen`, `productsSale`, `productsBestSeller`; chi tiết ở mục 7).

Kết quả `npm test` tại `docs/reports/artifacts/WS0-2026-12-06/npm-test.txt`: 495 pass / 0 fail / 6 skip (6 skip là CSRF cố ý, không liên quan trang chủ).

## 5. Ảnh chụp giao diện

Không kèm ảnh chụp theo quyết định của nhóm; bằng chứng là mã nguồn + test.

- Mã nguồn: `src/controllers/HomeController.js`, `src/routes/pages/home.js`, `src/views/pages/home.ejs`.
- Test: `test/home.view.test.js` (1 test `GET /`, bổ sung ở WS3).

## 6. Kết luận

Trang chủ có implementation đang chạy rõ ràng (`HomeController`) và view đầy đủ; test tự động cho `GET /` đã được bổ sung ở WS3 (`test/home.view.test.js`). Trạng thái đề xuất: **Đạt**; không kèm ảnh chụp theo quyết định của nhóm, bằng chứng là mã nguồn + test nêu ở mục 5.

## 7. Bổ sung WS3 (2026-12-06)

Đã thêm `test/home.view.test.js` (1 test) gọi trực tiếp `GET /` với model Category/Product giả lập (không kết nối DB), assert `200` và sự hiện diện của đủ các khối: `#section-new-men`, `#section-new-women`, `#section-sale`, `#section-bestseller`, `#section-vouchers`, `#section-categories`; đồng thời assert tên sản phẩm seed và mã voucher `GIAM30K` được render.

Giới hạn minh bạch: test dùng dữ liệu giả qua `installFakeModel` (mảng khai báo trong file), **không dùng script seed thật**; vì vậy test chỉ chứng minh route + EJS render đúng dữ liệu được đưa vào, **không** chứng minh dữ liệu lấy từ MongoDB thật (phần query nằm ở `HomeController` và chưa có integration test riêng cho `/`).

Nguồn seed: test **không** đọc từ DB. Mảng `categories` (2 danh mục gốc + 2 danh mục con) và `products` (3 sản phẩm) được khai báo ngay trong `test/home.view.test.js`, rồi cài qua `installFakeModel` cho `src/model/Category` và `src/model/Products` (từ `test/support/fakeCartModels.js`). Voucher `GIAM30K` là dữ liệu render sẵn của view/controller, không phải bản ghi DB.

Chạy riêng file 3 lần liên tiếp (`node --require ./scripts/dns-fix.js --test --test-concurrency=1 test/home.view.test.js`), kết quả cả 3 lần: **1 test, 1 pass, 0 fail, 0 skip, exit 0** (duration_ms lần lượt 2918.2939 / 4170.4371 / 3870.4425).

Kết quả chạy thật (MongoDB test riêng, override `MONGODB_URI_TEST`/`TEST_MONGODB_URI`):

- `npm test`: **508 test, 502 pass, 0 fail, 6 skip**, 226047.9737 ms.
- `npm test -- --test-concurrency=1`: **508 test, 502 pass, 0 fail, 6 skip**, 231221.3326 ms.
- Baseline trước WS3: 501 test, 495 pass, 0 fail, 6 skip → +7 test mới, không hồi quy.

Minh chứng: `docs/reports/artifacts/WS3-2026-12-06/npm-test.txt` và `npm-test-concurrency1.txt`. Không thay đổi file nào trong `src/`.
