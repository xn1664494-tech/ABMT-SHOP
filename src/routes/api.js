const express = require('express');
const router = express.Router();
const { currentUser } = require('../middleware/currentUser');

// API sub-routers (chá»‰ mount dÆ°á»›i /api)
router.use('/auth', require('./auth.route'));
router.use('/profile', require('./profile.route'));
router.use('/admin', require('./admin.route'));
router.use('/categories', require('./category.route'));
router.use('/products', require('./products.route'));
router.use('/cart', currentUser, require('./cart.route'));
router.use('/orders', require('./order.route'));
router.use('/shipping', require('./shipping.route'));
router.use('/address', require('./address.route'));
router.use('/notifications', require('./notification.route'));
router.use('/chat', require('./chat.route'));
router.use('/admin/chat', require('./admin-chat.route'));
router.use('/reviews', require('./review.route'));

module.exports = router;

