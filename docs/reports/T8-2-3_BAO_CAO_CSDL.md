# T8-2-3 — Báo cáo CSDL

- **Task ID:** T8-2-3
- **Phase:** Phase 4
- **Dev:** Dev 2 — Backend Business & Database
- **Ngày:** 2026-12-01
- **Nhánh:** `docs/t8-2-3-csdl-report` (từ `main` `fedb91c`)
- **Trạng thái:** DONE — báo cáo tổng hợp, chờ review chéo
- **Phạm vi:** ERD cuối, danh sách index kèm lý do, lập luận kho nguyên tử, trích dẫn report/artifact có sẵn, rủi ro vận hành. **Không sửa code**, **không sửa `src/views/**/*.ejs`**, không ghi URI/host/credential.

---

## 1. Mục tiêu & nguyên tắc trích dẫn

Báo cáo này chốt các quyết định CSDL/nghiệp vụ đã hình thành qua T6-2-1, T7-2-1, T7-2-2, T7-2-3, T8-2-1, T8-2-2. Mọi con số được lấy từ report hoặc artifact đã có trong repository; báo cáo này **không tạo số liệu mới** và **không chạy lại** script production.

| Nhóm bằng chứng | Ý nghĩa | Nguồn tiêu biểu |
|---|---|---|
| **Artifact thật** | File sinh trực tiếp từ lần chạy có seed/cleanup | [`T7-2-1/results.json`](artifacts/T7-2-1/results.json), [`T7-2-2/summary.txt`](artifacts/T7-2-2/summary.txt), [`T7-2-3/summary.txt`](artifacts/T7-2-3/summary.txt) |
| **Report-stated** | Số liệu có trong report nhưng không kèm artifact; hoặc chạy với fallback | [`T6-2-1_CREATE_ORDER.md`](T6-2-1_CREATE_ORDER.md) |
| **Design-only / tooling** | Thiết kế hoặc script đã viết, chưa có artifact thật | [`T8-2-2_SEED_AND_PROD_CHECK.md`](T8-2-2_SEED_AND_PROD_CHECK.md), [`T8-2-1_ATLAS_PRODUCTION_CHECKLIST.md`](T8-2-1_ATLAS_PRODUCTION_CHECKLIST.md) |

Quy ước trích dẫn: link tương đối tính từ thư mục `docs/reports/`; line reference trỏ tới file hiện tại trên nhánh này. Không trích tên replica set, URI, dbName thật hay giá trị secret vào báo cáo.

---

## 2. ERD cuối

### 2.1. Sơ đồ

