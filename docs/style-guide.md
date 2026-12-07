# Style guide ABMT-SHOP

Chỉ liệt kê những gì có thật trong repo. Nguồn chính: `src/public/css/app.css` (file:line ghi kèm).
Không có design token cho typography/khoảng cách: các giá trị dưới đây là giá trị đang dùng trực tiếp trong CSS.

## 1. Typography

| Token | Giá trị | Nơi dùng |
| --- | --- | --- |
| Font chính | `'Be Vietnam Pro', 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif` | `src/public/css/app.css:41` |
| Font self-host | Be Vietnam Pro, woff2 latin + vietnamese, `font-display: swap` | `src/public/css/app.css:57-118` |
| Cỡ chữ gốc | `14px` | `html { font-size: 14px }` - `src/public/css/app.css:39` |
| Line-height body | `1.5` | `src/public/css/app.css:42` |
| Cỡ chữ nút | `14px`, weight 500 | `.btn` - `src/public/css/app.css:218` |
| Cỡ chữ badge | `11px`, weight 500 | `.badge` - `src/public/css/app.css:603` |
| Cỡ chữ card title | `16px`, weight 600 | `.card-title` - `src/public/css/app.css:628` |
| Cỡ chữ toast | `16px`, weight 500; `15px` dưới 768px | `src/public/css/app.css:932`, `959` |

Không có biến `--font-*` hay `--text-*`; không có type scale dùng chung.

## 2. Màu

Tất cả từ `:root` - `src/public/css/app.css:5-23`:

| Biến | Giá trị | Dòng |
| --- | --- | --- |
| `--canvas` | `#FDFCF9` | 5 |
| `--surface` | `#FFFEFC` | 6 |
| `--ink` | `#2A2F36` | 7 |
| `--ink-strong` | `#14181D` | 8 |
| `--ink-soft` | `#3D434B` | 9 |
| `--muted` | `#6B7280` | 10 |
| `--line` | `#EFEBE3` | 11 |
| `--line-strong` | `#D9D4C9` | 12 |
| `--accent` | `#8FB9A8` | 13 |
| `--accent-deep` | `#4E7F6D` | 14 |
| `--mint` | `#EEF6F1` | 15 |
| `--peach` | `#FCF1E8` | 16 |
| `--sky` | `#EBF3FA` | 17 |
| `--lilac` | `#F1EEF8` | 18 |
| `--sand` | `#EFE9DC` | 19 |
| `--footer` | `#D5E8DC` | 20 |
| `--footer-line` | `#B7D1C2` | 21 |
| `--footer-ink` | `#3E4F46` | 22 |
| `--danger` | `#C0564B` | 23 |
| `--ring` | `rgba(143, 185, 168, 0.3)` | 29 |
| `--ring-danger` | `rgba(192, 86, 75, 0.3)` | 30 |

Màu nền body: `var(--canvas)`, chữ `var(--ink)` - `src/public/css/app.css:43-44`.

## 3. Khoảng cách

Không có biến spacing. Các giá trị lặp lại trong component:

| Giá trị | Ví dụ |
| --- | --- |
| `8px` | gap trong `.btn` (`app.css:217`), `.check` (`app.css:592`) |
| `12px` | padding toast (`app.css:924`), gap toast (`app.css:923`) |
| `14px` | padding input (`app.css:559`), padding toast (`app.css:924`) |
| `16px` | padding `.card` (`app.css:620`), padding container mobile (`app.css:199`) |
| `18px` | padding toast ngang (`app.css:924`), padding `.btn-sm` (`app.css:517`) |
| `20px` | padding `.card-lg` (`app.css:621`), radius toast (`app.css:929`) |
| `22px 16px` | gap `.grid-2/3/4` (`app.css:636`) |
| `24px` | padding container từ 768px (`app.css:210`) |
| `28px` | padding ngang `.btn` (`app.css:216`) |

## 4. Bo góc

| Biến | Giá trị | Dòng |
| --- | --- | --- |
| `--r-pill` | `999px` | `app.css:24` |
| `--r-lg` | `24px` | `app.css:25` |
| `--r-md` | `20px` | `app.css:26` |
| `--r-field` | `12px` | `app.css:27` |
| `--r-sm` | `10px` | `app.css:28` |

## 5. Đổ bóng

| Tên | Giá trị | Nơi dùng |
| --- | --- | --- |
| `--shadow-toast` | `0 8px 24px rgba(42,47,54,.12)` | khai báo `app.css:31`, dùng `app.css:1724` |
| Toast | `0 12px 32px rgba(42,47,54,.08)` | `.toast` - `app.css:930` |
| Focus ring | `0 0 0 3px var(--ring)` | `.select:focus-visible` - `app.css:577` |
| Focus ring lỗi | `0 0 0 3px var(--ring-danger)` | `.is-invalid ...` - `app.css:589` |

## 6. Component

### `.btn` - `app.css:214`

```html
<a class="btn btn-primary" href="/catalog">Mua ngay</a>
<button class="btn btn-ghost btn-sm" type="button">Hủy</button>
```

Biến thể có thật: `.btn-primary` (220), `.btn-ghost` (505), `.btn-soft` (508), `.btn-dark` (511),
`.btn-danger` (514), `.btn-sm` (517), `.btn-block` (518), `.btn-icon` (520).

### `.input` / `.select` / `.textarea` - `app.css:558`

