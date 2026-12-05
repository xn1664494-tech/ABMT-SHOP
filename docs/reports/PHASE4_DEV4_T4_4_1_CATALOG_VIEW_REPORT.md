# T4-4-1 — View catalog và chi tiết sản phẩm — Báo cáo (Dev 4, Phase 4)

| Mục | Giá trị |
|---|---|
| Mã công việc | `T4-4-1` |
| WBS | `02_WBS` — `docs/ABMT_Phan_chia_cong_viec.xlsx` (dòng `T4-4-1`) |
| Nghiệm thu | `GET /catalog` lọc/sắp xếp/phân trang đúng; `GET /products/:slug` hiển thị biến thể, giá, hướng dẫn size, sản phẩm liên quan |
| Deliverable | View + test + báo cáo |
| Phụ thuộc | `T4-2-1` (lọc), `T4-2-2` (phân trang), `T4-2-3` (tối ưu query) |
| Branch | View catalog/chi tiết sản phẩm (đã merge vào `main`) |
| Base kiểm chứng | `main` @ `a80db59` (2026-12-06) |

---

## 1. Phạm vi

Hai trang mua sắm công khai:

1. **Catalog** `GET /catalog` — lọc theo danh mục, khoảng giá, keyword, size, color, inStock, material; sắp xếp; phân trang; tính khoảng giá; điều hướng danh mục cha/con; trang "Sản phẩm mới".
2. **Chi tiết** `GET /products/:slug` — thông tin sản phẩm, biến thể (size/màu/SKU/tồn/giá), hướng dẫn chọn size theo danh mục, sản phẩm liên quan, nút thêm vào giỏ.

## 2. Bằng chứng mã nguồn

| File | Vai trò |
|---|---|
| `src/routes/pages/shop.js:71` | `GET /catalog`: dựng filter, khoảng giá (swap min/max), danh mục, `ProductsServices.list`, render `pages/catalog`; danh mục không tồn tại → `404`. |
| `src/routes/pages/shop.js:245` | `GET /products/:slug`: tìm theo slug (active, chưa xóa), 404 nếu thiếu; biến thể; size guide; sản phẩm liên quan; render `pages/product-detail`. |
| `src/services/ProductsServices.js` | `list`: validate filter, escape regex, `$elemMatch` size+color+stock>0, sort, phân trang, `lean`. |
| `src/utils/productPresentation.js` | Giá bán/giá niêm yết, nhãn mới/sale. |
| `src/config/sizeGuides.js` | `resolveSizeGuide` (theo danh mục cha/con), `filterGuideSizes` (chỉ size có sẵn). |
| `src/views/pages/catalog.ejs` | `#filter-form`, sort select, lưới sản phẩm, phân trang, drawer lọc. |
| `src/views/pages/product-detail.ejs` | Giá, biến thể (`variants-data` JSON escape `<`), `#add` kèm `data-total-stock`, bảng size guide, khối liên quan. |
| `src/views/partials/product-card.ejs` | Thẻ sản phẩm dùng chung. |

## 3. Hành vi kiểm chứng được

- Filter rỗng không tự thêm điều kiện `isActive/isDeleted` (service trung lập); route công khai tự lọc active.
- `category` sai định dạng → `400`; danh mục không tồn tại → `404`.
- Khoảng giá: `minPrice > maxPrice` được hoán đổi; lọc giá áp trên giá bán thực tế.
- `size`/`color` dùng `$elemMatch` kèm `stock > 0`; nhiều size/color dùng `$in` trong cùng `$elemMatch`.
- Keyword được escape regex, tìm trên `name`/`description`; quá dài → `400`.
- Phân trang mặc định page 1 limit 20; limit vượt trần bị ép; sort mặc định `newest` + tie-breaker `_id`.
- Query danh sách dùng index compound và trả plain object (`lean`), không kèm `description`.
- Chi tiết: bảng tồn kho được thay bằng hướng dẫn chọn size; size guide lọc theo size sản phẩm có; sản phẩm liên quan ưu tiên cùng danh mục rồi bù sản phẩm khác.

## 4. Bằng chứng test (base `a80db59`)

### 4.1. Test kiểm tra view (assert HTML)

| File | Số test | Nội dung |
|---|---:|---|
| `test/product.api.test.js` | 2 (trong 31) | Render trực tiếp `GET /catalog` và `GET /products/:slug`. |
| `test/product-detail.view.test.js` | 1 | Trang chi tiết thay bảng tồn kho bằng hướng dẫn chọn size. |
| `test/catalog.view.test.js` | 2 | WS3: render catalog + filter/sort/selected/pagination, và `404` khi danh mục không tồn tại. |

