# T8-4-1 — Báo cáo tổng dự án A–Z

**Đề tài:** Xây dựng hệ thống website thương mại điện tử thời trang ABMT Shop  
**Công việc:** `T8-4-1` / WBS `4.8.10` — Báo cáo tổng  
**Người thực hiện:** Dev 4 — Frontend Views & QA  
**Base:** `main` @ `8f33263`  
**Branch:** `docs/t8-4-1-final-report`  
**Trạng thái:** Hoàn thành tài liệu, chờ review chéo Dev 3

---

## DANH MỤC BẢNG

1. Bảng 1. Quy ước trình bày và đánh số hình/bảng
2. Bảng 2. Thông tin công việc T8-4-1
3. Bảng 3. Tác nhân và quyền chính
4. Bảng 4. Bốn phân hệ chức năng và Use Case
5. Bảng 5. Bộ sưu tập dữ liệu chính
6. Bảng 6. Trạng thái đơn hàng và chuyển hợp lệ
7. Bảng 7. Nhóm API chính
8. Bảng 8. Tham số lọc và phân trang sản phẩm
9. Bảng 9. Tổng hợp minh chứng theo nhóm công việc
10. Bảng 10. Kết quả nghiệm thu giai đoạn
11. Bảng 11. Lệnh kiểm thử và kết quả đại diện
12. Bảng 12. Kịch bản bảo mật T7-4-2
13. Bảng 13. Độ phủ test T7-4-3
14. Bảng 14. Kết quả kiểm thử đồng thời tồn kho
15. Bảng 15. Tối ưu truy vấn P0
16. Bảng 16. Cache cây danh mục
17. Bảng 17. CI gates và trạng thái
18. Bảng 18. Biến môi trường và cấu hình vận hành
19. Bảng 19. Rủi ro và hạn chế còn lại
20. Bảng 20. Đối chiếu DoD T8-4-1

## DANH MỤC HÌNH

1. Hình 1. Sơ đồ tác nhân và chức năng tổng quát
2. Hình 2. Ma trận phân quyền
3. Hình 3. Kiến trúc tổng thể
4. Hình 4. Mô hình thực thể – quan hệ mức khái niệm
5. Hình 5. Vòng đời đơn hàng
6. Hình 6. Tổng hợp độ phủ test
7. Hình 7. Độ phủ theo file

---

## Mở đầu

### 0.1. Lý do và mục tiêu

Dự án ABMT Shop được triển khai theo 96 đầu việc trong 8 tuần, với tổng 548 giờ ước lượng, 47 phụ thuộc, 8 mốc, 10 rủi ro, 8 quyết định, 8 kịch bản kiểm thử cốt lõi và 6 tiêu chí DoD ([workbook](../ABMT_Phan_chia_cong_viec.xlsx), [T1-4-3_DOCS_INDEX.md](T1-4-3_DOCS_INDEX.md)). Báo cáo này tổng hợp toàn bộ phạm vi đã làm được từ khảo sát yêu cầu, thiết kế, triển khai, kiểm thử, tối ưu đến minh chứng nghiệm thu, đồng thời ghi rõ phần còn nợ để không tuyên bố quá mức.

Mục tiêu của `T8-4-1` là cung cấp một báo cáo tổng A–Z hoàn chỉnh, có số liệu truy vết được tới từng báo cáo minh chứng, và đánh số hình/bảng theo đúng quy định khoa đã ghi trong tài liệu hướng dẫn và báo cáo mẫu.

### 0.2. Phạm vi và cách đọc

- Phạm vi: các công việc `T1`–`T8` đã có minh chứng trong `docs/reports/`, mã nguồn trong `src/`, test trong `test/` và artifact trong `docs/reports/artifacts/`.
- Không phạm vi: không triển khai thêm tính năng mới, không sửa logic ứng dụng, không cập nhật workbook, không tạo slide/demo (`T8-4-2`) hay bảng đóng góp (`T8-4-3`).
- Cách đọc: mọi số liệu được gắn nguồn bằng link tương đối; các test có điều kiện môi trường được ghi chú rõ.

**Bảng 1. Quy ước trình bày và đánh số hình/bảng**

| Hạng mục | Quy ước áp dụng |
|---|---|
| Căn cứ | Phụ lục D của [`Báo cáo hướng làm…`](../pdf/Báo cáo hướng làm và phân tích chi tiết hệ thống website thương mại điện tử thời.pdf) yêu cầu “đánh số hình, bảng theo quy định khoa”; [`Bao_cao_do_an_UrbanMinimal.docx`](../Bao_cao_do_an_UrbanMinimal.docx) §5 dùng số liên tục `Hình n`, `Bảng n`. |
| Đánh số | Đếm liên tục theo từng loại trong toàn báo cáo: `Bảng 1…20`, `Hình 1…7`. Hai dãy độc lập, không dùng `Hình 1.1`. |
| Chú thích | Chú thích bảng đặt ngay **trên** bảng; chú thích hình đặt ngay **dưới** ảnh; nếu ảnh được chuyển từ nguồn khác thì thêm dòng `Nguồn:` bên dưới. |
| Trích dẫn | Dùng cùng cụm từ trong thân báo cáo: “theo Bảng 3”, “như Hình 5”. |
| Định dạng khi xuất Word/PDF | Times New Roman; thân 13 pt, cách dòng 1.5; A4, lề trái 3 cm, các lề còn lại 2 cm; chú thích 11 pt, nghiêng, màu `#404040`, căn giữa. |
| Front matter | `DANH MỤC BẢNG` và `DANH MỤC HÌNH` liệt kê đúng 20 bảng và 7 hình theo thứ tự xuất hiện. |

