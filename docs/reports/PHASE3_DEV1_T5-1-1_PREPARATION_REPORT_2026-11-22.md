# PHASE 3 DEV 1 — T5-1-1 — PREPARATION REPORT (READ-ONLY)

- **Ngày:** 2026-11-22
- **Task:** T5-1-1 — Gộp giỏ hàng Guest → Customer khi đăng nhập (WBS 3.5.01)
- **Giai đoạn:** **PREPARATION ONLY** — không triển khai logic merge, không sửa code/test/package/frontend/Cart API.
- **Repository:** `D:\ABMT_Shop\ABMT-SHOP`
- **Báo cáo mới:** `docs/reports/PHASE3_DEV1_T5-1-1_PREPARATION_REPORT_2026-11-22.md` (trước đó không tồn tại)
- **Mức chắc chắn:** **Confirmed** = đọc code/đã tái hiện; **Likely** = suy luận từ code, chưa chạy được; **Proposed** = đề xuất chưa được duyệt; **Not Verified** = cần DB/hạ tầng/quyết định.

> **Lưu ý bắt buộc về branch:** Không tạo branch `feature/phase3-dev1-t5-1-1-preparation`.
> Lý do: working tree đang có 4 file modified + nhiều file untracked của T5-1-3. `HEAD` trùng `main` (`b8911c2`), nên tạo branch từ `main` bằng `git switch -c` sẽ **mang nguyên thay đổi chưa commit của T5-1-3 sang branch preparation**, vi phạm yêu cầu "không đưa thay đổi T5-1-3 vào branch T5-1-1".
> Các cách tách sạch (stash / commit / worktree) đều bị cấm hoặc bị coi là lách rào chắn. Vì vậy nhiệm vụ được tiếp tục **read-only trên branch hiện tại**, chỉ tạo một file báo cáo mới. Không di chuyển, không sao chép, không stash, không reset bất kỳ thay đổi nào.

---

## 1. Executive Summary

**Kết luận tổng thể: BLOCKED cho end-to-end T5-1-1.** Dev 1 đã hoàn tất phần **chuẩn bị độc lập** (phân tích, contract đề xuất, test plan, ownership), nhưng không thể triển khai đạt DoD "Giỏ không mất sau đăng nhập" cho tới khi Dev 2 hoàn thiện Cart API và Lead chốt quy tắc nghiệp vụ.

Các kết luận chính:

1. **Login đã có sẵn điểm tích hợp server-side rõ ràng.** `authController.login` nhận user + token, gọi `setAuthCookies`, rồi trả JSON (`src/controllers/authController.js:33-44`). Có thể chèn merge sau `setAuthCookies` và trước `res.status(200).json(...)`.
2. **Token chỉ nằm trong cookie HttpOnly**, không trả trong body (`authController.js:37-43`; `src/services/tokenService.js:63-89`). Frontend không có auth store; trạng thái đăng nhập do server render qua `currentUser` (`src/middleware/currentUser.js:31-44`; `src/views/partials/header.ejs:236`). Confirmed.
3. **Frontend chỉ login rồi redirect**, không gọi merge (`src/public/js/login.js:134-145`). `window.location.replace` chạy ngay trong `.then`, nên mọi merge phía client phải `await` trước redirect. Confirmed.
4. **API merge hiện không dùng được**: luôn 401 vì `app.js:46` mount `/api` trước `app.js:48` `currentUser`; handler đọc `res.locals.currentUser` (`src/routes/cart.route.js:208-211`). Đã tái hiện trong audit trước bằng supertest + token hợp lệ. Confirmed.
5. **Guest cart từ API không được cấp cookie `cartId`**: `resolveCart` sinh `sessionId` nhưng không `res.cookie` (`cart.route.js:31-33`); cookie chỉ set ở trang `/cart`, `/checkout` (`src/routes/index.js:164,335`). Vì vậy add-to-cart từ trang sản phẩm (`src/public/js/product-detail.js:267`) tạo giỏ mồ côi. Confirmed.
6. **Không có Cart Controller/Cart Service**: toàn bộ logic nằm trong `src/routes/cart.route.js` (245 dòng). Confirmed (không có `cartController.js`/`cartService.js` trong `src/controllers`, `src/services`).
7. **Schema response hiện hành**: thành công `{ success: true, message?, data }`; lỗi `{ success: false, error, details? }` (`errorHandler.js:91-101`). Đề xuất merge tuân theo schema này, không tạo chuẩn mới.
8. **Không có client-side cart store**: badge/cart count do server render (`header.ejs:244-251`), nhiều trang truyền `cartCount: 0` (`index.js:210,256`). Sau merge, cách cập nhật đáng tin cậy nhất là full page navigation/redirect.
9. **Dev 2 dependencies đều 0%**: T5-2-1/2/3 "Chưa bắt đầu" trong WBS (`docs/ABMT_Phan_chia_cong_viec.xlsx`, sheet `02_WBS` dòng 52-54), không có branch `T5-2-*`, không test API Cart, không Postman Cart. Confirmed.
10. **Không có transaction trong luồng merge hiện tại**; chưa xác minh MongoDB deployment có replica set. Not Verified.

**Điểm tích hợp được đề xuất:** merge **server-side best-effort trong `authController.login`** ngay sau `setAuthCookies`, cộng endpoint `POST /api/cart/merge` (authenticate + CSRF) để retry. Không chặn login nếu merge lỗi; guest cart chỉ bị xóa sau khi customer cart lưu thành công.

---

## 2. Git State

### 2.1 Lệnh đã chạy (chỉ đọc)

```text
git status --short
git branch --show-current
git log -1 --oneline
git diff --stat
git diff --name-only
git branch --list "feature/phase3-dev1-t5-1-1-preparation"
git merge-base HEAD main
git rev-parse --short main
git worktree list
```

### 2.2 Kết quả BEFORE

| Mục | Giá trị |
|---|---|
| Branch hiện tại | `feature/phase3-dev1-t5-1-3-admin-user-api` |
| HEAD | `b8911c2` |
| Base | `main` = `b8911c2` (HEAD trùng main; branch không có commit riêng) |
| Modified | `package.json`, `src/middleware/validate.js`, `src/routes/admin.route.js`, `test/support/fakeUserModel.js` |
| Diff stat | 4 files changed, 129 insertions(+), 6 deletions(-) |
| Untracked | 5 báo cáo cũ, `postman/AdminUsers.postman_collection.json`, `src/controllers/adminUserController.js`, `src/services/adminUserService.js`, `src/validators/adminUserValidator.js`, `test/admin.users.test.js`, `test/scripts/` |
| Branch preparation | **Chưa tồn tại** |
| Worktree | Chỉ worktree chính `D:/ABMT_Shop/ABMT-SHOP` |

### 2.3 Kết quả AFTER

| Mục | Giá trị |
|---|---|
| Branch | `feature/phase3-dev1-t5-1-3-admin-user-api` (không đổi) |
| HEAD | `b8911c2` (không đổi) |
| Modified | Giữ nguyên 4 file, cùng diff stat |
| Untracked mới | **Chỉ** `docs/reports/PHASE3_DEV1_T5-1-1_PREPARATION_REPORT_2026-11-22.md` |
| Stash / reset / clean / checkout / cherry-pick / rebase / commit / push / merge / PR | **0** |

