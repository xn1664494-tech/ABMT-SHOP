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
      { key: 'returns', label: 'Hoàn trả', href: '/admin/returns', icon: 'i-order', section: 'orders', badge: 'returnsPending' },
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