**Bảng 2. Thông tin công việc T8-4-1**

| Trường | Giá trị |
|---|---|
| WBS | `02_WBS!A95:T95` — `docs/ABMT_Phan_chia_cong_viec.xlsx` |
| Mã / WBS | `T8-4-1` / `4.8.10` |
| Công việc chi tiết | Hoàn thiện báo cáo dự án A–Z (đánh số hình/bảng theo quy định khoa) |
| Sản phẩm | Báo cáo tổng (tài liệu) |
| Tiêu chí hoàn thành | Báo cáo hoàn chỉnh |
| Phụ thuộc | `T7-4-3` — đã có `coverage.html`, JSON, LCOV và PNG tại [artifacts/T7-4-3](artifacts/T7-4-3/) |
| Ưu tiên / thời gian | `Cao` / `6h` |
| Base / branch | `main` @ `8f33263` / `docs/t8-4-1-final-report` |

---

## 1. Tổng quan yêu cầu và phân hệ

### 1.1. Tác nhân và use case

Hệ thống có ba tác nhân chính: Guest, Customer và Admin. Quyền luôn được đọc từ `User` trong cơ sở dữ liệu, không tin `role` do client khai trong JWT ([T1-4-1_REQUIREMENTS_SURVEY.md](T1-4-1_REQUIREMENTS_SURVEY.md), [PHASE4_DEV4_T7_4_2_SECURITY_TEST_REPORT.md](PHASE4_DEV4_T7_4_2_SECURITY_TEST_REPORT.md)).

![Sơ đồ tác nhân và chức năng tổng quát](../thiet-ke-csdl/use-case.png)

**Hình 1. Sơ đồ tác nhân và chức năng tổng quát**

*Nguồn: [`use-case.png`](../thiet-ke-csdl/use-case.png), đối chiếu `Bao_cao_do_an_UrbanMinimal.docx` §1.2 và [`T1-4-3_DOCS_INDEX.md`](T1-4-3_DOCS_INDEX.md).*

**Bảng 3. Tác nhân và quyền chính**

| Tác nhân | Quyền chính | Ghi chú |
|---|---|---|
| Guest | Xem danh mục/sản phẩm, đăng ký, đăng nhập, giỏ hàng guest | Nhận 401 khi gọi route cần auth |
| Customer | Quản lý profile/địa chỉ, giỏ hàng, đặt/hủy đơn ở trạng thái cho phép | Không vào route admin; token tự khai `admin` vẫn bị chặn 403 |
| Admin | CRUD danh mục/sản phẩm, xem đơn và user, đổi trạng thái đơn, xem audit log | Dùng RBAC từ DB, có audit cho thao tác nhạy cảm |

**Bảng 4. Bốn phân hệ chức năng và Use Case**

| Phân hệ | Use Case | Trạng thái tổng hợp |
|---|---|---|
| Xác thực & Bảo mật | UC-01…UC-04 | Đã có register/login/refresh/logout, CSRF, RBAC, rate limit;Password change và forgot/reset đã có minh chứng riêng |
| Danh mục sản phẩm | UC-05…UC-06 | CRUD, tree, slug, soft-delete, filter, pagination, cache và explain đã có test |
| Giỏ hàng & Đơn hàng | UC-07…UC-10 | Cart guest/customer, merge, checkout, order state machine, CAS tồn kho, hủy/hoàn kho |
| Quản trị | UC-11…UC-14 | Admin users/orders/audit/dashboard; một phần view/report còn chờ review chéo |

![Ma trận phân quyền](../thiet-ke-csdl/rbac-matrix.png)

**Hình 2. Ma trận phân quyền**

*Nguồn: [`rbac-matrix.png`](../thiet-ke-csdl/rbac-matrix.png); chi tiết tại [`T1-4-1_REQUIREMENTS_SURVEY.md`](T1-4-1_REQUIREMENTS_SURVEY.md).*

### 1.2. Các chỉ tiêu phi chức năng tiêu biểu

NFR-01…NFR-12 được khảo sát tại [`T1-4-2_NFR_TEST_PLAN.md`](T1-4-2_NFR_TEST_PLAN.md) và cập nhật sau Phase 4 tại [`PHASE4_DEV1_NFR_TEST_PLAN_UPDATE_REPORT.md`](PHASE4_DEV1_NFR_TEST_PLAN_UPDATE_REPORT.md). Các nhóm chính: phân trang tối đa 100, explain/index, Lighthouse Mobile ≥ 85 (chưa đo), cookie `HttpOnly` + `Secure` theo môi trường, CSRF double-submit, rate limit, RBAC từ DB, escape EJS, JSON error nhất quán, responsive 360/390/768/1280 px, `check:env` và CI 4 bộ test.