---

## 3. Login Flow Analysis

### 3.1 Trả lời 9 câu hỏi bắt buộc

| # | Câu hỏi | Kết luận | Bằng chứng | Mức |
|---|---|---|---|---|
| 1 | Login xử lý ở đâu? | Route `POST /api/auth/login` → `login` controller → `loginUser` service | `src/routes/auth.route.js:27`; `src/controllers/authController.js:33-44`; `src/services/authService.js:53-79` | Confirmed |
| 2 | Access token trả về thế nào? | Không trả trong body; gắn cookie HttpOnly qua `setAuthCookies` | `authController.js:37-43`; `tokenService.js:80-89` | Confirmed |
| 3 | Token lưu ở đâu? | Cookie `accessToken` (path `/`, SameSite=Strict, 15m) và `refreshToken` (path `/api/auth`, 7d). Không dùng localStorage/sessionStorage | `tokenService.js:63-78`; grep `localStorage|sessionStorage` trong `src/public/js` = 0 kết quả | Confirmed |
| 4 | Sau login frontend làm gì? | Redirect bằng `window.location.replace(next || '/account')`; không cập nhật state, không gọi API khác | `src/public/js/login.js:138-145` | Confirmed |
| 5 | Redirect trước hay sau cập nhật auth state? | Không có auth state client. Redirect sau khi fetch login resolve; trang mới render header từ cookie qua `currentUser` | `login.js:144`; `app.js:48`; `currentUser.js:9-49`; `header.ejs:236` | Confirmed |
| 6 | Có refresh token không? | Có, `POST /api/auth/refresh` + rotation `tokenVersion`. Nhưng `api.js` **không tự refresh khi 401**, chỉ retry CSRF | `auth.route.js:30`; `authController.js:50-61`; `authService.js:86-122`; `api.js:189-196` | Confirmed |
| 7 | Có thể gọi merge ngay sau login không? | Về nguyên tắc có, nếu chạy sau khi response login được xử lý (Set-Cookie đã áp dụng) hoặc server-side trong chính login. Hiện endpoint merge hỏng 401 nên chưa gọi được | `login.js:138-145`; `authController.js:37`; `cart.route.js:208-211` | Confirmed (endpoint hỏng) / Likely (thời điểm cookie) |
| 8 | Merge có thể chạy trước khi token sẵn sàng? | Có nếu gọi song song/trước khi login promise resolve → 401. Nếu gọi trong `.then` sau login, cookie đã set. Server-side loại bỏ hoàn toàn race này | `api.js:96-101`; `login.js:134-145`; `authenticate.js:26-30` | Likely |
| 9 | Merge lỗi có dùng tiếp Customer Cart được không? | Có — login đã thành công độc lập với merge. Tuy nhiên item guest chưa được gộp; cần giữ guest cart để retry | `authController.js:33-44`; `cart.route.js:230-232` | Confirmed (login độc lập) / Proposed (giữ guest) |

### 3.2 Luồng hiện tại

```mermaid
sequenceDiagram
  participant U as Browser
  participant L as login.js
  participant A as POST /api/auth/login
  participant S as authService
  participant DB as MongoDB
  participant R as Redirect
  U->>L: submit form
  L->>A: POST email/password
  A->>S: loginUser
  S->>DB: find User + bcrypt.compare
  DB-->>S: user hop le
  S-->>A: user + accessToken + refreshToken
  A-->>U: 200 JSON + Set-Cookie HttpOnly
  Note over A: Khong merge, khong doc cartId (authController.js:33-44)
  L->>R: window.location.replace(/account hoac next)
  R->>U: Tai lai trang, header render tu currentUser
  Note over U: Khong co loi goi /api/cart/merge (login.js:134-145)
```

### 3.3 Luồng đề xuất (server-side merge)

```mermaid
sequenceDiagram
  participant U as Browser co cookie cartId
  participant A as POST /api/auth/login
  participant S as authService
  participant M as cartMergeService de xuat
  participant DB as MongoDB
  U->>A: credentials + cookie cartId
  A->>S: loginUser
  S->>DB: xac thuc user
  S-->>A: user + tokens
  A->>A: setAuthCookies
  A->>M: merge(cartId, user._id) best effort
  M->>DB: claim guest cart nguyen tu
  M->>DB: doc customer cart + validate product/stock/price
  M->>DB: upsert items, cap qty, luu
  M->>DB: xoa guest cart, clear cookie cartId
  M-->>A: merged true/false + warnings
  A-->>U: 200 login (khong fail vi merge)
  U->>U: redirect, header/cart render tu DB
```

### 3.4 Hệ quả thiết kế

- **Ưu tiên server-side:** tránh phụ thuộc Dev 3/4, tránh race token, đảm bảo merge xảy ra dù frontend cũ chưa cập nhật.
- **Endpoint retry vẫn cần:** cho trường hợp merge best-effort thất bại (DB tạm lỗi) và cho client/device khác.
- **Không chặn login:** mọi lỗi merge phải được bắt; login vẫn 200. Đây là Proposed, cần Lead duyệt.

---

## 4. Current Cart Architecture

### 4.1 Thành phần

| Thành phần | Trạng thái | Bằng chứng |
|---|---|---|
| Cart Model | Có | `src/model/Cart.js:47-143` |
| Cart Controller | **Không có** | `src/controllers` không có file cart |
| Cart Service | **Không có** | `src/services` không có file cart |
| Cart Routes | Có, chứa toàn bộ logic | `src/routes/cart.route.js:1-245` |
| Cart Middleware | **Không có** auth/CSRF/validate | `cart.route.js:41-243` chỉ có `asyncHandler` |
| Guest identity | Cookie `cartId` (32 hex) ↔ `Cart.sessionId` | `src/routes/index.js:27-43`; `cart.route.js:22` |
| Session middleware | **Không có** `express-session` | `package.json:26-38` |
| Customer identity | `Cart.user` ObjectId | `Cart.js:49-53`; `cart.route.js:25-27` |
| Unique index | 1 cart/user, 1 cart/sessionId (partial) | `Cart.js:117-132` |
| Guest TTL | 30 ngày | `Cart.js:3-4,63-66,92-98,135-138` |
| Trùng SKU | Schema chặn trùng trong cùng cart | `Cart.js:100-113` |
| `_id` item | **Tắt** (`_id:false`) | `Cart.js:40` |

### 4.2 Luồng guest hiện tại (có lỗi)

```mermaid
flowchart TD
  P[Trang san pham] -->|POST /api/cart/items| C[cart.route.js]
  C -->|resolveCart| R{cookie cartId?}
  R -->|khong| G[Sinh sessionId moi VA KHONG set cookie]
  R -->|co| D[(Tim Cart theo sessionId)]
  G --> D2[(Tao Cart mo coi)]
  D2 -->|response| P
  P -->|F5 hoac sang /cart| H[Trang /cart tao cookie cartId MOI]
  H -->|cookie moi khong khop gio mo coi| E[Gio trong]
```

- `resolveCart` chỉ đọc cookie, không ghi cookie (`cart.route.js:21-36`).
- Cookie được tạo ở HTML route (`index.js:27-33,35-43`) và set sau khi render (`:164,335`).
- Vì vậy add-to-cart API và HTML cart có thể dùng hai `sessionId` khác nhau. Confirmed.

