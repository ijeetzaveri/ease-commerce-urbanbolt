const mongoose = require('mongoose');
const { ORDER_STATUS } = require('../utils/constants');

const schema = new mongoose.Schema({
    order_id: {
        type: String,
        required: true,
        unique: true,
        index: true
    },
    courier_partner: {
        type: String,
        required: true,
        index: true
    },
    awb: {
        type: String,
        default: null,
        index: true
    },
    status: {
        type: String,
        required: true,
        enum: Object.values(ORDER_STATUS),
        default: ORDER_STATUS.CREATED,
        index: true
    },
    normalized_payload: {
        type: mongoose.Schema.Types.Mixed,
        required: true
    },
    raw_request_payload: {
        type: mongoose.Schema.Types.Mixed,
        default: null
    },
    raw_response_payload: {
        type: mongoose.Schema.Types.Mixed,
        default: null
    },
    error_logs: [{
        timestamp: { type: Date, default: Date.now },
        error_type: String,
        message: String,
        stack: String,
        request_id: String
    }]
}, {
    timestamps: true
});

const Order = mongoose.model('Order', schema, 'orders');

module.exports = Order;