---

## 2. Kiến trúc và thiết kế hệ thống

### 2.1. Kiến trúc tổng thể

![Kiến trúc tổng thể](../thiet-ke-csdl/Kiến trúc tổng thể.png)

**Hình 3. Kiến trúc tổng thể**

*Nguồn: [`Kiến trúc tổng thể.png`](../thiet-ke-csdl/Kiến trúc tổng thể.png), đối chiếu [`README.md`](../../README.md) §1 và [`T1-4-3_DOCS_INDEX.md`](T1-4-3_DOCS_INDEX.md).*

Hệ thống dùng mô hình MVC: `src/routes` → `src/middleware` → `src/controllers` → `src/services` → `src/model`, song song EJS views cho giao diện và JSON API dưới `/api`. Xác thực dùng JWT đặt trong cookie `HttpOnly` (`accessToken`, `refreshToken`); refresh bị giới hạn path `/api/auth`; `tokenVersion` giúp thu hồi phiên cũ khi logout, xoay refresh hoặc đổi mật khẩu ([README.md](../../README.md):3-11, :65-71).

### 2.2. Mô hình dữ liệu và nghiệp vụ

![Mô hình thực thể – quan hệ mức khái niệm](../thiet-ke-csdl/erd.png)

**Hình 4. Mô hình thực thể – quan hệ mức khái niệm**

*Nguồn: [`erd.png`](../thiet-ke-csdl/erd.png); schema và index tại [`T2-2-1_MONGOOSE_SCHEMA.md`](T2-2-1_MONGOOSE_SCHEMA.md) và [`T2-2-2_INDEX_SEED.md`](T2-2-2_INDEX_SEED.md).*

**Bảng 5. Bộ sưu tập dữ liệu chính**

| Collection | Vai trò | Bằng chứng |
|---|---|---|
| `users` | Tài khoản, role, `tokenVersion`, soft-delete | [`T2-2-1_MONGOOSE_SCHEMA.md`](T2-2-1_MONGOOSE_SCHEMA.md) |
| `categories` | Cây danh mục, slug, `isVisible`, soft-delete | [`T2-2-1_CATEGORY_DEPENDENCY_REVIEW.md`](T2-2-1_CATEGORY_DEPENDENCY_REVIEW.md), [`T7-2-3_CATEGORY_CACHE.md`](T7-2-3_CATEGORY_CACHE.md) |
| `products` | Sản phẩm, variants, tồn kho, soft-delete | [`T3-2-2_PRODUCT_API.md`](T3-2-2_PRODUCT_API.md), [`T7-2-1_CONCURRENCY_STOCK.md`](T7-2-1_CONCURRENCY_STOCK.md) |
| `carts` | Giỏ guest/customer, merge, TTL | [`T5-2-3_TWO_CART_MODES.md`](T5-2-3_TWO_CART_MODES.md), [`PR6_T5-1-1_LOGIN_CART_MERGE.md`](PR6_T5-1-1_LOGIN_CART_MERGE.md) |
| `orders` | Đơn hàng, snapshot giá, lịch sử trạng thái, hoàn kho | [`PR2_T5-1-2_ORDER_STATE_MACHINE.md`](PR2_T5-1-2_ORDER_STATE_MACHINE.md), [`T6-2-1_CREATE_ORDER.md`](T6-2-1_CREATE_ORDER.md) |
| `reviews` | Model đánh giá; chưa có surface ghi | [`PHASE4_DEV4_T7_4_2_SECURITY_TEST_REPORT.md`](PHASE4_DEV4_T7_4_2_SECURITY_TEST_REPORT.md) §4 |
| `auditlogs`, `phoneverifications` | Audit append-only và xác thực điện thoại | [`PR3_T6-1-2_Audit_LOG.md`](PR3_T6-1-2_Audit_LOG.md), [`T7-2-2_QUERY_OPTIMIZATION.md`](T7-2-2_QUERY_OPTIMIZATION.md) |

![Vòng đời đơn hàng](../thiet-ke-csdl/order-lifecycle.png)

**Hình 5. Vòng đời đơn hàng**

*Nguồn: [`order-lifecycle.png`](../thiet-ke-csdl/order-lifecycle.png); enum 8 trạng thái khớp `src/model/Order.js:4-13`, luồng hợp lệ `Order.js:15-26` và `src/services/orderStatusService.js:15-33` theo [`T1-4-3_DOCS_INDEX.md`](T1-4-3_DOCS_INDEX.md). Sơ đồ PNG/SVG cũ có thể chưa vẽ đủ nhánh hoàn trả; bảng 6 là nguồn đối chiếu chính.*

**Bảng 6. Trạng thái đơn hàng và chuyển hợp lệ (8 trạng thái)**

