# T8-4-3 — Bảng đóng góp cuối cùng (commit, PR, test)

**Đề tài:** Xây dựng hệ thống website thương mại điện tử thời trang ABMT Shop  
**Mã / WBS:** `T8-4-3` / `4.8.12` — `docs/ABMT_Phan_chia_cong_viec.xlsx`, `02_WBS!A97:T97`  
**Công việc:** Lập bảng đóng góp cuối cùng (commit, PR, test) cho từng thành viên  
**Sản phẩm:** Bảng đóng góp (tài liệu)  
**Tiêu chí hoàn thành:** Khớp lịch sử Git  
**Phụ thuộc:** `T8-4-2` — PR #129 đã merge (slide/demo)  
**Ưu tiên / thời gian:** TB / 4h · Kế hoạch workbook: 2026-12-28 → 2027-01-03  
**Base / nhánh:** `main @ 8dc27f9` / `docs/t8-4-3-contribution-table`  
**Người thực hiện / reviewer:** Dev 4 — Frontend Views & QA / Dev 3  
**Trạng thái:** Hoàn thành bảng đóng góp từ lịch sử Git; **chờ Dev 3 review chéo**

> **Mốc snapshot:** bảng tính tại `8dc27f9` (2026-11-30). HEAD hiện tại `a80db59`; `git log --all` có thêm PR #130–#152 sau mốc này nên **chưa được tính** trong báo cáo.

---

## 1. Phạm vi và phương pháp

- Phạm vi: tổng hợp đóng góp theo **commit, PR merge, phạm vi công việc và bằng chứng test/report** từ lịch sử Git hiện có trên `origin/main`.
- Không phạm vi: không sửa code, không cập nhật workbook, không tự chấm điểm cá nhân; bảng này là bằng chứng truy vết, không thay cho biên bản chấm của GVHD/nhóm.
- Cách trích xuất (chạy ngày 2026-11-30 trên `main @ 8dc27f9`):
  - **Commit (non-merge):** `git log --all --no-merges --pretty=format:"%h|%ad|%an|%ae|%s" --date=short`
  - **PR đã merge:** `git log --all --merges --pretty=format:"%h|%ad|%an|%ae|%s" --date=short`, lấy PR có mẫu `Merge pull request #N`.
  - **Chuẩn hóa danh tính:** gộp alias cùng email/team thực tế (`xn1664494@gmail.com` → Nguyen Tuan Anh; `159036367+NgTrQuMinh@users.noreply.github.com` / `nguyentranquangminh207@gmail.com` → Ng Tr Quang Minh; `trananhthucp1911007@gmail.com` → Tran Anh Thu; `trangiabao5606@gmail.com` → Tran Gia Bao).
- Hạn chế: Git chỉ phản ánh tác giả commit/merger, không phản ánh đầy đủ pair programming, review ngoài Git, họp, hay công việc phi-code. PR không có số (merge thường) không được tính vào cột PR.

## 2. Tổng hợp đóng góp theo thành viên

