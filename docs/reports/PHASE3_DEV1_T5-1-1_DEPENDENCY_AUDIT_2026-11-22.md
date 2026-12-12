# PHASE 3 DEV 1 — T5-1-1 — DEPENDENCY AUDIT (READ-ONLY)

- **Ngày:** 2026-11-22
- **Task audit:** T5-1-1 — Gộp giỏ hàng Guest → Customer khi đăng nhập (WBS 3.5.01, 6h, Dev 1)
- **Chế độ:** **AUDIT READ-ONLY** — không sửa code, không sửa test, không sửa WBS, không cài package.
- **Repository:** `D:\ABMT_Shop\ABMT-SHOP`
- **Báo cáo mới:** `docs/reports/PHASE3_DEV1_T5-1-1_DEPENDENCY_AUDIT_2026-11-22.md` (file này; trước đó không tồn tại)
- **Bảo mật:** không đọc/in `.env`, `.env.test`, mật khẩu, JWT secret thật, MongoDB URI, token hay credential. Secret dùng cho test runtime là giá trị giả tạo trong tiến trình, không lấy từ file môi trường.
- **Quy ước mức chắc chắn:** **Confirmed** = đọc code + (nếu có) tái hiện/test; **Likely** = suy luận từ code nhưng chưa chạy được do thiếu DB an toàn; **Not Verified** = chưa đủ bằng chứng.

---

## 1. Executive Summary

**Kết luận readiness: BLOCKED.** Không thể triển khai T5-1-1 đến mức đạt DoD "Giỏ không mất sau đăng nhập" chỉ dựa trên việc WBS ghi T3-1-2/T3-2-2 đã xong.

Các phát hiện chính (đều Confirmed trừ khi ghi khác):

1. **Guest Cart là MongoDB document**, nhận diện bằng cookie `cartId`, **không dùng session**. `express-session` không có trong dependency (`package.json:26-38`).
2. **API merge hiện luôn trả 401**, kể cả khi gửi access token hợp lệ. Nguyên nhân trực tiếp: `app.js:46` mount `/api` **trước** `app.js:48` mount `currentUser`, nên `res.locals.currentUser` không tồn tại trong API; `cart.route.js:208-211` trả 401. Đã tái hiện runtime an toàn (không DB).
3. **Frontend không gọi merge sau login** (`src/public/js/login.js:134-145` chỉ gọi login rồi redirect); **backend login cũng không merge** (`authController.js:33-44` chỉ set cookie).
4. **Guest cart từ API không được gắn cookie**: `resolveCart` tự sinh `sessionId` (`cart.route.js:32`) nhưng không `res.cookie('cartId')`; cookie chỉ được set ở trang `/cart` và `/checkout` (`index.js:164,335`). Vì vậy khách thêm hàng từ trang sản phẩm (`product-detail.js:267` gọi `POST /api/cart/items`) sẽ tạo giỏ mồ côi, không thể mang sang login.
5. **Merge hiện bỏ qua SKU trùng** thay vì cộng số lượng (`cart.route.js:223-228`), trái với thiết kế T2-2-1 yêu cầu "cộng qty theo SKU, giới hạn tồn" (`T2-2-1_..._REVIEW.md:165`).
6. **Merge không kiểm tra sản phẩm/variant/tồn kho** (`cart.route.js:222-230`) — có thể mang item hết hàng/đã xóa vào giỏ customer.
7. **Không có transaction** cho merge (không `startSession`/`withTransaction` trong `src`). Xóa guest sau khi lưu customer; lỗi giữa chừng có thể gây mất/trùng dữ liệu.
8. **Cart API có lỗi runtime nghiêm trọng**: `cartItemSchema` khai báo `_id: false` (`Cart.js:40`) nhưng route gọi `item._id.toString()` (`cart.route.js:145,184`); đã tái hiện `TypeError` khi `_id` là `undefined`.
9. **WBS ghi T5-2-1/2/3 (Dev 2) đều "Chưa bắt đầu", 0%**, không có branch `T5-2-*`, không có Postman Cart, không có test API Cart. Đây là dependency thực tế bắt buộc dù không nằm trong cột dependency của T5-1-1.
10. **Thiếu CSRF cho toàn bộ cart write** và **merge là GET có mutate** (`cart.route.js:205`; `csrf.js:6,59-61` bỏ qua GET) — rủi ro CSRF khi merge hoạt động.

T5-1-1 có thể **thiết kế merge service** sau khi Lead chốt quy tắc, nhưng **không thể pass end-to-end** cho tới khi nhóm xử lý: cấp cookie `cartId` cho guest, sửa lỗi `_id`, kiểm tra tồn kho khi merge, và chốt quy tắc cộng/không cộng số lượng.

---

## 2. Git State Before / After

### 2.1 Trước audit

