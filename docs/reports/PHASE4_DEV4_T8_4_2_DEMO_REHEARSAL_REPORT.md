# T8-4-2 — Báo cáo slide, kịch bản demo & tập dượt toàn nhóm

**Đề tài:** Xây dựng hệ thống website thương mại điện tử thời trang ABMT Shop  
**Mã / WBS:** `T8-4-2` / `4.8.11` — `docs/ABMT_Phan_chia_cong_viec.xlsx`, `02_WBS!A96:T96`  
**Công việc:** Làm slide & kịch bản demo; tập dượt toàn nhóm  
**Sản phẩm:** Slide & demo (tài liệu)  
**Tiêu chí hoàn thành:** Demo chạy trơn tru  
**Phụ thuộc:** `T8-4-1` — [`Báo cáo tổng A–Z`](PHASE4_DEV4_T8_4_1_FINAL_REPORT.md) đã có trên `main`  
**Ưu tiên / thời gian:** Cao / 6h · Kế hoạch workbook: 2026-12-28 → 2027-01-03  
**Base / nhánh:** `main @ a80db59` / `main` (docs-only)  
**Người thực hiện / reviewer:** Dev 4 — Frontend Views & QA / Dev 3  
**Trạng thái:** Đã bàn giao tài liệu slide + kịch bản + checklist; **chưa có biên bản tập dượt được xác nhận**

---

## 1. Phạm vi và nguyên tắc

- Phạm vi: tạo bộ tài liệu demo trong `docs/demo/` và báo cáo này trong `docs/reports/`; cập nhật 1 dòng index trong [`T1-4-3_DOCS_INDEX.md`](T1-4-3_DOCS_INDEX.md).
- Không phạm vi: không sửa `src/`, `test/`, `package.json`, workbook, không tự đánh dấu task hoàn thành, không chiếu secret hay dùng DB production.
- Nguyên tắc số liệu: mọi con số trong slide đều dẫn tới báo cáo/artifact gốc; phần chưa có minh chứng được ghi rõ là chưa có (không tuyên bố quá mức).
- Đối chiếu phụ thuộc: sheet `06_Phụ thuộc` ghi `T8-4-1 → T8-4-2 → T8-4-3` (Finish-to-Start); báo cáo tổng của `T8-4-1` đã nêu rõ slide/demo thuộc phạm vi `T8-4-2`, không nằm trong `T8-4-1`.

---

## 2. Sản phẩm bàn giao