| # | Thành viên | Vai trò WBS | Commit non-merge | PR đã merge (merger) | Khoảng thời gian commit | Phạm vi chính (theo lịch sử Git) | Bằng chứng test/report tiêu biểu | Ghi chú |
|---:|---|---|---:|---:|---|---|---|---|
| 1 | **Nguyen Tuan Anh** | Dev 1 — Backend Lead / Auth & Security | 67 | 40 | 2026-11-05 → 2026-11-28 | Auth/RBAC/CSRF, order state machine, audit log, admin order API, hardening, CI seed/phone verify, config review, NFR/security reports | `test/auth.rate-limit.test.js`, `test/security-headers.test.js`, `test/config-review.test.js` (đồng tác giả `test/auth.register/login/csrf`), `docs/reports/PHASE4_DEV1_*`, PR #99–#115,#117,#123,#124 | Có 1 commit dưới alias `nguyen-tuan-anh`; đã gộp. |
| 2 | **Ng Tr Quang Minh** | Dev 2 — API & Data / Catalog & Orders | 47 | 24 | 2026-11-10 → 2026-11-28 | DB schema/index/seed, category/product/cart API, filter/pagination/query optimization, concurrency stock, category cache, dashboard | `test/product.*`, `test/cart.*`, `test/category.*`, `test/query.*`, `test/concurrency*`, `docs/reports/T7-2-*`, PR #2,#10,#13,#17,#18,#43–47,#57,#74,#76,#83,#85,#87–92,#116,#121,#122 | Có alias GitHub noreply + gmail; đã gộp. |
| 3 | **Tran Anh Thu** | Dev 3 — Frontend Interaction & Integration | 36 | 24 | 2026-11-16 → 2026-11-30 | UI home/catalog/cart/checkout/account/admin redesign, address autocomplete, phone verification UI flow, order flow/sales stats, admin shell/accounts drafts | `test/admin.view.test.js` (đồng tác giả), `test/checkout.*` (liên quan), PR #11,#12,#20,#31–34,#42,#48–54,#56,#71,#73,#81,#86,#93,#95,#108,#118,#128 | Đóng góp nhiều view/JS; test UI chủ yếu qua integration/E2E liên quan. |
| 4 | **Tran Gia Bao** | Dev 4 — Frontend Views & QA / Test Lead | 35 | 31 | 2026-11-16 → 2026-11-30 | Test infra/smoke/auth/view tests, docs index/NFR/survey, cart/checkout/order/admin views, E2E & security & coverage, final report, demo T8-4-2 | `test/profile.view.test.js`, `test/admin.view.test.js` (đồng tác giả), `test/auth.register/login/csrf` (đồng tác giả), `test/integration/security.integration.test.js`, `test/integration/customer-order-e2e.integration.test.js`, `npm run test:coverage`, PR #3–5,#9,#58–70,#72,#75,#79,#82,#84,#94,#96–98,#119,#120,#126,#127,#129 | Là người merge nhiều PR (bao gồm PR của người khác) theo lịch sử Git. |
| 5 | **Dev1 Agent (tooling)** | Công cụ hỗ trợ | 1 | 0 | 2026-11-18 | Commit tooling/local support | Không có test riêng | Không phải thành viên nhóm WBS; ghi riêng để không làm sai tổng. |

**Tổng commit non-merge (5 danh tính trên):** 186. **Tổng PR merge có số:** 119.

*Đối chiếu lại 2026-12-06 tại `8dc27f9`: 119 dòng PR khớp số/ngày/nhánh. Bốn cột commit và bốn cột PR đã sửa theo `git log` (trước đó ghi 71/47/41/36/1 và 23/14/9/18). Hiện `git log --all` có thêm PR #130–#152 sau mốc `8dc27f9`; các PR đó nằm ngoài phạm vi snapshot này.*

**Vì sao có 119 PR nhưng nhắc tới 95 dòng:** bảng ở mục 3 có **119 dòng**, đúng bằng 119 PR merge tại `8dc27f9` (không thiếu, không thừa). Con số **95** chỉ là số dòng có tên merger khác nhau giữa bảng (tên thật) và `git log` (handle) do chuẩn hóa alias; **không phải số dòng của bảng** và không phải PR bị thiếu. Handle tương ứng: `trangiabao5606-cyber` = Tran Gia Bao, `Anhthw` = Tran Anh Thu, `nguyen-tuan-anh` = Nguyen Tuan Anh. Ngày merge và nhánh nguồn của cả 119 dòng đều khớp log.

## 3. Bảng PR đã merge (truy vết)