| Mục | Giá trị |
|---|---|
| Branch | `feature/phase3-dev1-t5-1-3-admin-user-api` |
| HEAD | `b8911c2` |
| `git status --short` | 4 file modified: `package.json`, `src/middleware/validate.js`, `src/routes/admin.route.js`, `test/support/fakeUserModel.js`; untracked: 5 báo cáo (`FINAL_SECURITY_CLEANUP_REPORT.md`, `PHASE2_DEV1_AUDIT_AND_PHASE3_PLANNING_2026-11-22.md`, `PHASE2_DEV1_BAO_CAO_2026-11-15.md`, `PHASE2_DEV1_FINAL_COMPLETION_AUDIT_2026-11-19.md`, `PHASE3_DEV1_T5-1-3_ADMIN_USER_API_REPORT_2026-11-22.md`), `postman/AdminUsers.postman_collection.json`, `src/controllers/adminUserController.js`, `src/services/adminUserService.js`, `src/validators/adminUserValidator.js`, `test/admin.users.test.js`, `test/scripts/` |
| `git diff --stat` | 4 files changed, 129 insertions(+), 6 deletions(-) — toàn bộ thuộc T5-1-3 |
| `git diff --name-only` | `package.json`, `src/middleware/validate.js`, `src/routes/admin.route.js`, `test/support/fakeUserModel.js` |

Các thay đổi chưa commit của T5-1-3 được **giữ nguyên tuyệt đối**; audit chạy trên đúng trạng thái này.

### 2.2 Sau audit

| Mục | Giá trị |
|---|---|
| Branch | `feature/phase3-dev1-t5-1-3-admin-user-api` (không đổi) |
| HEAD | `b8911c2` (không đổi) |
| Thay đổi code | 0 |
| File mới duy nhất | `docs/reports/PHASE3_DEV1_T5-1-1_DEPENDENCY_AUDIT_2026-11-22.md` |
| Commit/push/merge/PR/checkout | 0 |

Không stash, reset, rebase, cherry-pick, switch branch, tạo branch mới.

---

## 3. Current Cart Architecture

### 3.1 Thành phần

| Thành phần | Trạng thái | Bằng chứng |
|---|---|---|
| Cart Model/Schema | Có | `src/model/Cart.js:47-143` |
| Cart Service | **Không có** (logic nằm trong route) | Không tồn tại `src/services/cartService.js`; `cart.route.js:1-245` |
| Cart Controller | **Không có** | `cart.route.js` chứa handler trực tiếp |
| Cart Repository | Không có | — |
| Cart Routes | Có | `src/routes/cart.route.js`; mount `src/routes/api.js:10` |
| Cart Middleware | **Không có** (không auth, không CSRF, không validate) | `cart.route.js:41-200` chỉ có `asyncHandler` |
| Cookie `cartId` | Có, set ở HTML routes | `index.js:27-43`; set tại `:164,335` |
| Cookie middleware | `cookie-parser` | `app.js:43` |
| Session middleware | **Không có** | `package.json:26-38` không có `express-session` |

### 3.2 Trả lời câu hỏi A

1. **Guest Cart lưu ở đâu?** Trong MongoDB collection `carts`, document có `sessionId` (string) và `items`; TTL 30 ngày. `Cart.js:47-67,81-98,135-138`.
2. **Session hay MongoDB?** **MongoDB document**, không phải session. Không có `express-session`; cookie `cartId` chỉ là khóa tra cứu `sessionId`. `Cart.js:54-58`; `cart.route.js:22,29`.
3. **Cookie `cartId` được tạo/đọc/cập nhật/xóa ở đâu?**
   - Tạo: `index.js:27-33` (`getCartId`, `crypto.randomBytes(16).toString('hex')`) và set bởi `setCartCookie` `index.js:35-43`.
   - Chỉ set tại `index.js:164` (`GET /cart`) và `index.js:335` (`GET /checkout`).
   - Đọc: `cart.route.js:22`; `index.js:28`.
   - Xóa: `index.js:143,287` và `cart.route.js:232`.
   - **Không set** trong bất kỳ API cart write/read nào (`cart.route.js` không có `res.cookie`).
4. **Guest Cart tồn tại sau khi đóng trình duyệt?** Có — cookie `maxAge` 30 ngày (`index.js:41`) và TTL DB 30 ngày (`Cart.js:3-4,135-138`), với điều kiện browser đã từng nhận cookie (thực tế chỉ nhận khi vào `/cart` hoặc `/checkout`).
5. **Customer Cart nhận diện bằng gì?** Bằng `user` (ObjectId) trong document; `resolveCart` ưu tiên `Cart.findOne({user: currentUser.id})` (`cart.route.js:25-27`); HTML dùng `res.locals.currentUser.id` (`index.js:125,270`).
6. **Một người dùng có thể có nhiều Guest Cart?** Có — mỗi cookie/thiết bị là một `sessionId`; thêm nữa API tạo giỏ với `sessionId` ngẫu nhiên nhưng không trả cookie, nên mỗi request không cookie có thể sinh một giỏ mồ côi (`cart.route.js:31-33`).
7. **Chống nhiều Customer Cart?** Có unique partial index `{user:1}` (`Cart.js:117-123`). Tuy nhiên merge/convert không xử lý `E11000` khi hai request đồng thời → **Likely** lỗi 500/duplicate race.

### 3.3 Sơ đồ kiến trúc hiện tại

```mermaid
flowchart TD
  B[Browser] -->|cookie cartId (chỉ có sau khi vào /cart hoặc /checkout)| API[Express /api]
  B -->|cookie accessToken| API
  API -->|app.js:46 mount trước currentUser| CART[cart.route.js]
  CART -->|res.locals.currentUser = undefined| RES[resolveCart]
  RES -->|cartId có| DB[(MongoDB carts - sessionId)]
  RES -->|cartId không có: sinh sessionId mới, KHÔNG set cookie| DB
  API -->|app.js:48 currentUser| HTML[routes/index.js]
  HTML -->|/cart, /checkout| DB
  DB -->|unique user / unique sessionId / TTL 30d| DB
```

