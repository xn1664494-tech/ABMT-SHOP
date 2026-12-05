# T8-4-2 — Lịch & checklist tập dượt toàn nhóm

| Trường | Giá trị |
|---|---|
| Task | `T8-4-2` / WBS `4.8.11` — Slide & demo |
| Người tham gia | Dev 1 (nhóm trưởng) · Dev 3 (reviewer) · Dev 4 (chủ trì) + MC/Driver/Customer/Admin/Observer |
| Tổng thời gian dự kiến | 5h30 tập dượt + 30 phút đệm sửa lỗi (đúng ngân sách 6h) |
| Đối chiếu | [`Kịch bản demo`](T8-4-2_DEMO_SCRIPT.md) · [`Slide`](T8-4-2_SLIDES.md) · [`Báo cáo`](../reports/PHASE4_DEV4_T8_4_2_DEMO_REHEARSAL_REPORT.md) |

> File này là **kế hoạch + biểu mẫu**. Cột xác nhận để trống cho tới khi có chữ ký/xác nhận thật; không tự động đánh dấu “đã tập dượt”.

---

## 1. Bốn vòng tập dượt

| Vòng | Thời lượng | Thành phần | Mục tiêu | Điều kiện để sang vòng sau |
|---|---:|---|---|---|
| R0 — Tech check | 45' | Driver + Observer | Chạy preflight mục 1 của kịch bản: env, seed, 4 profile, Postman | `/health` OK, seed đủ, không lộ secret |
| R1 — Dry-run | 60' | MC + Driver + Observer | Đi từng dòng run-of-show, bấm nhịp, đo thời gian | 6/6 scene chạy đúng thứ tự, lỗi được ghi log |
| R2 — Full cast | 90' | Toàn nhóm (MC, Driver, Customer, Admin, HR, PR, Observer) | Diễn thật cả luồng customer → admin → RBAC → security | Không đoạn im lặng > 10 s; fallback ≤ 30 s |
| R3 — Dress rehearsal | 90' | Toàn nhóm + Dev 1/GVHD nếu có | Chiếu như thật, có Q&A, ghi hình, chấm theo mục 4 của kịch bản | Đạt ≥ 5/6 tiêu chí “Demo trơn tru”, không fail ở Scene C/D |
| Đệm sửa lỗi | 30' | Dev 4 | Cập nhật slide/kịch bản theo issue log | Mọi issue P0/P1 có người xử lý hoặc được ghi là chấp nhận |

**Nguyên tắc dừng:** nếu phát hiện quyền không chặn đúng (RBAC/IDOR/CSRF), dừng vòng đó, ghi issue P0, không tiếp tục diễn cho tới khi làm rõ — tránh demo thông tin sai.

---

## 2. Checklist trước mỗi vòng

### 2.1. Chung

| # | Kiểm tra | Đạt |
|---:|---|:---:|
| 1 | `main` đã `git pull` mới nhất, working tree sạch | ☐ |
| 2 | `npm run check:env` thành công; `.env` là env demo | ☐ |
| 3 | `NODE_ENV=development`; `APP_ORIGIN=http://localhost:3000` | ☐ |
| 4 | Seed admin + staff đã chạy với `SEED_CONFIRM=1` | ☐ |
| 5 | Customer demo có `phoneVerified=true` và 1 địa chỉ mặc định | ☐ |
| 6 | Mỗi vai trò dùng một profile trình duyệt riêng | ☐ |
| 7 | Postman collections mở sẵn, token/CSRF hợp lệ | ☐ |
| 8 | Slide đối chiếu `Order.js`: 8 trạng thái (gồm `return_requested`, `returned`) | ☐ |
| 9 | Không có secret/OTP thật trên màn hình | ☐ |

### 2.2. Theo vai trò

| Vai trò | Checklist riêng | Đạt |
|---|---|:---:|
| MC | Thuộc Slide 1–4, 11–15; biết 4 câu chốt và kill-switch | ☐ |
| Driver | Biết 7 URL trong Slide 4; thao tác không dùng chuột ảo ngoài kịch bản | ☐ |
| Customer | Đăng nhập đúng tài khoản demo; có mặt tại `/cart`, `/checkout`, `/account?tab=orders` | ☐ |
| Admin | Có quyền `orders`; biết đường dẫn `/admin/orders/:code` và `/admin/accounts` | ☐ |
| HR / PR | Biết kỳ vọng 403 của mình (HR → `/admin/orders`, PR → `/admin/accounts`) | ☐ |
| Observer | Đồng hồ, chỗ lưu ảnh, file issue log mở sẵn | ☐ |

---

## 3. Tiêu chí Go / No-Go cho ngày demo

| Hạng mục | Go | No-Go |
|---|---|---|
| Ứng dụng | `/health` OK, seed đủ trong 10 phút | DB không kết nối sau 2 lần retry |
| Luồng chính | Scene A–D chạy được từ đầu tới mã đơn `pending` | Không tạo được đơn dù đã đổi SKU |
| Phân quyền | HR/PR bị 403 đúng kỳ vọng | Phân quyền cho phép truy cập trái phép |
| Bảo mật | CSRF 403 + IDOR 404 có bằng chứng | Response không khớp kỳ vọng và không có báo cáo thay thế |
| Thời lượng | Kết thúc trong 15 phút ± 1 | Vượt 17 phút trong 2 vòng liên tiếp |
| Tài liệu | Slide + script + checklist đều mở được link | Link gãy hoặc chiếu nhầm số liệu cũ |

---

## 4. Issue log (điền trong lúc tập)

| # | Vòng | Scene | Vai trò | Triệu chứng | Mức (P0/P1/P2) | Người xử lý | Trạng thái | Ghi chú |
|---:|---|---|---|---|---|---|---|---|
| 1 |  |  |  |  |  |  |  |  |
| 2 |  |  |  |  |  |  |  |  |
| 3 |  |  |  |  |  |  |  |  |

> P0 = sai hành vi bảo mật/thanh toán hoặc không demo được · P1 = mất > 30 s · P2 = lỗi trình bày/link.

---

## 5. Biên bản xác nhận tập dượt

| Vòng | Ngày/giờ | Người xác nhận | Kết quả | Chữ ký / xác nhận |
|---|---|---|---|---|
| R0 |  |  | Chưa xác nhận | ☐ Chưa có |
| R1 |  |  | Chưa xác nhận | ☐ Chưa có |
| R2 |  |  | Chưa xác nhận | ☐ Chưa có |
| R3 |  |  | Chưa xác nhận | ☐ Chưa có |

Sau khi Dev 3 (reviewer) xác nhận: cập nhật `Q/R/T` của dòng 95 trong sheet `02_WBS` của [`workbook`](../ABMT_Phan_chia_cong_viec.xlsx) và cập nhật trạng thái trong [`báo cáo T8-4-2`](../reports/PHASE4_DEV4_T8_4_2_DEMO_REHEARSAL_REPORT.md). **Không** đánh dấu hoàn thành khi chưa có xác nhận thật.
