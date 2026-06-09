const mongoose = require('mongoose');
const { ORDER_STATUS } = require('../utils/constants');

const schema = new mongoose.Schema({
    order_id: {
        type: String,
        required: true,
        index: true
    },
    awb: {
        type: String,
        required: true,
        index: true
    },
    status: {
        type: String,
        required: true,
        enum: Object.values(ORDER_STATUS)
    },
    raw_payload: {
        type: mongoose.Schema.Types.Mixed,
        required: true
    },
    updated_at: {
        type: Date,
        default: Date.now,
        required: true
    }
}, {
    timestamps: { createdAt: 'created_at', updatedAt: false } // Only track creation timestamp, no updates since append-only
});

const TrackingHistory = mongoose.model('TrackingHistory', schema, 'tracking_histories');

module.exports = TrackingHistory;
