var express = require('express');
var router = express.Router();

const orderRouter = require('./order');
const { getBatchStatus } = require('../controllers/order');

/* API sub-routes */
router.use('/orders', orderRouter);
router.get('/batches/:batch_id', getBatchStatus);

module.exports = router;
