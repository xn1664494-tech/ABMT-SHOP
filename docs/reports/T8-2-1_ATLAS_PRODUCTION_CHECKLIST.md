# T8-2-1 — Atlas Production Checklist / Ops Handoff

Tài liệu này là checklist vận hành cho production Atlas. **Không tự chạy lệnh có ghi DB thật** nếu chưa có phê duyệt, backup, và xác nhận `MONGODB_URI` trỏ đúng `abmt_shop_prod`.

## 1) Tách production

- Dùng cluster hoặc database riêng, ví dụ `abmt_shop_prod`. Không dùng chung với dev/test.
- Trước khi chạy mọi script, kiểm tra tên DB trong URI và biến môi trường đang trỏ đúng prod.

## 2) Tài khoản quyền tối thiểu

- Tạo database user riêng cho app, chỉ quyền `readWrite` trên đúng database production.
- Không dùng `atlasAdmin`, không dùng lại user dev/test.
- Mật khẩu mạnh, ngẫu nhiên; chỉ đặt trong biến môi trường Render/Railway/secret manager. Không commit, không gửi chat nhóm.

## 3) IP Access List

- Ưu tiên chỉ allow IP outbound cố định của nền tảng deploy.
- Nếu nền tảng không có IP cố định, có thể phải mở `0.0.0.0/0`: bắt buộc mật khẩu mạnh và ghi rõ rủi ro vào báo cáo/bàn giao.
- Tự kiểm tra tài liệu IP outbound của nền tảng đã chọn (Render/Railway/...).

## 4) Sao lưu

- Kiểm tra tier Atlas thực tế. Gói free thường không có Cloud Backup/Snapshot tự động.
- Nếu có backup/snapshot: bật và chụp màn hình cấu hình.
- Nếu không có: dùng `mongodump` định kỳ, lưu bản dump ở nơi an toàn ngoài Atlas; ghi rõ giới hạn/RPO trong báo cáo.

## 5) Migrate Cart TTL (`expiresAt`, `expireAfterSeconds: 0`)

Script: `scripts/migrate-cart-ttl-index.js` (idempotent, ưu tiên `collMod`, có verify).

```bash
# Chạy TRƯỚC deploy/restart app có thay đổi liên quan
MIGRATE_CONFIRM=1 npm run migrate:cart-ttl
```

Kỳ vọng: log có `expireAfterSeconds=0` và verify thành công. Không làm mất dữ liệu cart.

## 6) Migrate Order `expiresAt`

Script: `scripts/migrate-order-expires-at.js` (mặc định dry-run, chỉ ghi DB với `--apply`).

```bash
# Dry-run
node scripts/migrate-order-expires-at.js

# Apply sau backup/phê duyệt
node scripts/migrate-order-expires-at.js --apply
```

- Chỉ xử lý đơn `pending/unpaid` thiếu `expiresAt`.
- `expiresAt = createdAt + ORDER_PENDING_TTL_MINUTES * 60_000` (mặc định 30 phút, theo `Order` schema).
- Idempotent; đơn thiếu `createdAt` bị bỏ qua.

## 7) Tạo index production (`autoIndex=false`)

Production tắt `autoIndex` (`src/config/db.js`), nên index mới không tự tạo khi deploy.

Script mới: `scripts/ensure-production-indexes.js`.

```bash
# Chỉ chạy khi đã xác nhận đúng MONGODB_URI production
INDEX_CONFIRM=1 npm run db:indexes:prod
```

- Gọi `createIndexes()` cho các model: User, Category, Products, Cart, Order, Review, AuditLog, PhoneVerification, ProductSalesDaily.
- Không `syncIndexes`, không drop index. Idempotent.
- **Không dùng `scripts/seed.js` trên production**: seed có hành vi xóa/tạo dữ liệu mẫu.

Sau khi chạy, xác minh trên Atlas/`mongosh`:
- Cart có TTL index `expiresAt` với `expireAfterSeconds: 0`.
- Order có index `{ status: 1, paymentStatus: 1, expiresAt: 1 }`.
- Các unique index quan trọng tồn tại (User email, Category slug, Product slug/variant SKU...).

## 8) Bàn giao cho Dev 1 (T8-1-1)

- Gửi `MONGODB_URI` production qua kênh riêng tư (vault/secret channel), không gửi chat nhóm, không commit.
- Xác nhận `.env` được gitignore; không đưa credential thật vào PR/tài liệu.
- Ghi rõ các giá trị env cần set: `NODE_ENV=production`, `MONGODB_URI`, `JWT_SECRET`, `ACCOUNT_VAULT_SECRET`, `APP_ORIGIN`, `ORDER_PENDING_TTL_MINUTES` (nếu muốn khác mặc định 30), và các secret liên quan webhook/rate limit.

## 9) Rủi ro cần ghi nhận

- `0.0.0.0/0` trên Atlas làm tăng bề mặt tấn công nếu credential lộ.
- Thiếu backup tự động trên free tier: cần quy trình `mongodump`/restore thử.
- Quên chạy index migration trên prod khi `autoIndex=false` có thể gây lỗi query/index conflict/thiếu hiệu năng.
- `ORDER_PENDING_TTL_MINUTES` cần chốt giá trị production; tài liệu cũ có chỗ ghi 2h, code mặc định 30 phút. Set env rõ ràng để tránh nhầm.