### 4.3 Merge inline trong HTML (đường duy nhất hiện hoạt động)

| Vị trí | Hành vi | Vấn đề | Mức |
|---|---|---|---|
| `index.js:119-165` (`GET /cart`) | Nếu chưa có customer cart: `updateOne` đổi guest → user | Sau đó `findOne({ sessionId: cartId })` trong khi `sessionId` đã `null` → trả `null`, render rỗng lần đầu | Confirmed |
| `index.js:135-144` | Nếu đã có customer cart: chỉ push SKU chưa tồn tại | Không cộng qty, không re-check stock/giá | Confirmed |
| `index.js:143,164` | `clearCookie('cartId')` rồi cuối handler `setCartCookie(res, cartId)` | Cookie bị set lại, ý định xóa vô hiệu | Confirmed |
| `index.js:261-336` (`GET /checkout`) | Sao chép cùng logic | Cùng lỗi convert + clearCookie | Confirmed |
| `cart.route.js:205-243` (`GET /api/cart/merge`) | Merge skip SKU + xóa guest | 401 do mount order; GET mutate; không transaction | Confirmed |

### 4.4 Lỗi `_id` và mapping frontend

| Nội dung | Bằng chứng | Mức |
|---|---|---|
| `cartItemSchema` đặt `_id: false` | `Cart.js:40` | Confirmed |
| Route update/delete gọi `it._id.toString()` | `cart.route.js:145,184` | Confirmed |
| Runtime: `items[0]._id` là `undefined`, `.toString()` ném TypeError | Đã tái hiện trong audit trước bằng `node -e` | Confirmed |
| View cart dùng `item.itemId`, `item.quantity`, `item.totalPrice` không có trong schema | `src/views/pages/cart.ejs:62-69` | Confirmed |
| JS cart so sánh `item._id`/`item.id` | `src/public/js/cart.js:101-102,202-203` | Confirmed |

---

## 5. Proposed Merge API Contract

> **Đây là đề xuất, chưa được Dev 2/Lead phê duyệt.** Không sửa `cart.route.js`, không tạo service trong giai đoạn này.

### 5.1 Schema response hiện hành (phải tái sử dụng)

Thành công:

```json
{ "success": true, "message": "…", "data": { } }
```

Nguồn: `authController.js:39-43`; `cart.route.js:48-55`; `csrf.js:85-88`.

Lỗi:

```json
{ "success": false, "error": "…", "details": { } }
```

Nguồn: `src/middleware/errorHandler.js:91-101`. `details` chỉ có với lỗi < 500.

### 5.2 Đề xuất endpoint

| Thuộc tính | Đề xuất |
|---|---|
| Method + path | `POST /api/cart/merge` |
| Auth | `authenticate` (access token cookie/Bearer), kiểm tra `tokenVersion` |
| Guest identifier | Cookie `cartId` (32 hex); **không** nhận `sessionId`/`userId` từ body/query |
| CSRF | `csrfProtection` (double-submit + Origin) |
| Body | Không bắt buộc; nếu có chỉ cho phép `{}`; reject field lạ |
| Idempotency | Tự nhiên nhờ claim guest nguyên tử; không cần header |
| Rate limit | Đề xuất limiter riêng hoặc dùng `authLimiter` |
| Transaction | Ưu tiên nếu deployment hỗ trợ; nếu không, atomic claim + compensation |
| Cookie sau merge | `clearCookie('cartId', { path: '/' })` chỉ khi merge thành công |

### 5.3 Response đề xuất

Thành công (kể cả no-op):

```json
{
  "success": true,
  "message": "Da gop gio hang",
  "data": {
    "merged": true,
    "alreadyMerged": false,
    "items": [],
    "subtotal": 0,
    "shippingFee": 0,
    "total": 0,
    "count": 0,
    "warnings": [
      { "sku": "SP-AO-001-M-DEN", "reason": "OUT_OF_STOCK", "requestedQty": 2, "appliedQty": 0 }
    ]
  }
}
```

No-op:

```json
{
  "success": true,
  "message": "Khong co gio khach can gop",
  "data": { "merged": false, "reason": "NO_GUEST_CART", "items": [], "count": 0, "warnings": [] }
}
```

Lỗi hệ thống: theo `errorHandler`:

```json
{ "success": false, "error": "Lỗi máy chủ nội bộ" }
```

### 5.4 Bảng phân biệt kết quả

| Tình huống | HTTP đề xuất | `success` | `data.merged` / `reason` | Ghi chú |
|---|---|---|---|---|
| Merge thành công | 200 | true | `merged:true` | Trả cart customer sau merge |
| Guest Cart rỗng | 200 | true | `merged:false, reason:EMPTY_GUEST_CART` | Không tạo customer cart rỗng |
| Guest Cart không tồn tại | 200 | true | `merged:false, reason:NO_GUEST_CART` | Không lỗi, tránh enumeration |
| Cookie không hợp lệ | 400 hoặc 200 no-op | true/false | `reason:INVALID_CART_ID` | **Cần Dev 2/Lead chốt**; đề xuất 400 vì đây là input sai |
| Không có quyền truy cập | 401 | false | `error` | Thiếu/hết hạn/thu hồi token |
| CSRF sai | 403 | false | `error` | Theo `csrf.js:71-73` |
| Sản phẩm không còn hợp lệ | 200 | true | `warnings[]` + `merged:true/false` | Không đưa item vào; không fail toàn bộ |
| Sản phẩm hết hàng | 200 | true | `warnings[]` | Bỏ hoặc cap 0; cần quyết định |
| Số lượng vượt giới hạn | 200 | true | `warnings[]` | Cap theo `min(stock, 99)` đề xuất |
| Merge đã thực hiện trước đó | 200 | true | `merged:false, alreadyMerged:true` | Idempotent |
| Lỗi hệ thống | 500 | false | `error` | Giữ guest cart để retry |

### 5.5 API contract matrix

| Nội dung | Đề xuất Dev 1 | Cần Dev 2 xác nhận | Cần Lead phê duyệt |
|---|---|---|---|
| Method/path | `POST /api/cart/merge` | Có (route do Dev 2 sở hữu) | Có (thay `GET`) |
| Auth middleware | `authenticate` (req.user, tokenVersion) | Có | Không |
| Guest identifier | Cookie `cartId`, không nhận từ body | Có (Dev 2 đang set cookie ở đâu) | Không |
| CSRF | `csrfProtection` bắt buộc | Có | Không |
| Response schema | Tái dùng `success/data`, `success/error` | Có | Không |
| Warning schema | `warnings[]` với `sku/reason/requestedQty/appliedQty` | Có | Có (nội dung nghiệp vụ) |
| Trùng SKU | Cộng qty, cap tồn/99 | Có | **Có** |
| Item không hợp lệ | Bỏ + warning, không fail toàn bộ | Có | **Có** |
| Cookie sai định dạng | 400 `INVALID_CART_ID` (hoặc 200 no-op) | Có | **Có** |
| Idempotency | Atomic claim guest; lần sau no-op | Có | Không |
| Transaction | Ưu tiên transaction; fallback claim + compensation | Có | **Có** (hạ tầng) |
| Giữ guest khi lỗi | Không xóa trước khi customer lưu xong | Có | Không |
| Rate limit | Limiter riêng | Có | Không |
| Giá | Re-read từ DB, không tin `unitPrice` cũ | Có | Không |
| Logging | Không log cookie/token/cartId đầy đủ | Có | Không |

