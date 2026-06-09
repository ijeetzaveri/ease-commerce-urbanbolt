# Architecture & Design Document: E-Commerce Logistics Backend

This document details the architectural layout, design patterns, database design, and key engineering trade-offs of the Ease Commerce Logistics platform.

---

## 1. System Architecture

The service employs a layered architectural style designed for maximum decoupling, high testability, and clear separation of concerns.

```mermaid
graph TD
    Client[Client / Frontend]
    Route[Routes Layer]
    Ctrl[Controllers Layer]
    Service[Business Service Layer]
    Factory[Courier Factory]
    DriverBase[Base Courier Service]
    UrbaneBolt[UrbaneBolt Driver]
    OtherDriver[Other Courier Drivers...]
    Db[(MongoDB Database)]
    External[External Courier APIs]

    Client -->|HTTP Request| Route
    Route --> Ctrl
    Ctrl --> Service
    Service --> Factory
    Factory -->|Resolves| DriverBase
    DriverBase <|-- UrbaneBolt
    DriverBase <|-- OtherDriver
    Service -->|Persists Data| Db
    UrbaneBolt -->|HTTP Calls with Retry| External
```

### Layer Descriptions
1. **Routes Layer (`routes/`)**: Mounts REST resources, parses parameters, and invokes validated controller actions using Joi schemas.
2. **Controllers Layer (`controllers/`)**: Manages HTTP request orchestration, generates transaction UUIDs, sends immediate HTTP response statuses (such as `202 Accepted` for async batch creation), and captures/bubbles errors to the Global Error Handler.
3. **Business Service Layer (`services/order.js`)**: Coordinates core business workflows (e.g. tracking updates, single order creation, background bulk processing), retry logic, database operations, and logs errors to database audit collections.
4. **Courier Driver Layer (`services/courier/`)**: Contains pluggable drivers implementing specific courier protocols (authenticating, mapping internal unified contracts to proprietary partner payloads, and parsing tracking structures).

---

## 2. Design Patterns Used

To achieve a decoupling rate where new carrier integrations require **zero modifications** to the existing core, we combined three primary patterns:

### A. Factory Pattern (Registry-Based Dynamic Factory)
Located in `services/courier/factory.js`, this class scans its directory on startup, ignoring abstract components (like `base.js` and `factory.js`). It dynamically registers all found modules (e.g., `urbanebolt.js` is registered as `"urbanebolt"`).
* **Why**: Completely eliminates static `if-else` or `switch` blocks for resolving providers.

### B. Strategy Pattern
The `BaseCourierService` acts as the strategy interface. All courier drivers (e.g., `UrbaneBoltService`) must subclass it and implement three key strategy methods:
- `createShipment(normalizedPayload)`
- `trackShipment(awb)`
- `cancelShipment(awb)`
* **Why**: Guarantees that the Business Service layer calls a standardized API interface regardless of which specific courier strategy is resolved.

### C. Adapter Pattern
Third-party courier APIs have wildly differing payloads (e.g., UrbaneBolt uses `consName`, `consAddress`, and `pieces`, while another courier might use `consignee_name`, `consignee_address_1`, and `quantity`).
* **Why**: The courier service functions as an adapter. It transforms the unified schema to the partner's API requirements and maps response errors or statuses back to normalized platform definitions (such as mapping courier-specific tracking terms to `IN_TRANSIT` or `DELIVERED`).

---

## 3. Database Schema Design

We use MongoDB (via Mongoose) to manage persistence. There are three key collections:

### A. `orders` Collection
Stores metadata for individual shipments, logs request-response history, and keeps track of courier payloads for debugging and auditing.

| Field Name | Type | Key/Index | Description |
| :--- | :--- | :--- | :--- |
| `order_id` | String | Unique Index | Auto-generated in sequence (e.g. `EASE_ORDER_0001`, `EASE_ORDER_0002`) |
| `courier_partner` | String | Index | Courier partner resolved (e.g. `'urbanebolt'`) |
| `awb` | String | Index | Air Waybill tracking code |
| `status` | String | Index | Status: `CREATED`, `PICKED_UP`, `IN_TRANSIT`, `DELIVERED`, `CANCELLED`, `FAILED` |
| `normalized_payload` | Mixed | None | Complete input JSON request payload |
| `raw_request_payload`| Mixed | None | Raw request body dispatched to courier |
| `raw_response_payload`| Mixed | None | Raw response body returned from courier |
| `error_logs` | Array | None | Array of request-based exceptions and stack traces |

### B. `counters` Collection
Stores sequence counters for auto-incrementing fields.

| Field Name | Type | Key/Index | Description |
| :--- | :--- | :--- | :--- |
| `id` | String | Unique Index | Identifier of the counter sequence (e.g., `'order_id'`) |
| `seq` | Number | None | The current incremented sequence number |

### C. `tracking_histories` Collection
An **append-only** audit trail logging every state transition of a shipment.

| Field Name | Type | Key/Index | Description |
| :--- | :--- | :--- | :--- |
| `order_id` | String | Index | Order ID reference |
| `awb` | String | Index | Air Waybill tracking code |
| `status` | String | None | Status assigned at this timeline point |
| `raw_payload` | Mixed | None | Raw partner response payload received at checkpoint |
| `created_at` | Date | None | Checkpoint creation timestamp |

### D. `batches` Collection
Tracks the progress and results of asynchronous bulk processing requests.

| Field Name | Type | Key/Index | Description |
| :--- | :--- | :--- | :--- |
| `batch_id` | String | Unique Index | Batch identifier returned to the user |
| `status` | String | Index | Status: `PENDING`, `PROCESSING`, `COMPLETED`, `FAILED` |
| `total_orders` | Number | None | Total count of orders in batch |
| `processed_orders` | Number | None | Count of completed operations (success + failure) |
| `successful_orders` | Number | None | Count of successful shipments |
| `failed_orders` | Number | None | Count of failed shipments |
| `results` | Array | None | Log detailing status, AWB, or error message per order |

---

## 4. Engineering Trade-offs

### A. Async In-Memory Processing vs. Message Queue (MQ)
* **Approach**: We use `setImmediate` and `Promise.allSettled` to execute bulk order requests concurrently in the background.
* **Trade-off**:
  - *Pros*: Extremely lightweight; requires zero external server dependencies (like RabbitMQ or Redis), reducing infrastructure complexity.
  - *Cons*: If the Node.js server crashes during background execution, pending bulk orders are lost. For high-scale production, this should be migrated to a durable task runner like BullMQ or a message broker.

### B. In-Memory Auth Token Cache vs. Shared Redis Store
* **Approach**: Access tokens from the courier are cached in-memory inside the service module.
* **Trade-off**:
  - *Pros*: Fast, simple, and avoids extra database reads for every API request.
  - *Cons*: Non-distributed. In a multi-instance/clustered deployment behind a load balancer, each server process will fetch and maintain its own access token. This can lead to courier-side rate limiting or redundant auth requests.

### C. Embedded Error Logs vs. Separate Logging Table
* **Approach**: Shipment-specific errors are appended inside an `error_logs` array on the `Order` document.
* **Trade-off**:
  - *Pros*: Enables immediate correlation of errors with their respective order when querying `/orders/:order_id`.
  - *Cons*: MongoDB has a document size limit of 16MB. If an order repeatedly fails tracking checks over several weeks, the document size could balloon. We offset this by only logging transient errors and keeping payload sizes small.