```mermaid
erDiagram
  USER ||--o{ ADDRESS : "embedded addresses"
  USER ||--o{ ORDER : places
  USER ||--o| CART : owns
  USER ||--o{ REVIEW : writes

  CATEGORY ||--o{ CATEGORY : "parentId"
  CATEGORY ||--o{ PRODUCT : contains

  PRODUCT ||--|{ PRODUCT_VARIANT : "embedded variants"
  PRODUCT ||--o{ CART_ITEM : referenced_by
  PRODUCT ||--o{ ORDER_ITEM : snapshotted_in
  PRODUCT ||--o{ REVIEW : reviewed

  CART ||--|{ CART_ITEM : items
  ORDER ||--|{ ORDER_ITEM : items
  ORDER ||--|{ STATUS_HISTORY : statusHistory
  ORDER ||--o| SHIPMENT : shipment
  ORDER ||--o| CANCEL : cancel
  ORDER ||--o{ REVIEW : verified_by

  USER {
    ObjectId _id PK
    string name
    string email UK
    string password "select:false"
    string role
    string phone
    boolean phoneVerified
    string status
    number tokenVersion
    ADDRESS addresses "embedded, max 3"
    boolean isDeleted
    Date deletedAt
    Date createdAt
    Date updatedAt
  }

  ADDRESS {
    ObjectId _id PK
    string label
    string recipient
    string phone
    string street
    string ward
    string district
    string city
    string provinceCode
    string wardCode
    boolean isDefault
  }

  CATEGORY {
    ObjectId _id PK
    string name
    string slug UK
    ObjectId parentId FK
    number order
    boolean isVisible
    boolean isDeleted
    Date deletedAt
    Date createdAt
    Date updatedAt
  }

  PRODUCT {
    ObjectId _id PK
    string name
    string slug UK
    string description
    ObjectId category FK
    string images
    number basePrice
    PRODUCT_VARIANT variants "embedded"
    boolean isActive
    boolean isDeleted
    Date deletedAt
    Date createdAt
    Date updatedAt
  }

  PRODUCT_VARIANT {
    ObjectId _id PK
    string size
    string color
    string colorCode
    string sku UK
    number stock
    number price
  }

  CART {
    ObjectId _id PK
    ObjectId user FK
    string sessionId
    CART_ITEM items "embedded"
    Date expiresAt
    Date createdAt
    Date updatedAt
  }

  CART_ITEM {
    ObjectId _id PK
    ObjectId product FK
    string sku
    string size
    string color
    number qty
    number unitPrice
    Date mergedAt
    string mergedFrom
  }

  ORDER {
    ObjectId _id PK
    string code UK
    ObjectId user FK
    ORDER_ITEM items "embedded"
    SHIPPING_ADDRESS shippingAddress "embedded"
    string paymentMethod
    string paymentStatus
    string status
    STATUS_HISTORY statusHistory "embedded"
    number subtotal
    number shippingFee
    number discount
    number total
    SHIPMENT shipment "embedded"
    CANCEL cancel "embedded"
    Date stockRestoredAt
    Date expiresAt
    Date createdAt
    Date updatedAt
  }

  ORDER_ITEM {
    ObjectId product FK
    string name
    string image
    string sku
    string size
    string color
    number unitPrice
    number qty
    number lineTotal
  }

  SHIPPING_ADDRESS {
    string fullName
    string phone
    string province
    string district
    string ward
    string detail
    string provinceCode
    string wardCode
    boolean isDefault
  }

  STATUS_HISTORY {
    string status
    Date at
    ObjectId by FK
    string actor
    string actorRole
    string note
  }

  SHIPMENT {
    string carrier
    string trackingCode
    Date shippedAt
    Date deliveredAt
  }

  CANCEL {
    string reason
    ObjectId by FK
    Date at
  }

  REVIEW {
    ObjectId _id PK
    ObjectId user FK
    ObjectId product FK
    ObjectId order FK
    number rating
    string comment
    boolean isApproved
    Date createdAt
    Date updatedAt
  }
```

> **Lưu ý đọc sơ đồ:** chỉ `USER`, `CATEGORY`, `PRODUCT`, `CART`, `ORDER`, `REVIEW` là collection. `ADDRESS`, `PRODUCT_VARIANT`, `CART_ITEM`, `ORDER_ITEM`, `SHIPPING_ADDRESS`, `STATUS_HISTORY`, `SHIPMENT`, `CANCEL` là **embedded document** trong collection tương ứng, không phải collection riêng.

### 2.2. Quan hệ & ràng buộc chính

| Quan hệ | Cardinality | Diễn giải | Nguồn |
|---|---|---|---|
| `USER` → `ORDER` | 1:N | Mỗi đơn có đúng 1 `user`; không soft-delete đơn để giữ audit | `src/model/Order.js:189-205` |
| `USER` → `CART` | 1:1 (partial) | Một user có tối đa 1 giỏ; guest dùng `sessionId` thay thế | `src/model/Cart.js:57-77`, `:126-142` |
| `USER` → `REVIEW` | 1:N | Unique `(user, product)`; cần đơn delivered chứa product do service kiểm tra | `src/model/Review.js:3-9`, `:61-62` |
| `CATEGORY` → `CATEGORY` | 1:N self | Cây danh mục qua `parentId`; chặn self-parent | `src/model/Category.js:25-29`, `:79-90` |
| `CATEGORY` → `PRODUCT` | 1:N | `Product.category` là ObjectId bắt buộc | `src/model/Products.js:91-95` |
| `PRODUCT` → `PRODUCT_VARIANT` | 1:N embedded | Mỗi biến thể là cặp Size/Color với `sku`, `stock`, `price` riêng | `src/model/Products.js:8-63`, `:115-123` |
| `PRODUCT` → `ORDER_ITEM` | 1:N snapshot | Đơn lưu `name/image/sku/unitPrice`, không đọc lại Product khi xem đơn | `src/model/Order.js:79-133`; `T6-2-1_CREATE_ORDER.md:12-14` |
| `ORDER` → `REVIEW` | 1:N | `Review.order` là đơn xác thực verified purchase | `src/model/Review.js:22-26` |

