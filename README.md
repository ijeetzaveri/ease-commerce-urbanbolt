# E-Commerce Logistics Platform Backend

This backend service implements a unified, courier-agnostic logistics API for an e-commerce platform. It provides a pluggable driver-based architecture to integrate with multiple courier partners seamlessly, starting with **UrbaneBolt** as the first concrete integration.

---

## 📖 Table of Contents

- [Key Features](#-key-features)
- [System Design & Architecture](#-system-design--architecture)
- [Setup & Running Guide](#-setup--running-guide)
  - [Prerequisites](#prerequisites)
  - [Environment Variables](#environment-variables)
  - [Installation](#installation)
  - [Start Server](#start-server)
- [Running Integration Tests](#-running-integration-tests)
- [How to Add a New Courier Partner](#-how-to-add-a-new-courier-partner)
- [API & Design Documentation](#-api--design-documentation)

---

## ✨ Key Features

1. **Pluggable Driver Architecture**: Dynamic registry auto-detects and loads courier services under `services/courier/`. Adding a new courier requires **zero modifications** to existing controllers, services, models, or routes.
2. **Unified REST API**: Consumers interact with a single normalized request/response payload structure. The courier-specific mappings are encapsulated inside the courier drivers.
3. **Order & Tracking Persistence**: Every order is stored with complete raw request/response logs for auditing. Status changes are stored in an append-only `TrackingHistory` collection.
4. **High-Performance Bulk Creation (100 Orders)**: Process up to 100 orders concurrently in the background using `Promise.allSettled`. Returns a `batch_id` immediately to keep the server responsive.
5. **Robust Error Handling**: Centralized global error handling with a normalized error response format. Handles automated token re-authentication and exponential backoff retries for transient connection errors (5xx/network/timeouts).

---

## 🏗️ System Design & Architecture

The project follows a decoupled layered architecture:

- **Routes**: Defines endpoints and maps validations.
- **Controllers**: Handles request extraction and coordinates responses.
- **Services**: Orchestrates database actions, retry policies, and resolves third-party adapters.
- **Drivers**: Pluggable courier-specific implementation files (e.g., `urbanebolt.js`) that extend the `BaseCourierService` class.

For a detailed look at the software architecture, design patterns, database schemas, and engineering trade-offs, please read the [DESIGN.md](file:///Users/jeetzaveri/Desktop/ease-commerce-urbenbolt/DESIGN.md) document.

---

## 🚀 Setup & Running Guide

### Prerequisites

- **Node.js**: Version 18 or higher.
- **MongoDB**: A running instance of MongoDB on your system.

### Environment Variables

Configure your database connections and courier credentials in a `.env` file at the root of the project. A [.env.example](file:///Users/jeetzaveri/Desktop/ease-commerce-urbenbolt/.env.example) template is provided for reference:

```ini
PORT=3000
DB_CONNECTION_STRING=mongodb://127.0.0.1:27017/ease-commerce

# UrbaneBolt Credentials
URBANEBOLT_BASE_URL=https://uat.urbanebolt.in
URBANEBOLT_USERNAME=info@urbanebolt.com
URBANEBOLT_PASSWORD=EKIcygsLVV5RCtPZ
URBANEBOLT_CUSTOMER_CODE=UEBCUS0008

# Retry & Timeout Configurations
COURIER_RETRY_COUNT=3
COURIER_RETRY_DELAY=1000
COURIER_TIMEOUT=10000
```

### Installation

1. Clone the repository and navigate to the project directory.
2. Install dependencies:
   ```bash
   npm install
   ```

### Start Server

Start the Express server using the NPM start script:

```bash
npm start
```

The server will boot and run on `http://127.0.0.1:3000`.

---

## 🔌 How to Add a New Courier Partner

To onboard a new courier partner (e.g., Delhivery), follow these steps:

1. Create a new file named `delhivery.js` in the [services/courier/](file:///Users/jeetzaveri/Desktop/ease-commerce-urbenbolt/services/courier/) directory.
2. Extend the base class [BaseCourierService](file:///Users/jeetzaveri/Desktop/ease-commerce-urbenbolt/services/courier/base.js) and implement the three strategy methods:

```javascript
const BaseCourierService = require("./base");

class DelhiveryService extends BaseCourierService {
  /**
   * Maps internal unified contract to partner API and dispatches request.
   * @returns {Promise<Object>} normalized result { success, awb, status, raw_request, raw_response }
   */
  async createShipment(normalizedPayload) {
    // 1. Map normalizedPayload to Delhivery API contract
    // 2. Fetch auth token & trigger Delhivery API call
    // 3. Return standardized payload
  }

  /**
   * Fetches tracking details for a specific AWB.
   * @returns {Promise<Object>} normalized tracking result { status, raw_response, history }
   */
  async trackShipment(awb) {
    // Call Delhivery tracking endpoint and map statuses
  }

  /**
   * Cancels shipment with the partner.
   * @returns {Promise<Object>} normalized cancel result { success, status, raw_response }
   */
  async cancelShipment(awb) {
    // Call Delhivery cancellation endpoint
  }
}

module.exports = DelhiveryService;
```

3. **That's it!** The registry class in [factory.js](file:///Users/jeetzaveri/Desktop/ease-commerce-urbenbolt/services/courier/factory.js) automatically registers the new provider on application start under the lowercase identifier `"delhivery"`. No other file changes are needed.

---

## 📄 API & Design Documentation

For complete APIs information and sample requests, check the documents below:

- **Postman Collection**: [docs/ease_commerce_postman_collection.json](file:///Users/jeetzaveri/Desktop/ease-commerce-urbenbolt/docs/ease_commerce_postman_collection.json)
- **Architecture, Schemas, & Trade-offs**: [DESIGN.md](file:///Users/jeetzaveri/Desktop/ease-commerce-urbenbolt/DESIGN.md)