---

## 4. Login-to-Merge Flow

### 4.1 Luồng hiện tại

```mermaid
sequenceDiagram
  participant U as User/Browser
  participant FE as login.js
  participant AUTH as POST /api/auth/login
  participant DB as MongoDB
  participant API as GET /api/cart/merge
  U->>FE: submit form
  FE->>AUTH: POST email/password
  AUTH->>DB: loginUser (đọc User, bcrypt)
  AUTH-->>FE: 200 + Set-Cookie accessToken/refreshToken
  Note over AUTH: Không merge; không đọc cartId (authController.js:33-44)
  FE->>U: window.location.replace('/account' hoặc next) (login.js:141-144)
  Note over FE: Không gọi /api/cart/merge (grep toàn src chỉ có trong cart.route.js)
  U->>API: chỉ khi tự gọi hoặc code tương lai gọi
  API-->>U: 401 "Chưa đăng nhập" do currentUser không chạy cho /api
  U->>U: vào /cart (HTML) → merge inline nếu cookie cartId tồn tại
```

### 4.2 Trả lời câu hỏi B

1. **Frontend gọi merge sau login?** **Không.** `login.js:134-145` chỉ `post('/api/auth/login')` rồi redirect. `grep '/cart/merge'` toàn `src` chỉ thấy comment/handler trong `cart.route.js:203`.
2. **Backend merge tự động?** **Không.** `authController.js:33-44` chỉ `setAuthCookies` và trả user. `authService.js` không import `Cart`.
3. **Thời điểm merge có đảm bảo token mới?** Không áp dụng vì không có lời gọi merge. Nếu thêm gọi ngay sau `login` resolve thì cookie đã được set bởi response login (Set-Cookie xử lý trước khi fetch resolve), nên hợp lệ — nhưng hiện không có.
4. **Cookie `cartId` có được gửi kèm?** Có nếu browser đã có cookie (SameSite Lax, path `/`), nhưng thường **không có** vì API add-to-cart không set cookie.
5. **Request merge đi qua middleware nào?** `cookieParser` (`app.js:43`) → `/api` router (`app.js:46`) → `api.js:10` → handler `cart.route.js:205`. **Không** qua `authenticate`, **không** qua `currentUser` (mount sau `/api`), **không** CSRF.
6. **Merge thất bại có mất giỏ Guest?** Trong handler: chỉ xóa guest sau khi `customerCart.save()` thành công (`cart.route.js:230-232`). Nếu save lỗi → guest còn. Nhưng nếu save xong, xóa guest lỗi → guest còn và có thể merge lặp; nếu code tương lai xóa trước khi lưu sẽ mất. **Không có transaction**.
7. **Đăng nhập lại có merge trùng?** Với handler hiện tại: guest bị xóa sau merge nên lần sau no-op; nhưng nếu xóa thất bại hoặc request đồng thời, có thể đẩy trùng SKU vào customer cart → schema chặn trùng SKU (`Cart.js:100-113`) và `save()` lỗi. **Likely**, chưa có test.

### 4.3 Merge inline trong HTML (đang là đường duy nhất hoạt động)

- `GET /cart`: `index.js:119-165`; `GET /checkout`: `index.js:261-336`.
- Trường hợp chưa có customer cart: `updateOne` đổi guest thành user (`index.js:128-131`, `273-276`) rồi **truy vấn lại theo `sessionId`** (`:132`, `:277`) trong khi `sessionId` vừa bị set `null` → luôn trả `null`; biến `cart` thành `null` và render giỏ rỗng lần đầu. **Confirmed (static).**
- Trường hợp đã có customer cart: chỉ đẩy item có SKU chưa tồn tại, **không cộng qty**, **không kiểm tra tồn kho** (`index.js:135-140`, `279-284`).
- Sau khi `res.clearCookie('cartId')`, cuối handler lại gọi `setCartCookie(res, cartId)` (`index.js:164`, `335`) → **set lại đúng cookie vừa xóa**; ý định xóa cookie bị vô hiệu. **Confirmed (static).**

---

## 5. Root Cause Analysis of 401

### 5.1 Chuỗi middleware thực tế

```text
request GET /api/cart/merge
→ express.json / urlencoded (app.js:41-42)
→ cookieParser (app.js:43)
→ app.use('/api', apiRoutes) (app.js:46)  ← ĐI VÀO ĐÂY
   → api.js:10 → cart.route.js:205 handler
→ (không bao giờ tới) app.use(currentUser) (app.js:48)
```

### 5.2 Điểm từ chối

`src/routes/cart.route.js:208-211`:

```js
const currentUser = res.locals && res.locals.currentUser ? res.locals.currentUser : null;
if (!currentUser) {
  return next(new ErrorResponse('Chưa đăng nhập', 401));
}
```

### 5.3 Bằng chứng runtime (an toàn, không DB)

Chạy `supertest` trực tiếp `src/app.js`, ký access token hợp lệ bằng secret **giả lập trong tiến trình**, gửi kèm cookie `accessToken` + `cartId`:

```text
with-valid-token: 401 {"success":false,"error":"Chưa đăng nhập"}
guest-no-cookie:  401 {"success":false,"error":"Chưa đăng nhập"}
```

Không có truy vấn DB nào xảy ra vì 401 được ném trước khi chạm `Cart`. → **Confirmed: mount order là nguyên nhân trực tiếp.**

### 5.4 Trả lời câu hỏi C

- **Middleware nào từ chối?** Chính handler merge, không phải `authenticate` (route không dùng).
- **Request có token hợp lệ?** Có (đã test), nhưng handler chỉ đọc `res.locals.currentUser`, không đọc `req.user`/cookie token → token bị bỏ qua.
- **Xung đột Guest/Customer?** Không phải nguyên nhân 401. Xung đột thật nằm ở merge semantics và schema một-chủ-sở-hữu.
- **Thứ tự mount có phải nguyên nhân trực tiếp?** **Có.** `app.js:46` trước `app.js:48`.
- **Có tự sửa lỗi?** Không. Báo cáo chỉ ghi nhận.

---

## 6. Dev 2 Dependency Matrix

Nguồn WBS: sheet `02_WBS` dòng 49-55, sheet `06_Phụ thuộc` dòng 18-22, đọc trực tiếp từ `docs/ABMT_Phan_chia_cong_viec.xlsx` (in-memory).

| Dependency | Owner | Trạng thái | File liên quan | Việc cần xử lý |
|---|---|---|---|---|
| T3-1-2 Login (WBS dep) | Dev 1 | PASS (audit Phase 2) | `auth.route.js:27`, `authController.js:33-44` | Không chặn; nhưng login không merge |
| T3-2-2 API Product (WBS dep) | Dev 2 | Đã merge `7225986` (ancestor HEAD) | `Products.js`, `products.route.js` | Không chặn |
| **T5-2-1 API Cart** | Dev 2 | **Chưa bắt đầu, 0%**; code cũ tồn tại một phần | `src/routes/cart.route.js` | Chốt ownership; viết test API; sửa `_id`, cookie, auth/CSRF; Postman |
| **T5-2-2 Kiểm tra tồn kho** | Dev 2 | **Chưa bắt đầu, 0%**; code partial | `cart.route.js:72-103,150-155`; `Products.js:42-50` | Test đúng biến thể, 409; dùng lại cho merge |
| **T5-2-3 Hai chế độ giỏ** | Dev 2 | **Chưa bắt đầu, 0%**; model có, luồng hỏng | `Cart.js:47-138`; `cart.route.js:21-36` | Sửa guest cookie, convert/merge, test hai chế độ |
| T5-3-1 JS giỏ hàng | Dev 3 | Chưa bắt đầu | `src/public/js/cart.js` | API verb/field khớp; badge/summary |
| T5-4-1 View Cart | Dev 4 | Chưa bắt đầu | `src/views/pages/cart.ejs` | Map `itemId/quantity/totalPrice` hoặc đổi API response |
| T6-2-1/T6-2-2 (sau này) | Dev 2 | Chưa bắt đầu | `order.route.js`, `Products.js` | Không chặn T5-1-1 trực tiếp, nhưng ảnh hưởng chiến lược kho |

**Kết luận D:** API Cart "có code" nhưng **chưa được nghiệm thu** dưới task Dev 2, không có test API, WBS 0%, không branch `T5-2-*`. Dev 1 **không nên tự sửa** `cart.route.js`/`Cart.js` nếu chưa có thỏa thuận ownership.

---

## 7. Merge Business Rules (đề xuất + điểm cần duyệt)

Cơ sở: WBS DoD "Giỏ không mất sau đăng nhập"; thiết kế T2-2-1 yêu cầu cộng qty theo SKU và giới hạn tồn (`T2-2-1_..._REVIEW.md:165`); Cart schema chặn trùng SKU (`Cart.js:100-113`) và một-chủ-sở-hữu (`:81-98`).

| # | Tình huống | Hành vi mong muốn | Quy tắc dữ liệu | Transaction? | Tránh mất/nhân đôi |
|---|---|---|---|---|---|
| 1 | Guest có hàng, Customer rỗng | Chuyển toàn bộ item hợp lệ sang customer cart | Tạo customer cart nếu chưa có; copy item; xóa guest sau khi lưu | Nên có (2 document) | Claim guest trước hoặc xóa sau cùng |
| 2 | Trùng sản phẩm + trùng SKU | **Cộng qty** (theo thiết kế), cap theo tồn | `newQty = min(old+guest, stock, 99)`; lưu cờ cảnh báo | Nên có | Khóa/claim guest; idempotent |
| 3 | Cùng sản phẩm khác variant | Giữ cả hai dòng (SKU khác) | Unique theo SKU | Không bắt buộc | Không gộp nhầm theo product |
| 4 | Tổng vượt giới hạn mua/tồn | Cap ở `min(stock, 99)`; trả warning | Không vượt `Products.variants.stock` | Nên có | Tính lại từ DB, không tin client |
| 5 | Sản phẩm xóa/ngừng bán | Bỏ item, trả warning | Kiểm tra `isDeleted`, `isActive` | Không | Không chặn toàn bộ merge |
| 6 | Variant hết hàng | Bỏ item hoặc cap 0 (bỏ), warning | `stock > 0` | Không | Không thêm item không mua được |
| 7 | Guest rỗng | No-op, 200 | Không tạo customer cart rỗng | Không | Idempotent |
| 8 | Guest không tồn tại | No-op, 200 | Không lỗi | Không | Tránh lỗi khi cookie cũ |
| 9 | `cartId` không hợp lệ | Coi như không có guest, 200 | Validate 32 hex; không lỗi 500 | Không | Không lộ thông tin |
| 10 | Merge thất bại | Giữ guest + cookie; trả lỗi; login vẫn thành công | Không xóa guest trước khi customer lưu xong | Nên có | Compensation nếu claim trước |
| 11 | Gọi merge nhiều lần | Idempotent: lần đầu merge, lần sau 200 no-op | Xóa/claim guest sau thành công | Không bắt buộc | Marker/claim |
| 12 | Hai request đồng thời | Chỉ một request được merge | `findOneAndDelete({sessionId})` hoặc update có điều kiện | Nên có / atomic claim | Tránh double push; xử lý E11000 |
| 13 | Đăng nhập nhiều thiết bị | Mỗi thiết bị merge guest của chính nó vào cùng customer cart | Cộng dồn theo SKU, cap tồn | Nên có | Không merge chéo thiết bị |
| 14 | Guest của phiên trình duyệt khác | Không được merge nếu không sở hữu cookie | Chỉ dùng `req.cookies.cartId` | Không | Không nhận `sessionId` từ body |

