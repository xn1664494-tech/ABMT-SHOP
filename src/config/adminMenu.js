const adminMenu = [
  {
    section: 'TỔNG QUAN',
    items: [
      { key: 'dashboard', label: 'Tổng quan', href: '/admin', icon: 'i-dash', section: 'dashboard' },
    ],
  },
  {
    section: 'SẢN PHẨM',
    items: [
      { key: 'products-list', label: 'Danh sách sản phẩm', href: '/admin/products', icon: 'i-box', section: 'products' },
      { key: 'products-new', label: 'Thêm sản phẩm', href: '/admin/products/new', icon: 'i-plus', section: 'products' },
      { key: 'inventory', label: 'Tồn kho', href: '/admin/inventory', icon: 'i-order', section: 'products' },
      { key: 'categories', label: 'Danh mục', href: '/admin/categories', icon: 'i-box', section: 'categories' },
    ],
  },
  {
    section: 'CỬA HÀNG',
    items: [
      { key: 'orders', label: 'Đơn hàng', href: '/admin/orders', icon: 'i-order', section: 'orders', badge: 'pending' },
      { key: 'inbox', label: 'Hộp thư hỗ trợ', href: '/admin/inbox', icon: 'i-chat', section: 'chat', badge: 'chatWaiting' },
      { key: 'notifications', label: 'Thông báo', href: '/admin/notifications', icon: 'i-bell', section: 'notifications' },
      { key: 'reports', label: 'Báo cáo', href: '/admin/reports', icon: 'i-report', section: 'reports' },
      { key: 'store', label: 'Xem cửa hàng', href: '/catalog', icon: 'i-store', section: null },
    ],
  },
  {
    section: 'TÀI KHOẢN',
    items: [
      { key: 'accounts', label: 'Tài khoản', href: '/admin/accounts', icon: 'i-users', section: 'accounts' },
    ],
  },
];

module.exports = adminMenu;
