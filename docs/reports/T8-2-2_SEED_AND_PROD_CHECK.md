# T8-2-2 — Seed admin & kiểm tra tồn kho đồng thời trên production

Tài liệu mô tả hai script vận hành **mới**, tách biệt khỏi script dev/test. **Trong phạm vi này chưa chạy thật lên production**; artifact thật chỉ được tạo khi có phê duyệt, backup và xác nhận đúng DB.

## 1) Phạm vi và nguyên tắc

- `scripts/seed-production.js`: **chỉ upsert 1 admin** theo `PROD_ADMIN_EMAIL`. Không xóa/tạo category, product, order, cart. Không seed catalog mẫu.
- `scripts/prod-concurrency-stock-check.js`: tạo dữ liệu thử có marker `PROD-CHECK-T8-2-2-<runId>`, gọi `POST /api/orders` 20 request đồng thời, assert CAS tồn kho, sau đó xóa **đúng ID đã tạo**.
- Không dùng `scripts/seed.js` hay `scripts/concurrency-stock-evidence.js` cho production.
  - `seed.js` xóa/tạo lại category/product theo seed key; admin lấy từ `SEED_ADMIN_PASSWORD`, không còn password hardcode.
  - `seedCategories.js` chỉ dùng cho catalog demo; bắt buộc `SEED_CONFIRM=<dbName>` và từ chối DB production.
  - `concurrency-stock-evidence.js` đọc `.env.test`, bắt buộc DB name chứa `test`, ghi artifact `T7-2-1`.
- Production có `autoIndex=false` (`src/config/db.js`). Cả hai script đềuconnect MongoDB với `autoIndex: false` và **không gọi `Model.init()`/`createIndexes()`**. Unique index email phải có sẵn (chạy `npm run db:indexes:prod` theo T8-2-1 trước khi seed).

## 2) Guard chống chạy nhầm

Cả hai script fail-fast **trước khi connect DB** nếu thiếu/sai:

| Guard | `seed:prod` | `check:prod:concurrency` |
| --- | --- | --- |
| `--confirm-production` | bắt buộc | bắt buộc |
| `--db-name=<dbName>` | bắt buộc, phải khớp dbName trong `MONGODB_URI` | bắt buộc, phải khớp dbName trong `MONGODB_URI` |
| `PROD_SEED_CONFIRM=<dbName>` | bắt buộc | bắt buộc |
| `PROD_CONCURRENCY_CONFIRM=1` | – | bắt buộc |
| `PROD_ADMIN_EMAIL` | bắt buộc, không default | – |
| `PROD_ADMIN_PASSWORD` | bắt buộc, tối thiểu 12 ký tự, chỉ từ env | – |
| `PROD_ADMIN_NAME` | tùy chọn, mặc định `admin` | – |
| `MONGODB_URI` | bắt buộc, từ process env | bắt buộc, từ process env |
| `JWT_SECRET`, `APP_ORIGIN` | – | bắt buộc, từ process env |

Script **không đọc `.env.test`** và không nhận password qua tham số dòng lệnh. Log chỉ in dbName và URI đã che credential; artifact không chứa URI/secret/token.

Lưu ý: `check:prod:concurrency` phải `require('../src/app')`, và `src/config/db.js` của ứng dụng gọi `dotenv.config()` khi được nạp. Các guard đọc `process.env` **trước** bước đó và fail-fast nếu thiếu, nhưng vẫn nên chạy từ shell đã set rõ biến môi trường (không dựa vào file `.env` địa phương).

## 3) Lệnh chạy (chỉ sau phê duyệt)

Giả sử dbName production là `abmt_shop_prod`:

```bash
# 1) Seed/upsert admin — password chỉ truyền qua env
PROD_ADMIN_EMAIL=admin@example.com \
PROD_ADMIN_PASSWORD='<mat-khau-manh>' \
PROD_SEED_CONFIRM=abmt_shop_prod \
MONGODB_URI='mongodb+srv://<user>:<pass>@<cluster>.mongodb.net/abmt_shop_prod?...' \
npm run seed:prod -- --confirm-production --db-name=abmt_shop_prod
```