---

## 6. Frontend Integration Plan

### 6.1 Hiện trạng frontend

| Câu hỏi | Kết luận | Bằng chứng |
|---|---|---|
| File login hiện tại | `src/public/js/login.js` | `login.ejs:47` |
| File API client | `src/public/js/api.js` (`window.ABMT.api`) | `api.js:209-243` |
| File cart state/store | **Không có store**. Cart page thao tác trực tiếp qua API; header do server render | `cart.js:1-232`; `header.ejs:244-251` |
| File xử lý redirect | `login.js` (`window.location.replace`) | `login.js:141-144` |
| Trạng thái xác thực client | **Không có**; server render `locals.currentUser` | `currentUser.js:31-44`; `header.ejs:236` |
| CSRF client | Tự gắn header cho mọi method không phải GET/HEAD | `api.js:88-94` |
| Retry CSRF | Có, đúng 1 lần khi 403 chứa "csrf" | `api.js:189-196` |
| Auto refresh token | **Không có** | `api.js` không thấy `/api/auth/refresh` |

### 6.2 Điểm chèn merge

**Phương án A (khuyến nghị): server-side trong login.**
- Chèn sau `setAuthCookies` (`authController.js:37`), trước `res.status(200).json` (`:39`).
- Không cần sửa frontend; redirect hiện tại vẫn đúng.
- Không có race token vì merge chạy trong cùng request, dùng `req.cookies.cartId` và user vừa xác thực.

**Phương án B: frontend gọi sau login.**
- Chèn trong `.then` của `login.js`, **trước** `window.location.replace` (`login.js:138-145`).
- Phải `await window.ABMT.api.post('/api/cart/merge')`; nếu không await, redirect hủy request.
- Cần cờ single-flight và chỉ gọi khi login thành công.
- Phụ thuộc Dev 3/4 sửa file frontend.

**Phương án C: tiếp tục merge inline trong `/cart` và `/checkout`.**
- Không khuyến nghị: trễ (chỉ merge khi user mở cart), trùng logic, có bug convert/clearCookie, và có thể merge lặp sau khi endpoint server-side đã merge.

### 6.3 Thứ tự đề xuất

```text
Login thành công
→ setAuthCookies (server)
→ merge server-side (best-effort, không chặn login)
→ trả 200 login
→ frontend redirect (/account hoặc next)
→ trang mới render header/cart từ DB
```

Nếu chọn B:

```text
Login thành công (cookie đã set)
→ POST /api/cart/merge (await)
→ cập nhật badge từ data.count nếu cần
→ redirect
```

### 6.4 Cập nhật Customer Cart sau merge

- **Cách đáng tin cậy:** full page navigation/redirect; header và `/cart` render lại từ DB.
- **Nếu muốn cập nhật không reload:** dùng `data.count` để set badge (pattern có sẵn ở `product-detail.js:271-277`) và render lại danh sách từ `data.items`. Tuy nhiên hiện không có component/store dùng chung, nên đề xuất **không** làm trong phạm vi T5-1-1.
- **Không** dựa vào `cartCount` của trang hiện tại vì nhiều route truyền `0` (`index.js:210,256`).

### 6.5 Xử lý lỗi và chống gọi lặp

| Tình huống | Đề xuất |
|---|---|
| Merge 401/403 | Không chặn login; redirect bình thường; log server; retry ở lần mở cart |
| Merge timeout/network | Không chặn login; guest cart còn nguyên; retry idempotent |
| Merge trả warnings | Hiển thị thông báo không chặn (toast) sau redirect nếu có cơ chế truyền; otherwise log |
| Gọi lặp do double submit | Nút submit đã disable (`login.js:127-132`) + cờ `merging` + endpoint idempotent |
| Gọi lặp do mở nhiều tab | Endpoint idempotent/atomic claim; tab thứ hai nhận no-op |
| Redirect xảy ra trước merge | Chỉ xảy ra ở phương án B nếu quên await; code review bắt buộc |

---

## 7. Merge Business Rules

> Các đề xuất dưới đây **chưa phải quyết định nghiệp vụ chính thức**. Cột "Cần duyệt" đánh dấu mục cần Lead/PO.

| # | Tình huống | Hành vi đề xuất | Quy tắc dữ liệu | Transaction | Cần duyệt |
|---|---|---|---|---|---|
| 1 | Guest có hàng, Customer rỗng | Chuyển toàn bộ item hợp lệ; tạo customer cart nếu chưa có | Copy item; xóa guest sau khi lưu thành công | Nên có | Không |
| 2 | Hai cart cùng SKU | **Cộng qty**, cap theo tồn và giới hạn mua | `newQty = min(old + guest, stock, 99)`; warning nếu bị cap | Nên có | **Có (D1, D2)** |
| 3 | Cùng sản phẩm khác variant | Giữ cả hai dòng | Unique theo SKU, không theo product | Không bắt buộc | Không |
| 4 | Tổng vượt giới hạn | Cap `min(stock, 99)`; trả warning | Không vượt `Products.variants.stock` | Nên có | **Có (D2)** |
| 5 | Sản phẩm hết hàng | Bỏ item, warning `OUT_OF_STOCK` | `stock > 0` | Không | **Có (D3)** |
| 6 | Sản phẩm xóa/ngừng bán | Bỏ item, warning `PRODUCT_UNAVAILABLE` | Kiểm tra `isDeleted`, `isActive` | Không | **Có (D3)** |
| 7 | Guest Cart rỗng | No-op 200, không tạo customer cart | `items.length === 0` | Không | Không |
| 8 | Guest Cart không tồn tại | No-op 200 | Không lỗi | Không | Không |
| 9 | Cookie không hợp lệ | 400 `INVALID_CART_ID` hoặc no-op 200 | Validate `^[a-f0-9]{32}$` | Không | **Có (D4)** |
| 10 | Merge nhiều lần | Idempotent: lần đầu merge, lần sau `alreadyMerged:true` | Atomic claim guest | Không bắt buộc | Không |
| 11 | Hai request đồng thời | Chỉ một request claim được guest | `findOneAndDelete({sessionId})` hoặc update có điều kiện; xử lý `E11000` | Nên có | **Có (D7)** |
| 12 | Đăng nhập nhiều thiết bị | Mỗi thiết bị merge guest của chính nó vào cùng customer cart | Cộng dồn theo SKU, cap tồn; không merge chéo | Nên có | **Có (D2)** |
| 13 | Merge thất bại giữa chừng | **Không mất Guest Cart**; trả lỗi; login vẫn thành công | Không xóa guest trước khi customer lưu; compensation nếu đã claim | **Có** | **Có (D7)** |

**Bổ sung bắt buộc:** giá phải đọc lại từ `Product`/variant tại thời điểm merge, không tin `unitPrice` snapshot trong guest cart (`cart.route.js:112` hiện lấy lúc add). WBS T5-2-1 yêu cầu "tính lại giá từ DB, không tin giá client" (sheet `02_WBS` dòng 52). Confirmed.

