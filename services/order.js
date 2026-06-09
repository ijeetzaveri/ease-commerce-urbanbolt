const { v4: uuidv4 } = require("uuid");
const Order = require("../models/order");
const TrackingHistory = require("../models/trackingHistory");
const Batch = require("../models/batch");
const Counter = require("../models/counter");
const factory = require("./courier/factory");
const { retryWithBackoff } = require("../utils/retry");
const { ValidationError } = require("../utils/errors");
const { config } = require("../config");
const { ORDER_STATUS, BATCH_STATUS } = require("../utils/constants");

/**
 * Generates an auto-incrementing order ID in format EASE_ORDER_xxxx.
 * Pads the sequence to at least 4 digits.
 */
async function getNextOrderId() {
  const counter = await Counter.findOneAndUpdate(
    { id: "order_id" },
    { $inc: { seq: 1 } },
    { returnDocument: "after", upsert: true },
  );
  const paddedSeq = String(counter.seq).padStart(4, "0");
  return `EASE_ORDER_${paddedSeq}`;
}

/**
 * Generates an auto-incrementing invoice number in daily format: INV_DDMMYYYY_xxxx.
 * Pads the sequence to at least 4 digits.
 */
async function getNextInvoiceNumber() {
  const d = new Date();
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  const dateStr = `${day}${month}${year}`;

  const counter = await Counter.findOneAndUpdate(
    { id: `invoice_number_${dateStr}` },
    { $inc: { seq: 1 } },
    { returnDocument: "after", upsert: true },
  );
  const paddedSeq = String(counter.seq).padStart(4, "0");
  return `INV_${dateStr}_${paddedSeq}`;
}

/**
 * Creates a single shipment order.
 * Ensures idempotency: if an order with the same order_id already exists, it returns it.
 */
exports.createOrder = async (orderData, requestId = null) => {
  const reqId = requestId || uuidv4();
  const { courier_partner } = orderData;
  let order_id = orderData.order_id;

  try {
    // Generate auto-incremented order_id if not present
    if (!order_id) {
      order_id = await getNextOrderId();
      orderData.order_id = order_id;
    }

    // Generate auto-incremented invoice number if not present
    if (orderData.invoice && !orderData.invoice.number) {
      orderData.invoice.number = await getNextInvoiceNumber();
    }

    // 1. Idempotency Check
    const existingOrder = await Order.findOne({ order_id });
    if (existingOrder) {
      console.log(
        `[Idempotency] Order ${order_id} already exists. Returning existing record.`,
      );
      return existingOrder;
    }

    // 2. Fetch Courier Service from factory
    const courierService = factory.getCourierService(courier_partner);

    // 3. Define the action to retry (call the courier service)
    const makeCourierCall = async () => {
      return await courierService.createShipment(orderData);
    };

    // 4. Execute with Retry & Exponential Backoff
    let result;
    try {
      result = await retryWithBackoff(
        makeCourierCall,
        config.COURIER.RETRY_COUNT,
        config.COURIER.RETRY_DELAY,
      );
    } catch (error) {
      // Log and persist failure
      console.error(
        `[Courier API Failure] Order ID: ${order_id}, Partner: ${courier_partner}, Request ID: ${reqId}, Error: ${error.message}`,
      );

      const failedOrder = await Order.create({
        order_id,
        courier_partner,
        status: ORDER_STATUS.FAILED,
        normalized_payload: orderData,
        raw_request_payload: error.raw_request || null,
        raw_response_payload: error.details ? error.details[0] : null,
        error_logs: [
          {
            request_id: reqId,
            error_type: error.code || "SYSTEM_FAILURE",
            message: error.message,
            stack: error.stack,
          },
        ],
      });

      throw error; // Re-throw to be handled by controller/caller
    }

    // 5. Create Order in Database
    const order = await Order.create({
      order_id,
      courier_partner,
      awb: result.awb,
      status: result.status,
      normalized_payload: orderData,
      raw_request_payload: result.raw_request,
      raw_response_payload: result.raw_response,
    });

    // 6. Record Initial Tracking History (append-only)
    await TrackingHistory.create({
      order_id,
      awb: result.awb,
      status: result.status,
      raw_payload: result.raw_response,
    });

    return order;
  } catch (error) {
    console.error(
      `[Order Creation Failed] Order ID: ${order_id}, Request ID: ${reqId}, Error: ${error.message}`,
    );
    throw error;
  }
};

/**
 * Tracks a shipment. Retrieves latest details from the courier and updates local DB if changed.
 */