```bash
# 2) Kiểm tra CAS tồn kho trên code ứng dụng chạy locally, trỏ Atlas production
PROD_SEED_CONFIRM=abmt_shop_prod \
PROD_CONCURRENCY_CONFIRM=1 \
JWT_SECRET='<jwt-secret>' \
APP_ORIGIN='https://<domain>' \
MONGODB_URI='mongodb+srv://<user>:<pass>@<cluster>.mongodb.net/abmt_shop_prod?...' \
npm run check:prod:concurrency -- --confirm-production --db-name=abmt_shop_prod
```

Không thêm hai script này vào `npm test`, `test:integration` hay CI mặc định.

## 4) Kiểm tra tồn kho: dữ liệu thử và assert

- Tạo 1 Category `isVisible=false`, 1 Product 1 variant `stock=1`, 20 User `phoneVerified=true`, 20 Cart; mọi tên/slug/SKU/email đều chứa marker `T8-2-2` + `runId`.
- Gửi đồng thời 20 `POST /api/orders` qua `supertest`, cookie `accessToken`, `paymentMethod: 'cod'`, address inline hợp lệ. Không truyền `item` nên checkout xóa cart của user thử.
- Assert: đúng **1 response 201**, **19 response 409**, `stockAfter === 0`, `orderCount === 1` (đơn được phát hiện theo 20 user thử, rồi xóa theo danh sách `_id`).
- `NODE_ENV=test` được đặt **trong process của script** chỉ để bỏ CSRF double-submit; Origin/Referer vẫn bị kiểm tra. Đây là kiểm tra code ứng dụng trên Atlas production, **chưa phải kiểm tra trên server đã deploy**.
- Category thử `isVisible=false`; vẫn nên chạy khi **chưa có khách thật** vì dữ liệu tồn tại trong DB trong thời gian ngắn và route có thể có side effect ngoài phạm vi kiểm tra.

## 5) Artifact và cách đọc

Kết quả ghi tại `docs/reports/artifacts/T8-2-2/`:

- `results.json`: `runId`, `generatedAt`, `scope`, `environment` (provider, mongoVersion, topology/replicaSet từ `buildInfo` + `hello`/`isMaster`, Node version, **dbName**), `config.requests=20`, `createdIds`, `checks` (statuses, stockAfter, orderCount, verdict), `cleanup`, `verdict`. Không có URI/credential.
- `results.html`: bảng tóm tắt env, kết quả CAS, trạng thái cleanup.
- `terminal.log`: log đã sanitize, ghi sớm `runId`, marker và toàn bộ ID ngay sau khi tạo. File được đưa vào git bằng ngoại lệ trong `.gitignore`.

`verdict=PASS` chỉ khi checks PASS **và** cleanup OK; cleanup lỗi luôn làm exit code khác 0.

## 6) Cleanup và xử lý sự cố

- Ở `finally`, script xóa theo thứ tự: Order → Cart → Product → Category → User, mỗi collection dùng điều kiện `{ _id: { $in: <danh sách ID> } }`. Không dùng `deleteMany({})` hay điều kiện rộng.
- Nếu cleanup lỗi: script log `runId` và toàn bộ ID cần dọn tay vào `terminal.log`, đặt `cleanup.status=FAILED`, `verdict=FAIL`, exit code 1. Dùng chính các ID đó để dọn thủ công, rồi lưu lại kết quả vào báo cáo.
- Nếu script crash trước khi có ID, artifact/terminal.log vẫn ghi `runId` và marker để tìm dữ liệu sót.

## 7) Ghi nhận môi trường mẫu (sau khi chạy thật)

Điền vào báo cáo sau khi có artifact thật, ví dụ:

| Mục | Giá trị |
| --- | --- |
| Provider | MongoDB Atlas (host chứa `mongodb.net`) |
| MongoDB version | `<từ buildInfo.version>` |
| Topology / replica set | `<replicaSet>` / `<từ hello setName>` |
| Node version | `<process.version>` |
| dbName | `<dbName đã masked, không URI>` |
| NODE_ENV lúc chạy | `test` (chỉ để bỏ CSRF middleware) |
| Kết quả | `1×201 / 19×409 / stock=0 / orders=1` |
| Cleanup | `OK` hoặc danh sách ID cần dọn tay |

**Trạng thái hiện tại:** tooling đã được tạo và kiểm tra cú pháp/fail-fast; chưa có artifact thật, chưa chạy production.
