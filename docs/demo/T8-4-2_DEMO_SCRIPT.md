# T8-4-2 — Kịch bản demo (run-of-show)

| Trường | Giá trị |
|---|---|
| Mã / WBS | `T8-4-2` / `4.8.11` — `docs/ABMT_Phan_chia_cong_viec.xlsx`, `02_WBS!A96:T96` |
| Công việc | Làm slide & kịch bản demo; tập dượt toàn nhóm |
| Sản phẩm | Slide & demo (tài liệu) |
| Tiêu chí nghiệm thu | Demo chạy trơn tru |
| Phụ thuộc | `T8-4-1` — đã có [`báo cáo tổng`](../reports/PHASE4_DEV4_T8_4_1_FINAL_REPORT.md) |
| Ưu tiên / thời gian | Cao / 6h · Kế hoạch workbook: 2026-12-28 → 2027-01-03 |
| Base | `main @ 6b6410a` · Reviewer: Dev 3 · Người làm: Dev 4 |
| Slide đi kèm | [`T8-4-2_SLIDES.md`](T8-4-2_SLIDES.md) |

> Đây là tài liệu chạy demo, **không** phải biên bản tập dượt đã hoàn thành. Trạng thái thực tế ghi tại [`báo cáo T8-4-2`](../reports/PHASE4_DEV4_T8_4_2_DEMO_REHEARSAL_REPORT.md).

---

## 0. Vai trò và quy ước

| Vai trò | Trách nhiệm trong lúc demo |
|---|---|
| MC | Dẫn chuyển slide, đọc câu nói, giữ nhịp 15 phút, xử lý fallback |
| Driver | Thao tác trên máy chiếu, đúng URL/click trong kịch bản |
| Customer | Đóng vai khách: đăng ký/đăng nhập, thêm giỏ, checkout, xác nhận hàng |
| Admin | Đóng vai quản trị: duyệt đơn, xem tài khoản, giải thích RBAC |
| Observer | Ghi thời gian, ảnh chụp màn hình, log lỗi; không được sửa code trên sân khấu |

**Quy ước:** dùng DB dev/test (tên chứa `test` cho seed), tuyệt đối không dùng DB production; không chiếu `.env`, token, OTP thật; mọi số liệu phải có link tới `docs/reports/`.

---

## 1. Chuẩn bị trước demo (T-30 phút)

| # | Người | Việc | Tiêu chí pass |
|---:|---|---|---|
| 1 | Driver | `npm ci` (hoặc `npm install`) từ `main` mới pull | Không lỗi dependency |
| 2 | Driver | `npm run check:env` | `check:env` trả thành công |
| 3 | Driver | `.env` dev: `NODE_ENV=development`, `APP_ORIGIN=http://localhost:3000`, `MONGODB_URI` trỏ DB demo, `SMS_PROVIDER=console` | Không có secret thật trong file được chiếu |
| 4 | Driver | `SEED_CONFIRM=1 npm run seed` | Có admin, 6 danh mục, 12 SKU; log seed in ra `admin@gmail.com` |
| 5 | Driver | `SEED_CONFIRM=1 npm run seed:staff` | Có tài khoản `hr` và `pr` (chỉ chạy khi `NODE_ENV != production`) |
| 6 | Customer | Tạo tài khoản demo tại `/register` (vai trò `customer`), thêm SĐT tại `/profile` → `POST /api/profile/phone` lấy `devOtp` (dev + console) → `POST /api/profile/phone/verify` | `phoneVerified = true`, nếu không checkout trả `403 PHONE_NOT_VERIFIED` |
| 7 | Driver | Thêm 1 địa chỉ mặc định cho customer (`/address/new`) | `/checkout` hiển thị địa chỉ đã lưu |
| 8 | Driver | Mở 4 profile trình duyệt: Guest, Customer, Admin, HR (thêm PR nếu đủ máy) | Không dính cookie giữa các profile |
| 9 | MC | Mở sẵn tab `postman/Cart`, `AdminOrders`, `AdminAuditLogs`, `ProductFilter` | Request đã có token/CSRF sẵn trong environment |
| 10 | Observer | Bật ghi hình + đặt thư mục ảnh `docs/reports/artifacts/T8-4-2/` (local, không commit ảnh chụp màn hình chưa kiểm duyệt) | Có chỗ lưu bằng chứng |
| 11 | MC | Dò lại Slide 8 với `Order.js`: 8 trạng thái (gồm `return_requested`, `returned`) | Không chiếu nhầm sơ đồ cũ thiếu nhánh hoàn trả |