---

## 8. File Ownership Matrix

| File | Owner hiện tại | Dev 1 có thể sửa? | Điều kiện |
|---|---|---|---|
| `src/controllers/authController.js` | Dev 1 (T3-1-2) | **Có** | Sau khi Lead duyệt phương án server-side merge |
| `src/services/authService.js` | Dev 1 (T3-1-2) | **Có** | Chỉ nếu cần truyền thêm context; ưu tiên không đổi |
| `src/services/cartMergeService.js` (mới) | Dev 1 (T5-1-1) | **Có** | Tạo mới khi implementation được duyệt |
| `test/cart.merge.*.test.js` (mới) | Dev 1 | **Có** | Test unit/integration không phá dữ liệu |
| `src/routes/cart.route.js` | Dev 2 (T5-2-1/2/3); git history Dev 3 | **Không** | Chỉ khi Dev 2/Lead đồng ý; cần API contract ổn định |
| `src/model/Cart.js` | Dev 2 (T2-2-1/T5-2-3) | **Không** | Chỉ Dev 2 |
| `src/routes/index.js` (cart/checkout HTML) | Dev 3/4 (page/view) | **Không** | Cần phối hợp để bỏ/ giữ merge inline |
| `src/views/pages/cart.ejs` | Dev 4 (T5-4-1) | **Không** | Cần Dev 4 map field |
| `src/views/pages/checkout.ejs` | Dev 4 | **Không** | Cần Dev 4 |
| `src/public/js/cart.js` | Dev 3 (T5-3-1) | **Không** | Cần Dev 3 |
| `src/public/js/login.js` | Dev 3/4 (frontend) | **Không** (giai đoạn này) | Chỉ nếu chọn phương án B và có phê duyệt |
| `src/public/js/api.js` | Dev 3/4 (shared client) | **Không** | Chỉ khi cần thay đổi contract chung |
| `src/views/partials/header.ejs` | Dev 3/4 (shared layout) | **Không** | Cần Lead nếu sửa |
| `src/app.js` | Shared / Lead | **Không** | Chỉ Lead; không đổi mount order toàn cục |
| `src/middleware/authenticate.js` | Dev 1 (T3-1-2) | **Có** (chỉ đọc/dùng) | Không cần sửa cho merge |
| `src/middleware/csrf.js` | Shared / Dev 1 | **Có** (chỉ dùng) | Không cần sửa |
| `package.json` | Shared | **Không** | Không thêm dependency |
| `postman/Cart*.json` (mới) | Dev 2 (T5-2-1) | **Không** | Dev 2 tạo |
| `docs/ABMT_Phan_chia_cong_viec.xlsx` | Lead | **Không** | Không sửa WBS |

**Phân loại:**
- **Dev 1 tự tích hợp:** `authController.js`, `cartMergeService.js` (mới), test mới.
- **Dev 2 sở hữu:** `cart.route.js`, `Cart.js`, Postman Cart.
- **Dùng chung cần Lead:** `app.js`, `header.ejs`, `api.js`.
- **Chỉ sửa khi contract ổn định:** `login.js`, `cart.js`, `cart.ejs`, `checkout.ejs`, `index.js`.

---

## 9. Dependency Matrix

Nguồn WBS: sheet `02_WBS` dòng 49-54; sheet `06_Phụ thuộc` dòng 18-22 (`docs/ABMT_Phan_chia_cong_viec.xlsx`, đọc in-memory, không ghi file).

| Dependency | Owner | Trạng thái hiện tại | Bằng chứng | Điều kiện để Dev 1 tiếp tục |
|---|---|---|---|---|
| T3-1-2 Login | Dev 1 | PASS (audit Phase 2) | `auth.route.js:27`; `authController.js:33-44` | Không chặn |
| T3-2-2 API Product | Dev 2 | Đã có trên `main` | `src/model/Products.js`; `products.route.js` | Không chặn |
| T5-2-1 API Cart | Dev 2 | **Chưa bắt đầu, 0%** | WBS dòng 52; code cũ `cart.route.js` | Cần endpoint + test + Postman + xác nhận contract |
| T5-2-2 Kiểm tra tồn kho | Dev 2 | **Chưa bắt đầu, 0%** | WBS dòng 53; `cart.route.js:83-90,150-155` | Cần logic stock dùng lại được cho merge |
| T5-2-3 Hai chế độ giỏ | Dev 2 | **Chưa bắt đầu, 0%** | WBS dòng 54; `Cart.js` có model nhưng flow hỏng | Cần guest cookie + convert/merge hoạt động |
| Cookie `cartId` cho guest | Dev 2 | **Chưa có trong API** | `cart.route.js:31-33`; `index.js:164,335` | Phải set khi tạo guest cart qua API |
| Guest Cart API | Dev 2 | Có code, chưa nghiệm thu | `cart.route.js:41-126` | Cần test chứng minh giỏ tồn tại qua reload |
| Customer Cart API | Dev 2 | Có code, chưa nghiệm thu | `cart.route.js:21-36` | Cần xác nhận identity từ token, không `res.locals` |
| Cart merge endpoint | Dev 2 | Hỏng 401, GET mutate | `cart.route.js:205-243`; `app.js:46-48` | Cần `POST` + `authenticate` + CSRF |
| Authentication cho cart | Dev 2 / shared | **Chưa gắn** | `cart.route.js` không import `authenticate` | Phải dùng `req.user` từ `authenticate` |
| CSRF cho cart write | Dev 2 / shared | **Chưa gắn** | `cart.route.js:41-243`; `csrf.js:59-76` | Phải gắn `csrfProtection` |
| Inventory validation | Dev 2 | Có một phần ở add/update | `cart.route.js:72-103,150-155` | Cần tái sử dụng cho merge + xử lý item không hợp lệ |
| Cart test | Dev 2/QA | Chỉ có model test | `test/cart.model.test.js`; không có test API Cart | Cần bộ test API + integration |
| Postman collection | Dev 2 | **Không có Cart** | `postman/` chỉ có AdminUsers + collection cũ | Cần collection Cart |

**Blocker phối hợp:** Dev 1 **không tự sửa** các file trên. Nếu Dev 2 chưa sẵn sàng, Dev 1 chỉ có thể làm `cartMergeService` thuần + unit test với dữ liệu giả, nhưng không thể chứng minh end-to-end.

---

## 10. Test Plan

> Không viết test code trong giai đoạn này. Không chạy test có nguy cơ ghi/xóa DB thật.

### 10.1 Quy ước

- **Unit (U):** in-memory, fake model, không DB.
- **API (A):** supertest + fake User; cần fake Cart hoặc DB test.
- **Integration (I):** `TEST_MONGODB_URI` trỏ DB có tên chứa `test`, dùng prefix `RUN_ID` như `test/integration/checkout.integration.test.js:21-25`; chỉ xóa dữ liệu do lần chạy tạo.
- **E2E/manual (M):** browser thật, DB test.

### 10.2 A. Happy path