| # | Artifact | Đường dẫn | Nội dung chính |
|---:|---|---|---|
| 1 | Slide thuyết trình (Marp) | [`T8-4-2_SLIDES.md`](../demo/T8-4-2_SLIDES.md) | 15 slide, 16:9, có ghi chú cho người nói; lộ trình 15 phút, 6 scene, minh chứng & hạn chế |
| 2 | Kịch bản demo | [`T8-4-2_DEMO_SCRIPT.md`](../demo/T8-4-2_DEMO_SCRIPT.md) | Vai trò, preflight 11 bước, run-of-show theo phút với kỳ vọng/câu nói/fallback, kill-switch, cách chấm “Demo trơn tru” |
| 3 | Checklist tập dượt | [`T8-4-2_REHEARSAL_CHECKLIST.md`](../demo/T8-4-2_REHEARSAL_CHECKLIST.md) | 4 vòng R0–R3 (5h30 + 30' đệm), checklist chung/theo vai trò, Go/No-Go, issue log, biểu mẫu xác nhận |
| 4 | Báo cáo này | `docs/reports/PHASE4_DEV4_T8_4_2_DEMO_REHEARSAL_REPORT.md` | Đối chiếu WBS/DoD, trạng thái thật, công việc tiếp theo |
| 5 | Biên bản diễn tập (mẫu) | [`T8-4-2_REHEARSAL_MINUTES_TEMPLATE.md`](../demo/T8-4-2_REHEARSAL_MINUTES_TEMPLATE.md) | Trường ngày, người tham gia, lỗi, thời lượng để trống; chỉ điền sau buổi thật |

Các file Markdown dùng link tương đối nên mở trực tiếp được từ `docs/`; slide dùng cú pháp Marp (`marp: true`) nhưng vẫn đọc được như một tài liệu Markdown thường.

---

## 3. Cấu trúc demo

| Scene | Phút | Luồng | Điểm chạm chính | Bằng chứng/nguồn |
|---|---:|---|---|---|
| 0 | 0–2 | Tổng quan | Bản đồ 4 phân hệ + 7 điểm chạm | [`Kiến trúc tổng thể.png`](../thiet-ke-csdl/Kiến trúc tổng thể.png), [`README.md`](../../README.md) |
| A | 2–4 | Guest duyệt sản phẩm | `/catalog?category=nam&size=M&sort=price_asc`, `/products/:slug` | [`T4-2-1_PRODUCT_FILTER.md`](T4-2-1_PRODUCT_FILTER.md) |
| B | 4–6 | Giỏ guest → gộp giỏ | `/cart`, `/login`, `POST /api/cart/merge` | [`T5-2-3_TWO_CART_MODES.md`](T5-2-3_TWO_CART_MODES.md), [`PR6_T5-1-1_LOGIN_CART_MERGE.md`](PR6_T5-1-1_LOGIN_CART_MERGE.md) |
| C | 6–8 | Checkout → đơn `pending` | `/checkout`, `POST /api/orders`, `/account?tab=orders` | [`T6-4-3_CHECKOUT_ORDER_TESTS.md`](T6-4-3_CHECKOUT_ORDER_TESTS.md) |
| D | 8–12 | Admin + RBAC + audit | `/admin/orders`, `/admin/accounts`, `/api/admin/audit-logs` | [`permissions.js`](../../src/config/permissions.js), [`PR3_T6-1-2_Audit_LOG.md`](PR3_T6-1-2_Audit_LOG.md) |
| E | 12–15 | Bảo mật, hiệu năng, hạn chế | CSRF/IDOR, concurrency, cache, coverage | [`T7-4-2`](PHASE4_DEV4_T7_4_2_SECURITY_TEST_REPORT.md), [`T7-2-1`](T7-2-1_CONCURRENCY_STOCK.md), [`T7-2-3`](T7-2-3_CATEGORY_CACHE.md) |

Kịch bản được viết để chạy trong môi trường dev với dữ liệu seed; bước xác minh SĐT dùng `devOtp` trả về khi `NODE_ENV != production` và `SMS_PROVIDER=console`, không gửi SMS thật, không chiếu OTP.

---

## 4. Đối chiếu với code hiện tại

| Nội dung demo | Đối chiếu nguồn | Ghi chú |
|---|---|---|
| 8 trạng thái đơn (`pending`, `confirmed`, `shipping`, `delivered`, `completed`, `return_requested`, `returned`, `cancelled`) | [`Order.js`](../../src/model/Order.js):4–13,15–26, [`orderStatusService.js`](../../src/services/orderStatusService.js):15–33 | Slide dùng 8 trạng thái; [`Bảng 6`](PHASE4_DEV4_T8_4_1_FINAL_REPORT.md) của T8-4-1 đã cập nhật khớp |
| Admin/HR/PR theo section | [`permissions.js`](../../src/config/permissions.js):25–37 | HR: dashboard + accounts; PR: dashboard + products/categories; admin: toàn quyền |
| Chặn trang HTML lẫn API | [`pages/admin.js`](../../src/routes/pages/admin.js):10–23, [`admin.route.js`](../../src/routes/admin.route.js):39–189 | Kịch bản demo cả 2 lớp (ví dụ HR vào `/admin/orders` → 403) |
| Yêu cầu xác minh SĐT khi đặt hàng | [`order.route.js`](../../src/routes/order.route.js):40–45 | Mặc định `REQUIRE_PHONE_VERIFIED=true`; lỗi `403 PHONE_NOT_VERIFIED` |
| CSRF cho mọi request đổi trạng thái | [`auth.route.js`](../../src/routes/auth.route.js):29–42, [`cart.route.js`](../../src/routes/cart.route.js):62–65 | Collection Postman dùng làm bằng chứng thay vì chiếu secret |
| Giả lập giao hàng chỉ ở dev hoặc có flag | [`admin.route.js`](../../src/routes/admin.route.js):263–281 | Production chặn trừ khi `ALLOW_CARRIER_SIMULATION=true` |

---

## 5. Đối chiếu DoD `T8-4-2`

| Tiêu chí | Bằng chứng | Kết quả |
|---|---|---|
| Slide demo | 15 slide trong [`T8-4-2_SLIDES.md`](../demo/T8-4-2_SLIDES.md), có ghi chú người nói | Đạt |
| Kịch bản demo | [`T8-4-2_DEMO_SCRIPT.md`](../demo/T8-4-2_DEMO_SCRIPT.md): preflight + 6 scene + fallback + cách chấm | Đạt |
| Tập dượt toàn nhóm | [`T8-4-2_REHEARSAL_CHECKLIST.md`](../demo/T8-4-2_REHEARSAL_CHECKLIST.md): R0–R3, vai trò, Go/No-Go, issue log | Đã chuẩn bị kế hoạch; **chưa có xác nhận đã diễn ra** |
| Demo chạy trơn tru | Tiêu chí đo trong kịch bản mục 4; cần Observer chấm trong R2/R3 | Chờ chấm điểm thật |
| Số liệu có nguồn | Mỗi slide số liệu kèm link tới `docs/reports/` | Đạt |
| Không tuyên bố quá mức | Slide 14 nêu 5 hạn chế; mục 4 báo cáo này đối chiếu 8 trạng thái khớp code (cập nhật tài liệu sau khi sửa slide, **chưa diễn tập lại**) | Đạt |
| Không đụng code/workbook | Chỉ thêm 5 file trong `docs/` + 1 dòng index | Đạt |
| Review chéo | Dev 3 chưa xác nhận tại thời điểm tạo tài liệu | Chờ |

---

## 6. Trạng thái tập dượt & rủi ro

| Hạng mục | Trạng thái hiện tại | Hướng xử lý |
|---|---|---|
| R0 Tech check | Chưa chạy | Driver làm theo mục 1 của kịch bản, điền biên bản R0 |
| R1 Dry-run | Chưa chạy | MC + Driver + Observer đo nhịp từng scene |
| R2 Full cast | Chưa chạy | Toàn nhóm; dừng ngay nếu RBAC/CSRF/IDOR sai kỳ vọng |
| R3 Dress rehearsal | Chưa chạy | Ghi hình, chấm 6/6 tiêu chí, mới cho phép demo chính thức |
| Lệch số trạng thái đơn | Đã sửa slide sang 8 trạng thái, khớp `Bảng 6` của T8-4-1 | Không còn lệch tài liệu; **chưa diễn tập lại** để xác nhận trên buổi thật |
| Dữ liệu demo | Seed dev, không có production | Không seed/xoá DB thật; không commit ảnh chụp chưa kiểm duyệt |

---

## 7. Công việc tiếp theo

1. Chạy R0–R3 theo [`checklist`](../demo/T8-4-2_REHEARSAL_CHECKLIST.md), điền issue log và [`biên bản xác nhận`](../demo/T8-4-2_REHEARSAL_MINUTES_TEMPLATE.md).
2. Đối chiếu lại số trạng thái đơn giữa slide và `Bảng 6` của T8-4-1 với Dev 3 trước khi trình chiếu.
3. Sau khi reviewer xác nhận: cập nhật `Q/R/T` dòng 96 (`02_WBS`) — mô tả, 100%, link tới báo cáo này — rồi mới chuyển `T8-4-2` sang Hoàn thành.
4. Bàn giao cho `T8-4-3` (bảng đóng góp) theo đúng chuỗi phụ thuộc `T8-4-1 → T8-4-2 → T8-4-3`.

---

## Phụ lục — Kiểm tra trước khi nộp

1. Mở 3 file trong `docs/demo/` bằng trình xem Markdown/Marp; mọi link tương đối phải resolve tới file có thật.
2. Chạy `npm run check:env` để chắc kịch bản preflight còn khớp env hiện tại.
3. Xác nhận slide 8 khớp `Order.js` trước khi chiếu.
4. Không commit `.env`, `.env.test`, token, OTP hay ảnh chụp chưa kiểm duyệt.