`User`, `Category`, `Product` dùng soft-delete plugin với filter mặc định `{ isDeleted: { $ne: true } }` cho `find`, `countDocuments`, `aggregate`; có thể override bằng option `includeDeleted: true` (`src/plugins/softDelete.js:1`, `:12-32`). `Order` và `Review` **không** dùng plugin vì lý do audit.

---

## 3. Index & lý do

### 3.1. Danh sách index hiện có

| Collection | Index | Option | Lý do / nguồn |
|---|---|---|---|
| `users` | `{ email: 1 }` | `unique` | Định danh đăng nhập, chặn trùng email (`src/model/User.js:41-44`) |
| `users` | `{ status: 1 }` | – | Lọc `active`/`blocked` (`src/model/User.js:149-150`) |
| `users` | `{ isDeleted: 1, createdAt: -1, _id: -1 }` | – | Danh sách admin theo thời gian + tie-breaker; thay COLLSCAN/SORT (`src/model/User.js:151`; `T7-2-2_QUERY_OPTIMIZATION.md:77`) |
| `categories` | `{ slug: 1 }` | `unique` | Slug route/SEO không trùng; slug sinh tự động từ `name` (`src/model/Category.js:18-24`, `:68-77`) |
| `categories` | `{ parentId: 1, order: 1 }` | – | Duyệt cây theo cha rồi theo thứ tự (`src/model/Category.js:89-90`) |
| `products` | `{ slug: 1 }` | `unique` | Slug sản phẩm không trùng (`src/model/Products.js:78-84`) |
| `products` | `{ category: 1, basePrice: 1 }` | – | Lọc danh mục + khoảng giá (`src/model/Products.js:205-206`) |
| `products` | `{ 'variants.sku': 1 }` | `unique`, `sparse` | SKU duy nhất toàn cục; `sparse` để không chặn document legacy thiếu SKU (`src/model/Products.js:208-209`) |
| `products` | `{ 'variants.size': 1, 'variants.color': 1 }` | **multikey** | Lọc theo Size/Màu của các biến thể nhúng (`src/model/Products.js:211-212`) |
| `products` | `{ isActive: 1, isDeleted: 1 }` | – | Lọc sản phẩm đang hiển thị (`src/model/Products.js:214-215`) |
| `products` | `{ isActive: 1, isDeleted: 1, createdAt: -1, _id: -1 }` | – | Danh sách mặc định newest-first không cần SORT bộ nhớ (`src/model/Products.js:217-219`) |
| `products` | `{ category: 1, isActive: 1, isDeleted: 1, createdAt: -1, _id: -1 }` | – | Danh sách theo category + visibility + sort; T7-2-2 ghi nhận index thắng mới, không COLLSCAN (`src/model/Products.js:220-226`; `T7-2-2_QUERY_OPTIMIZATION.md:79-81`) |
| `orders` | `{ code: 1 }` | `unique` | Mã đơn `ORD-YYYYMMDD-XXXXXX` không trùng (`src/model/Order.js:195-201`) |
| `orders` | `{ user: 1, createdAt: 1 }` | – | Lịch sử đơn của khách (`src/model/Order.js:355-356`) |
| `orders` | `{ status: 1, createdAt: 1 }` | – | Admin lọc đơn theo trạng thái (`src/model/Order.js:358-359`) |
| `orders` | `{ createdAt: -1, _id: -1 }` | – | Sort toàn bộ đơn theo createdAt; T7-2-2 chuyển COLLSCAN/SORT → IXSCAN (`src/model/Order.js:361`; `T7-2-2_QUERY_OPTIMIZATION.md:75`) |
| `orders` | `{ user: 1, status: 1 }` | – | Aggregate status theo user; T7-2-2 xác nhận index thắng (`src/model/Order.js:362`; `T7-2-2_QUERY_OPTIMIZATION.md:76`) |
| `orders` | `{ status: 1, paymentStatus: 1, expiresAt: 1 }` | **không phải TTL** | Job hủy đơn quá hạn cần thấy cả đơn legacy thiếu `expiresAt` (`src/model/Order.js:364-366`; `T8-2-1_ATLAS_PRODUCTION_CHECKLIST.md:70-73`) |
| `orders` | `{ status: 1, completedAt: -1 }` | – | Job tự hoàn tất `delivered` và truy vấn theo `completedAt` (`src/model/Order.js:368-369`) |
| `carts` | `{ user: 1 }` | `unique`, partial `$type: 'objectId'` | Đúng 1 giỏ/user (`src/model/Cart.js:126-133`) |
| `carts` | `{ sessionId: 1 }` | `unique`, partial `$type: 'string'` | Đúng 1 giỏ/guest session (`src/model/Cart.js:135-142`) |
| `carts` | `{ expiresAt: 1 }` | `expireAfterSeconds: 0` | **TTL duy nhất trong 6 schema**: tự xóa giỏ khách tại `expiresAt` (`src/model/Cart.js:144-148`) |
| `reviews` | `{ user: 1, product: 1 }` | `unique` | 1 đánh giá/product/user (`src/model/Review.js:61-62`) |
| `reviews` | `{ product: 1, isApproved: 1, createdAt: 1 }` | – | Hiển thị đánh giá đã duyệt theo sản phẩm (`src/model/Review.js:64-65`) |