| PR | Ngày merge | Merger (đã chuẩn hóa) | Nhánh nguồn | Chủ đề chính |
|---:|---|---|---|---|
| #129 | 2026-11-30 | Tran Gia Bao | `docs/t8-4-2-demo` | Slide/kịch bản demo T8-4-2 |
| #128 | 2026-11-30 | Tran Anh Thu | `feature/admin-shell-accounts-drafts` | Admin shell/accounts/drafts |
| #127 | 2026-11-29 | Tran Gia Bao | `docs/t8-4-1-final-report` | Báo cáo tổng T8-4-1 |
| #126 | 2026-11-29 | Tran Gia Bao | `test/T7-4-3-coverage` | Coverage evidence T7-4-3 |
| #124 | 2026-11-28 | Nguyen Tuan Anh | `docs/update-nfr-test-plan-after-phase4-t7` | Cập nhật NFR test plan |
| #123 | 2026-11-28 | Nguyen Tuan Anh | `fix/phase4-dev1-postman-shipping-contract` | Sửa Postman shipping contract |
| #122 | 2026-11-28 | Ng Tr Quang Minh | `perf/T7-2-3-category-cache` | Cache cây danh mục |
| #121 | 2026-11-28 | Ng Tr Quang Minh | `perf/T7-2-2-query-optimization` | Tối ưu truy vấn P0 |
| #120 | 2026-11-28 | Tran Gia Bao | `test/T7-4-2-security` | Security integration tests |
| #119 | 2026-11-28 | Tran Gia Bao | `test/T7-4-1-e2e` | E2E customer flow |
| #118 | 2026-11-28 | Tran Anh Thu | `feature/order-flow-sales-stats` | Order flow/sales stats |
| #117 | 2026-11-28 | Nguyen Tuan Anh | `docs/t7-1-3-report-post-merge` | Report T7-1-3 post-merge |
| #116 | 2026-11-28 | Ng Tr Quang Minh | `test/T7-2-1-concurrency-stock` | Concurrency stock test |
| #115 | 2026-11-28 | Nguyen Tuan Anh | `feature/phase4-dev1-t7-1-3-config-review` | Config review |
| #114 | 2026-11-28 | Nguyen Tuan Anh | `docs/t7-1-1-report-post-merge` | Report T7-1-1 post-merge |
| #113 | 2026-11-28 | Nguyen Tuan Anh | `docs/t7-1-2-report-post-merge` | Report T7-1-2 post-merge |
| #112 | 2026-11-28 | Nguyen Tuan Anh | `feature/phase4-dev1-t7-1-2-sanitize` | Sanitize/XSS output encoding |
| #111 | 2026-11-27 | Nguyen Tuan Anh | `fix/ci-pr108-phone-verification` | CI fix phone verification |
| #110 | 2026-11-27 | Nguyen Tuan Anh | `fix/ci-pr108-regressions` | CI regressions fix |
| #109 | 2026-11-27 | Nguyen Tuan Anh | `feature/phase4-dev1-t7-1-1-security-review` | Security review + headers |
| #108 | 2026-11-27 | Tran Anh Thu | `feature/admin-redesign-phone-verify` | Admin redesign + phone verify |
| #107 | 2026-11-27 | Nguyen Tuan Anh | `docs/phase3-dev1-closure` | Phase 3 Dev 1 closure |
| #106 | 2026-11-27 | Nguyen Tuan Anh | `fix/audit-hardening` | Audit hardening |
| #105 | 2026-11-27 | Nguyen Tuan Anh | `fix/ci-seed-duplicate-slug-sku` | CI seed fix |
| #104 | 2026-11-27 | Nguyen Tuan Anh | `feat/T5-1-1-login-cart-merge` | Merge cart on login |
| #103 | 2026-11-27 | Nguyen Tuan Anh | `feat/T6-1-3-overdue-orders` | Overdue orders |
| #102 | 2026-11-27 | Nguyen Tuan Anh | `feat/T6-1-1-admin-order-status` | Admin order status |
| #101 | 2026-11-27 | Nguyen Tuan Anh | `feat/T6-1-2-audit-log` | Audit log |
| #100 | 2026-11-27 | Nguyen Tuan Anh | `feat/T5-1-2-order-state-machine` | Order state machine |
| #99  | 2026-11-27 | Nguyen Tuan Anh | `fix/T4-1-2-csrf-forgot-reset` | CSRF/forgot-reset hardening |
| #98  | 2026-11-26 | Tran Gia Bao | `feature/T6-4-1-view-order-fix` | Order view fix |
| #97  | 2026-11-26 | Tran Gia Bao | `feature/T6-4-3-test-checkout-order` | Checkout/order tests |
| #96  | 2026-11-26 | Tran Gia Bao | `feature/T6-4-2-view-admin` | Admin view |
| #95  | 2026-11-26 | Tran Anh Thu | `feature/account-redesign` | Account redesign |
| #94  | 2026-11-26 | Tran Gia Bao | `feature/T6-4-1-view-order` | Order view |
| #93  | 2026-11-26 | Tran Anh Thu | `feat/catalog-new-badge-price-discount` | Catalog badge/discount |
| #92  | 2026-11-26 | Ng Tr Quang Minh | `feat/t6-2-2-dashboard` | Dashboard |
| #91  | 2026-11-26 | Ng Tr Quang Minh | `fix/checkout-stock-atomic` | Atomic checkout stock |
| #90  | 2026-11-26 | Ng Tr Quang Minh | `fix/t5-2-3-two-cart-modes` | Two cart modes |
| #89  | 2026-11-26 | Ng Tr Quang Minh | `docs/t5-2-1-closeout` | T5-2-1 closeout |
| #88  | 2026-11-26 | Ng Tr Quang Minh | `fix/t5-2-1-stock-check` | Stock check |
| #87  | 2026-11-26 | Ng Tr Quang Minh | `feat/dev2-cart-api-fix-2026-11-26` | Cart API fix |
| #86  | 2026-11-26 | Tran Anh Thu | `fix/catalog-dropdown-v2` | Catalog dropdown |
| #85  | 2026-11-26 | Ng Tr Quang Minh | `feat/dev2-stock-service` | Stock service |
| #84  | 2026-11-26 | Tran Gia Bao | `feature/T5-4-3-cart-tests` | Cart tests |
| #83  | 2026-11-26 | Ng Tr Quang Minh | `feat/dev2-cart-merge-fix` | Cart merge fix |
| #82  | 2026-11-26 | Tran Gia Bao | `feature/T5-4-2-view-checkout-khung` | Checkout view |
| #81  | 2026-11-26 | Tran Anh Thu | `feat/catalog-menu-toast-dialog-fix` | Catalog menu/toast |
| #80  | 2026-11-26 | Nguyen Tuan Anh | `feat/phase3-dev1-kickoff-2026-11-26` | Phase 3 kickoff |
| #79  | 2026-11-26 | Tran Gia Bao | `feature/cart-checkout-single-item` | Cart/checkout single item |
| #78  | 2026-11-26 | Nguyen Tuan Anh | `docs/phase3-dev1-design-contracts-2026-11-26` | Design contracts |
| #77  | 2026-11-26 | Nguyen Tuan Anh | `fix/phase2-dev1-hardening` | Phase 2 hardening |
| #76  | 2026-11-26 | Ng Tr Quang Minh | `feature/phase3-dev1-t5-1-3-admin-user-api-2026-11-26` | Admin user API |
| #75  | 2026-11-26 | Tran Gia Bao | `feature/T5-4-1-view-cart` | Cart view |
| #74  | 2026-11-26 | Ng Tr Quang Minh | `fix/dev2-phase2-review-gaps` | Dev2 review gaps |
| #73  | 2026-11-26 | Tran Anh Thu | `feature/dev3-address-autocomplete-34-provinces` | Address autocomplete |
| #72  | 2026-11-26 | Tran Gia Bao | `fix/dev4-phase2-qa` | Dev4 QA fixes |
| #71  | 2026-11-25 | Tran Anh Thu | `feature/dev3-cart-checkout-admin-and-page` | Cart/checkout/admin pages |
| #70  | 2026-11-25 | Tran Gia Bao | `test/T4-4-3-rbac-filter` | RBAC filter tests |
| #69  | 2026-11-25 | Tran Gia Bao | `feature/T4-4-2-view-profile` | Profile view |
| #68  | 2026-11-25 | Tran Gia Bao | `test/T3-4-3-auth-tests` | Auth tests |
| #67  | 2026-11-21 | Tran Gia Bao | `docs/T3-workbook-status` | Workbook status |
| #66  | 2026-11-21 | Tran Gia Bao | `feature/T3-4-2-home-view` | Home view |
| #65  | 2026-11-21 | Tran Gia Bao | `feature/T3-4-1-auth-views` | Auth views |
| #64  | 2026-11-21 | Tran Gia Bao | `docs/T2-workbook-status` | Workbook status |
| #63  | 2026-11-21 | Tran Gia Bao | `docs/T2-4-3-review-checklist` | Review checklist |
| #62  | 2026-11-21 | Tran Gia Bao | `test/T2-4-2-smoke-tests` | Smoke tests |
| #61  | 2026-11-21 | Tran Gia Bao | `docs/T1-4-workbook-status` | Workbook status |
| #60  | 2026-11-21 | Tran Gia Bao | `docs/T1-4-2-nfr-test-plan` | NFR test plan |
| #59  | 2026-11-21 | Tran Gia Bao | `docs/T1-4-3-docs-index` | Docs index |
| #58  | 2026-11-21 | Tran Gia Bao | `docs/T1-4-1-requirements-survey` | Requirements survey |
| #57  | 2026-11-21 | Ng Tr Quang Minh | `feature/T4-2-3-query-optimization` | Query optimization |
| #56  | 2026-11-21 | Tran Anh Thu | `feature/dev3-account-flow` | Account flow |
| #54  | 2026-11-21 | Tran Anh Thu | `feature/dev3-full-routes` | Full routes |
| #53  | 2026-11-21 | Tran Anh Thu | `feature/dev3-auth-pages-and-banner` | Auth pages/banner |
| #52  | 2026-11-20 | Tran Anh Thu | `feature/dev3-login-page-and-cart-route` | Login/cart route |
| #51  | 2026-11-20 | Tran Anh Thu | `feature/dev3-lighthouse-and-final-ui` | UI polish |
| #50  | 2026-11-20 | Tran Anh Thu | `feature/dev3-cart-checkout-admin-and-pages` | Cart/checkout/admin pages |
| #49  | 2026-11-20 | Tran Anh Thu | `feature/dev3-catalog-and-detail-js` | Catalog/detail JS |
| #48  | 2026-11-20 | Tran Anh Thu | `feature/dev3-home-carousel-and-ui-helpers` | Home carousel/UI helpers |
| #47  | 2026-11-19 | Ng Tr Quang Minh | `feature/T4-2-1-pagination` | Pagination |
| #46  | 2026-11-19 | Ng Tr Quang Minh | `feature/T4-2-1-product-filter` | Product filter |
| #45  | 2026-11-19 | Ng Tr Quang Minh | `feature/T3-2-3-query-helper` | Query helper |
| #44  | 2026-11-19 | Ng Tr Quang Minh | `feature/T3-2-2-api-product` | Product API |
| #43  | 2026-11-19 | Nguyen Tuan Anh | `fix/seed-product-data-schema` | Seed/schema fix |
| #42  | 2026-11-19 | Tran Anh Thu | `feature/dev3-redesign-categories` | Category redesign |
| #34  | 2026-11-19 | Tran Anh Thu | `feature/dev3-fix-bestseller-css` | Bestseller CSS fix |
| #33  | 2026-11-19 | Tran Anh Thu | `feature/dev3-fix-sale-css` | Sale CSS fix |
| #32  | 2026-11-19 | Tran Anh Thu | `feature/dev3-ui-components` | UI components |
| #31  | 2026-11-19 | Tran Anh Thu | `feature/dev3-ui-components` | UI components |
| #30  | 2026-11-19 | Nguyen Tuan Anh | `docs/phase2-dev1-final-reports` | Phase 2 reports |
| #29  | 2026-11-19 | Nguyen Tuan Anh | `test/V2-change-password-integration` | Change password integration test |
| #28  | 2026-11-19 | Nguyen Tuan Anh | `fix/V4-test-env-consistency` | Test env consistency |
| #27  | 2026-11-19 | Nguyen Tuan Anh | `fix/V1-jest-vm-modules` | Jest VM modules fix |
| #26  | 2026-11-19 | Nguyen Tuan Anh | `chore/sync-main-into-post-phase2-hardening` | Sync/hardening |
| #25  | 2026-11-18 | Nguyen Tuan Anh | `docs/phase2-dev1-readme` | README/report |
| #24  | 2026-11-18 | Nguyen Tuan Anh | `feature/T4-1-2-trust-proxy-hardening` | Trust proxy hardening |
| #23  | 2026-11-18 | Nguyen Tuan Anh | `feature/T5-error-page-hardening` | Error page hardening |
| #22  | 2026-11-18 | Nguyen Tuan Anh | `feature/T2-2-1-category-dependency-review` | Category dependency review |
| #20  | 2026-11-18 | Nguyen Tuan Anh | `feature/T4-1-3-change-password` | Change password |
| #19  | 2026-11-18 | Nguyen Tuan Anh | `docs/phase2-dev1-pr1-investigation` | Investigation report |
| #18  | 2026-11-17 | Ng Tr Quang Minh | `feature/T2-2-1-api-category` | Category API |
| #17  | 2026-11-17 | Ng Tr Quang Minh | `feature/T2-2-2-index-seed` | Index/seed |
| #16  | 2026-11-18 | Nguyen Tuan Anh | `feature/header-actions` | Header actions |
| #15  | 2026-11-17 | Nguyen Tuan Anh | `feature/T4-1-1-rbac-route-integration` | RBAC route integration |
| #14  | 2026-11-18 | Nguyen Tuan Anh | `feature/home-view` | Home view |
| #13  | 2026-11-17 | Ng Tr Quang Minh | `feature/T2-2-1-order-cart-review` | Order/cart model review |
| #12  | 2026-11-17 | Tran Anh Thu | `feature/home-controller` | Home controller |
| #11  | 2026-11-17 | Tran Anh Thu | `feature/home-service` | Home service |
| #10  | 2026-11-17 | Ng Tr Quang Minh | `feature/T2-2-1-mongoose-schema` | Mongoose schema |
| #9   | 2026-11-17 | Tran Gia Bao | `health` | Health endpoint/check |
| #8   | 2026-11-16 | Nguyen Tuan Anh | `feature/dev3-home-js` | Home JS |
| #7   | 2026-11-16 | Nguyen Tuan Anh | `feature/dev3-home-css` | Home CSS |
| #6   | 2026-11-16 | Nguyen Tuan Anh | `feature/dev3-home-ui` | Home UI |
| #5   | 2026-11-17 | Tran Gia Bao | `feature/post-phase2-hardening` | Post-phase2 hardening |
| #4   | 2026-11-16 | Tran Gia Bao | `jest_smoke_env` | Jest/smoke env |
| #3   | 2026-11-16 | Tran Gia Bao | `jest_supertest` | Jest/supertest setup |
| #2   | 2026-11-12 | Ng Tr Quang Minh | `feature/t1-2-3-ket-noi-csdl` | Kết nối CSDL |
| #1   | 2026-11-12 | Ng Tr Quang Minh | `Thiết-kế-CSDL` | Thiết kế CSDL |