**Lệnh chạy app:** `npm run dev` → `http://localhost:3000/health` phải trả ok.

---

## 2. Run-of-show

Ký hiệu: **A** = MC, **B** = Driver, **C** = Customer, **D** = Admin, **E** = Observer.

### Scene 0 — Mở đầu (00:00–02:00 · Slide 1–4)

| Thời điểm | Người | Hành động | Kỳ vọng | Câu nói của MC | Fallback |
|---|---|---|---|---|---|
| 00:00 | A | Slide 1, tự giới thiệu | Nền nâng đúng trong 10 s | “Demo hôm nay gồm luồng mua, quản trị và các lớp bảo vệ; số liệu đều có link minh chứng.” | Nếu máy chiếu lỗi: B đổi cổng HDMI, A tiếp tục bằng slide trên laptop |
| 00:45 | A | Slide 2 đọc lộ trình | Khách hiểu 3 phần | “Chúng tôi đi theo đúng thứ tự: khách → admin → bảo mật.” | Cắt Scene 6 nếu còn < 10 phút |
| 01:20 | A | Slide 3–4, chỉ vào sơ đồ | Thấy 4 phân hệ và bản đồ URL | “Bốn phân hệ, một luồng request thống nhất.” | Dùng link_text thay ảnh nếu ảnh không tải |

### Scene A — Khách duyệt sản phẩm (02:00–04:00 · Slide 5)

| Thời điểm | Người | Hành động | Kỳ vọng | Câu nói của MC | Fallback |
|---|---|---|---|---|---|
| 02:05 | B | Mở `/` trong profile Guest | Trang chủ render, không lỗi console | “Bắt đầu từ góc nhìn khách vắng lai.” | Reload; nếu DB lỗi, chuyển sang ảnh catalog đã lưu |
| 02:35 | B | `/catalog?category=nam&size=M&sort=price_asc` | Danh sách lọc đúng, URL hiện query | “Lọc size và màu nằm trên cùng một biến thể, không ghép chéo.” | Bỏ filter `size`, chỉ giữ `category` |
| 03:10 | B | Mở `/products/ao-thun-co-tay` | Chi tiết hiện các biến thể M/Đen, L/Trắng | “Giá và tồn kho được lấy theo từng biến thể.” | Chọn SKU khác trong seed nếu SKU này hết hàng |
| 03:40 | A | Chỉ Slide 5 | Không đọc thêm số liệu chưa có nguồn | “Tiếp theo là giỏ hàng.” | — |

### Scene B — Giỏ & đăng nhập (04:00–06:00 · Slide 6)

| Thời điểm | Người | Hành động | Kỳ vọng | Câu nói của MC | Fallback |
|---|---|---|---|---|---|
| 04:05 | C | Chọn M/Đen, bấm “Thêm vào giỏ” | Badge giỏ tăng, có thông báo thành công | “Giỏ guest hoạt động ngay cả khi chưa đăng nhập.” | Nếu 409 hết hàng: đổi biến thể còn tồn |
| 04:30 | C | Vào `/cart` | 1 dòng hàng, đúng tạm tính + phí ship + tổng | “Tóm tắt giá được tính lại từ dữ liệu giỏ.” | Làm mới trang; nếu vẫn lỗi, dùng API `GET /api/cart` |
| 05:00 | C | `/register` → `/login` bằng customer demo | Đăng nhập thành công, giỏ guest được gộp | “Sau đăng nhập, giỏ guest được gộp vào giỏ user.” | Nếu thông báo điều chỉnh số lượng xuất hiện: giải thích đó là clamp theo tồn kho |
| 05:40 | A | Chỉ Slide 6 | Không tự thêm sản phẩm ngoài kịch bản | “Không mất hàng khi chuyển từ guest sang user.” | — |

