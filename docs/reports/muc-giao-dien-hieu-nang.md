# Mục Giao diện + Hiệu năng (bản nháp)

Số hiệu năng lấy từ `docs/reports/artifacts/T7-3-1/before.json` và `after.json` (đo thật bằng
`npm run measure:assets`, Accept-Encoding: gzip). Không có số nào được ước lượng.

## Giao diện

- Checklist responsive theo trang: `docs/reports/artifacts/T8-3-1/ui-checklist.md`
  (360/390/768/1280px x trình duyệt x thiết bị thật). Cột kết quả để trống chờ kiểm tra thật.
- Font: Be Vietnam Pro self-host, `font-display: swap`, preload woff2 đúng
  `as="font" type="font/woff2" crossorigin` ở `src/views/partials/header.ejs:1-2` và
  `src/views/partials/admin/shell-start.ejs:38-39`.
- Ảnh: thêm `width`/`height`, `loading="lazy"`, `decoding="async"` ở các chỗ thiếu
  (`admin-products.ejs`, `order-detail.ejs`, `order-return.ejs`, `admin/return-detail-panel.ejs`).
  Ảnh chính của trang chi tiết sản phẩm và banner đầu trang được tải `eager` + `fetchpriority="high"`
  (không lazy cho LCP).
- Ảnh sản phẩm hiện chỉ là SVG placeholder (~8,7KB cả bộ 25 file SVG), không chuyển định dạng,
  không có số đo hiệu quả nào được bịa.
- Style guide: `docs/style-guide.md`.

[Chèn ảnh chụp giao diện ...]

## Hiệu năng

### Nén và cache tĩnh (trước -> sau)

| Asset | Bytes gốc | Bytes nhận khi gzip (trước) | Bytes nhận khi gzip (sau) | Cache-Control trước | Cache-Control sau |
| --- | ---: | ---: | ---: | --- | --- |
| `/css/app.css` | 119607 | 119607 | 21711 | `public, max-age=0` | `public, max-age=3600` |
| `/css/admin.css` | 35267 | 35267 | 6813 | `public, max-age=0` | `public, max-age=3600` |
| `/css/shop.css` | 42326 | 42326 | 6947 | `public, max-age=0` | `public, max-age=3600` |
| `/js/form-draft.js` | 23737 | 23737 | 5299 | `public, max-age=0` | `public, max-age=3600` |
| `/js/ui.js` | 9187 | 9187 | 2747 | `public, max-age=0` | `public, max-age=3600` |
| `/fonts/be-vietnam-pro-latin-400.woff2` | 21168 | 21168 | 21168 | `public, max-age=0` | `public, max-age=2592000` |
| `/images/banner/banner-01.png` | 1577192 | 1577192 | 1577192 | `public, max-age=0` | `public, max-age=2592000` |
| `/images/placeholder/banner.svg` | 367 | 367 | 367 | `public, max-age=0` | `public, max-age=2592000` |

- Gzip chỉ áp dụng cho nội dung dạng text và trên ngưỡng 1KB của `compression`; font woff2 và ảnh
  PNG vốn đã nén nên không giảm thêm. SVG 367B dưới ngưỡng nên chưa được nén.
- Không làm brotli: gói `compression` chỉ hỗ trợ gzip/deflate.
- Cache: chọn phương án (a) - css/js `max-age=3600` + ETag; ảnh/font `max-age=2592000`.
  Không dùng `immutable` cho css/js vì tên file cố định.

### Minify CSS/JS

`npm run build:assets` (esbuild) minify 39 file css/js:

| | Trước | Sau |
| --- | ---: | ---: |
| Tổng CSS + JS | 596722 B | 377575 B |

Giảm 36,7%. Dev vẫn dùng file gốc; production phục vụ bản `.min` qua `viewEngine`
(`NODE_ENV=production`), không phải sửa view.

> Dev 1 cần chạy `npm run build:assets` trước khi deploy production, nếu không sẽ phục vụ file gốc.

### Lighthouse

T8-3-2 chỉ đo được sau khi Dev 1 deploy (T8-1-1). Hướng dẫn: `docs/reports/lighthouse-guide.md`.
Toàn bộ số Lighthouse hiện là **"chưa đo"**.

| Trang | Performance | Accessibility | Best Practices | SEO | LCP | CLS | TBT |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Home | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo |
| Catalog | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo |
| Detail | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo |
| Cart | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo |
| Checkout | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo |

[Chèn ảnh chụp Lighthouse ...]
