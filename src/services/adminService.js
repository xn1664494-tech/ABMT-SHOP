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

const REVENUE_CHART_DAYS = 7;
const LOW_STOCK_LIST_LIMIT = 20;
const TOP_SELLERS_DAYS = 30;
const TOP_SELLERS_LIMIT = 5;

const formatDayLabel = (isoDay) => {
  const parts = String(isoDay || '').split('-');
  if (parts.length !== 3) return String(isoDay || '');
  return `${Number(parts[2])}/${Number(parts[1])}`;
};

/**
 * Lấy thống kê cho trang quản trị admin dashboard.
 */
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
    lowStockResult,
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
    Product.aggregate([
      { $match: { isDeleted: false, isActive: true } },
      { $unwind: '$variants' },
      { $match: { 'variants.stock': { $lte: 5 } } },
      {
        $group: {
          _id: '$_id',
          name: { $first: '$name' },
          stock: { $min: '$variants.stock' },
        },
      },
      { $sort: { stock: 1, name: 1 } },
    ]),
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
      {
        $lookup: {
          from: 'products',
          localField: '_id',
          foreignField: '_id',
          as: 'product',
        },
      },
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

  const totalRevenue =
    totalRevenueResult.length > 0 ? totalRevenueResult[0].total : 0;

  const recentOrdersFormatted = (recentOrders || []).map((o) => ({
    code: o.code,
    customerName: (o.user && o.user.name) || 'Khách hàng',
    createdAt: o.createdAt,
    total: o.total,
  }));

  const allLowStock = lowStockResult || [];
  const lowStockCount = allLowStock.length;
  const inStockCount = Math.max(0, totalProducts - lowStockCount);
  const lowStockProducts = allLowStock
    .slice(0, LOW_STOCK_LIST_LIMIT)
    .map((p) => ({
      name: p.name,
      stock: p.stock || 0,
    }));

  const hasOrderData = totalOrders > 0;
  const revenueLabels = hasOrderData
    ? (revenueSeries.labels || []).map(formatDayLabel)
    : [];
  const revenueValues = hasOrderData
    ? (revenueSeries.datasets && revenueSeries.datasets[0] && revenueSeries.datasets[0].data) || []
    : [];

  const chartData = {
    revenue: {
      labels: revenueLabels,
      data: revenueValues,
      datasets: [
        {
          label: 'Doanh thu (VND)',
          data: revenueValues,
        },
      ],
    },
    donut: totalProducts > 0
      ? {
          labels: ['Sắp hết hàng', 'Còn hàng'],
          data: [lowStockCount, inStockCount],
        }
      : { labels: [], data: [] },
    structure: {
      labels: ['Sắp hết hàng', 'Còn hàng'],
      datasets: [
        {
          data: [lowStockCount, inStockCount],
          backgroundColor: ['#C0564B', '#4E7F6D'],
        },
      ],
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
    stats: {
      totalProducts,
      totalOrders,
      totalRevenue,
      activeUsers: totalUsers,
    },
    recentOrders: recentOrdersFormatted,
    lowStockProducts,
    chart: chartData,
    topSellers30d,
  };
};

module.exports = {
  getStats,
};
