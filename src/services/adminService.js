const Order = require('../model/Order');
const Product = require('../model/Products');
const ProductSalesDaily = require('../model/ProductSalesDaily');
const User = require('../model/User');
const { ORDER_RECENT_FIELDS } = require('../utils/orderFields');
const {
  toSalesDay,
  shiftSalesDay,
  getSalesWindowStartDay,
} = require('../utils/salesDate');
const {
  getRevenueSeries,
  REVENUE_ORDER_STATUSES,
} = require('./dashboardService');

let LOW_STOCK_THRESHOLD = 5;
try { LOW_STOCK_THRESHOLD = require('./inventoryService').LOW_STOCK_THRESHOLD || 5; } catch (e) {}

const REVENUE_CHART_DAYS = 7;
const LOW_STOCK_LIST_LIMIT = 20;
const TOP_SELLERS_DAYS = 30;
const TOP_SELLERS_LIMIT = 5;

const formatDayLabel = (isoDay) => {
  const parts = String(isoDay || '').split('-');
  if (parts.length !== 3) return String(isoDay || '');
  return `${Number(parts[2])}/${Number(parts[1])}`;
};

function classifyStock(product, threshold) {
  const variants = Array.isArray(product.variants) ? product.variants : [];
  const totalStock = variants.reduce((sum, v) => sum + (Number(v.stock) || 0), 0);
  const outVariants = variants.filter((v) => (Number(v.stock) || 0) <= 0).length;
  const lowVariants = variants.filter((v) => {
    const s = Number(v.stock) || 0;
    return s > 0 && s <= threshold;
  }).length;
  let status = 'in_stock';
  if (totalStock <= 0) status = 'out_of_stock';
  else if (outVariants > 0 || lowVariants > 0 || totalStock <= threshold) status = 'low_stock';
  return {
    id: String(product._id),
    name: product.name || '',
    slug: product.slug || '',
    totalStock,
    variantCount: variants.length,
    outVariants,
    lowVariants,
    status,
  };
}

const getStats = async () => {
  const today = toSalesDay(new Date());
  const revenueFrom = shiftSalesDay(today, -(REVENUE_CHART_DAYS - 1));
  const topSellersStartDay = getSalesWindowStartDay(TOP_SELLERS_DAYS);

  const [
    totalOrders,
    totalRevenueResult,
    totalProducts,
    totalUsers,
    recentOrders,
    productsForStock,
    revenueSeries,
    topSellers30dRows,
  ] = await Promise.all([
    Order.countDocuments({}),
    Order.aggregate([
      { $match: { status: { $in: REVENUE_ORDER_STATUSES } } },
      { $group: { _id: null, total: { $sum: '$total' } } },
    ]),
    Product.countDocuments({ isDeleted: false, isActive: true }),
    User.countDocuments({ role: 'customer', isDeleted: false }),
    Order.find({})
      .select(ORDER_RECENT_FIELDS)
      .sort({ createdAt: -1 })
      .limit(10)
      .populate('user', 'name')
      .lean(),
    Product.find({ isDeleted: false, isActive: true })
      .select('name slug variants.stock')
      .lean(),
    getRevenueSeries({
      from: revenueFrom,
      to: today,
      granularity: 'day',
    }),
    ProductSalesDaily.aggregate([
      { $match: { day: { $gte: topSellersStartDay } } },
      {
        $group: {
          _id: '$product',
          units: { $sum: '$units' },
          revenue: { $sum: '$revenue' },
          orders: { $sum: '$orders' },
        },
      },
      { $sort: { units: -1, revenue: -1, _id: 1 } },
      { $limit: TOP_SELLERS_LIMIT },
      { $lookup: { from: 'products', localField: '_id', foreignField: '_id', as: 'product' } },
      { $unwind: { path: '$product', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          _id: 0,
          productId: '$_id',
          name: '$product.name',
          slug: '$product.slug',
          units: 1,
          revenue: 1,
          orders: 1,
        },
      },
    ]),
  ]);

  const totalRevenue = totalRevenueResult.length > 0 ? totalRevenueResult[0].total : 0;

  const recentOrdersFormatted = (recentOrders || []).map((o) => ({
    code: o.code,
    customerName: (o.user && o.user.name) || 'Khách hàng',
    createdAt: o.createdAt,
    total: o.total,
  }));

  const stockItems = (productsForStock || []).map((p) => classifyStock(p, LOW_STOCK_THRESHOLD));
  const outCount = stockItems.filter((p) => p.status === 'out_of_stock').length;
  const lowCount = stockItems.filter((p) => p.status === 'low_stock').length;
  const inCount = stockItems.filter((p) => p.status === 'in_stock').length;

  const lowStockProducts = stockItems
    .filter((p) => p.status === 'out_of_stock' || p.status === 'low_stock')
    .sort((a, b) => a.totalStock - b.totalStock || a.outVariants - b.outVariants || String(a.name).localeCompare(String(b.name), 'vi'))
    .slice(0, LOW_STOCK_LIST_LIMIT)
    .map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      stock: p.totalStock,
      totalStock: p.totalStock,
      variantCount: p.variantCount,
      outVariants: p.outVariants,
      lowVariants: p.lowVariants,
      status: p.status,
      label: p.status === 'out_of_stock' ? 'Hết' : 'Sắp hết',
    }));

  const hasOrderData = totalOrders > 0;
  const revenueLabels = hasOrderData ? (revenueSeries.labels || []).map(formatDayLabel) : [];
  const revenueValues = hasOrderData ? ((revenueSeries.datasets && revenueSeries.datasets[0] && revenueSeries.datasets[0].data) || []) : [];

  const chartData = {
    revenue: {
      labels: revenueLabels,
      data: revenueValues,
      datasets: [{ label: 'Doanh thu (VND)', data: revenueValues }],
    },
    donut: {
      labels: ['Hết hàng', 'Sắp hết hàng', 'Còn hàng'],
      data: [outCount, lowCount, inCount],
    },
    structure: {
      labels: ['Hết hàng', 'Sắp hết hàng', 'Còn hàng'],
      datasets: [{ data: [outCount, lowCount, inCount], backgroundColor: ['#C0564B', '#D89A3A', '#4E7F6D'] }],
    },
  };

  const topSellers30d = (topSellers30dRows || []).map((row) => ({
    productId: row.productId ? String(row.productId) : null,
    name: row.name || 'Sản phẩm',
    slug: row.slug || '',
    units: row.units || 0,
    revenue: row.revenue || 0,
    orders: row.orders || 0,
  }));

  return {
    stats: { totalProducts, totalOrders, totalRevenue, activeUsers: totalUsers },
    recentOrders: recentOrdersFormatted,
    lowStockProducts,
    stockSummary: { outCount, lowCount, inCount, total: totalProducts, threshold: LOW_STOCK_THRESHOLD },
    chart: chartData,
    topSellers30d,
  };
};

