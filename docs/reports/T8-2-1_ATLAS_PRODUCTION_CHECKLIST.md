# T8-2-1 — Atlas Production Checklist / Ops Handoff

Tài liệu này là checklist vận hành cho production Atlas. **Không tự chạy lệnh có ghi DB thật** nếu chưa có phê duyệt, backup, và xác nhận `MONGODB_URI` trỏ đúng `abmt_shop_prod`.

> **Ngoài phạm vi:** dự án hiện chạy local, không deploy production. Các mục Render/Railway dưới đây chỉ giữ làm tài liệu tham khảo.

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
- **Không dùng `scripts/seed.js` trên production**: seed có hành vi xóa/tạo dữ liệu mẫu và guard từ chối dbName chứa `prod`.

Sau khi chạy, xác minh trên Atlas/`mongosh`:
- Cart có TTL index `expiresAt` với `expireAfterSeconds: 0`.
- Order có index `{ status: 1, paymentStatus: 1, expiresAt: 1 }`.
- Các unique index quan trọng tồn tại (User email, Category slug, Product slug/variant SKU...).
- Product còn index compound `{ isActive: 1, isDeleted: 1, createdAt: -1, _id: -1 }`.

**Index prefix Product cần gỡ tay trên production:** schema đã bỏ index `{ isActive: 1, isDeleted: 1 }` vì compound phía trên phục vụ cả filter lẫn sort. Script index không drop index. Trước khi gỡ, chạy `explain('executionStats')` cho query danh sách mặc định để xác nhận không còn `COLLSCAN`/`SORT`; sau đó drop index cũ thủ công trên Atlas/`mongosh` (không thêm script tự động).

## 8) Bàn giao cho Dev 1 (T8-1-1)

- Gửi `MONGODB_URI` production qua kênh riêng tư (vault/secret channel), không gửi chat nhóm, không commit.
- Xác nhận `.env` được gitignore; không đưa credential thật vào PR/tài liệu.
- Ghi rõ các giá trị env cần set: `NODE_ENV=production`, `MONGODB_URI`, `JWT_SECRET`, `ACCOUNT_VAULT_SECRET`, `APP_ORIGIN`, `ORDER_PENDING_TTL_MINUTES` (nếu muốn khác mặc định 30), và các secret liên quan webhook/rate limit.

## 9) Seed admin & kiểm tra tồn kho đồng thời (T8-2-2)

Tooling production riêng, xem `docs/reports/T8-2-2_SEED_AND_PROD_CHECK.md`:

```bash
npm run seed:prod -- --confirm-production --db-name=<dbName>
npm run check:prod:concurrency -- --confirm-production --db-name=<dbName>
```

- `seed:prod` **chỉ upsert admin**; bắt buộc `PROD_ADMIN_EMAIL`, `PROD_ADMIN_PASSWORD` (≥12 ký tự), `PROD_SEED_CONFIRM=<dbName>`. Không seed catalog, không xóa dữ liệu khác.
- `check:prod:concurrency` bắt buộc thêm `PROD_CONCURRENCY_CONFIRM=1`, `JWT_SECRET`, `APP_ORIGIN`; tạo dữ liệu thử có marker, assert `1×201 / 19×409 / stock=0 / orders=1`, cleanup theo đúng ID đã tạo, ghi artifact `docs/reports/artifacts/T8-2-2/`.
- **Không dùng `scripts/seed.js`** (xóa/tạo category/product; password lấy từ env và guard từ chối DB production) và **không dùng `npm run test:concurrency:evidence`** (đọc `.env.test`, yêu cầu DB name chứa `test`, artifact `T7-2-1`) cho production.
- Chạy cả hai chỉ sau phê duyệt/backup và khi xác nhận `MONGODB_URI` trỏ đúng DB production; script fail-fast nếu `--db-name` hoặc confirm env không khớp.

## 10) Rủi ro cần ghi nhận

- `0.0.0.0/0` trên Atlas làm tăng bề mặt tấn công nếu credential lộ.
- Thiếu backup tự động trên free tier: cần quy trình `mongodump`/restore thử.
- Quên chạy index migration trên prod khi `autoIndex=false` có thể gây lỗi query/index conflict/thiếu hiệu năng.
- `ORDER_PENDING_TTL_MINUTES` cần chốt giá trị production; tài liệu cũ có chỗ ghi 2h, code mặc định 30 phút. Set env rõ ràng để tránh nhầm.