| ID | Mục đích | Input | Expected | Owner | Dependency |
|---|---|---|---|---|---|
| A1 | Guest có cart, customer chưa có cart | cartId hợp lệ + access token | 200, `merged:true`, item chuyển sang cart user, guest bị xóa, cookie clear | Dev 1 + Dev 2 | Merge service + Cart API |
| A2 | Guest + customer khác SKU | Hai cart khác SKU | 200, cart customer chứa hợp (union) | Dev 1 | Merge service |
| A3 | Trùng SKU | Cùng SKU qty 2 + 3 | 200, qty = 5 (hoặc cap), không nhân đôi dòng | Dev 1 | D1/D2 |
| A4 | Cùng product khác variant | SKU M-DEN + L-DEN | 200, giữ 2 dòng | Dev 1 | Merge service |
| A5 | Customer đã có cart | Cart customer có sẵn item | Item cũ giữ nguyên, item guest thêm/cộng | Dev 1 | Merge service |
| A6 | Guest rỗng | Cart guest `items: []` | 200, `merged:false`, không tạo customer cart rỗng | Dev 1 | Merge service |
| A7 | Không có cookie cartId | Không gửi cookie | 200, no-op, không lỗi | Dev 1 | Merge service |

### 10.3 B. Authentication và authorization

| ID | Mục đích | Input | Expected | Owner | Dependency |
|---|---|---|---|---|---|
| B1 | Không token | POST merge không cookie | 401 `Chua dang nhap` | Dev 2 | `authenticate` |
| B2 | Token hết hạn | JWT exp quá khứ | 401 `Phien dang nhap da het han` | Dev 2 | `authenticate` |
| B3 | Token sai chữ ký | JWT secret khác | 401 `Token khong hop le` | Dev 2 | `authenticate` |
| B4 | Dùng refresh token làm access | Cookie access = refresh JWT | 401 | Dev 2 | `authenticate:43-45` |
| B5 | Token bị thu hồi | `tokenVersion` tăng sau logout | 401 | Dev 2 | `authenticate:53-55` |
| B6 | Client gửi `userId`/`sessionId` giả | Body/query có field lạ | Bỏ qua hoàn toàn; chỉ dùng token + cookie | Dev 1 + Dev 2 | Contract |
| B7 | Guest không thể merge vào customer khác | Token A + cookie cart của B | Chỉ merge vào cart của A; không đọc/ghi cart B | Dev 2 | Merge service |

### 10.4 C. Cookie

| ID | Mục đích | Input | Expected | Owner | Dependency |
|---|---|---|---|---|---|
| C1 | Cookie hợp lệ | 32 hex khớp guest cart | 200, merge | Dev 2 | Cookie do API set |
| C2 | Cookie không tồn tại | Không gửi | 200 no-op | Dev 1 | Contract |
| C3 | Cookie sai định dạng | `abc`, chuỗi dài, ký tự lạ | 400 `INVALID_CART_ID` hoặc no-op (theo D4) | Dev 1 + Dev 2 | D4 |
| C4 | Cookie trỏ cart đã xóa/đã merge | cartId không còn document | 200 no-op | Dev 1 | Merge service |
| C5 | Cookie trỏ cart đã convert (sessionId null) | cartId cũ | 200 no-op; không truy cập cart user khác | Dev 1 + Dev 2 | Merge service |
| C6 | Cookie bị sửa bởi client | cartId của người khác | Chỉ ảnh hưởng cart gắn cookie đó; không lộ dữ liệu khác | Dev 2 | Security review |

### 10.5 D. Business validation

| ID | Mục đích | Input | Expected | Owner | Dependency |
|---|---|---|---|---|---|
| D1 | Hết tồn kho | Variant `stock = 0` | Bỏ item + warning `OUT_OF_STOCK`; 200 | Dev 1 | T5-2-2 |
| D2 | Sản phẩm bị xóa | `isDeleted: true` | Bỏ item + warning `PRODUCT_UNAVAILABLE` | Dev 1 | Product model |
| D3 | Sản phẩm ngừng bán | `isActive: false` | Bỏ item + warning | Dev 1 | Product model |
| D4 | Số lượng vượt tồn | qty guest > stock | Cap theo stock/99 + warning | Dev 1 | D2 |
| D5 | Variant không tồn tại | SKU không có trong product | Bỏ item + warning `VARIANT_NOT_FOUND` | Dev 1 | Product model |
| D6 | Giá đã thay đổi | Guest `unitPrice` cũ | Dùng giá DB hiện tại, không tin snapshot | Dev 2 | T5-2-1 |
| D7 | Tất cả item không hợp lệ | Toàn bộ hết hàng/xóa | 200, cart customer không đổi, warnings đầy đủ | Dev 1 | Merge service |
| D8 | Cart rỗng | `items: []` | No-op 200 | Dev 1 | Merge service |

### 10.6 E. Reliability

| ID | Mục đích | Input | Expected | Owner | Dependency |
|---|---|---|---|---|---|
| E1 | Merge hai lần | Gọi tuần tự 2 lần | Lần 2 `alreadyMerged:true`, không nhân đôi qty | Dev 1 | Idempotency |
| E2 | Request đồng thời | 2 POST song song | Chỉ 1 claim guest; không mất item, không E11000 | Dev 1 + Dev 2 | Atomic claim / transaction |
| E3 | Transaction thất bại | Giả lập lỗi sau khi claim | Rollback/compensation; guest còn; trả 5xx | Dev 1 | D7 |
| E4 | Network timeout | Client timeout khi merge | Guest còn; retry an toàn | Dev 1 | Idempotency |
| E5 | Frontend retry | Retry sau lỗi | Không nhân đôi qty | Dev 1 | Idempotency |
| E6 | Race tạo customer cart | 2 request cùng tạo | Một cart duy nhất; request còn lại re-read/retry | Dev 1 + Dev 2 | Unique index / E11000 |
| E7 | Merge chậm | DB chậm | Login vẫn 200 trong ngưỡng; merge best-effort | Dev 1 | D9 (timeout policy) |

### 10.7 F. Regression

| ID | Mục đích | Input | Expected | Owner | Dependency |
|---|---|---|---|---|---|
| F1 | Login thành công | Email/password đúng | 200, cookie set, không lộ token | Dev 1 | Đã có test |
| F2 | Login sai | Sai password | 401, không set cookie | Dev 1 | Đã có test |
| F3 | Logout | POST logout + CSRF | 200, cookie clear, tokenVersion tăng | Dev 1 | Đã có test |
| F4 | Refresh token | Refresh hợp lệ | 200, rotation, token cũ bị thu hồi | Dev 1 | Đã có test |
| F5 | `GET /api/cart` | Token/cookie | 200, đúng cart | Dev 2 | Cart API |
| F6 | Thêm/sửa/xóa item | POST/PUT/DELETE | 200/4xx đúng, không lỗi `_id` | Dev 2 | Fix `_id` |
| F7 | Trang `/cart` | HTML | Render đúng item/summary, không merge lặp | Dev 3/4 | Bỏ merge inline |
| F8 | Checkout | User có cart | Render/redirect đúng | Dev 3/4 | Cart |
| F9 | Route admin | Admin token | Không ảnh hưởng | Dev 2 | — |
| F10 | CSRF hiện có | Refresh/logout thiếu token | 403 | Dev 1 | Đã có test |

