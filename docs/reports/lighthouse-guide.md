# T8-3-2 - Huong dan do Lighthouse

> T8-3-2 chi do duoc SAU khi Dev 1 deploy (T8-1-1). Moi o so lieu hien tai la **"chua do"**.
> Khong dien so uoc luong hay so tu may khac.

## Dieu kien do

- Do tren ban deploy that (sau T8-1-1), cung mot may, cung mot mang.
- Dung Lighthouse dang **Mobile** (mac dinh), khong doi preset giua truoc va sau.
- Mo Chrome an danh (khong extension), cung mot Chrome version cho ca hai lan do.
- Moi trang do 3 lan, lay trung vi (median); ghi ca 3 lan vao nhat ky kem.
- Do "truoc" va "sau" trong cung mot buoi, cach nhau cang it cang tot.
- Xoa cache trinh duyet giua cac lan do; giu nguyen dieu kien mang (khong doi Wi-Fi/4G).

## Lenh goi y

```bash
npx lighthouse <URL> --only-categories=performance,accessibility,best-practices,seo \
  --preset=desktop=false --output=json --output=html \
  --output-path=docs/reports/artifacts/T8-3-2/<ten-trang>-<truoc|sau>
```

> `--preset=desktop=false` de giu che do Mobile; co the bo qua neu Lighthouse CLI dang mac dinh mobile.

## Bang ket qua (dien sau khi do that)

| Trang | Performance | Accessibility | Best Practices | SEO | LCP | CLS | TBT |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Home | chua do | chua do | chua do | chua do | chua do | chua do | chua do |
| Catalog | chua do | chua do | chua do | chua do | chua do | chua do | chua do |
| Detail | chua do | chua do | chua do | chua do | chua do | chua do | chua do |
| Cart | chua do | chua do | chua do | chua do | chua do | chua do | chua do |
| Checkout | chua do | chua do | chua do | chua do | chua do | chua do | chua do |

## Nhat ky do

| Ngay | Trang | Truoc/Sau | Chrome | Mang | 3 lan do | Ghi chu |
| --- | --- | --- | --- | --- | --- | --- |
| chua do |  |  |  |  |  |  |
