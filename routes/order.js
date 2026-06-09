const express = require('express');
const router = express.Router();
const { validate } = require('express-validation');

const orderController = require('../controllers/order');
const orderValidation = require('../validations/order');

// Single order creation
router.post('/', validate(orderValidation.createOrderSchema, {}, {}), orderController.createOrder);

// Bulk order creation (up to 100 orders)
router.post('/bulk', validate(orderValidation.bulkOrderSchema, {}, {}), orderController.createBulkOrders);

// Track order shipment
router.get('/:order_id/track', orderController.trackOrder);

// Cancel order shipment
router.post('/:order_id/cancel', orderController.cancelOrder);

module.exports = router;