exports.trackOrder = async (order_id, requestId = null) => {
  const reqId = requestId || uuidv4();

  // 1. Retrieve local order details
  const order = await Order.findOne({ order_id });
  if (!order) {
    throw new ValidationError(`Order with ID '${order_id}' not found.`);
  }

  if (order.status === ORDER_STATUS.FAILED) {
    return {
      order_id: order.order_id,
      status: ORDER_STATUS.FAILED,
      awb: null,
      history: [],
    };
  }

  const courierService = factory.getCourierService(order.courier_partner);

  // 2. Fetch latest status from courier with retry
  let trackingResult;
  try {
    trackingResult = await retryWithBackoff(
      () => courierService.trackShipment(order.awb),
      config.COURIER.RETRY_COUNT,
      config.COURIER.RETRY_DELAY,
    );
  } catch (error) {
    console.error(
      `[Courier API Failure] Track Order: ${order_id}, AWB: ${order.awb}, Request ID: ${reqId}, Error: ${error.message}`,
    );

    // Append error to order logs
    order.error_logs.push({
      request_id: reqId,
      error_type: error.code || "SYSTEM_FAILURE",
      message: `Tracking failed: ${error.message}`,
      stack: error.stack,
    });
    await order.save();

    throw error;
  }

  // 3. If status has changed, update Order and append to TrackingHistory
  if (trackingResult.status !== order.status) {
    order.status = trackingResult.status;
    order.raw_response_payload = trackingResult.raw_response;
    await order.save();

    await TrackingHistory.create({
      order_id,
      awb: order.awb,
      status: trackingResult.status,
      raw_payload: trackingResult.raw_response,
    });
  }

  // 4. Fetch entire tracking history from our local database to return
  const localHistory = await TrackingHistory.find({ order_id }).sort({
    created_at: 1,
  });

  return {
    order_id: order.order_id,
    courier_partner: order.courier_partner,
    awb: order.awb,
    status: order.status,
    history: localHistory.map((h) => ({
      status: h.status,
      updated_at: h.created_at,
      raw_payload: h.raw_payload,
    })),
  };
};

/**
 * Cancels an order with the courier.
 */
exports.cancelOrder = async (order_id, requestId = null) => {
  const reqId = requestId || uuidv4();

  // 1. Retrieve local order details
  const order = await Order.findOne({ order_id });
  if (!order) {
    throw new ValidationError(`Order with ID '${order_id}' not found.`);
  }

  if (order.status === ORDER_STATUS.CANCELLED) {
    return order;
  }

  if (order.status === ORDER_STATUS.DELIVERED) {
    throw new ValidationError(
      "Cannot cancel an order that has already been delivered.",
    );
  }

  if (order.status === ORDER_STATUS.FAILED) {
    order.status = ORDER_STATUS.CANCELLED;
    await order.save();
    return order;
  }

  const courierService = factory.getCourierService(order.courier_partner);

  // 2. Call courier cancel API with retry
  let cancelResult;
  try {
    cancelResult = await retryWithBackoff(
      () => courierService.cancelShipment(order.awb),
      config.COURIER.RETRY_COUNT,
      config.COURIER.RETRY_DELAY,
    );
  } catch (error) {
    console.error(
      `[Courier API Failure] Cancel Order: ${order_id}, AWB: ${order.awb}, Request ID: ${reqId}, Error: ${error.message}`,
    );

    order.error_logs.push({
      request_id: reqId,
      error_type: error.code || "SYSTEM_FAILURE",
      message: `Cancellation failed: ${error.message}`,
      stack: error.stack,
    });
    await order.save();

    throw error;
  }

  // 3. Update Order and Tracking History
  order.status = ORDER_STATUS.CANCELLED;
  order.raw_response_payload = cancelResult.raw_response;
  await order.save();

  await TrackingHistory.create({
    order_id,
    awb: order.awb,
    status: ORDER_STATUS.CANCELLED,
    raw_payload: cancelResult.raw_response,
  });

  return order;
};

/**
 * Process a batch of bulk orders concurrently.
 * Runs in the background and updates the Batch document.
 */
exports.createBulkOrders = async (batchId, ordersData) => {
  const batch = await Batch.findOne({ batch_id: batchId });
  if (!batch) return;

  batch.status = BATCH_STATUS.PROCESSING;
  await batch.save();

  // Process all orders concurrently using Promise.allSettled
  const promises = ordersData.map(async (orderData) => {
    const requestId = uuidv4();
    try {
      const result = await exports.createOrder(orderData, requestId);
      return {
        order_id: result.order_id,
        status: "SUCCESS",
        awb: result.awb,
        error: null,
      };
    } catch (error) {
      return {
        order_id: orderData.order_id || "UNKNOWN",
        status: "FAILURE",
        awb: null,
        error: error.message,
      };
    }
  });

  const settledResults = await Promise.allSettled(promises);

  let processed = 0;
  let successful = 0;
  let failed = 0;
  const finalResults = [];

  for (const result of settledResults) {
    processed++;
    if (result.status === "fulfilled") {
      const data = result.value;
      finalResults.push(data);
      if (data.status === "SUCCESS") {
        successful++;
      } else {
        failed++;
      }
    } else {
      // This case shouldn't theoretically happen as we try-catch internally, but added as safety
      failed++;
      finalResults.push({
        order_id: "UNKNOWN",
        status: "FAILURE",
        awb: null,
        error: result.reason?.message || "Unexpected rejection",
      });
    }
  }

  batch.status = BATCH_STATUS.COMPLETED;
  batch.processed_orders = processed;
  batch.successful_orders = successful;
  batch.failed_orders = failed;
  batch.results = finalResults;
  await batch.save();

  console.log(
    `[Batch Completed] Batch ID: ${batchId}, Total: ${processed}, Success: ${successful}, Fail: ${failed}`,
  );
};
