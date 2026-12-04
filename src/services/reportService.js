'use strict';
const Order = require('../model/Order');
const { REVENUE_ORDER_STATUSES } = require('./dashboardService');
const { SALES_TIME_ZONE } = require('../utils/salesDate');

module.exports = {
  async getReportData(/* opts */) {
    // Minimal stub: return empty structure
    return { kpis: { revenue: 0, orders: 0, aov: 0, cancelled: 0, returned: 0, returnedAmount: 0 }, byDay: [] };
  },
};