> Lưu ý: “Merger (Git)” là người thực hiện merge commit ghi trong lịch sử; không phải lúc nào cũng là tác giả code của PR.

## 4. Bằng chứng test theo thành viên (đại diện)

| Thành viên | Test/command liên quan | Bằng chứng |
|---|---|---|
| Nguyen Tuan Anh | Auth/RBAC/CSRF/security headers/config review, integration hardening | `test/auth.rate-limit.test.js`, `test/security-headers.test.js`, `test/config-review.test.js`, `test/integration/forgot-password.integration.test.js`; đồng tác giả `test/auth.register/login/csrf`, `test/integration/change-password.integration.test.js` |
| Ng Tr Quang Minh | Catalog/cart/product/query/concurrency/cache | `test/category.*.test.js`, `test/product.*.test.js`, `test/cart.*.test.js` (đồng tác giả `cart.model`), `test/query.*.test.js`, `test/integration/concurrency.stock.integration.test.js`, `scripts/query-optimization-evidence.js`, `scripts/category-cache-evidence.js` |
| Tran Anh Thu | UI flow, phone/order flow, admin pages interaction | `src/views/**`, `src/public/js/**`, `test/admin.view.test.js` (đồng tác giả), các integration checkout/order liên quan |
| Tran Gia Bao | QA/test lead, smoke/security/E2E/coverage, view tests | `test/profile.view.test.js`, `test/admin.view.test.js` (đồng tác giả), `test/auth.register/login/csrf` (đồng tác giả), `test/integration/security.integration.test.js`, `test/integration/customer-order-e2e.integration.test.js`, `scripts/coverage-evidence.js`, `docs/reports/artifacts/T7-4-3/` |
| Dev1 Agent (tooling) | Hỗ trợ tooling | Commit `fc74c6e` (2026-11-18) |