### Scene C — Checkout & tạo đơn (06:00–08:00 · Slide 7)

| Thời điểm | Người | Hành động | Kỳ vọng | Câu nói của MC | Fallback |
|---|---|---|---|---|---|
| 06:05 | C | `/account?tab=overview` | Có địa chỉ mặc định, SĐT đã xác minh | “Địa chỉ được lưu sẵn, không nhập lại mỗi lần mua.” | Nếu chưa có địa chỉ: dùng `/address/new` đã chuẩn bị ở bước 7 |
| 06:35 | C | `/checkout` → chọn địa chỉ → COD | Tổng tiền khớp `/cart` | “Thanh toán khi nhận hàng, không có tiền thật trong demo.” | Nếu hiện 403 `PHONE_NOT_VERIFIED`: quay lại bước 6 của preflight |
| 07:05 | C | Bấm “Đặt hàng” | JSON/redirect có `code`, trạng thái `pending` | “Đơn được tạo với snapshot giá; tồn kho giữ lại bằng CAS.” | Nếu 409: SKU đã bán hết trong lúc demo → chọn SKU khác |
| 07:35 | C | `/account?tab=orders` | Đơn mới nhất ở đầu danh sách | “Khách thấy ngay đơn của mình.” | Dùng `GET /api/orders` nếu UI chậm |

### Scene D — Admin xử lý đơn & RBAC (08:00–12:00 · Slide 8–10)

| Thời điểm | Người | Hành động | Kỳ vọng | Câu nói của MC | Fallback |
|---|---|---|---|---|---|
| 08:05 | D | `/admin/orders` → mở đơn theo `code` | Tab trạng thái đếm đúng, chi tiết có lịch sử trạng thái | “Admin thấy đơn vừa tạo theo mã, không cần copy ObjectId.” | Tìm lại bằng ô tìm kiếm `q` |
| 08:40 | D | Bấm “Xác nhận” → “Bàn giao vận chuyển” | `pending → confirmed → shipping` | “Mỗi chuyển trạng thái đi qua state machine, không update trực tiếp.” | Nếu nút ẩn do quyền: đăng nhập lại bằng admin seed |
| 09:10 | D | Giả lập carrier (dev) | `shipping → delivered` | “Webhook vận chuyển được giả lập trong môi trường dev.” | Nếu chặn prod flag: dùng bản ghi đã có trong DB demo |
| 09:35 | C | `/account/orders/:code` → “Đã nhận hàng” | `delivered → completed` | “Khách xác nhận thì đơn hoàn tất; không chuyển lùi.” | Dùng Postman `OrderCancel` nếu chưa có nút trên UI |
| 10:10 | D | `/admin/accounts?tab=customers`, rồi `?tab=staff` | Danh sách tách 2 tab, có phân trang | “Tài khoản được tách khách hàng và nhân sự.” | Giữ nguyên tab customers nếu dữ liệu staff chưa seed |
| 10:45 | E/HR | Đăng nhập HR, mở `/admin/orders` | Trang trả **403** | “HR xem dashboard và tài khoản, nhưng không vào đơn hàng.” | Nếu vẫn vào được: dừng demo, ghi lỗi vào issue log, bỏ qua nhận định RBAC |
| 11:20 | E/PR | Đăng nhập PR, mở `/admin/accounts` | Trang trả **403** | “PR quản lý sản phẩm/danh mục, không quản lý tài khoản.” | Bỏ qua nếu không có profile thứ 5 |
| 11:50 | D | `GET /api/admin/audit-logs` | Có bản ghi đổi trạng thái/role gần đây | “Thao tác nhạy cảm đều có dấu vết, log chỉ đọc.” | Dùng collection `AdminAuditLogs` nếu UI chưa có màn hình log |

### Scene E — Bảo mật, hiệu năng, bàn giao (12:00–15:00 · Slide 11–15)