**Cần Product Owner/Lead quyết định:** (a) cộng qty hay bỏ qua SKU trùng; (b) giới hạn tối đa 99 có áp dụng server-side không; (c) item hết hàng/xóa: bỏ hay giữ kèm cảnh báo; (d) merge tự động phía server trong login hay gọi API từ frontend.

---

## 8. Security Review

| Câu hỏi | Kết luận | Bằng chứng | Mức |
|---|---|---|---|
| Guest merge được giỏ người khác? | Chỉ nếu biết/đánh cắp cookie `cartId`; không có kiểm tra chủ sở hữu ngoài cookie | `cart.route.js:22,213-214`; cookie 128-bit (`index.js:30`) | Confirmed (logic), Likely (khai thác thực tế cần đánh cắp cookie) |
| Cookie `cartId` được kiểm tra hợp lệ? | Không validate format; dùng trực tiếp làm `sessionId` | `cart.route.js:22,29`; `index.js:27-33` | Confirmed |
| Nguy cơ IDOR? | Có ở mức "ai có cookie thì điều khiển giỏ đó"; không có userId client nên không IDOR trực tiếp | `cart.route.js` không nhận userId | Confirmed |
| Giả mạo userId? | Không có field userId từ client; server dùng `res.locals.currentUser` (hiện undefined) | `cart.route.js:25,44,208` | Confirmed |
| Backend xác định Customer từ access token? | **Không** cho cart. `authenticate` có sẵn nhưng không dùng; `currentUser` không chạy cho `/api` và **không kiểm tra `tokenVersion`** | `cart.route.js`; `app.js:46-48`; `currentUser.js:31-42` | Confirmed |
| CSRF có cần? | **Có** cho mọi cart write và merge. Hiện không có CSRF ở cart routes; merge là GET mutate | `cart.route.js:41-243`; `csrf.js:6,59-61` | Confirmed |
| Cookie flags | `cartId`: HttpOnly, SameSite=Lax, Secure chỉ production, 30 ngày. `accessToken`: HttpOnly, Strict, path `/`. `refreshToken`: path `/api/auth` | `index.js:35-43`; `tokenService.js:63-78` | Confirmed |
| Replay request? | Merge không có nonce/idempotency key; replay sau khi guest bị xóa → no-op; replay đồng thời → race | `cart.route.js:218-232` | Confirmed (thiết kế), Likely (hệ quả) |
| Kiểm soát quyền sở hữu Guest Cart? | Chỉ dựa vào bí mật cookie; không bind user/session | `cart.route.js:21-36` | Confirmed |

**Rủi ro chính:** nếu sửa 401 bằng cách mount `currentUser` trước `/api` mà không thêm `authenticate`/CSRF, endpoint merge GET trở thành mutation có thể bị CSRF (SameSite=Lax vẫn gửi cookie với top-level GET) và dùng identity không kiểm tra `tokenVersion`. Khuyến nghị: `authenticate` + `csrfProtection` + `POST`, hoặc merge server-side trong login.

---

## 9. Test Evidence

### 9.1 Đã chạy (an toàn, không DB)

| Lệnh | Kết quả |
|---|---|
| `node --test test/cart.model.test.js` (`NODE_ENV=test`, `MONGODB_URI=''`) | **10/10 pass**, 0 fail, ~1.5s |
| `node -e` tạo Cart doc và kiểm tra `items[0]._id` | `item._id = undefined`; `toString()` ném `TypeError: Cannot read properties of undefined (reading 'toString')` |
| `supertest(GET /api/cart/merge)` với access token hợp lệ (secret test giả lập) + cookie `cartId` | **401** `{"success":false,"error":"Chưa đăng nhập"}` |
| `supertest(GET /api/cart/merge)` không cookie | **401** cùng thông báo |

### 9.2 Không chạy (và lý do)