### 4.2. Test backend liên quan

| File | Số test | Nội dung |
|---|---:|---|
| `test/product.filter.test.js` | 17 | `T4-2-1`/`T4-4-3`: escape regex, category, giá, keyword, size+color, gộp filter. |
| `test/product.pagination.test.js` | 8 | `T4-2-2`: mặc định, skip, trần limit, sort, lỗi sort. |
| `test/product.query-optimization.test.js` | 6 | `T4-2-3`: index compound, shape `lean`, serializer tồn kho. |
| `test/size-guide.test.js` | 5 | 5 nhóm size, resolve theo danh mục, lọc theo size có sẵn. |
| `test/category.cache.test.js` | 7 | `T7-2-3`: cây danh mục cho mega menu/catalog, cache + invalidate. |
| `test/product.api.test.js` | 29 (31 - 2 render; 1 skip CSRF) | Lọc size+color, phân trang/sort, các API còn lại. |
| `test/integration/catalog.integration.test.js` | 3 | `IT-CATEGORY`, `IT-PRODUCT`, `IT-SKU-UNIQUE` trên MongoDB thật. |

Tất cả pass trên HEAD (xem `docs/reports/artifacts/WS0-2026-12-06/npm-test.txt` và `npm-test-integration.txt`); 1 skip ở `product.api.test.js` là CSRF cố ý, đã phủ bởi `auth.csrf.test.js`.

Tổng **78 test** = 17 + 8 + 6 + 1 + 5 + 7 + 31 + 3: trong đó **3 test view** (2 render ở `product.api` + 1 ở `product-detail.view`) và **75 test backend** (17 + 8 + 6 + 5 + 7 + 29 + 3). WS3 bổ sung thêm **2 test view** trong `test/catalog.view.test.js` (mục 7), nên tổng bằng chứng hiện tại là **80 test = 5 view + 75 backend**.

## 5. Ảnh chụp giao diện

Không kèm ảnh chụp theo quyết định của nhóm; bằng chứng là mã nguồn + test.

- Mã nguồn: `src/routes/pages/shop.js`, `src/services/ProductsServices.js`, `src/views/pages/catalog.ejs`, `src/views/pages/product-detail.ejs`.
- Test: `test/product.filter.test.js`, `test/product.pagination.test.js`, `test/product.query-optimization.test.js`, `test/product-detail.view.test.js`, `test/size-guide.test.js`, `test/category.cache.test.js`, `test/product.api.test.js`, `test/catalog.view.test.js`, `test/integration/catalog.integration.test.js`.

## 6. Kết luận

Catalog và chi tiết sản phẩm có mã nguồn đầy đủ, được phủ bởi **75 test backend** và **5 test view** (3 trong 78 test gốc + 2 test WS3), tất cả đều xanh trên HEAD. Deliverable **Đạt**; không kèm ảnh chụp theo quyết định của nhóm, bằng chứng là mã nguồn + test nêu ở mục 5.

## 7. Bổ sung WS3 (2026-12-06)

Đã thêm `test/catalog.view.test.js` (2 test) để phủ trực tiếp phần HTML của DoD "render + filter + phân trang":

1. `GET /catalog?category=ao-thun&size=M&color=Den&inStock=1&minPrice=100000&maxPrice=500000&page=2&sort=price_asc`: assert `200`, tên sản phẩm được render, có `nav.pagination`, trang 2 là `is-current`/`aria-current`, link `page=1` và `page=3`, các option bộ lọc/sort được `selected`, input giá hiển thị đúng; đồng thời assert `ProductsServices.list` nhận đúng bộ filter (category, size, color, inStock, min/maxPrice, page, sort).
2. `GET /catalog?category=khong-ton-tai`: assert `404`.

Giới hạn minh bạch: test stub `ProductsServices.list` để kiểm tra route + EJS (hành vi lọc/phân trang thật đã được phủ ở `product.filter`, `product.pagination`, `product.api` với MongoDB).

Kết quả chạy thật (MongoDB test riêng, override `MONGODB_URI_TEST`/`TEST_MONGODB_URI`):

- `npm test`: **508 test, 502 pass, 0 fail, 6 skip**, 226047.9737 ms.
- `npm test -- --test-concurrency=1`: **508 test, 502 pass, 0 fail, 6 skip**, 231221.3326 ms.
- Baseline trước WS3: 501 test, 495 pass, 0 fail, 6 skip → +7 test mới, không hồi quy.

Minh chứng: `docs/reports/artifacts/WS3-2026-12-06/npm-test.txt` và `npm-test-concurrency1.txt`. Không thay đổi file nào trong `src/`.