| Thời điểm | Người | Hành động | Kỳ vọng | Câu nói của MC | Fallback |
|---|---|---|---|---|---|
| 12:05 | B | Postman: gửi `POST` thiếu CSRF | `403` | “Thiếu token thì từ chối, kể cả đã có cookie.” | Chiếu kết quả `npm run test:security` có sẵn |
| 12:35 | B | Postman: sửa địa chỉ của user khác | `404` | “IDOR bị chặn; dữ liệu không đổi.” | Chiếu báo cáo T7-4-2 thay vì chạy live |
| 13:00 | A | Slide 12, chiếu kết quả concurrency 3/3 | 1 tạo đơn, 19 bị từ chối mỗi vòng | “Tồn kho được giữ bằng CAS, không bán quá.” | Không chạy lại concurrent script trên sân khấu |
| 13:35 | A | Slide 13, đọc số liệu coverage | Đúng số trong artifact T7-4-3 | “Các con số này có file gốc, kèm điều kiện môi trường.” | Bỏ dòng `npm test` nếu chạy lại không cùng điều kiện |
| 14:05 | A | Slide 14, đọc 4 hạn chế | Không tuyên bố quá mức | “Phần chưa làm tới sẽ được nói rõ, không ngụy tạo.” | — |
| 14:30 | A | Slide 15 + Q&A | Kết thúc đúng 15:00 | “Tài liệu slide, kịch bản và checklist đều nằm trong `docs/demo/`.” | — |

---

## 3. Kịch bản sự cố (kill-switch)

| Triệu chứng | Xử lý trong 30 giây | Người quyết định |
|---|---|---|
| DB không kết nối | Dừng thao tác live; A chuyển sang Slide 3 + ảnh minh chứng có sẵn | MC |
| Trang trắng / JS lỗi | Reload 1 lần; nếu vẫn lỗi, dùng API tương ứng trong Postman | Driver |
| `403 PHONE_NOT_VERIFIED` | Xác minh OTP dev theo bước 6 preflight; không tắt cờ ở production | Customer |
| `409` hết hàng | Đổi sang SKU khác đã seed, giải thích đây là chống bán quá tồn | Customer |
| RBAC không chặn như kỳ vọng | **Dừng nhận định**, ghi issue log; bỏ qua phần RBAC, không sửa code tại chỗ | MC |
| Quá giờ > 2 phút | Cắt Scene 6, giữ Slide 13–15 | MC |
| Lộ secret trên màn hình | Tắt chiếu ngay, thay env demo, báo Observer ghi sự cố | MC |

---

## 4. Tiêu chí “Demo trơn tru” (cách chấm)

| Tiêu chí | Cách đo | Đạt khi |
|---|---|---|
| Đúng luồng | Observer đối chiếu từng dòng trong mục 2 | 100% bước chính đi đúng thứ tự |
| Không chết máy | Observer đồng hồ | Không đoạn nào im lặng > 10 s |
| Kỳ vọng khớp thực tế | Ảnh chụp/response log | Mọi “kỳ vọng” có bằng chứng hoặc được ghi là fail |
| Fallback hiệu quả | Đồng hồ từ lúc lỗi | Xử lý trong ≤ 30 s hoặc cắt cảnh theo kill-switch |
| Không tuyên bố quá mức | MC đối chiếu Slide 14 | Mọi hạn chế được nêu trước khi Q&A |
| Không đụng dữ liệu thật | Kiểm tra `MONGODB_URI`/`NODE_ENV` | Chỉ dùng DB demo, `NODE_ENV != production` |

---

## 5. Output sau mỗi lần chạy

- Ảnh/log tối thiểu: catalog đã lọc, giỏ sau merge, mã đơn `pending`, đơn `completed`, 403 RBAC, response CSRF 403.
- Issue log điền tại [`T8-4-2_REHEARSAL_CHECKLIST.md`](T8-4-2_REHEARSAL_CHECKLIST.md) mục 4.
- Cập nhật trạng thái tập dượt trong [`báo cáo T8-4-2`](../reports/PHASE4_DEV4_T8_4_2_DEMO_REHEARSAL_REPORT.md) **chỉ sau khi có xác nhận thật** của toàn nhóm.