| Từ | Sang | Tác nhân | Điều kiện |
|---|---|---|---|
| `pending` | `confirmed` | admin | Admin xác nhận đơn |
| `pending` | `cancelled` | admin, customer | Hủy; hoàn kho |
| `confirmed` | `shipping` | admin | Admin chuyển giao |
| `confirmed` | `cancelled` | admin | Hủy; hoàn kho |
| `shipping` | `delivered` | carrier | Đơn vị vận chuyển giao; không chuyển lùi |
| `delivered` | `completed` | customer, system | Khách xác nhận đã nhận hoặc job tự hoàn tất |
| `delivered` | `return_requested` | customer | Trong hạn hoàn trả 7 ngày |
| `completed` | `return_requested` | customer | Trong hạn hoàn trả |
| `return_requested` | `returned` | admin | Duyệt hoàn trả; hoàn kho |
| `return_requested` | `completed` | admin | Từ chối yêu cầu, quay lại `completed` |
| `returned` | — | — | Trạng thái cuối |
| `cancelled` | — | — | Trạng thái cuối; `stockRestoredAt` được ghi |

*Nguồn: `ORDER_STATUSES`/`ORDER_STATUS_FLOW` tại `src/model/Order.js:4-13,15-26` và `ACTOR_PERMISSIONS` tại `src/services/orderStatusService.js:15-33`.*

### 2.3. API và hợp đồng dữ liệu

**Bảng 7. Nhóm API chính**

| Nhóm | Endpoint tiêu biểu | Ghi chú |
|---|---|---|
| Auth | `GET /api/auth/csrf`, `POST /api/auth/{register,login,refresh,logout,forgot-password,reset-password}`, `GET /api/auth/me` | Cookie + CSRF + rate limit; role từ DB |
| Profile | `GET/PATCH /api/profile/me`, `PATCH /api/profile/me/password`, `GET /api/profile/:userId` | Đổi mật khẩu tăng `tokenVersion`; IDOR bị chặn |
| Catalog | `GET /api/categories*`, `GET /api/products*`, `POST/PUT/PATCH/DELETE /api/products` | Soft-delete, filter, pagination, cache tree |
| Cart | `GET /api/cart`, `POST /api/cart/merge`, các route items | Guest/customer; CAS tồn kho |
| Order | `POST /api/orders`, `POST /api/orders/:orderId/cancel`, `PATCH /api/admin/orders/:orderId/status` | Snapshot giá, hoàn kho, phân quyền admin |
| Admin | `GET /api/admin/access-check`, `GET /api/admin/users`, `PATCH /api/admin/users/:userId/role`, `GET /api/admin/audit-logs`, dashboard | Audit cho đổi role/trạng thái |

**Bảng 8. Tham số lọc và phân trang sản phẩm**

| Tham số | Hành vi | Nguồn |
|---|---|---|
| `page`, `limit` | Mặc định `1` / `20`, `limit` tối đa `100` | [README.md](../../README.md):200-210 |
| `sort` | `newest | price_asc | price_desc` | [README.md](../../README.md):200-210 |
| `category`, `minPrice`, `maxPrice` | `minPrice > maxPrice` → 400 | [README.md](../../README.md):182-192 |
| `keyword`, `size`, `color`, `inStock` | Ký tự regex được escape, `keyword ≤ 100` | [T4-2-1_PRODUCT_FILTER.md](T4-2-1_PRODUCT_FILTER.md) |
| `includeDeleted=true` | Chỉ admin xem bản ghi soft-delete | [T3-2-3_QUERY_HELPER.md](T3-2-3_QUERY_HELPER.md) |

---

## 3. Triển khai và minh chứng theo công việc

**Bảng 9. Tổng hợp minh chứng theo nhóm công việc**

