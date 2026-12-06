const fs = require('fs');
const path = require('path');
const Category = require('../model/Category');
const Product = require('../model/Products');

const presentation = require('../utils/productPresentation');

const BANNER_DIR = path.join(__dirname, '..', 'public', 'images', 'banner');
const BANNER_FALLBACKS = [
  '/images/placeholder/banner-1.svg',
  '/images/placeholder/banner-2.svg',
  '/images/placeholder/banner.svg',
];

const BANNER_COPY = [
  {
    eyebrow: 'Bộ sưu tập Thu Đông',
    title: 'Mặc đẹp mỗi ngày, thoải mái từ sáng đến tối',
    desc: 'Thiết kế gọn gàng, dễ phối cho đi học, đi làm và đi chơi.',
    ctaHref: '#section-new-men',
    ctaLabel: 'Mua ngay',
    cta2Href: '/catalog',
    cta2Label: 'Xem tất cả',
    alt: 'Bộ sưu tập mới ABMT SHOP',
  },
  {
    eyebrow: 'Ưu đãi đặc biệt',
    title: 'Giảm giá lên đến 30%',
    desc: 'Những mẫu được yêu thích đang có giá tốt, số lượng có hạn theo từng size.',
    ctaHref: '#section-sale',
    ctaLabel: 'Mua ngay',
    alt: 'Ưu đãi mùa mới ABMT SHOP',
  },
  {
    eyebrow: 'Gọn gàng đi làm',
    title: 'Áo sơ mi và quần dài cho ngày làm việc',
    desc: 'Chất liệu thoáng, ít nhăn, mặc thoải mái cả ngày dài.',
    ctaHref: '#section-new-men',
    ctaLabel: 'Khám phá',
    alt: 'Gọn gàng cho ngày làm việc',
  },
  {
    eyebrow: 'Phong cách hàng ngày',
    title: 'Tự tin với outfit đơn giản mà nổi bật',
    desc: 'Chọn nhanh những mẫu basic dễ mặc cho mọi dịp.',
    ctaHref: '/catalog',
    ctaLabel: 'Xem ngay',
    alt: 'Phong cách hàng ngày ABMT SHOP',
  },
  {
    eyebrow: 'Bộ sưu tập mới',
    title: 'Lên đồ nhanh, luôn chỉn chu',
    desc: 'Những thiết kế mới vừa cập bến, sẵn sàng cho tủ đồ của bạn.',
    ctaHref: '/catalog?sort=newest&new=1',
    ctaLabel: 'Khám phá',
    alt: 'Bộ sưu tập mới ABMT SHOP',
  },
];

const getBanners = () => {
  let files = [];
  try {
    files = fs.readdirSync(BANNER_DIR)
      .filter((f) => /\.(png|jpe?g|webp|gif|svg)$/i.test(f))
      .sort();
  } catch (_) {
    files = [];
  }

  const images = files.length
    ? files.map((f) => `/images/banner/${f}`)
    : BANNER_FALLBACKS;

  return images.map((src, index) => {
    const copy = BANNER_COPY[index % BANNER_COPY.length];
    return { src, ...copy };
  });
};

const buildCard = (product, categorySlug = '') => {
  const variants = Array.isArray(product.variants) ? product.variants : [];
  const totalStock = variants.reduce((sum, v) => sum + (Number(v.stock) || 0), 0);
  const sellingPrice = presentation.getSellingPrice(product);
  const listPrice = presentation.getListPrice(product);
  return {
    name: product.name,
    slug: product.slug,
    image: (Array.isArray(product.images) && product.images[0]) || '',
    categorySlug,
    price: listPrice,
    salePrice: sellingPrice < listPrice ? sellingPrice : null,
    isNew: presentation.isNewProduct(product),
    outOfStock: totalStock <= 0,
  };
};

const getRootChildren = async (rootSlug) => {
  const root = await Category.findOne({ slug: rootSlug, isDeleted: false }).select('_id name slug').lean();
  if (!root) return { root: null, categoryIds: [] };
  const children = await Category.find({ parentId: root._id, isDeleted: false })
    .select('_id name slug order')
    .sort({ order: 1, name: 1 })
    .limit(6)
    .lean();
  return { root, children, categoryIds: [root._id, ...children.map((c) => c._id)] };
};

const getNewProducts = async (categoryIds, limit = 4) => {
  if (!categoryIds.length) return [];
  const products = await Product.find({ isDeleted: false, isActive: true, category: { $in: categoryIds } })
    .select('name slug images basePrice variants createdAt category')
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit)
    .lean();
  return products.map((product) => buildCard(product, String(product.category || '')));
};

const getFallback = () => ({
  vouchers: [
    { code: 'GIAM30K', desc: 'Giảm 30.000đ', note: 'Cho đơn từ 300.000đ · HSD 30/11/2026' },
    { code: 'GIAM10', desc: 'Giảm 10%, tối đa 50.000đ', note: 'Cho đơn từ 400.000đ · HSD 31/12/2026' },
    { code: 'KHACHMOI', desc: 'Giảm 50.000đ', note: 'Đơn đầu tiên từ 250.000đ · HSD 31/12/2026' }
  ],
  categories: [],
  productsNewMen: [],
  productsNewWomen: [],
  productsSale: [],
  productsBestSeller: [],
});

const HomeController = {
  async index(req, res, next) {
    try {
      const fallback = getFallback();
      const [men, women, latest] = await Promise.all([
        getRootChildren('nam'),
        getRootChildren('nu'),
        Product.find({ isDeleted: false, isActive: true })
          .select('name slug images basePrice variants createdAt category')
          .sort({ createdAt: -1, _id: -1 })
          .limit(8)
          .lean(),
      ]);
      const saleProducts = await Product.find({ isDeleted: false, isActive: true })
        .select('name slug images basePrice variants createdAt category')
        .lean();
      const saleCards = saleProducts
        .filter((product) => presentation.isSaleProduct(product))
        .slice(0, 8)
        .map((product) => buildCard(product, String(product.category || '')));

      const [productsNewMen, productsNewWomen] = await Promise.all([
        getNewProducts(men.categoryIds, 4),
        getNewProducts(women.categoryIds, 4),
      ]);

      const categories = [];
      if (men.root) {
        categories.push({
          slug: men.root.slug,
          name: men.root.name,
          note: 'Xem tất cả đồ nam',
          url: '/catalog?category=nam',
          children: (men.children || []).map((c) => ({ name: c.name, slug: c.slug, url: `/catalog?category=${encodeURIComponent(c.slug)}` })),
        });
      }
      if (women.root) {
        categories.push({
          slug: women.root.slug,
          name: women.root.name,
          note: 'Xem tất cả đồ nữ',
          url: '/catalog?category=nu',
          children: (women.children || []).map((c) => ({ name: c.name, slug: c.slug, url: `/catalog?category=${encodeURIComponent(c.slug)}` })),
        });
      }

      const bestCards = latest.map((product) => buildCard(product, String(product.category || '')));
      const banners = getBanners();

      res.render('pages/home', {
        title: 'ABMT SHOP - Trang chủ',
        banners,
        vouchers: fallback.vouchers,
        categories,
        productsNewMen,
        productsNewWomen,
        productsSale: saleCards,
        productsBestSeller: bestCards,
      });
    } catch (error) {
      next(error);
    }
  }
};

module.exports = HomeController;
