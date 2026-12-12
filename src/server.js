require('dotenv').config();

// Một số mạng nội bộ không phân giải được SRV của MongoDB Atlas; chỉ đổi DNS
// khi cấu hình tường minh, vd DNS_SERVERS=1.1.1.1,8.8.8.8.
const dnsServers = String(process.env.DNS_SERVERS || '')
  .split(',')
  .map((server) => server.trim())
  .filter(Boolean);
if (dnsServers.length) {
  require('node:dns/promises').setServers(dnsServers);
}

const app = require('./app');
const connectDB = require('./config/db');
const { startAutoCompleteOrders } = require('./jobs/autoCompleteOrders');

const port = process.env.PORT || 3000;

// Chỉ khởi động HTTP server khi chạy trực tiếp (không phải khi test require).
if (require.main === module) {
  connectDB()
    .then(() => {
      app.listen(port, () => {
        console.log(`Server dang chay tren cong: ${port}`);
        startAutoCompleteOrders();
      });
    })
    .catch((error) => {
      console.error('Khong the ket noi MongoDB:', error.message);
      process.exit(1);
    });
}

module.exports = app;
