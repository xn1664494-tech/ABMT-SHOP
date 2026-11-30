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

| Suite | Tests | Pass | Fail | Skip | Exit | Lines | Branches | Functions |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Unit (`npm test`) | 378 | 372 | 0 | 6 | 0 | 73.47% | 73.48% | 70.26% |
| Integration | 69 | 57 | 2 | 10 | 1 | 65.04% | 56.55% | 54.41% |
| **Combined** | — | — | — | — | — | **81.43%** | **65.76%** | **77.12%** |

Combined: `8.225/10.101` dòng, `1.252/1.904` nhánh, `364/472` hàm.

Hai fail của integration suite là fail cũ có sẵn trên `main`, không nằm trong diff branch này:

- `test/integration/checkout.order.integration.test.js:284` — admin hủy đơn qua `POST /api/orders/:code/cancel` nhận `403` theo logic quyền mới.
- `test/integration/create-order.integration.test.js:289` — cùng kịch bản admin hủy confirmed qua route customer.

Script ghi nhận `exitCode: 1` nhưng vẫn xuất đủ LCOV/HTML/JSON/PNG; 6 test của `T7-4-2` trong integration suite đều pass.

---

## 4. Minh chứng

### Ảnh chụp tổng hợp

![Tổng hợp độ phủ test T7-4-3](artifacts/T7-4-3/coverage-summary.png)

### Ảnh chụp bảng độ phủ theo file

![Độ phủ theo file](artifacts/T7-4-3/coverage-files.png)

### Artifacts

- [`coverage.html`](artifacts/T7-4-3/coverage.html) — báo cáo HTML đầy đủ (tổng hợp + toàn bộ file).
- [`coverage-report.png`](artifacts/T7-4-3/coverage-report.png) — ảnh chụp toàn bộ báo cáo HTML.
- [`coverage-summary.png`](artifacts/T7-4-3/coverage-summary.png) — ảnh chụp vùng tổng hợp.
- [`coverage-files.png`](artifacts/T7-4-3/coverage-files.png) — ảnh chụp bảng độ phủ theo file.
- [`coverage.json`](artifacts/T7-4-3/coverage.json) — số liệu tổng hợp và theo file dạng JSON.
- [`unit.lcov`](artifacts/T7-4-3/unit.lcov) / [`integration.lcov`](artifacts/T7-4-3/integration.lcov) — dữ liệu LCOV thô.
- [`terminal.log`](artifacts/T7-4-3/terminal.log) — log lần chạy, đã sanitize chuỗi nhạy cảm.

---

## 5. Kết luận

Đã có báo cáo coverage kèm ảnh chụp theo yêu cầu `T7-4-3`. Deliverable gồm script tạo minh chứng, artifacts đã commit và báo cáo này. Độ phủ combined đạt **81.43% lines**, **65.76% branches**, **77.12% functions**.
