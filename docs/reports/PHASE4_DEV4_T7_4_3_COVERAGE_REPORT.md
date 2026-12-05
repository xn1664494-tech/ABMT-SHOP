# T7-4-3 — Độ phủ test — Báo cáo (Dev 4, Phase 4)

| Mục | Giá trị |
|---|---|
| Mã công việc | `T7-4-3` / `4.7.12` |
| WBS | `02_WBS!A85:T85` — `docs/ABMT_Phan_chia_cong_viec.xlsx` |
| Mô tả | Báo cáo coverage; ghi kết quả test có ảnh chụp vào tài liệu |
| Nghiệm thu | `Có báo cáo coverage` |
| Deliverable | Độ phủ test (mã nguồn + minh chứng) |
| Phụ thuộc | `T6-4-3` |
| Độ ưu tiên / thời gian | `TB` / `4h` |
| Branch | `test/T7-4-3-coverage` |
| Base | `main` @ `e24bab7` sau `git pull origin main` |
| Commit xác minh lại | `a80db59` (tái tạo artifact ngày 2026-12-06) |

---

## 1. Công cụ và phạm vi

| Hạng mục | Lựa chọn |
|---|---|
| Coverage engine | Node built-in V8 coverage (`--experimental-test-coverage`) |
| Runner | `node --test`; giữ nguyên danh sách file của `test` và `test:integration` trong `package.json` |
| Output | LCOV cho từng suite, JSON/HTML tổng hợp, log terminal |
| Ảnh chụp | Puppeteer chụp HTML thành PNG; dùng browser có sẵn trong cache, không thêm dependency |
| Phạm vi | Các file `src` được nạp khi chạy unit + integration; Node liệt kê toàn bộ file `src` vì `src/app.js` khởi tạo routes/services |
| Tái tạo | `npm run test:coverage` |

Lựa chọn này bổ sung phần tooling gap đã ghi nhận tại `docs/reports/T1-4-2_NFR_TEST_PLAN.md`. Không cài `c8`/`nyc`, không đổi logic ứng dụng.

---

## 2. Thay đổi mã nguồn

| File | Thay đổi |
|---|---|
| `scripts/coverage-evidence.js` **(mới)** | Chạy unit + integration có coverage, gộp LCOV, sinh `coverage.json`, `coverage.html`, `terminal.log` và 3 ảnh PNG. Sanitize URI/email/secret trong log. |
| `package.json` | Thêm script `test:coverage`. |
| `.gitignore` | Thêm exception `!docs/reports/artifacts/T7-4-3/terminal.log` vì repo ignore `*.log`. |
| `docs/reports/PHASE4_DEV4_T7_4_3_COVERAGE_REPORT.md` **(mới)** | Báo cáo này. |

---

## 3. Kết quả đo độ phủ

Số liệu dưới đây lấy từ lần chạy tái tạo trên HEAD `a80db59` (artifact `artifacts/T7-4-3/2026-12-06/coverage.json`):

| Suite | Tests | Pass | Fail | Skip | Exit | Lines | Branches | Functions |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Unit (`npm test`) | 501 | 495 | 0 | 6 | 0 | 72.49% | 70.20% | 62.41% |
| Integration | 69 | 69 | 0 | 0 | 0 | 58.96% | 57.69% | 45.44% |
| **Combined** | — | — | — | — | — | **76.23%** | **64.77%** | **66.47%** |

Combined: `13.415/17.598` dòng, `2.173/3.355` nhánh, `575/865` hàm.

Trên HEAD này **integration 0 fail** (trước đây 2 test admin-cancel đỏ nay XANH: "T6-4-3: hủy đơn hoàn kho đúng 1 lần..." và "IT-T6-2-1: owner huy pending..."). 6 skip của unit là `test.skip` CSRF cố ý (5 ở `test/category.api.test.js`, 1 ở `test/product.api.test.js`), đã được phủ thay thế bởi `test/auth.csrf.test.js` và `test/integration/security.integration.test.js`. Ghi nhận thêm: unit suite có 45 dòng `buffering timed out` và 5 dòng `low stock hook failed`. Số dòng này **không phụ thuộc chế độ chạy song song**: chạy `--test-concurrency=1` vẫn đúng 45 + 5 (xem mục 6), nên nguyên nhân là test-design (unit test không kết nối Mongo và không stub hết hook DB), không phải do các file tranh nhau kết nối mongoose. Service bắt lỗi nên test vẫn xanh (giới hạn hạ tầng test, không phải lỗi nghiệp vụ).

---

## 4. Minh chứng

> Phiên bản tái tạo trên HEAD `a80db59` nằm trong thư mục con ngày **`artifacts/T7-4-3/2026-12-06/`**. Các artifact cũ ngày 2026-11-29 trong `artifacts/T7-4-3/` được **giữ nguyên, không ghi đè**. Phần số liệu dưới đây thay thế cho bảng cũ (đã lỗi thời).

### Ảnh chụp tổng hợp