| Nhóm | Phạm vi đã có minh chứng | Báo cáo đại diện |
|---|---|---|
| `T1` | Khảo sát yêu cầu, NFR/test plan, khung docs và sơ đồ | [T1-4-1](T1-4-1_REQUIREMENTS_SURVEY.md), [T1-4-2](T1-4-2_NFR_TEST_PLAN.md), [T1-4-3](T1-4-3_DOCS_INDEX.md) |
| `T2` | Mongoose schema, index/seed, hạ tầng Jest/Supertest, smoke test, checklist review | [T2-2-1](T2-2-1_MONGOOSE_SCHEMA.md), [T2-2-2](T2-2-2_INDEX_SEED.md), [T2-4-1](T2-4-1_TEST_INFRA.md), [T2-4-2](T2-4-2_SMOKE_TESTS.md), [T2-4-3](T2-4-3_CODE_REVIEW_CHECKLIST.md) |
| `T3` | API category/product, query helper, auth tests | [T3-2-1](T3-2-1_API_CATEGORY.md), [T3-2-2](T3-2-2_PRODUCT_API.md), [T3-2-3](T3-2-3_QUERY_HELPER.md), [T3-4-3](T3-4-3_AUTH_TESTS.md) |
| `T4` | Rate limit/CSRF, forgot/reset password, filter/pagination/query, profile view, RBAC | [PR1](PR1_T4-1-2_SECURITY_HARDENING.md), [Forgot password](PHASE2_DEV1_FORGOT_PASSWORD_REPORT.md), [Filter](T4-2-1_PRODUCT_FILTER.md), [RBAC](T4-4-3_RBAC_FILTER_TESTS.md) |
| `T5` | Cart merge, stock check, hai chế độ giỏ, view cart/checkout, state machine | [Checkout stock](CHECKOUT_STOCK.md), [PR6](PR6_T5-1-1_LOGIN_CART_MERGE.md), [PR2](PR2_T5-1-2_ORDER_STATE_MACHINE.md), [T5-4-1](T5-4-1_VIEW_CART.md) |
| `T6` | Admin order status, audit log, overdue job, create order, dashboard, view order/tests | [PR4](PR4_T6-1-1_ADMIN_ORDER_STATUS.md), [PR3](PR3_T6-1-2_Audit_LOG.md), [PR5](PR5_T6-1-3_OVERDUE_ORDERS.md), [T6-4-1](T6-4-1_VIEW_ORDER.md), [T6-4-3](T6-4-3_CHECKOUT_ORDER_TESTS.md) |
| `T7` | Security review/sanitize/config, concurrency, query/cache, E2E, security tests, coverage | [T7-1-1](PHASE4_DEV1_T7_1_1_SECURITY_REVIEW.md), [T7-2-1](T7-2-1_CONCURRENCY_STOCK.md), [T7-2-2](T7-2-2_QUERY_OPTIMIZATION.md), [T7-2-3](T7-2-3_CATEGORY_CACHE.md), [T7-4-1](PHASE4_DEV4_T7_4_1_E2E_REPORT.md), [T7-4-2](PHASE4_DEV4_T7_4_2_SECURITY_TEST_REPORT.md), [T7-4-3](PHASE4_DEV4_T7_4_3_COVERAGE_REPORT.md) |
| `T8` | Báo cáo tổng, slide/demo, bảng đóng góp; deploy/proxy/docs vận hành/Lighthouse production chưa có báo cáo riêng | [T8-4-1](PHASE4_DEV4_T8_4_1_FINAL_REPORT.md), [T8-4-2](PHASE4_DEV4_T8_4_2_DEMO_REHEARSAL_REPORT.md), [T8-4-3](PHASE4_DEV4_T8_4_3_CONTRIBUTION_TABLE_REPORT.md) |

Lưu ý ID/lệch tên của một số file minh chứng đã được ghi nhận: WBS `T2-2-2` nằm trong file `T2-2-1_MONGOOSE_SCHEMA_ORDER_CART_REVIEW.md`, WBS `T2-2-3` nằm trong `T2-2-2_INDEX_SEED.md`, WBS `T5-2-2` nằm trong `T5-2-1_STOCK_CHECK.md`, WBS `T6-2-2`/`T6-2-3` nằm trong `T6-2-1_CREATE_ORDER.md`/`T6-2-2_DASHBOARD.md`. Các link trên đã được đối chiếu theo nội dung thay vì chỉ theo tên file.

**Bảng 10. Kết quả nghiệm thu giai đoạn**

| Giai đoạn | Kết luận được ghi nhận | Nguồn |
|---|---|---|
| Phase 2 Dev 1 | 5/6 task PASS (83.3%); không tuyên bố 100%; nợ P0 Dev 2 và review chéo | [PHASE2_DEV1_FINAL_REPORT.md](PHASE2_DEV1_FINAL_REPORT.md):54 |
| Phase 3 Dev 1 | 6/6 task DONE; chấp nhận fail-open audit + ghi limitation | [PHASE3_DEV1_FINAL_ACCEPTANCE.md](PHASE3_DEV1_FINAL_ACCEPTANCE.md):10 |
| Phase 4 Dev 1 | NFR test plan cập nhật, 8/8 link OK, CI PR PASS; chờ merge phê duyệt tại thời điểm báo cáo | [PHASE4_DEV1_NFR_TEST_PLAN_UPDATE_REPORT.md](PHASE4_DEV1_NFR_TEST_PLAN_UPDATE_REPORT.md):22-27 |
| Phase 4 Dev 2 | Concurrency 3/3 vòng PASS; P0 query giảm số truy vấn; cache tree warm p95 giảm 93% | [T7-2-1](T7-2-1_CONCURRENCY_STOCK.md):92, [T7-2-2](T7-2-2_QUERY_OPTIMIZATION.md):48-54, [T7-2-3](T7-2-3_CATEGORY_CACHE.md):54 |
| Phase 4 Dev 4 | Security 6/6 pass; unit 508 (502 pass, 0 fail, 6 skip), integration 69/69, e2e 1/1; coverage combined 76.23% lines, 64.77% branches, 66.47% functions (artifact đo trên HEAD a80db59, 501 test) | [T7-4-2](PHASE4_DEV4_T7_4_2_SECURITY_TEST_REPORT.md):44, [T7-4-3](PHASE4_DEV4_T7_4_3_COVERAGE_REPORT.md):49 |