- **Không chạy test integration** (`checkout.integration.test.js`, `catalog.integration.test.js`, ...): cần MongoDB test; không đọc `.env.test`/URI.
- **Không chạy `npm test` đầy đủ:** có `category.api.test.js`/`product.api.test.js` gọi `deleteMany`.
- **Không chạy Postman:** không có collection Cart; `scripts/run-postman-test.js` hardcode Category và có thể ghi DB.
- **Không có test API Cart nào tồn tại** để chạy: `grep` trong `test/` chỉ thấy `cart.model.test.js` và một chỗ tạo Cart ở integration.

### 9.3 Hệ quả

Không thể xác nhận end-to-end "guest thêm hàng → login → giỏ còn" trong môi trường an toàn hiện tại vì (a) thiếu DB test, (b) luồng guest đang hỏng ở cookie, (c) không có test API. Các kết luận về race/transaction là **Likely**, cần integration test trên DB test riêng.

---

## 10. Proposed Implementation Architecture

> Đây là đề xuất, **chưa triển khai**. Không file nào bị sửa trong audit này.

### 10.1 Quyết định kiến trúc đề xuất

1. **Endpoint:** `POST /api/cart/merge` (bỏ dần `GET`; giữ `GET` tạm thời chỉ để tương thích nếu Lead yêu cầu, nhưng không mutate qua GET).
2. **Xác thực:** dùng `authenticate` (đọc `req.user` từ DB, kiểm tra `tokenVersion`) — **không** dựa vào `res.locals.currentUser`.
3. **Guest identity:** cookie `cartId` (32 hex); bỏ qua nếu thiếu/sai format; không nhận `sessionId`/`userId` từ body.
4. **Middleware order:** ưu tiên không đổi thứ tự toàn cục; gắn `authenticate` + `csrfProtection` trực tiếp cho route merge. Nếu muốn dùng `currentUser` cho API thì phải mount trước `/api` và bổ sung kiểm tra `tokenVersion` — thay đổi toàn cục, cần Lead duyệt.
5. **Thời điểm merge:** **server-side best-effort ngay sau login** (trong `authController.login`, dùng `cartId` từ request cookie và user vừa xác thực), cộng endpoint `POST` để retry. Không chặn login nếu merge lỗi. Phương án frontend-only kém tin cậy hơn và phụ thuộc Dev 3.
6. **Transaction:** nếu MongoDB là replica set → transaction cho (claim guest + upsert customer + delete guest). Nếu không → atomic claim `findOneAndDelete({sessionId})`, merge, nếu lỗi thì compensation (insert lại guest) và trả lỗi.
7. **Idempotency:** claim guest bằng `findOneAndDelete` hoặc update có điều kiện; không guest → 200 no-op; unique SKU đảm bảo không nhân đôi dòng; xử lý `E11000` khi tạo customer cart đồng thời bằng re-read.
8. **Cookie sau merge:** chỉ `clearCookie('cartId', {path:'/'})` khi merge thành công; không set lại cookie cũ ở cuối request HTML.
9. **Bảo toàn guest khi lỗi:** không xóa guest trước khi customer cart lưu thành công; nếu claim trước thì phải compensation.
10. **Phạm vi Dev 1:** `authController.js`, `authService.js` (gọi merge), service mới `src/services/cartMergeService.js`, test mới. **Không** sửa `Cart.js`/`cart.route.js` nếu chưa có thỏa thuận.
11. **Cần Dev 2:** `cart.route.js` (cookie cartId, route POST merge, `_id` fix, auth/CSRF, stock validation), `Cart.js` nếu cần, test API + Postman.
12. **Cần Lead duyệt:** quy tắc cộng qty/cap; thời điểm merge server vs client; dùng transaction/replica set; endpoint method; ai sở hữu file cart; có cho phép Dev 1 sửa file Dev 2 hay không; giới hạn 99 server-side.

### 10.2 Luồng đề xuất

```mermaid
sequenceDiagram
  participant U as Browser (guest, có cartId)
  participant L as POST /api/auth/login
  participant M as cartMergeService
  participant DB as MongoDB
  U->>L: login (cookie cartId + credentials)
  L->>DB: xác thực user, set auth cookies
  L->>M: merge(cartId, user)
  M->>DB: claim guest cart (atomic) + đọc customer cart
  M->>DB: validate product/variant/stock; cộng qty cap; lưu
  M->>DB: xóa guest; clear cookie cartId
  M-->>L: {merged, skipped, warnings} hoặc lỗi
  L-->>U: 200 login (không fail vì merge) + thông tin merge
  U->>L: (retry) POST /api/cart/merge nếu cần
```

### 10.3 Phân loại

| Loại | Nội dung |
|---|---|
| **Có thể triển khai ngay sau quyết định** | `cartMergeService` thuần (validate + cộng qty + cap), unit test in-memory; merge server-side trong login |
| **Bị chặn bởi dependency** | Cấp cookie `cartId` cho guest API; sửa `_id`; test API Cart; Postman; view Cart mapping |
| **Cần quyết định nghiệp vụ** | Cộng qty vs bỏ qua; cap 99; item hết hàng/xóa; thời điểm merge |
| **Cần Dev 2 phối hợp** | `cart.route.js`, `Cart.js`, stock check, auth/CSRF cho cart routes |

---

## 11. File Ownership Matrix

