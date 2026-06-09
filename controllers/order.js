const { v4: uuidv4 } = require('uuid');
const orderService = require('../services/order');
const Batch = require('../models/batch');
const { ValidationError } = require('../utils/errors');
const { BATCH_STATUS } = require('../utils/constants');

/**
 * Endpoint to create a single shipment order.
 */
exports.createOrder = async (req, res, next) => {
    const requestId = uuidv4();
    try {
        const order = await orderService.createOrder(req.body, requestId);
        return res.status(201).json({
            status: true,
            message: 'Order shipment created successfully.',
            data: order
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Endpoint to track a single shipment order.
 */
exports.trackOrder = async (req, res, next) => {
    const requestId = uuidv4();
    const { order_id } = req.params;
    try {
        const trackingInfo = await orderService.trackOrder(order_id, requestId);
        return res.status(200).json({
            status: true,
            message: 'Order tracking details retrieved successfully.',
            data: trackingInfo
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Endpoint to cancel a shipment order.
 */
exports.cancelOrder = async (req, res, next) => {
    const requestId = uuidv4();
    const { order_id } = req.params;
    try {
        const order = await orderService.cancelOrder(order_id, requestId);
        return res.status(200).json({
            status: true,
            message: 'Order shipment cancelled successfully.',
            data: order
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Endpoint to create orders in bulk (up to 100 orders).
 * Returns a batch_id immediately and processes orders asynchronously in the background.
 */
exports.createBulkOrders = async (req, res, next) => {
    const batchId = uuidv4();
    try {
        const orders = req.body;

        // Create initial Batch document in database
        const batch = await Batch.create({
            batch_id: batchId,
            status: BATCH_STATUS.PENDING,
            total_orders: orders.length
        });

        // Trigger background processing asynchronously without waiting
        // We use setImmediate to ensure the response is sent immediately
        setImmediate(() => {
            orderService.createBulkOrders(batchId, orders).catch(err => {
                console.error(`Error in bulk order background job for Batch ${batchId}:`, err);
            });
        });

        return res.status(202).json({
            status: true,
            message: 'Bulk order creation initiated successfully.',
            data: {
                batch_id: batchId,
                status: batch.status,
                total_orders: batch.total_orders
            }
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Endpoint to check status of a bulk processing batch.
 */
exports.getBatchStatus = async (req, res, next) => {
    const { batch_id } = req.params;
    try {
        const batch = await Batch.findOne({ batch_id });
        if (!batch) {
            throw new ValidationError(`Batch with ID '${batch_id}' not found.`);
        }

        return res.status(200).json({
            status: true,
            message: 'Batch status retrieved successfully.',
            data: batch
        });
    } catch (error) {
        next(error);
    }
};