---

## 4. Kiểm thử, bảo mật và độ phủ

**Bảng 11. Lệnh kiểm thử và kết quả đại diện**

| Lệnh | Kết quả đại diện | Điều kiện/ghi chú |
|---|---|---|
| `npm test` | 396 tests — 390 pass, 0 fail, 6 skip khi chạy với `JWT_SECRET` test và `--test-concurrency=1` | Kiểm tra lại trên branch báo cáo; nếu thiếu `JWT_SECRET` hoặc nhiều memory-server khởi động cùng lúc, test có thể fail do môi trường |
| `npm run test:integration` | 69 tests — 55 pass, 0 fail, 14 skip khi không có `MONGODB_URI_TEST` | 6 test bảo mật và một số test DB bị skip; không dùng làm bằng chứng PASS cho DB |
| `npm run test:integration` (có DB Atlas trong báo cáo T7-2-3) | 69/69 pass, 0 fail, 0 skip | [T7-2-3_CATEGORY_CACHE.md](T7-2-3_CATEGORY_CACHE.md):105 |
| `npm run test:security` | 6/6 pass, 0 fail, 0 skip | [PHASE4_DEV4_T7_4_2_SECURITY_TEST_REPORT.md](PHASE4_DEV4_T7_4_2_SECURITY_TEST_REPORT.md):44 |
| `npm run test:concurrency` | 2 tests — 2 pass, 0 fail, 0 skip | [T7-2-1_CONCURRENCY_STOCK.md](T7-2-1_CONCURRENCY_STOCK.md):93 |
| `npm run test:seed-verify` | 6/6 pass trong báo cáo T7-2-2/T7-2-3 | [T7-2-2_QUERY_OPTIMIZATION.md](T7-2-2_QUERY_OPTIMIZATION.md):132 |
| `npm run test:coverage` | Xuất `coverage.html`, JSON, LCOV và 3 PNG | [PHASE4_DEV4_T7_4_3_COVERAGE_REPORT.md](PHASE4_DEV4_T7_4_3_COVERAGE_REPORT.md):26 |

**Bảng 12. Kịch bản bảo mật T7-4-2**

| Nhóm | Kịch bản | Kết quả |
|---|---|---|
| IDOR | Sửa/xóa địa chỉ của user khác; checkout với `addressId` của user khác | Chặn 404; DB và tồn kho không đổi |
| XSS | Payload `<img src=x onerror=alert(1)>` trong địa chỉ và review | Địa chỉ lưu raw nhưng render escaped; không có route ghi review |
| CSRF | Thiếu token, sai token, `Origin` không được phép | 403; request hợp lệ với token + origin đúng vẫn 201 |
| RBAC | Guest / customer / token tự khai admin / admin thật | 401 / 403 / 403 / 200 cho API và `/admin` |

Chi tiết tại [`PHASE4_DEV4_T7_4_2_SECURITY_TEST_REPORT.md`](PHASE4_DEV4_T7_4_2_SECURITY_TEST_REPORT.md). Địa chỉ được lưu raw theo thiết kế hiện tại; phòng XSS nằm ở EJS `<%= %>` ([báo cáo T7-4-2](PHASE4_DEV4_T7_4_2_SECURITY_TEST_REPORT.md):59).

**Bảng 13. Độ phủ test T7-4-3**

| Suite | Tests | Pass | Fail | Skip | Lines | Branches | Functions |
|---|---:|---:|---:|---:|---:|---:|---:|
| Unit | 501 | 495 | 0 | 6 | 72.49% | 70.20% | 62.41% |
| Integration | 69 | 69 | 0 | 0 | 58.96% | 57.69% | 45.44% |
| **Combined** | — | — | — | — | **76.23%** | **64.77%** | **66.47%** |

Số liệu trên là artifact `T7-4-3` tái tạo trên HEAD `a80db59` (2026-12-06); integration **0 fail** ([T7-4-3](PHASE4_DEV4_T7_4_3_COVERAGE_REPORT.md)). Sau WS3 (thêm 3 file view: `test/auth.view.test.js`, `test/home.view.test.js`, `test/catalog.view.test.js`), `npm test` hiện chạy **508 test / 502 pass / 0 fail / 6 skip**; bảng trên giữ số liệu coverage đo tại HEAD `a80db59` (501 test) vì coverage chưa được tái tạo sau WS3.

![Tổng hợp độ phủ test](artifacts/T7-4-3/2026-12-06/coverage-summary.png)

**Hình 6. Tổng hợp độ phủ test**

*Nguồn: [`artifacts/T7-4-3/2026-12-06/coverage-summary.png`](artifacts/T7-4-3/2026-12-06/coverage-summary.png), sinh bởi `npm run test:coverage`.*

![Độ phủ theo file](artifacts/T7-4-3/2026-12-06/coverage-files.png)

**Hình 7. Độ phủ theo file**

