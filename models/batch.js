const mongoose = require('mongoose');
const { BATCH_STATUS } = require('../utils/constants');

const schema = new mongoose.Schema({
    batch_id: {
        type: String,
        required: true,
        unique: true,
        index: true
    },
    status: {
        type: String,
        required: true,
        enum: Object.values(BATCH_STATUS),
        default: BATCH_STATUS.PENDING,
        index: true
    },
    total_orders: {
        type: Number,
        required: true,
        default: 0
    },
    processed_orders: {
        type: Number,
        required: true,
        default: 0
    },
    successful_orders: {
        type: Number,
        required: true,
        default: 0
    },
    failed_orders: {
        type: Number,
        required: true,
        default: 0
    },
    results: [{
        order_id: { type: String, required: true },
        status: { type: String, enum: ['SUCCESS', 'FAILURE'], required: true },
        awb: { type: String, default: null },
        error: { type: String, default: null }
    }]
}, {
    timestamps: true
});

const Batch = mongoose.model('Batch', schema, 'batches');

module.exports = Batch;