### 3.2. Lưu ý triển khai production

- Production đặt `autoIndex: process.env.NODE_ENV !== 'production'` (`src/config/db.js:7-12`, `:48`). Index **không tự tạo** khi deploy.
- Phải chạy `npm run db:indexes:prod` sau phê duyệt; script gọi `createIndexes()` cho User, Category, Products, Cart, Order, Review và các model khác, **không** `syncIndexes`, **không** drop index (`T8-2-1_ATLAS_PRODUCTION_CHECKLIST.md:55-73`).
- Unique index email phải có sẵn trước khi chạy `seed:prod`, vì script production connect với `autoIndex:false` và không gọi `Model.init()`/`createIndexes()` (`T8-2-2_SEED_AND_PROD_CHECK.md:12`).
- Không dùng `scripts/seed.js` trên production vì script đó xóa/tạo dữ liệu mẫu và có admin hardcode (`T8-2-1_ATLAS_PRODUCTION_CHECKLIST.md:68`; `T8-2-2_SEED_AND_PROD_CHECK.md:9-11`).

---

## 4. Kho nguyên tử — vì sao không bán vượt kho

### 4.1. Quyết định cuối là CAS, không phải pre-check

Route `POST /api/orders` đọc snapshot `Product.find(...).lean()` và trả `409` sớm nếu `variant.stock < qty` (`src/routes/order.route.js:152-176`). Tuy nhiên đây chỉ là kiểm tra trên bản đọc; nhiều request có thể cùng thấy `stock = 1`. Quyết định chặn oversell nằm ở lệnh cập nhật điều kiện trong `decrementStock`:

```js
Product.updateOne(
  {
    _id: item.productId,
    'variants.sku': item.variantSku,
    'variants.stock': { $gte: item.qty },
    isDeleted: false,
  },
  { $inc: { 'variants.$.stock': -item.qty } },
);
```

Nguồn: `src/services/ProductsServices.js:101-109`.

### 4.2. Luồng create-order

1. `createOrder` map `orderPayload.items` thành `{productId, variantSku, qty}` rồi gọi `decrementStock` (`src/services/CheckoutService.js:7-19`).
2. `decrementStock` validate `qty` là số nguyên > 0; nếu sai, hoàn các dòng đã trừ rồi ném `400` (`src/services/ProductsServices.js:95-99`).
3. Mỗi dòng dùng **một** `updateOne` với điều kiện `stock >= qty` và `$inc: -qty` trên đúng `variants.$`. Nếu `modifiedCount === 0`, hoàn các dòng đã trừ và ném `ErrorResponse('Không đủ tồn kho cho SKU ...', 409)` (`src/services/ProductsServices.js:101-117`).
4. Sau khi trừ kho thành công, `Order.create` lưu `status: 'pending'`, `paymentStatus: 'unpaid'`, `expiresAt = now + PENDING_TTL_MINUTES` và `statusHistory` ban đầu (`src/services/CheckoutService.js:21-37`).
5. Đặt cả giỏ → `Cart.deleteOne({user})`; đặt 1 dòng → `$pull` đúng `items._id`; nếu giỏ đã thay đổi thì ném `409` (`src/services/CheckoutService.js:39-55`).
6. Lỗi ở bước 3-5: xóa đơn `pending` nếu đã tạo rồi `restoreStock(deductions)` (`src/services/CheckoutService.js:58-68`). `restoreStock` dùng `$inc: +qty` theo `(_id, variants.sku)` (`src/services/ProductsServices.js:131-143`).

