# Báo cáo Final Security Cleanup

- **Ngày:** 2026-11-16
- **Branch hiện tại:** `feature/post-phase2-hardening`
- **Phạm vi:** tạo `JWT_SECRET`, kiểm tra Git reflog/object chứa `6614096`, kiểm tra backup bundle, rà soát cấu hình MongoDB Atlas, regression test.
- **Không commit, không push, không merge, không force push, không xóa branch.**

## Trạng thái purge (2026-11-16)

Lần kiểm tra đầu tiên bị chặn vì `.env` vẫn chứa URI cũ (hash không đổi). Sau khi người dùng cập nhật `MONGODB_URI` mới, hash URI đã thay đổi, `npm run check:env` PASS và server kết nối Atlas thành công. Khi đó đã thực hiện purge theo xác nhận:

| Bước | Kết quả |
|---|---|
| `git reflog expire --expire=now --all` | **DONE** (exit 0) |
| `git gc --prune=now --aggressive` | **DONE** (exit 0) |
| `git cat-file -t 6614096` | **Không còn object** — “Not a valid object name” |
| `git fsck --unreachable` | Không còn `6614096` |
| 8 remote branch giữ nguyên SHA | **Có** — 8/8 khớp |
| Thay đổi chưa commit | **Không mất** — 2 báo cáo untracked vẫn còn |
| Backup bundle | **Đã xóa** sau khi xác minh purge |
| `npm run test:all` sau purge | **85 PASS / 0 FAIL / 0 SKIP** |

Trạng thái: **DONE — purge và xác minh hoàn tất.**

---

## A. JWT_SECRET

| Nội dung | Kết quả |
|---|---|
| Xác định biến sử dụng | `JWT_SECRET` (đọc tại `src/services/tokenService.js`, kiểm tra bởi `scripts/check-env.js`) |
| Trạng thái trước | Có khóa nhưng **giá trị rỗng** |
| Đã tạo secret mới | **Có** — `crypto.randomBytes(32).toString('hex')` (32 bytes entropy, 64 ký tự hex) |
| Đã ghi vào `.env` | **Có** — chỉ thay dòng `JWT_SECRET`, không đổi biến khác |
| In secret ra terminal/báo cáo | **Không** |
| `npm run check:env` | **PASS** (exit 0), `JWT_SECRET: SET (64 ky tu)` |
| Config loader đọc được | **PASS** — ký và verify thử access token thành công (`JWT_LOADER_OK`) |
| Unit test liên quan JWT | **PASS** — login/refresh/logout/CSRF/RBAC đều pass |
| `.env` bị Git track | **Không** |

Ghi chú kỹ thuật: script đầu tiên dùng regex `^\s*JWT_SECRET\s*=\s*(.*)$` bị `\s*` nuốt newline nên đọc nhầm dòng kế tiếp và tưởng đã có giá trị. Đã sửa sang xử lý theo từng dòng; secret chỉ được sinh một lần khi giá trị thực sự rỗng.

---

## B. Git History

| Kiểm tra | Kết quả |
|---|---|
| Commit `6614096` còn trong object database | **Không** — `git cat-file -t 6614096` báo “Not a valid object name” sau purge |
| Ref nào trỏ tới commit | **Không có** |
| Reflog còn tham chiếu | **Không** — đã expire toàn bộ |
| `git fsck --unreachable` | Không còn `6614096` |
| Đã chạy `git reflog expire` | **Có** — exit 0 |
| Đã chạy `git gc --prune=now --aggressive` | **Có** — exit 0 |
| Trạng thái purge | **DONE — đã xác minh** |
| 8 branch đẩy remote còn nguyên | **Có** |
| SHA 8 remote branch thay đổi | **Không** |

Trạng thái: **DONE** — object đã bị xóa khỏi Git object database; không còn khả năng khôi phục qua reflog.

---

## C. Backup Bundle

- **Đường dẫn:** `C:\Users\Admin\AppData\Local\Temp\opencode\errorHandler-backup-20261116-194945.bundle`
- **Tồn tại trước purge:** Có (1.358.800 bytes).
- **Liên quan credential:** Có — bundle chứa ref `refs/heads/errorHandler.js` trỏ tới `6614096b00b84708966adfaf87a37354efabd741`.
- **`git bundle verify`:** “is okay”, “records a complete history”.
- **Bị Git track:** Không.
- **Số bản backup tìm thấy:** 1 bundle trong thư mục tạm; không có bundle nào trong worktree.
- **Đã xóa:** **Có** — chỉ xóa đúng bundle này, sau khi purge và xác minh thành công.

Đã kiểm tra lại: không còn file `.bundle` nào trong thư mục tạm hoặc worktree.

---

## D. MongoDB Atlas