![Tổng hợp độ phủ test T7-4-3](artifacts/T7-4-3/2026-12-06/coverage-summary.png)

### Ảnh chụp bảng độ phủ theo file

![Độ phủ theo file](artifacts/T7-4-3/2026-12-06/coverage-files.png)

### Artifacts (bản 2026-12-06)

- [`coverage.html`](artifacts/T7-4-3/2026-12-06/coverage.html) — báo cáo HTML đầy đủ (tổng hợp + toàn bộ file).
- [`coverage-report.png`](artifacts/T7-4-3/2026-12-06/coverage-report.png) — ảnh chụp toàn bộ báo cáo HTML.
- [`coverage-summary.png`](artifacts/T7-4-3/2026-12-06/coverage-summary.png) — ảnh chụp vùng tổng hợp.
- [`coverage-files.png`](artifacts/T7-4-3/2026-12-06/coverage-files.png) — ảnh chụp bảng độ phủ theo file.
- [`coverage.json`](artifacts/T7-4-3/2026-12-06/coverage.json) — số liệu tổng hợp và theo file dạng JSON.
- [`unit.lcov`](artifacts/T7-4-3/2026-12-06/unit.lcov) / [`integration.lcov`](artifacts/T7-4-3/2026-12-06/integration.lcov) — dữ liệu LCOV thô.
- [`terminal.txt`](artifacts/T7-4-3/2026-12-06/terminal.txt) — log lần chạy, đã sanitize chuỗi nhạy cảm (đặt `.txt` vì `*.log` bị `.gitignore`).

Ghi chú kỹ thuật: để không đè artifact cũ, lần tái tạo dùng bản sao script tạm trỏ đầu ra vào thư mục con ngày; `scripts/coverage-evidence.js` trong repo không bị sửa. Script gốc vẫn tái tạo được toàn bộ qua `npm run test:coverage` (xuất vào `artifacts/T7-4-3/`).

---

## 5. Kết luận

Đã có báo cáo coverage kèm ảnh chụp theo yêu cầu `T7-4-3`. Deliverable gồm script tạo minh chứng, artifacts và báo cáo này. Trên HEAD `a80db59`, độ phủ combined đạt **76.23% lines** (`13.415/17.598`), **64.77% branches** (`2.173/3.355`), **66.47% functions** (`575/865`); cả unit lẫn integration **0 fail**.

---

## 6. Giới hạn đã quan sát (hạ tầng test, không sửa src)

Hiện tượng `buffering timed out` / `low stock hook failed` **không chỉ do chạy song song**. Khi chạy riêng với `--test-concurrency=1` (cùng DB test) vẫn tái hiện:

| Nhóm chạy riêng (concurrency=1) | Kết quả | buffering | Ghi chú |
|---|---|---|---:|---|
| `test/checkout.stock.test.js` | 11 tests, 11 pass, exit 0, 61900.017 ms | 1 dòng + 5 `low stock hook failed` | Test chạm hook low-stock chậm ~10s/test |
| `test/auth.login.test.js` + `auth.cart-merge-on-login` + `cart.merge` | 29 tests, 29 pass, exit 0, 79522.5501 ms | 3 dòng (`cart merge skipped`) | T3-1-2 login chậm ~10.5s/test |

Nguyên nhân gốc là **test-design**: các unit test này không kết nối Mongo và không stub hết đường chạm DB — login gọi cart-merge (`carts.findOne()`), checkout chạm `notifyStaff` → `users.find()`. Lỗi bị catch/nuốt tại `src/controllers/authController.js:63`, `src/services/ProductsServices.js:123`, `src/services/notificationService.js:94`, nên test vẫn xanh, chỉ tốn ~10s/lần. Không phải lỗi nghiệp vụ; không sửa `src/`. Log chạy lại ngày 2026-12-06: `artifacts/WS0-2026-12-06/concurrency1-checkout-stock-rerun.txt` và `concurrency1-login-cartmerge-rerun.txt` (bản gốc cùng thư mục, không có hậu tố `-rerun`).

---

## 7. Bảng lệnh và số liệu coverage (unit + integration)

### 7.1 Lệnh tạo minh chứng

Chạy bằng script tạm ngoài repo (bản sao của `scripts/coverage-evidence.js`, trỏ output vào thư mục ngày):

```powershell
$env:MONGODB_URI_TEST='mongodb://127.0.0.1:27017/abmt_shop_test'
$env:TEST_MONGODB_URI='mongodb://127.0.0.1:27017/abmt_shop_test'
node "C:\Users\PC\AppData\Local\Temp\opencode\coverage-evidence-dated.js"
```

Script và cả hai lệnh test bên dưới đều kết thúc với **exit code 0** (xem cột `Exit` ở mục 7.2 và log `terminal.txt`).

Hai lệnh test thực tế mà script gọi (nguyên văn trong `terminal.txt`):