### 4.3. Lập luận chống oversell

- Điều kiện `stock >= qty` và phép trừ nằm trong **cùng một lệnh update trên một document**; ứng dụng không đọc tồn kho rồi ghi lại giá trị cũ.
- Với `stock = 1`, nhiều CAS đồng thời chỉ có một lệnh thỏa điều kiện và trả `modifiedCount = 1`; các lệnh còn lại thấy điều kiện không còn đúng → `modifiedCount = 0` → `409`.
- Giỏ hàng không phải reservation: `expiresAt` của `Cart` chỉ dọn giỏ guest; giỏ user có `expiresAt = null` (`src/model/Cart.js:102-108`). Việc giữ kho tạm nằm ở đơn `pending/unpaid` và job quá hạn.
- Hủy đơn/hoàn kho cũng dùng CAS: filter `{_id, status: from, stockRestoredAt: null}` + `$set {status:'cancelled', stockRestoredAt: at}` + `$push statusHistory`; CAS thất bại → `ORDER_STATUS_CONFLICT` 409; restore lỗi → `ORDER_RESTOCK_FAILED` 500 nhưng marker vẫn giữ để chặn double-restock (`src/services/OrderCancellationService.js:104-133`, `:142-153`).
- Không dùng transaction đa tài liệu; compensation được ghi rõ trong `T6-2-1_CREATE_ORDER.md:23-28`.

---

## 5. Trích dẫn minh chứng

| Task | Nội dung trích | Số liệu / verdict | Loại bằng chứng | Link |
|---|---|---|---|---|
| **T6-2-1** | Snapshot `Order.items`, xóa giỏ/$pull, hủy đơn hoàn kho có `stockRestoredAt` | `npm test`: 335 tests / 280 pass / 0 fail / 55 skipped; integration 52 tests / 8 pass / 0 fail / 44 skipped, **4/4 case T6-2-1 pass** (fallback `MongoMemoryServer`); `npm run test:postman`: 204/204 assertions, 0 request fail; unit cancel 6/6 | **Report-stated**, không có artifact riêng | [`T6-2-1_CREATE_ORDER.md`](T6-2-1_CREATE_ORDER.md) |
| **T7-2-1** | CAS tồn kho trên MongoDB Atlas, 20 request đồng thời × 3 vòng | Mỗi vòng `201=1`, `409=19`, `stockAfter=0`, `orderCount=1`; verdict `PASS`. Số ms chỉ tham khảo, không dùng làm tiêu chí | **Artifact thật** | [`T7-2-1_CONCURRENCY_STOCK.md`](T7-2-1_CONCURRENCY_STOCK.md), [`results.json`](artifacts/T7-2-1/results.json), [`results.html`](artifacts/T7-2-1/results.html), [`terminal.log`](artifacts/T7-2-1/terminal.log) |
| **T7-2-2** | Giảm N+1 và EXPLAIN trước/sau cho order/user/product | `GET /api/cart`: 7 → 3 read; `POST /api/orders`: 14 → 10 total; `Order.find.sort(createdAt)` hết COLLSCAN/SORT; `Product.category` đổi sang `{category:1,isActive:1,isDeleted:1,createdAt:-1,_id:-1}`, vẫn có `SORT` nhưng không COLLSCAN | **Artifact thật** | [`T7-2-2_QUERY_OPTIMIZATION.md`](T7-2-2_QUERY_OPTIMIZATION.md), [`summary.txt`](artifacts/T7-2-2/summary.txt), [`before.json`](artifacts/T7-2-2/before.json), [`after.json`](artifacts/T7-2-2/after.json) |
| **T7-2-3** | Cache snapshot cây danh mục dùng chung cho API tree + Mega Menu | Warm `GET /api/categories/tree`: mean `36.24 → 2.138 ms`, p95 `38.613 → 2.716 ms`, read query warm `1 → 0` | **Artifact thật** cho latency/query; TTL/invalidation là **code fact** | [`T7-2-3_CATEGORY_CACHE.md`](T7-2-3_CATEGORY_CACHE.md), [`summary.txt`](artifacts/T7-2-3/summary.txt), [`before.json`](artifacts/T7-2-3/before.json), [`after.json`](artifacts/T7-2-3/after.json) |
| **T8-2-1** | Checklist production: DB riêng, least privilege, IP Access List, migrate Cart TTL, tạo index với `autoIndex=false` | Chưa có artifact; checklist vận hành | **Design/checklist** | [`T8-2-1_ATLAS_PRODUCTION_CHECKLIST.md`](T8-2-1_ATLAS_PRODUCTION_CHECKLIST.md) |
| **T8-2-2** | Script prod seed admin + check CAS 20 request; guard fail-fast; cleanup theo đúng ID | **Chưa chạy thật**, **không có `artifacts/T8-2-2/`**; assert dự kiến `1×201 / 19×409 / stock=0 / orders=1` chỉ là thiết kế | **Design-only / tooling** | [`T8-2-2_SEED_AND_PROD_CHECK.md`](T8-2-2_SEED_AND_PROD_CHECK.md) |