### 10.8 Test có thể chạy an toàn ngay khi implementation

- Unit `cartMergeService` với item giả + product/variant giả.
- Supertest với fake User + fake Cart in-memory (nếu Dev 2 tách service khỏi Mongoose).
- Không chạy `test/category.api.test.js`, `product.api.test.js` (có `deleteMany`).
- Không chạy Postman ghi dữ liệu thật.

---

## 11. Security Considerations

| Chủ đề | Đánh giá | Bằng chứng | Mức |
|---|---|---|---|
| Xác thực | Phải dùng `authenticate`, không dùng `res.locals.currentUser`; kiểm tra `tokenVersion` | `authenticate.js:25-60`; `currentUser.js` không kiểm tra `ver` | Confirmed |
| CSRF | Bắt buộc cho `POST /api/cart/merge`; client đã tự gắn header | `api.js:88-94`; `csrf.js:59-76` | Confirmed |
| CSRF qua GET hiện tại | Endpoint merge GET mutate, `SAFE_METHODS` bỏ qua CSRF | `cart.route.js:205`; `csrf.js:6,59-62` | Confirmed |
| Guest identity | Chỉ dựa trên bí mật cookie `cartId` 128-bit; không bind user | `index.js:30`; `cart.route.js:22` | Confirmed |
| Cookie flags | `cartId`: HttpOnly, SameSite=Lax, Secure production, 30 ngày | `index.js:35-43` | Confirmed |
| Auth cookie flags | HttpOnly, SameSite=Strict, path `/`; refresh path `/api/auth` | `tokenService.js:63-78` | Confirmed |
| IDOR | Không nhận `userId` từ client; chỉ merge vào user của token | `cart.route.js:208-216` | Confirmed (thiết kế) |
| Cookie của người khác | Ai có cookie thì điều khiển cart đó; không có kiểm tra chủ sở hữu thứ hai | `cart.route.js:213-214` | Confirmed |
| Enumeration | No-op cho guest không tồn tại/rỗng; không phân biệt lỗi | Đề xuất | Proposed |
| Replay | Atomic claim khiến replay sau merge thành no-op; replay đồng thời cần transaction/claim | `cart.route.js:230-232` | Confirmed (thiết kế) / Likely (race) |
| Giá | Không tin `unitPrice` client; re-read DB | WBS dòng 52; `cart.route.js:112` | Confirmed |
| Logging | Không log cookie/token/cartId đầy đủ | `errorHandler.js:69-78` | Confirmed |
| Rate limit | Merge có thể bị lạm dụng; đề xuất limiter | `auth.route.js:27,30` dùng `authLimiter` | Proposed |
| XSS | Cookie HttpOnly; nhưng `cartId` vẫn bị đọc bởi server, không lộ qua JS | `index.js:37` | Confirmed |
| Transaction | Không có trong code hiện tại; deployment chưa xác minh | Không thấy `startSession`/`withTransaction` trong `src` | Not Verified |

**Khuyến nghị bảo mật chính:** không sửa 401 bằng cách mount `currentUser` trước `/api` (thay đổi toàn cục, `currentUser` không kiểm tra `tokenVersion`). Thay vào đó gắn `authenticate` + `csrfProtection` trực tiếp cho route merge, dùng `POST`.

---

## 12. Readiness Assessment

| Phần | Trạng thái | Lý do | Bằng chứng |
|---|---|---|---|
| Login integration | **READY WITH CONDITIONS** | Điểm chèn rõ; cần Lead duyệt server-side merge | `authController.js:33-44` |
| API contract | **NEEDS DECISION** | Đề xuất đã có; chưa Dev 2/Lead chốt method/schema/warnings | Mục 5 |
| Frontend integration | **READY WITH CONDITIONS** | Có thể không sửa nếu chọn server-side; nếu chọn client cần sửa `login.js` | `login.js:134-145` |
| Cart API | **BLOCKED** | WBS 0%, không test/Postman, code lỗi | WBS dòng 52-54 |
| Guest Cart identification | **BLOCKED** | API không set cookie `cartId` | `cart.route.js:31-33`; `index.js:164,335` |
| Authentication/CSRF cho cart | **BLOCKED** | Route không gắn middleware | `cart.route.js:41-243` |
| Merge business rules | **NEEDS DECISION** | Cộng qty/cap/item lỗi/transaction chưa chốt | Mục 7 |
| Testing | **READY WITH CONDITIONS** | Test plan đủ; cần DB test riêng hoặc fake Cart | Mục 10 |
| File ownership | **NEEDS DECISION** | `cart.route.js` do Dev 2 nhưng cần sửa cho merge | Mục 8 |
| **T5-1-1 end-to-end** | **BLOCKED** | Không thể pass DoD khi Cart API/guest cookie chưa sẵn sàng | Tổng hợp |

**Không tuyên bố T5-1-1 hoàn thành.** Preparation của Dev 1 đã xong; implementation bị chặn bởi Dev 2 + quyết định Lead.

---

## 13. Required Dev 2 Actions

| ID | Việc cần làm | File | Ưu tiên |
|---|---|---|---|
| D2-1 | Cấp cookie `cartId` khi tạo guest cart qua API (và không tạo giỏ mồ côi) | `src/routes/cart.route.js:31-33` | Cao |
| D2-2 | Chuyển merge sang `POST`, gắn `authenticate` + `csrfProtection` | `cart.route.js:205-243` | Cao |
| D2-3 | Sửa `_id` item: bật `_id` cho `cartItemSchema` hoặc dùng định danh khác nhất quán | `Cart.js:40`; `cart.route.js:145,184` | Cao |
| D2-4 | Kiểm tra lại product/variant/stock/giá khi merge; trả warnings | `cart.route.js` | Cao |
| D2-5 | Idempotency + atomic claim guest (và transaction nếu hạ tầng cho phép) | `cart.route.js` | Cao |
| D2-6 | Bỏ/sửa merge inline trong HTML để tránh merge lặp; sửa `clearCookie` bị set lại | `src/routes/index.js:124-146,164,269-291,335` | Trung bình |
| D2-7 | Test API Cart + integration + Postman collection Cart | `test/`, `postman/` | Cao |
| D2-8 | Xác nhận contract response/warnings với Dev 1 | — | Cao |
| D2-9 | Xác nhận ai sở hữu `cart.route.js` trong giai đoạn T5-1-1 | — | Cao |

---

## 14. Required Lead/PO Decisions