| Kiểm tra | Kết quả |
|---|---|
| Biến URI ứng dụng dùng | `MONGODB_URI` |
| File sử dụng | `src/config/db.js` (kết nối chính), `scripts/check-env.js` (kiểm tra định dạng) |
| Biến test | `TEST_MONGODB_URI` (tùy chọn, mặc định local test DB) |
| `.env.example` | `MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/<dbname>` — placeholder đúng, không có credential thật |
| Hardcode credential trong source | **Không** — chỉ có literal scheme trong `scripts/check-env.js` để so sánh định dạng |
| `.env` bị track | **Không** |
| Credential cũ đã rotate | **ĐÃ XÁC MINH** — người dùng rotate trên Atlas, cập nhật `MONGODB_URI` mới vào `.env` (hash thay đổi), `check:env` PASS và server kết nối Atlas thành công |

### Hướng dẫn rotate (thủ công)

1. Đăng nhập MongoDB Atlas.
2. Vào **Database Access**.
3. Chọn database user đang dùng cho ứng dụng (user bị lộ trong `6614096`).
4. Đổi mật khẩu, hoặc tạo user mới với quyền tối thiểu cần thiết và ngừng dùng user cũ.
5. Cập nhật `MONGODB_URI` mới vào `.env` (không commit `.env`).
6. Kiểm tra kết nối bằng ứng dụng (ví dụ `npm run check:env`, sau đó khởi động server).
7. Xác nhận credential cũ không còn được sử dụng; kiểm tra lại **Network Access** và thu hồi IP không còn dùng.

---

## E. Regression Test

| Nhóm | Lệnh | Kết quả |
|---|---|---|
| Unit test | `npm test` | **72 PASS / 0 FAIL / 0 SKIP** |
| Integration test | `npm run test:integration` | **12 PASS / 0 FAIL / 0 SKIP** |
| Toàn bộ | `npm run test:all` | **85 PASS / 0 FAIL / 0 SKIP** (gồm 1 entry helper `test/support`) |
| Environment | `npm run check:env` | **PASS** (exit 0) |
| JWT loader | sign + verify thử | **PASS** |

- Không có cấu hình ESLint/Prettier trong repo nên không chạy lint.
- Không có test fail; không cần phân loại lỗi.

---

## F. Git Status

- **Branch hiện tại:** `feature/post-phase2-hardening`
- **Modified tracked files:** không có.
- **Untracked:**
  - `docs/reports/PHASE2_DEV1_BAO_CAO_2026-11-15.md` (giữ nguyên, không ghi đè)
  - `docs/reports/FINAL_SECURITY_CLEANUP_REPORT.md` (báo cáo này)
- **`main`:** không checkout, không sửa.
- **Merge / push:** không thực hiện trong nhiệm vụ này.
- **Remote branch:** 8/8 branch vẫn khớp SHA đã push:
  - `feature/T2-1-2-restore-foundation` — `148ab6825785c58563c95470693893cfada3cb3c`
  - `feature/T3-1-1-register` — `4c3bc690214d3596566f6f9adf2242f511c66e64`
  - `feature/T3-1-2-jwt-cookie-login` — `da38def38d7182f9bd964c7270e3a13957136b8c`
  - `feature/T3-1-3-logout-refresh` — `3c94f8fd146cceb4ffb1fe85fa1b744fc5074cd4`
  - `feature/T4-1-1-rbac-idor` — `e02b10f756c2d95c921aaa24689fccf5bd056e77`
  - `feature/T4-1-2-rate-limit-csrf` — `cf91b136353cb93100e56729e3ed3dc0d3afa9ef`
  - `feature/T4-1-3-profile-api` — `8ea7f97d8fdeb6e01b7375e9a2ba0b159e630a96`
  - `feature/post-phase2-hardening` — `89e8a5fa90cffe8f2430337ece7e8e59742c8766`

### Secret scan
- Không có credential thật trong file tracked.
- Không có `.env` hoặc `.bundle` trong Git.
- Cảnh báo chuỗi scheme MongoDB Atlas trước đó là false positive (chuỗi trong báo cáo Markdown và literal scheme trong code).

---

## Việc còn lại (khuyến nghị)

1. **Đã hoàn tất** rotate credential Atlas và cập nhật `MONGODB_URI` mới vào `.env` (đã xác minh hash thay đổi, server kết nối thành công).
2. **Đã hoàn tất** purge Git object `6614096`, expire reflog và xóa backup bundle.
3. **Đã xác minh** `git cat-file -t 6614096` không còn tồn tại; 8 remote branch giữ nguyên SHA; không mất thay đổi chưa commit.
4. Khuyến nghị tiếp tục:
   - Xác nhận database user cũ đã bị vô hiệu hóa hoàn toàn trên Atlas.
   - Rà soát lại **Network Access** và thu hồi IP không còn dùng.
   - Không commit `.env`; giữ `JWT_SECRET` và URI mới chỉ trong môi trường local/secret manager.
5. Không cần cập nhật gì thêm cho `JWT_SECRET` — đã sẵn sàng trong `.env` local.