> Không được trình bày các assert dự kiến của T8-2-2 như kết quả đã chạy. Report T8-2-2 ghi rõ scope là kiểm tra code ứng dụng trỏ Atlas production với `NODE_ENV=test` để bỏ CSRF, **chưa phải** kiểm tra trên server đã deploy (`T8-2-2_SEED_AND_PROD_CHECK.md:64`, `:98`).

---

## 6. Rủi ro đã biết

### 6.1. TTL giỏ hàng

- `GUEST_CART_TTL_MS = 30 * 24 * 60 * 60 * 1000`; guest có `sessionId` → `expiresAt = now + 30 ngày`; user có `expiresAt = null` (`src/model/Cart.js:3`, `:53-56`, `:102-108`).
- TTL index `{expiresAt: 1}` với `expireAfterSeconds: 0` chỉ xóa giỏ guest; dọn theo TTL monitor nên có độ trễ, không phải xóa tức thì tại request (`src/model/Cart.js:144-148`).
- Production phải chạy `MIGRATE_CONFIRM=1 npm run migrate:cart-ttl` **trước** deploy/restart; kỳ vọng log có `expireAfterSeconds=0` và verify thành công (`T8-2-1_ATLAS_PRODUCTION_CHECKLIST.md:28-37`).
- Vì `autoIndex=false`, nếu quên migrate/index production thì TTL có thể không đúng cấu hình mong muốn (`T8-2-1_ATLAS_PRODUCTION_CHECKLIST.md:55-63`, `:99`).

### 6.2. IP Access List

- Nên dùng cluster/database riêng và user DB chỉ có quyền `readWrite` trên đúng database production; không dùng `atlasAdmin`, không dùng lại user dev/test (`T8-2-1_ATLAS_PRODUCTION_CHECKLIST.md:5-14`).
- Ưu tiên allowlist IP outbound cố định của nền tảng deploy. Nếu nền tảng không có IP cố định và phải mở `0.0.0.0/0`, rủi ro bề mặt tấn công tăng khi credential lộ; bắt buộc mật khẩu mạnh và ghi rõ vào bàn giao (`T8-2-1_ATLAS_PRODUCTION_CHECKLIST.md:16-20`, `:97`).
- Không đưa URI, host, replica set name hay secret vào báo cáo/PR/chat nhóm; dùng secret manager (`T8-2-1_ATLAS_PRODUCTION_CHECKLIST.md:77-79`).

### 6.3. Cache danh mục theo từng tiến trình

- Snapshot được lưu trong module-level `let snapshot` của mỗi process; TTL mặc định `CATEGORY_CACHE_TTL_MS = 60_000`, có `generation` + `inflight` để invalidate an toàn và single-flight (`src/services/categoryCacheService.js:3-19`, `:27-49`).
- Sau admin update, instance nhận mutation invalidate ngay; **instance khác vẫn có thể trả dữ liệu cũ tối đa 60s** theo TTL (`T7-2-3_CATEGORY_CACHE.md:111-115`).
- Ghi trực tiếp DB ngoài `categoryService` (seed, `repairCategories.js`, mongo shell, job) không gọi `invalidateCategoryCache()`; không có Redis/pub-sub trong T7-2-3 (`T7-2-3_CATEGORY_CACHE.md:114-115`).
- Cache này là tối ưu đọc danh mục/Mega Menu, **không được dùng làm bằng chứng nhất quán tồn kho**; bằng chứng tồn kho là CAS ở mục 4 và artifact T7-2-1.

### 6.4. Checkout không dùng transaction đa tài liệu