| ID | Quyết định | Ảnh hưởng | Đề xuất Dev 1 |
|---|---|---|---|
| D1 | Trùng SKU: cộng qty hay bỏ qua? | Semantics + test + UX | Cộng qty, cap |
| D2 | Giới hạn số lượng: 99? theo tồn kho? | Dữ liệu + UX | `min(stock, 99)` server-side |
| D3 | Item hết hàng/xóa/ngừng bán: bỏ hay giữ cảnh báo? | Dữ liệu + thông báo | Bỏ + warnings |
| D4 | Cookie sai định dạng: 400 hay 200 no-op? | Contract + bảo mật | 400 `INVALID_CART_ID` |
| D5 | Merge tự động server-side trong login hay frontend gọi? | Độ tin cậy + ownership | Server-side best-effort + endpoint retry |
| D6 | Endpoint: `POST /api/cart/merge` thay `GET`? Giữ GET tương thích? | API contract + CSRF | `POST`; không giữ GET mutate |
| D7 | Transaction (replica set) hay atomic claim + compensation? | Hạ tầng + an toàn dữ liệu | Ưu tiên transaction; fallback claim |
| D8 | Có cho phép Dev 1 sửa `cart.route.js`/`Cart.js` không? | Tiến độ + xung đột | Không; Dev 2 làm, Dev 1 làm service |
| D9 | Merge lỗi/chậm có được phép không chặn login? Timeout bao lâu? | UX + độ phức tạp | Không chặn; timeout ngắn |
| D10 | Có sửa `app.js` mount `currentUser` trước `/api` không? | Ảnh hưởng toàn API | Không; dùng `authenticate` cục bộ |
| D11 | Có cho phép thay đổi `header.ejs`/`api.js` không? | Shared file | Không cần nếu redirect toàn trang |
| D12 | Ai review/chấp nhận test evidence của T5-1-1? | QA | Dev 2 + Lead |

---

## 15. Recommended Implementation Steps

> Chỉ thực hiện sau khi người dùng/Lead phê duyệt. Không tự triển khai.

1. **Chốt D1–D12** với Lead/PO; xác nhận D2-1…D2-9 với Dev 2.
2. **Dev 2 hoàn tất nền tảng cart:** cookie `cartId`, `_id`, auth/CSRF, stock/price, test API, Postman; xác nhận guest cart tồn tại qua reload.
3. **Dev 1 tạo `cartMergeService` thuần:** input `{ cartId, userId }`, đọc guest/customer, validate product/variant/stock/price, cộng qty cap, trả `{ merged, items, warnings }`; unit test in-memory.
4. **Dev 1 tích hợp server-side trong `authController.login`:** gọi service sau `setAuthCookies`, bọc try/catch, không chặn login; truyền `req.cookies.cartId`.
5. **Dev 1 phối hợp Dev 2 thêm `POST /api/cart/merge`:** `authenticate` + `csrfProtection`, dùng lại service, trả schema thống nhất.
6. **Bỏ merge inline ở HTML** (Dev 3/4 + Dev 2) để tránh merge lặp; sửa `clearCookie`/`setCartCookie`.
7. **Frontend:** nếu chọn phương án B, sửa `login.js` await merge trước redirect, single-flight; nếu chọn A, không sửa.
8. **Test:** chạy unit + API + integration trên DB test riêng; regression F1–F10.
9. **Evidence:** cập nhật báo cáo implementation riêng; **không** tự chuyển T5-1-2.
10. **Dừng** sau khi báo cáo preparation được review; chờ phê duyệt.

---

## Phụ lục A — Bảng bằng chứng nhanh

| Nội dung | File:line |
|---|---|
| Login controller không merge | `src/controllers/authController.js:33-44` |
| Login service trả token | `src/services/authService.js:53-79` |
| Login route không CSRF | `src/routes/auth.route.js:27` |
| Refresh/logout có CSRF | `src/routes/auth.route.js:30-31` |
| Cookie auth HttpOnly | `src/services/tokenService.js:63-89` |
| `authenticate` kiểm tra tokenVersion | `src/middleware/authenticate.js:25-60` |
| `currentUser` không kiểm tra ver | `src/middleware/currentUser.js:31-44` |
| Mount order `/api` trước `currentUser` | `src/app.js:46-48` |
| Frontend login chỉ redirect | `src/public/js/login.js:134-145` |
| API client CSRF + credentials | `src/public/js/api.js:88-101` |
| Không auto refresh token | `src/public/js/api.js:189-204` |
| Merge handler 401 | `src/routes/cart.route.js:205-211` |
| Merge skip SKU, xóa guest, clear cookie | `src/routes/cart.route.js:218-232` |
| Guest cart không set cookie | `src/routes/cart.route.js:21-33` |
| Cookie chỉ set ở HTML cart/checkout | `src/routes/index.js:164,335` |
| HTML merge convert bug | `src/routes/index.js:124-146,269-291` |
| `_id:false` | `src/model/Cart.js:40` |
| Route dùng `_id.toString()` | `src/routes/cart.route.js:145,184` |
| Unique user/session + TTL | `src/model/Cart.js:117-138` |
| Trùng SKU bị chặn | `src/model/Cart.js:100-113` |
| Giá lấy lúc add | `src/routes/cart.route.js:112` |
| Add-to-cart frontend | `src/public/js/product-detail.js:267` |
| View cart field lệch | `src/views/pages/cart.ejs:62-69` |
| Cart JS đọc `_id` | `src/public/js/cart.js:101-102,202-203` |
| Header cartCount server render | `src/views/partials/header.ejs:244-251` |
| Logout frontend | `src/public/js/account.js:40-53` |
| Schema lỗi API | `src/middleware/errorHandler.js:91-101` |
| WBS T5-1-1 | `docs/ABMT_Phan_chia_cong_viec.xlsx` sheet `02_WBS` dòng 49 |
| WBS T5-2-1/2/3 | `02_WBS` dòng 52-54 |
| Dependency T5-1-1 | `06_Phụ thuộc` dòng 18 |
| Dependency T5-2-x | `06_Phụ thuộc` dòng 20-22 |

## Phụ lục B — File đã đọc (read-only)

- `src/controllers/authController.js`
- `src/services/authService.js`
- `src/services/tokenService.js`
- `src/routes/auth.route.js`
- `src/routes/cart.route.js`
- `src/routes/index.js`
- `src/routes/api.js`
- `src/middleware/authenticate.js`
- `src/middleware/currentUser.js`
- `src/middleware/csrf.js`
- `src/middleware/errorHandler.js`
- `src/utils/appError.js`
- `src/model/Cart.js`
- `src/app.js`
- `src/public/js/login.js`
- `src/public/js/api.js`
- `src/public/js/cart.js`
- `src/public/js/product-detail.js` (phần add-to-cart)
- `src/public/js/account.js` (logout)
- `src/views/pages/login.ejs`
- `src/views/pages/cart.ejs` (grep field)
- `src/views/partials/header.ejs` (cart badge/currentUser)
- `package.json`
- `test/auth.login.test.js` (mẫu fake User)
- `test/auth.csrf.test.js` (mẫu CSRF)
- `test/cart.model.test.js`
- `test/integration/checkout.integration.test.js` (mẫu DB test an toàn)
- `docs/ABMT_Phan_chia_cong_viec.xlsx` (đọc in-memory)
- `docs/reports/PHASE3_DEV1_T5-1-1_DEPENDENCY_AUDIT_2026-11-22.md`

## Phụ lục C — Xác nhận giới hạn

- Không đọc `.env`, `.env.test`, không in URI/secret/token thật.
- Không chạy migration, seed, `deleteMany`, integration DB, Postman ghi dữ liệu.
- Không sửa code, test, `package.json`, WBS, báo cáo cũ, file Dev 2.
- Không commit, push, merge, PR, checkout, switch branch, stash, reset, clean, rebase, cherry-pick.
- Chỉ tạo đúng một file báo cáo mới. **Không triển khai merge, không sửa login/frontend/Cart API.**