async function getRecentOrdersPage({ cursor = 0, limit = 10 } = {}) {
  const skip = Math.max(0, parseInt(cursor, 10) || 0);
  const take = Math.min(50, Math.max(1, parseInt(limit, 10) || 10));
  const rows = await Order.find({})
    .select(ORDER_RECENT_FIELDS)
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(take)
    .populate('user', 'name')
    .lean();
  const items = (rows || []).map((o) => ({
    code: o.code,
    customerName: (o.user && o.user.name) || 'Khách hàng',
    createdAt: o.createdAt,
    total: o.total,
  }));
  const nextCursor = items.length === take ? skip + take : null;
  return { items, nextCursor, hasMore: nextCursor != null };
}

async function getLowStockPage({ cursor = 0, limit = 10 } = {}) {
  const skip = Math.max(0, parseInt(cursor, 10) || 0);
  const take = Math.min(50, Math.max(1, parseInt(limit, 10) || 10));
  const productsForStock = await Product.find({ isDeleted: false, isActive: true })
    .select('name slug variants.stock')
    .lean();
  const stockItems = (productsForStock || []).map((p) => classifyStock(p, LOW_STOCK_THRESHOLD));
  const filtered = stockItems
    .filter((p) => p.status === 'out_of_stock' || p.status === 'low_stock')
    .sort((a, b) => a.totalStock - b.totalStock || a.outVariants - b.outVariants || String(a.name).localeCompare(String(b.name), 'vi'));
  const pageItems = filtered.slice(skip, skip + take).map((p) => ({
    id: p.id,
    name: p.name,
    slug: p.slug,
    stock: p.totalStock,
    totalStock: p.totalStock,
    variantCount: p.variantCount,
    outVariants: p.outVariants,
    lowVariants: p.lowVariants,
    status: p.status,
    label: p.status === 'out_of_stock' ? 'Hết' : 'Sắp hết',
  }));
  const nextCursor = skip + take < filtered.length ? skip + take : null;
  return { items: pageItems, nextCursor, hasMore: nextCursor != null };
}

module.exports = { getStats, classifyStock, LOW_STOCK_THRESHOLD, getRecentOrdersPage, getLowStockPage };