*Nguồn: [`artifacts/T7-4-3/coverage-files.png`](artifacts/T7-4-3/coverage-files.png); bảng đầy đủ trong [`coverage.html`](artifacts/T7-4-3/coverage.html).*

---

## 5. Hiệu năng và tối ưu

**Bảng 14. Kết quả kiểm thử đồng thời tồn kho**

| Vòng | Request | 201 | 409 | Stock cuối | Đơn được tạo | Kết quả |
|---:|---:|---:|---:|---:|---:|---|
| 1 | 20 | 1 | 19 | 0 | 1 | PASS |
| 2 | 20 | 1 | 19 | 0 | 1 | PASS |
| 3 | 20 | 1 | 19 | 0 | 1 | PASS |

CAS nằm ở `src/services/ProductsServices.js:100-131`; `CheckoutService` hoàn kho và xóa đơn pending khi có lỗi ([T7-2-1_CONCURRENCY_STOCK.md](T7-2-1_CONCURRENCY_STOCK.md):45-47). Evidence thô tại [`artifacts/T7-2-1/`](artifacts/T7-2-1/).

**Bảng 15. Tối ưu truy vấn P0**

| Kịch bản | Đọc trước → sau | Tổng trước → sau | Thay đổi chính |
|---|---:|---:|---|
| `GET /api/cart` (5 items) | 7 → 3 | 7 → 3 | `findOne × 5` → `find × 1` |
| `POST /api/cart/merge` | 9 → 5 | 11 → 7 | Batch load product |
| `GET /account?tab=orders` | 10 → 6 | 10 → 6 | Batch product + aggregate status |
| `GET /admin/orders` | 7 → 3 | 7 → 3 | `countDocuments × 5` → aggregate |
| `GET /api/products?category=…` | 6 → 4 | 6 → 4 | Cây danh mục 1 query |

Chi tiết explain/index tại [`T7-2-2_QUERY_OPTIMIZATION.md`](T7-2-2_QUERY_OPTIMIZATION.md):48-79; P1 home/catalog vẫn để PR riêng.

**Bảng 16. Cache cây danh mục**

| Kịch bản | Warm mean trước → sau | Warm p95 trước → sau | Read query warm |
|---|---:|---:|---:|
| `GET /api/categories/tree` | 36.24 ms → 2.138 ms | 38.613 ms → 2.716 ms | 1 → 0 |
| `GET /login` (Mega Menu) | 4.473 ms → 4.597 ms | 6.567 ms → 6.29 ms | 0 → 0 |
| `GET /health` (phụ) | 2.217 ms → 1.814 ms | 3.249 ms → 2.182 ms | 0 → 0 |

Snapshot dùng chung TTL mặc định 60 s, single-flight, invalidate sau create/update/soft-delete ([T7-2-3_CATEGORY_CACHE.md](T7-2-3_CATEGORY_CACHE.md):72-75).

---

## 6. CI/CD, vận hành và rủi ro

**Bảng 17. CI gates và trạng thái**

| Gate | Lệnh/điều kiện | Bằng chứng |
|---|---|---|
| Cài đặt | `npm ci` | [PHASE2_DEV1_CI_SETUP_REPORT.md](PHASE2_DEV1_CI_SETUP_REPORT.md):27 |
| Kiểm tra DB test | `case "$MONGODB_URI_TEST" in *test*)` | [CI setup](PHASE2_DEV1_CI_SETUP_REPORT.md):27 |
| Seed an toàn | `SEED_CONFIRM=1 npm run seed` | [CI setup](PHASE2_DEV1_CI_SETUP_REPORT.md):28 |
| Seed verify | `npm run test:seed-verify` | [CI setup](PHASE2_DEV1_CI_SETUP_REPORT.md):30 |
| Unit / Integration / Jest | `npm test`, `npm run test:integration`, `npm run test:jest` | [CI setup](PHASE2_DEV1_CI_SETUP_REPORT.md):31-33 |
| Check-run thật | SUCCESS, run `44432177347` | [CI setup](PHASE2_DEV1_CI_SETUP_REPORT.md):6-7, :80 |

**Bảng 18. Biến môi trường và cấu hình vận hành**

| Biến | Vai trò | Ghi chú |
|---|---|---|
| `PORT` | Cổng server | Mặc định 3000 |
| `JWT_SECRET`, `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN` | Ký/hiệu lực token | Production cần secret ngẫu nhiên ≥ 32 ký tự |
| `MONGODB_URI`, `MONGODB_URI_TEST` | DB chạy app/test | Tên DB test bắt buộc chứa `test`; `npm run check:env` chặn sai |
| `APP_ORIGIN` | Kiểm tra Origin cho CSRF | Không tin Origin ngoài danh sách |
| `TRUST_PROXY` | Số hop reverse proxy | Chỉ bật sau reverse proxy tin cậy |
| `CATEGORY_CACHE_TTL_MS` | TTL snapshot danh mục | Mặc định 60 s |
| `SEED_CONFIRM` | Xác nhận seed | Bắt buộc để `npm run seed` chạy |