```html
<input class="input" type="email" name="email" placeholder="Email">
<select class="select" name="sort"><option>Mới nhất</option></select>
<textarea class="textarea" name="note"></textarea>
```

Trạng thái: `.is-invalid` (585), `[aria-invalid="true"]` (1621).

### `.badge` - `app.css:601`

```html
<span class="badge badge-sale">-20%</span>
<span class="badge badge-soft">Mới</span>
```

Biến thể: `.badge-sale` (606), `.badge-soft` (607), `.badge-outline` (608), `.badge-danger` (609).

### `.card` - `app.css:620`

```html
<article class="card">
  <h2 class="card-title">Đơn hàng</h2>
  <p class="card-text">Nội dung ngắn.</p>
  <a href="/orders">Xem tất cả</a>
</article>
```

Biến thể: `.card-lg` (621), `.card-mint` (622), `.card-peach` (623), `.card-sky` (624),
`.card-lilac` (625), `.card-sand` (626), `.card-hover` (632).

### `.grid-2` - `app.css:636`

```html
<div class="grid-2">
  <div class="card">A</div>
  <div class="card">B</div>
</div>
```

Từ 768px mới chia 2 cột (`app.css:637-641`); mobile là 1 cột.

## 7. Partial trong `src/views/partials`

- `header.ejs`, `footer.ejs`, `flash.ejs`, `back-button.ejs`, `scroll-top.ejs`
- `product-card.ejs`, `product-art.ejs`, `product-reviews.ejs`
- `account-sidebar.ejs`, `notification-bell.ejs`, `notification-list.ejs`
- `chat-widget.ejs`, `phone-verify-modal.ejs`, `svg-sprite.ejs`
- `admin/shell-start.ejs`, `admin/shell-end.ejs`, `admin/chart-data.ejs`,
  `admin/return-detail-panel.ejs`, `admin/styles-categories.ejs`, `admin/styles-orders.ejs`,
  `admin/styles-users.ejs`

## 8. Breakpoint (lấy từ media query thật trong `app.css`)

- `min-width`: 400, 600, 640, 700, 768, 900, 1000, 1024, 1280px
- `max-width`: 420, 479.98, 560, 599.98, 699.98, 767.98, 899.98, 999.98px
- Điều kiện khác: `(hover: hover) and (pointer: fine)`, `(prefers-reduced-motion: reduce)`

## 9. Flash và toast

- Flash server-render: `src/views/partials/flash.ejs` render `.flash-message[data-flash][data-type]`,
  style tại `app.css:1241`; lỗi dùng `--peach` + `--danger` (`app.css:1246`).
- Toast động: `#toast-region` (`app.css:892`), `.toast` (`app.css:919`), biến thể
  `.toast-success` / `.toast-error` / `.toast-info` (938-940), nút `.toast-close` (943).

## 10. Gợi ý accessibility

- Giữ `:focus-visible` toàn cục (`app.css:51`), không xóa outline khi thêm component mới.
- Tôn trọng `prefers-reduced-motion` (`app.css:52-54`) cho animation mới.
- Dùng `.sr-only` (`app.css:646`) cho nhãn chỉ dành cho screen reader.
- Ảnh nội dung cần `alt`; ảnh trang trí đặt `alt=""` (ví dụ ảnh trong `product-art.ejs` là SVG trang trí).
- Icon-only button cần `aria-label` (xem nút banner/thumbnail trong view).
- Ảnh cần `width`/`height` hoặc `aspect-ratio` để tránh CLS; ảnh LCP không đặt `loading="lazy"`.

## 11. Token/class không dùng ở đâu (quét `src/views`, `src/public/js`, `src/routes`)

- Biến CSS: không có (mọi biến trong `:root` đều được dùng).
- Class khai báo trong `app.css` nhưng không xuất hiện trong view/JS/route:
  `address-form, admin-brand, admin-empty, admin-form-actions, admin-form-page, admin-layout,
  admin-list, admin-list-item, admin-list-main, admin-list-sub, admin-list-title, admin-list-value,
  admin-main, admin-menu-btn, admin-panel, admin-panel-head, admin-panel-link, admin-panel-note,
  admin-panel-title, admin-scrim, admin-shell, admin-topbar, badge-count, btn-delete, btn-icon,
  card-footer, card-hover, card-lg, card-lilac, card-mint, card-peach, card-sand, card-sky,
  carousel-arrow-visible, catalog-empty, category-thumb, chart-box, chart-grid, chart-section,
  chart-wrapper, checkout-btn, checkout-note, dialog-overlay, error-message, field-row,
  form-group, form-label, form-section, form-section-head, form-section-note, form-section-title,
  grid-1-mobile, grid-2, grid-3, grid-4, is-out-of-stock-btn, metric-card, metric-grid,
  metric-label, metric-value, modal-backdrop, modal-overlay, note-cnt, note-head, note-wrapper,
  order-lines, payment-methods, prefer-reduced-motion, qty-input, review-author, review-head,
  review-item, review-list, review-stars, review-text, sb-overlay, sidebar-toggle, span-two,
  stat-card, stats-grid, sticky, svg-icon, text-center, text-muted`
  (84 class trên 557 class khai báo; có thể do class được ghép động từ dữ liệu, hoặc dùng ở
  `admin.css`/`shop.css` - đã kiểm tra chéo 3 nguồn view/JS/route).
