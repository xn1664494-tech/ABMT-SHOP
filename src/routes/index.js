const express = require('express');
const home = require('./pages/home');
const account = require('./pages/account');
const shop = require('./pages/shop');
const checkout = require('./pages/checkout');
const admin = require('./pages/admin');
const notification = require('./pages/notification');

const router = express.Router();

router.use(home);
router.use(account);
router.use(shop);
router.use(checkout);
router.use(shop.ordersRouter);
router.use(account.addressRouter);
router.use(notification);
router.use(admin);

module.exports = router;