- `CheckoutService.createOrder` trừ kho bằng CAS rồi `Order.create`, sau đó xóa giỏ/xóa dòng đã mua; nếu lỗi trong cùng tiến trình thì hoàn kho và xóa đơn `pending` (compensation) — `src/services/CheckoutService.js:19-92`.
- Không mở multi-document transaction (DoD T6-2-1 cho phép "hoàn lại hoặc transaction"). Hệ quả: nếu process crash **giữa** `Order.create` và bước xóa giỏ, compensation không chạy và đơn `pending` vẫn giữ tồn kho.
- Trường hợp đó được dọn nhờ TTL `expiresAt` (`Order.PENDING_TTL_MINUTES`, mặc định 30 phút) + job hủy đơn quá hạn (`src/jobs/cancelOverdueOrders.js`) gọi `OrderCancellationService`/`orderRestockService`; marker `stockRestoredAt` + `stockRestoreLines` chặn hoàn kho trùng.
- Rủi ro còn lại: trong cửa sổ trước khi job chạy, tồn kho bị giữ bởi đơn `pending`; production cần đảm bảo job hủy đơn được lên lịch và theo dõi.

### 6.5. Nợ kỹ thuật: phân trang tồn kho trong RAM

- `inventoryService.listInventory` tải toàn bộ product khớp filter rồi phân trang/`sort`/tính `summary` trong bộ nhớ (`src/services/inventoryService.js:57-100`).
- `total` tính sau khi lọc `status`, nhưng `summary` tính trên tập **trước** khi lọc `status`; khi dùng filter `low`/`out` số liệu tổng quan và danh sách có thể lệch nhau.
- Chấp nhận được ở quy mô nhỏ (màn admin). Khi dữ liệu lớn cần chuyển sang `aggregate` + `$facet`/phân trang tại DB. **Chưa sửa trong đợt audit này — ghi nhận nợ kỹ thuật.**

---

## 7. Kết luận trạng thái bằng chứng

| Mục | Trạng thái | Căn cứ |
|---|---|---|
| ERD cuối | Chốt theo schema hiện tại | 6 collection + embedded docs; soft-delete plugin; không đổi view |
| Index & lý do | Chốt theo schema + EXPLAIN T7-2-2 | Production cần migrate/create index thủ công vì `autoIndex=false` |
| CAS tồn kho | Có artifact thật | T7-2-1: 3/3 vòng `1/19/0/1`, verdict `PASS` |
| Snapshot/hủy/hoàn kho | Report-stated | T6-2-1: 4/4 integration, 204/204 assertions, fallback MemoryServer |
| Query/category cache | Có artifact thật | T7-2-2, T7-2-3 |
| Prod seed/check T8-2-2 | Design-only | Tooling + guard có sẵn, chưa có artifact thật |
| Rủi ro TTL/IP/cache | Đã ghi nhận | T8-2-1 checklist + `Cart.js` + T7-2-3 |
| Checkout không transaction (compensation + TTL dọn) | Đã ghi nhận | `CheckoutService.js` + `OrderCancellationService.js` + `orderRestockService.js` |
| Phân trang tồn kho trong RAM | Nợ kỹ thuật | `inventoryService.js` (mục 6.5) |

Báo cáo này không tạo số liệu mới, không thay đổi code/schema/index, và không chứa URI hay thông tin đăng nhập.

---

## 8. Liên kết

- [`T6-2-1_CREATE_ORDER.md`](T6-2-1_CREATE_ORDER.md)
- [`T7-2-1_CONCURRENCY_STOCK.md`](T7-2-1_CONCURRENCY_STOCK.md)
- [`T7-2-2_QUERY_OPTIMIZATION.md`](T7-2-2_QUERY_OPTIMIZATION.md)
- [`T7-2-3_CATEGORY_CACHE.md`](T7-2-3_CATEGORY_CACHE.md)
- [`T8-2-1_ATLAS_PRODUCTION_CHECKLIST.md`](T8-2-1_ATLAS_PRODUCTION_CHECKLIST.md)
- [`T8-2-2_SEED_AND_PROD_CHECK.md`](T8-2-2_SEED_AND_PROD_CHECK.md)
- [`artifacts/T7-2-1/`](artifacts/T7-2-1/)
- [`artifacts/T7-2-2/`](artifacts/T7-2-2/)
- [`artifacts/T7-2-3/`](artifacts/T7-2-3/)

**Reviewer:** ____________________  **Ngày review:** ____________________