| File | Owner theo WBS | Ghi chú | Dev 1 được sửa? |
|---|---|---|---|
| `src/routes/cart.route.js` | Dev 2 (T5-2-1/2/3) | Git history: `ae9f5a5`, `dca5507` (Dev 3) — lệch owner WBS | Không, trừ khi Lead/Dev 2 đồng ý |
| `src/model/Cart.js` | Dev 2 (T2-2-1/T5-2-3) | Schema + index | Không |
| `src/routes/index.js` (cart/checkout) | Dev 3/4 (page + view) | Merge inline nằm ở đây | Không |
| `src/views/pages/cart.ejs` | Dev 4 (T5-4-1) | Dùng `item.itemId/quantity/totalPrice` không khớp API | Không |
| `src/public/js/cart.js` | Dev 3 (T5-3-1) | Dùng PUT/DELETE, đọc `_id` | Không |
| `src/public/js/login.js` | Dev 3/4 (frontend) | Chỉ login + redirect | Phối hợp |
| `src/controllers/authController.js` | Dev 1 (T3-1-2) | Nơi đề xuất merge server-side | Có |
| `src/services/authService.js` | Dev 1 (T3-1-2) | Login | Có |
| `src/services/cartMergeService.js` (mới) | Dev 1 (T5-1-1) | Đề xuất | Có |
| `src/app.js` | shared/Lead | Mount order | Chỉ khi Lead duyệt |
| `test/cart.model.test.js` | Dev 2/QA | Test schema | Không |
| `test/*cart*merge*` (mới) | Dev 1 | Test merge | Có |
| `postman/Cart*.json` (mới) | Dev 2 (T5-2-1) | Chưa tồn tại | Không |

---

## 12. Readiness Verdict

**BLOCKED.**

| Điều kiện | Trạng thái | Bằng chứng | Hành động tiếp theo |
|---|---|---|---|
| WBS dependency T3-1-2 | Đạt | Audit Phase 2 PASS; login hoạt động | — |
| WBS dependency T3-2-2 | Đạt | merge `7225986` ancestor HEAD | — |
| Guest cart tạo được và browser giữ được khóa | **Chưa đạt** | API add-to-cart không set `cartId` (`cart.route.js:32`; `index.js:164,335`) | Dev 2/T5-2-1/3: set cookie khi tạo guest cart |
| API merge xác thực đúng | **Chưa đạt** | 401 với token hợp lệ; `app.js:46/48`; `cart.route.js:208-211` | Dùng `authenticate` + POST + CSRF (Dev 2/shared) |
| Merge rules rõ ràng | **Chưa đạt** | Code skip SKU (`:223-228`) vs thiết kế cộng qty (`T2-2-1:165`) | Lead chốt D1–D4 |
| Cart API được nghiệm thu | **Chưa đạt** | WBS T5-2-1/2/3 = 0%, không test API, không Postman, không branch | Dev 2 hoàn thiện + test |
| Hai chế độ giỏ chạy ổn | **Chưa đạt** | model có nhưng flow guest hỏng; convert bug `index.js:128-132` | Dev 2/T5-2-3 |
| Cart item thao tác được | **Chưa đạt** | `_id:false` + `item._id.toString()` → TypeError | Dev 2/T5-2-1 |
| View Cart hiển thị đúng | **Chưa đạt** | `cart.ejs:62-69` dùng field không tồn tại | Dev 4/T5-4-1 |
| Test environment an toàn | Một phần | Chỉ chạy được model test + supertest không DB | Bổ sung DB test riêng được xác nhận |
| Ownership file được chốt | **Chưa đạt** | `cart.route.js` Dev 2 nhưng cần sửa cho merge | Lead chốt D5–D6 |

> Lưu ý: **không** kết luận READY dù T3-1-2/T3-2-2 PASS, vì luồng guest → merge thực tế chưa khép kín.

---

## 13. Blockers and Required Decisions

### 13.1 Blockers kỹ thuật

| ID | Blocker | Bằng chứng | Owner |
|---|---|---|---|
| B1 | Guest cart từ API không có cookie `cartId` → không thể mang sang login | `cart.route.js:31-33`; `index.js:164,335`; `product-detail.js:267` | Dev 2 (T5-2-1/3) |
| B2 | Merge trả 401 do mount order, không dùng `authenticate` | `app.js:46,48`; `cart.route.js:208-211`; runtime repro | Dev 2/shared + Lead |
| B3 | `_id:false` nhưng route dùng `item._id.toString()` | `Cart.js:40`; `cart.route.js:145,184`; runtime TypeError | Dev 2 (T5-2-1) |
| B4 | Merge không kiểm tra tồn kho/sản phẩm; semantics skip vs cộng qty | `cart.route.js:223-228`; `T2-2-1:165` | Dev 2 + Lead |
| B5 | Không có test API Cart/Postman; WBS 0% | WBS `02_WBS` dòng 52-54; `test/` chỉ có cart.model | Dev 2/QA |
| B6 | Cart write thiếu CSRF/auth; merge GET mutate | `cart.route.js:41-243`; `csrf.js:6,59-61` | Dev 2 + Lead |

### 13.2 Quyết định cần Lead/PO