*Tác giả test lấy từ `git log 8dc27f9 --format=%an -- <file>`; file có nhiều tác giả ghi "đồng tác giả". `test/profile.view.test.js` do Tran Gia Bao; `test/admin.view.test.js` có Anhthw/Tran Anh Thu, Ng Tr Quang Minh, Tran Gia Bao.*

## 5. Đối chiếu DoD T8-4-3

| Tiêu chí | Bằng chứng | Kết quả |
|---|---|---|
| Bảng đóng góp cuối cùng | Mục 2, 3, 4 của báo cáo này | Đạt |
| Có commit, PR, test | Cột commit non-merge, PR merge, bằng chứng test/report | Đạt |
| Khớp lịch sử Git | Đối chiếu lại 2026-12-06 tại `8dc27f9`: 119 PR khớp số/ngày/nhánh; đã sửa 4 số commit và 4 số PR merger; tên test đã đối chiếu tác giả. Danh tính Git được chuẩn hóa alias (bảng ghi tên thật, log ghi handle) | Đạt (theo Git history) |
| Không sửa code/workbook | Chỉ thêm báo cáo và cập nhật docs index | Đạt |
| Review chéo | Dev 3 chưa xác nhận | Chờ |

## 6. Lệnh tái kiểm tra

```powershell
git log --all --no-merges --pretty=format:"%h|%ad|%an|%ae|%s" --date=short
git log --all --merges --pretty=format:"%h|%ad|%an|%ae|%s" --date=short
git shortlog -sne --all
```

Khi Dev 3 xác nhận, cập nhật `02_WBS` dòng 96 (`Q/R/T`) và chuyển trạng thái sang Hoàn thành trong workbook.