**Bảng 19. Rủi ro và hạn chế còn lại**

| Hạng mục | Hạn chế | Hướng xử lý |
|---|---|---|
| Rate limit | Counter in-memory, reset khi restart, không chia sẻ nhiều instance | Dùng store dùng chung (Redis) khi deploy multi-instance |
| Audit log | Fail-open:AuditLog downtime lâu có thể mất event | Outbox/retry bền vững; ghi limitation như Phase 3 |
| Cache danh mục | In-process; ghi trực tiếp DB không invalidate; stale tối đa 60 s | Redis/pub-sub hoặc invalidate tập trung |
| T8 chưa xong | Deploy, proxy, docs vận hành, Atlas production, Lighthouse, slide, bảng đóng góp chưa có báo cáo riêng | Giữ nguyên trạng thái WBS; không tuyên bố hoàn thành |
| Review chéo | Nhiều báo cáo vẫn ghi “chờ Dev 3” | Cập nhật `Q/R/T` trong workbook sau approval thật |
| Test local | Thiếu `JWT_SECRET` hoặc memory-server khởi động đồng thời có thể làm `npm test` fail giả | Chạy với env test và CI gate làm nguồn kết quả |

---

## 7. Kết luận

Dự án ABMT Shop đã có chuỗi minh chứng liên tục từ yêu cầu (`T1`), dữ liệu và hạ tầng (`T2`), API (`T3`), bảo mật/giao diện (`T4`), giỏ hàng/đơn hàng (`T5`), quản trị (`T6`) đến kiểm thử, bảo mật, hiệu năng và độ phủ (`T7`). `T8-4-1` tổng hợp chuỗi đó thành một báo cáo A–Z với 20 bảng và 7 hình được đánh số liên tục theo quy định khoa, kèm danh mục ở đầu và nguồn ảnh/log ở cuối mỗi minh chứng.

Báo cáo này hoàn thành đúng sản phẩm `Báo cáo tổng (tài liệu)` của WBS `4.8.10`. Các công việc `T8` khác vẫn giữ trạng thái chưa có báo cáo riêng; không được suy diễn là hoàn thành từ báo cáo tổng này.

**Bảng 20. Đối chiếu DoD T8-4-1**

| Tiêu chí | Bằng chứng trong báo cáo | Kết quả |
|---|---|---|
| Báo cáo A–Z | Mục 0–7 phủ yêu cầu → thiết kế → triển khai → test → vận hành → kết luận | Đạt |
| Đánh số hình/bảng | Bảng 1–20 và Hình 1–7, có `DANH MỤC BẢNG`/`DANH MỤC HÌNH` | Đạt |
| Số liệu có nguồn | Mỗi bảng số liệu có link tới báo cáo/artifact gốc | Đạt |
| Ảnh chụp minh chứng | Hình 1–7 gồm sơ đồ thiết kế và PNG coverage thật | Đạt |
| Không tuyên bố quá mức | Bảng 10 và Bảng 19 ghi rõ phần chờ review/chưa bắt đầu | Đạt |
| Không sửa code/workbook | Chỉ thêm 1 file Markdown; không đụng `src/`, `test/`, workbook | Đạt |
| Review chéo | Chưa có xác nhận Dev 3 tại thời điểm tạo báo cáo | Chờ |

---

## Phụ lục A — Artifact và file đối chiếu

| Nhóm | Đường dẫn |
|---|---|
| Kế hoạch gốc | [`ABMT_Phan_chia_cong_viec.xlsx`](../ABMT_Phan_chia_cong_viec.xlsx), [`Bao_cao_do_an_UrbanMinimal.docx`](../Bao_cao_do_an_UrbanMinimal.docx), [`T1-4-3_DOCS_INDEX.md`](T1-4-3_DOCS_INDEX.md) |
| Sơ đồ | [`docs/thiet-ke-csdl/`](../thiet-ke-csdl/) |
| Concurrency | [`artifacts/T7-2-1/`](artifacts/T7-2-1/) |
| Query optimization | [`artifacts/T7-2-2/`](artifacts/T7-2-2/) |
| Category cache | [`artifacts/T7-2-3/`](artifacts/T7-2-3/) |
| Coverage | [`artifacts/T7-4-3/`](artifacts/T7-4-3/) |
| Index báo cáo | [`docs/reports/`](.) |

## Phụ lục B — Kiểm tra trước khi nộp

1. Mở Word, `Ctrl+A` → `F9` để cập nhật mục lục nếu dán nội dung sang [`Bao_cao_do_an_UrbanMinimal.docx`](../Bao_cao_do_an_UrbanMinimal.docx).
2. Đối chiếu `DANH MỤC BẢNG`/`DANH MỤC HÌNH` với chú thích trong thân báo cáo.
3. Kiểm tra ảnh không vỡ, bảng không tràn lề khi xuất PDF.
4. Cập nhật `02_WBS` ô `Q/R/T` cho `T8-4-1` chỉ sau khi reviewer xác nhận.
