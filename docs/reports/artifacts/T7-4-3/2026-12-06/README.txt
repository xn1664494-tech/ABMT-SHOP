T7-4-3 - Minh chung coverage tai tao - 2026-12-06
================================================

Commit da chay: a80db59 ("chore: trigger push verification")
Node: v24.21.0
MongoDB test rieng: 127.0.0.1:27017/abmt_shop_test (khong dung DB nhom).
Lenh goc tuong duong: npm run test:coverage (unit + integration, V8 coverage).

Muc dich: tai tao minh chung T7-4-3 tu lan chay WS0 moi, KHONG ghi de
cac artifact cu ngay 2026-11-29 o thu muc cha docs/reports/artifacts/T7-4-3/.

So lieu (lay tu coverage.json trong thu muc nay):
  Unit        : 501 tests | 495 pass | 0 fail | 6 skip | exit 0
                lines 72.49% (12757/17598) | branches 70.20% (1762/2510) | functions 62.41% (518/830)
  Integration : 69 tests  | 69 pass  | 0 fail | 0 skip | exit 0
                lines 58.96% (9794/16612)  | branches 57.69% (724/1255)  | functions 45.44% (334/735)
  Combined    : lines 76.23% (13415/17598) | branches 64.77% (2173/3355) | functions 66.47% (575/865)

  Statements: N/A. Node built-in V8 coverage (--experimental-test-coverage)
  chi xuat line % / branch % / funcs %, khong xuat rieng statements %.
  Cot Lines la so lieu that cua V8 (khong phai dai dien cho statements).

  Moc test: coverage do o 501 test. Sau WS3, npm test hien la
  508 test / 502 pass / 0 fail / 6 skip; thu muc nay chua tai tao coverage
  sau WS3 nen van giu so lieu o 501 test.

6 skip cua unit la test.skip CSRF co y (5 o test/category.api.test.js,
1 o test/product.api.test.js); da duoc phu boi test/auth.csrf.test.js va
test/integration/security.integration.test.js.

Luu y: unit suite co 45 dong "buffering timed out" va 5 dong
"low stock hook failed". Chay rieng voi --test-concurrency=1 VAN tai hien
dung 45 + 5 (test-design: unit test khong ket noi Mongo, khong stub
cart-merge/notifyStaff; khong phai chi do chay song song):
  - test/checkout.stock.test.js: 11/11 pass, exit 0, 61900.017 ms,
    1 buffering + 5 "low stock hook failed".
  - auth.login + auth.cart-merge-on-login + cart.merge: 29/29 pass, exit 0,
    79522.5501 ms, 3 buffering (3 "cart merge skipped").
  Log: docs/reports/artifacts/WS0-2026-12-06/concurrency1-*-rerun.txt

Lenh chay (nguyen van trong terminal.txt):
  Unit:
    node --require ./scripts/dns-fix.js --test --experimental-test-coverage \
      --test-reporter=spec --test-reporter-destination=stdout \
      --test-reporter=lcov --test-reporter-destination=unit.lcov <48 file test unit>
  Integration:
    node --require ./scripts/dns-fix.js --test --test-concurrency=1 \
      --experimental-test-coverage --test-reporter=spec \
      --test-reporter-destination=stdout --test-reporter=lcov \
      --test-reporter-destination=integration.lcov <13 file integration>
  Script tai tao (ban sao ngoai repo, tro output vao thu muc ngay):
    node C:\Users\PC\AppData\Local\Temp\opencode\coverage-evidence-dated.js
  Bien moi truong bat buoc:
    MONGODB_URI_TEST = TEST_MONGODB_URI = mongodb://127.0.0.1:27017/abmt_shop_test

Cach tao cac file PNG: RENDER TU coverage.html ROI CHUP MAN HINH bang Puppeteer
(co san trong node_modules/cache; KHONG cai them, KHONG doi
package.json/package-lock.json). Khong ve tay, khong chup tu trinh duyet that:
  1. Sinh coverage.html truoc.
  2. Launch Chromium headless: { headless: true, args: ['--no-sandbox',
     '--disable-setuid-sandbox'] }.
  3. newPage(), setViewport({ width: 1440, height: 1000, deviceScaleFactor: 1 }).
  4. goto file:///<artifact>/coverage.html, waitUntil: 'networkidle0'.
  5. Chup:
     - coverage-report.png  = page.screenshot({ fullPage: true })  (toan trang)
     - coverage-summary.png = (await page.$('#summary')).screenshot() (phan tu)
     - coverage-files.png   = (await page.$('#files')).screenshot()  (phan tu)
  6. browser.close().
  Script chay mot lan nam NGOAI repo (C:\Users\PC\AppData\Local\Temp\opencode\
  coverage-evidence-dated.js); khong commit script vao repo.

Danh sach PNG trong thu muc nay:
  - coverage-report.png  (1422961 bytes): anh chup toan bo coverage.html.
  - coverage-summary.png (11001 bytes)  : anh chup phan tu #summary.
  - coverage-files.png   (1015338 bytes): anh chup phan tu #files.

File:
  - coverage.json / coverage.html     : so lieu + bao cao HTML
  - coverage-report.png               : anh toan bo bao cao
  - coverage-summary.png              : anh vung tong hop
  - coverage-files.png                : anh bang do phu theo file
  - unit.lcov / integration.lcov      : du lieu LCOV tho
  - terminal.txt                      : log lan chay (da sanitize; dat .txt vi *.log bi gitignore)

Phan nay THAY THE cho bang so lieu cu trong
docs/reports/PHASE4_DEV4_T7_4_3_COVERAGE_REPORT.md.