```text
# Unit
node --require ./scripts/dns-fix.js --test --experimental-test-coverage --test-reporter=spec --test-reporter-destination=stdout --test-reporter=lcov --test-reporter-destination=unit.lcov test/auth.register.test.js test/auth.login.test.js test/auth.refresh-logout.test.js test/auth.rbac.test.js test/auth.csrf.test.js test/auth.profile.test.js test/auth.rate-limit.test.js test/auth.admin-route.test.js test/auth.change-password.test.js test/profile.view.test.js test/admin.users.test.js test/admin.audit-event.test.js test/error-handler.test.js test/trust-proxy.test.js test/security-headers.test.js test/user.model.test.js test/category.model.test.js test/product.model.test.js test/order.model.test.js test/cart.model.test.js test/review.model.test.js test/product.validator.test.js test/size-guide.test.js test/product.filter.test.js test/product-detail.view.test.js test/product.pagination.test.js test/product.query-optimization.test.js test/category.cache.test.js test/query.n-plus-one.test.js test/query.explain.test.js test/soft-delete.plugin.test.js test/category.api.test.js test/product.api.test.js test/cart.api.test.js test/cart.merge.test.js test/cart.view.test.js test/checkout.stock.test.js test/checkout.view.test.js test/order.cancel.test.js test/order.return.test.js test/order.state-machine.test.js test/return-service.test.js test/order.view.test.js test/admin.view.test.js test/dashboard.service.test.js test/nav-sanitize.test.js test/nosql-sanitize.test.js test/config-review.test.js

# Integration
node --require ./scripts/dns-fix.js --test --test-concurrency=1 --experimental-test-coverage --test-reporter=spec --test-reporter-destination=stdout --test-reporter=lcov --test-reporter-destination=integration.lcov test/integration/mongodb.integration.test.js test/integration/rate-limit.integration.test.js test/integration/catalog.integration.test.js test/integration/checkout.integration.test.js test/integration/checkout.stock.integration.test.js test/integration/concurrency.stock.integration.test.js test/integration/create-order.integration.test.js test/integration/checkout.order.integration.test.js test/integration/dashboard.integration.test.js test/integration/change-password.integration.test.js test/integration/forgot-password.integration.test.js test/integration/customer-order-e2e.integration.test.js test/integration/security.integration.test.js
```

### 7.2 Bảng số liệu

| Suite | Exit | Tests | Pass | Fail | Skip | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Unit | 0 | 501 | 495 | 0 | 6 | N/A* | 70.20% (1762/2510) | 62.41% (518/830) | 72.49% (12757/17598) |
| Integration | 0 | 69 | 69 | 0 | 0 | N/A* | 57.69% (724/1255) | 45.44% (334/735) | 58.96% (9794/16612) |
| **Combined** | — | 570 | 564 | 0 | 6 | N/A* | **64.77%** (2173/3355) | **66.47%** (575/865) | **76.23%** (13415/17598) |

\* Node built-in V8 test coverage (`--experimental-test-coverage`) chỉ xuất **line % / branch % / funcs %**, không xuất riêng **statements %**. Vì vậy cột Statements ghi `N/A`; cột **Lines là số liệu thật** của V8 (không phải đại diện cho statements). Số liệu lấy từ `coverage.json` (`suites.unit.totals`, `suites.integration.totals`, `combined.totals`).

**Mốc số test:** coverage được đo trên **501 test** (HEAD `a80db59`, 495 pass, 6 skip). Sau WS3, `npm test` hiện chạy **508 test / 502 pass / 0 fail / 6 skip**; bảng coverage này chưa được tái tạo sau WS3 nên vẫn giữ số liệu tại 501 test.

**Đối chiếu trực tiếp `coverage.json`:** `unit.totals.lines` = 12757/17598 (72.49%); `integration.totals.lines` = 9794/16612 (58.96%); `combined.totals.lines` = 13415/17598 (76.23%).

### 7.3 Cách tạo các file PNG

Dùng Puppeteer (đã có trong cache/`node_modules`, **không cài thêm**, không đổi `package.json`/`package-lock.json`):

| File PNG | Cách tạo |
|---|---|
| `coverage-report.png` | Mở `file:///<artifact>/coverage.html`, viewport 1440×1000, chụp `page.screenshot({ fullPage: true })`. |
| `coverage-summary.png` | Chụp riêng phần tử `#summary` trong `coverage.html`. |
| `coverage-files.png` | Chụp riêng phần tử `#files` trong `coverage.html`. |

Mã tương ứng (trích `coverage-evidence-dated.js`, không nằm trong repo):

```js
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 1 });
await page.goto(`file:///${htmlPath.replace(/\\/g, '/')}`, { waitUntil: 'networkidle0' });
await page.screenshot({ path: '<artifact>/coverage-report.png', fullPage: true });
await (await page.$('#summary')).screenshot({ path: '<artifact>/coverage-summary.png' });
await (await page.$('#files')).screenshot({ path: '<artifact>/coverage-files.png' });
await browser.close();
```