| ID | Quyết định | Ảnh hưởng |
|---|---|---|
| D1 | Trùng SKU: cộng qty (theo thiết kế) hay bỏ qua (code hiện tại) | Semantics + test |
| D2 | Giới hạn qty server-side: 99? theo tồn kho? | Dữ liệu + UX |
| D3 | Item hết hàng/xóa: bỏ hay giữ cảnh báo | Dữ liệu |
| D4 | Merge tự động server-side trong login hay frontend gọi API? | Độ tin cậy + ownership |
| D5 | Có cho phép Dev 1 sửa `cart.route.js`/`Cart.js` không? | Tiến độ + xung đột |
| D6 | Endpoint: `POST /api/cart/merge` thay `GET`? Có giữ GET tương thích? | API contract + CSRF |
| D7 | Dùng transaction (replica set) hay atomic claim + compensation? | Hạ tầng + độ an toàn |
| D8 | Có sửa `app.js` mount `currentUser` trước `/api` và bổ sung `tokenVersion`? | Ảnh hưởng toàn API |

---

## 14. Recommended Implementation Sequence

> Chỉ sau khi người dùng duyệt báo cáo. Không tự triển khai.

1. **Chốt D1–D8** với Lead/PO; xác nhận ownership B1–B6 với Dev 2.
2. **Dev 2 hoàn tất nền tảng cart** (T5-2-1/2/3): cấp cookie `cartId`, sửa `_id`, auth/CSRF cho cart write, test API + Postman; xác nhận guest cart tồn tại qua reload.
3. **Dev 1 tạo `cartMergeService`** (pure): validate product/variant/stock, cộng qty cap, kết quả `{merged, skipped, warnings}`, unit test in-memory.
4. **Dev 1 tích hợp server-side merge trong login** (best-effort, không chặn login) + `POST /api/cart/merge` (authenticate + CSRF) để retry.
5. **Phối hợp Dev 3/4**: gọi merge/redirect, map `itemId/quantity/totalPrice`, sửa clearCookie bị set lại.
6. **Test acceptance** (DB test riêng): guest có hàng → login → item còn; trùng SKU cộng đúng/cap; item hết hàng bị bỏ; merge 2 lần idempotent; 2 request đồng thời chỉ 1 merge; merge lỗi giữ guest; cookie bị xóa sau thành công; không lộ/không CSRF.
7. Chỉ khi tất cả xanh → cập nhật trạng thái T5-1-1; **không** tự chuyển T5-1-2.

---

## Phụ lục A — Bằng chứng nhanh

| Nội dung | File:line |
|---|---|
| Mount order gây 401 | `src/app.js:46,48`; `src/routes/cart.route.js:208-211` |
| Guest cart theo sessionId | `src/model/Cart.js:47-67,81-98` |
| Unique user/session + TTL | `src/model/Cart.js:117-138` |
| Cookie `cartId` | `src/routes/index.js:27-43,164,335` |
| API cart không set cookie | `src/routes/cart.route.js:21-36` |
| Merge skip SKU | `src/routes/cart.route.js:223-228` |
| Merge mutate qua GET | `src/routes/cart.route.js:205`; `src/middleware/csrf.js:6,59-61` |
| `_id:false` vs `.toString()` | `src/model/Cart.js:40`; `src/routes/cart.route.js:145,184` |
| Convert guest bug | `src/routes/index.js:126-132,273-277` |
| clearCookie rồi set lại | `src/routes/index.js:143-164,287-335` |
| Login không merge | `src/controllers/authController.js:33-44` |
| Frontend không gọi merge | `src/public/js/login.js:134-145` |
| View Cart field lệch | `src/views/pages/cart.ejs:62-69` |
| Thiết kế merge | `docs/reports/T2-2-1_MONGOOSE_SCHEMA_ORDER_CART_REVIEW.md:165` |
| WBS T5-1-1/T5-2-x | `docs/ABMT_Phan_chia_cong_viec.xlsx` sheet `02_WBS` dòng 49-55; `06_Phụ thuộc` dòng 18-22 |

## Phụ lục B — File đã đọc trong audit

- `src/app.js`, `src/routes/api.js`, `src/routes/cart.route.js`, `src/routes/index.js`, `src/routes/auth.route.js`, `src/controllers/authController.js`, `src/services/authService.js` (phần đầu), `src/services/tokenService.js`, `src/middleware/authenticate.js`, `src/middleware/currentUser.js`, `src/middleware/csrf.js`, `src/model/Cart.js`, `src/model/Products.js` (variant), `src/public/js/login.js`, `src/public/js/api.js`, `src/public/js/cart.js`, `src/public/js/product-detail.js` (grep), `src/views/pages/cart.ejs` (phần dòng), `package.json`, `test/cart.model.test.js`, `docs/reports/T2-2-1_MONGOOSE_SCHEMA_ORDER_CART_REVIEW.md`, `docs/reports/T1-4-1_REQUIREMENTS_SURVEY.md` (grep), WBS `docs/ABMT_Phan_chia_cong_viec.xlsx` (đọc in-memory).

## Phụ lục C — Xác nhận giới hạn audit

- Không đọc `.env`, `.env.test`, không in URI/secret/token thật.
- Không chạy migration, seed, deleteMany, integration DB, Postman ghi dữ liệu.
- Không sửa bất kỳ file code/test/package/WBS/báo cáo cũ nào.
- Không commit, push, merge, PR, checkout, switch branch.
- Chỉ tạo đúng báo cáo này. Dừng sau khi hoàn tất; **không triển khai T5-1-1**.
