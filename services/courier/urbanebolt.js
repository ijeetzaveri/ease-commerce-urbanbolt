const axios = require('axios');
const BaseCourierService = require('./base');
const { CourierError, SystemFailureError } = require('../../utils/errors');
const { config } = require('../../config');
const { ORDER_STATUS, PAYMENT_MODE } = require('../../utils/constants');

// In-memory token store shared across instances of UrbaneBoltService
let cachedToken = null;
let tokenExpiry = null;

class UrbaneBoltService extends BaseCourierService {
    constructor() {
        super();
        this.baseUrl = config.URBANEBOLT.BASE_URL;
        this.username = config.URBANEBOLT.USERNAME;
        this.password = config.URBANEBOLT.PASSWORD;
        this.customerCode = config.URBANEBOLT.CUSTOMER_CODE;
        this.timeout = config.COURIER.TIMEOUT;
    }

    /**
     * Authenticates with UrbaneBolt and fetches a new token.
     * Caches the token in memory.
     */
    async getAuthToken() {
        try {
            const response = await axios({
                method: 'POST',
                url: `${this.baseUrl}/api/v1/auth/getToken/`,
                data: {
                    username: this.username,
                    password: this.password
                },
                headers: {
                    'Content-Type': 'application/json'
                },
                timeout: this.timeout
            });

            const data = response.data;
            const token = data.access_token || data.token || data.accessToken || (data.data && data.data.token);
            
            if (!token) {
                throw new Error('No token found in response payload.');
            }

            cachedToken = token;
            // Set arbitrary expiration to 1 hour (UrbaneBolt UAT doesn't explicitly state TTL but 1hr is standard)
            tokenExpiry = Date.now() + 3600 * 1000;
            return cachedToken;
        } catch (error) {
            console.error('UrbaneBolt Authentication failed:', error.message);
            throw new CourierError(
                'Courier authentication failure: Unable to obtain access token.',
                error.response ? [error.response.data] : [error.message]
            );
        }
    }

    /**
     * Helper to retrieve a valid auth token.
     */
    async _getValidToken() {
        if (!cachedToken || !tokenExpiry || Date.now() >= tokenExpiry) {
            return await this.getAuthToken();
        }
        return cachedToken;
    }

    /**
     * Sends an HTTP request to the UrbaneBolt API with auto re-authentication and retry logic.
     */
    async _request(method, url, data = null, queryParams = null, isRetry = false) {
        const token = await this._getValidToken();

        const axiosConfig = {
            method,
            url: `${this.baseUrl}${url}`,
            data,
            params: queryParams,
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
            },
            timeout: this.timeout
        };

        try {
            return await axios(axiosConfig);
        } catch (error) {
            const status = error.response ? error.response.status : null;
            
            // Auto re-authenticate and retry ONCE if token is expired (401 / 403)
            if ((status === 401 || status === 403) && !isRetry) {
                console.warn('UrbaneBolt API returned unauthorized. Re-authenticating and retrying...');
                // Clear cache and fetch fresh token
                cachedToken = null;
                tokenExpiry = null;
                return await this._request(method, url, data, queryParams, true);
            }

            // Map 4xx error codes to CourierError, 5xx/network to SystemFailureError
            if (status && status >= 400 && status < 500) {
                const responseData = error.response.data;
                const errorMsg = responseData.message || responseData.detail || error.message;
                throw new CourierError(`Courier API Error: ${errorMsg}`, [responseData]);
            } else {
                throw new SystemFailureError(
                    `Courier service unavailable (Status: ${status || 'Network Error'}): ${error.message}`,
                    error.response ? [error.response.data] : [error.message]
                );
            }
        }
    }

    /**
     * Maps UrbaneBolt statuses to platform normalized statuses.
     */
    _mapStatus(courierStatus) {
        if (!courierStatus) return ORDER_STATUS.CREATED;
        const statusStr = String(courierStatus).toUpperCase();
        if (statusStr.includes('DELIVERED')) return ORDER_STATUS.DELIVERED;
        if (statusStr.includes('CANCEL') || statusStr.includes('RTO') || statusStr.includes('RETURN')) return ORDER_STATUS.CANCELLED;
        if (statusStr.includes('TRANSIT') || statusStr.includes('DISPATCH') || statusStr.includes('SHIPPED') || statusStr.includes('OUT_FOR_DELIVERY')) return ORDER_STATUS.IN_TRANSIT;
        if (statusStr.includes('PICK') || statusStr.includes('COLLECT')) return ORDER_STATUS.PICKED_UP;
        if (statusStr.includes('FAIL')) return ORDER_STATUS.FAILED;
        return ORDER_STATUS.CREATED;
    }

    /**
     * Create order shipment.
     */
    async createShipment(normalizedPayload) {
        // Map normalized payload to UrbaneBolt payload format
        const ubOrder = {
            customerCode: this.customerCode,
            orderNumber: normalizedPayload.order_id,
            declaredValue: normalizedPayload.declared_value,
            itemDescription: normalizedPayload.item_description,
            collectableValue: normalizedPayload.collectable_value,
            height: normalizedPayload.dimensions.height,
            length: normalizedPayload.dimensions.length,
            breadth: normalizedPayload.dimensions.breadth,
            pieces: normalizedPayload.item_quantity || 1,
            weight: normalizedPayload.weight,
            serviceType: normalizedPayload.service_type || 'SDD',
            payMode: normalizedPayload.payment_mode === PAYMENT_MODE.COD ? 'COD' : 'PPD',
            
            // Shipper Info
            shprName: normalizedPayload.shipper.name,
            shprAddress: normalizedPayload.shipper.address,
            shprCity: normalizedPayload.shipper.city,
            shprState: normalizedPayload.shipper.state,
            shprCountry: normalizedPayload.shipper.country || 'INDIA',
            shprPincode: normalizedPayload.shipper.pincode,
            shprMobile: normalizedPayload.shipper.mobile,
            shprEmail: normalizedPayload.shipper.email,
            shprAddressType: normalizedPayload.shipper.address_type || 'Seller',

            // Consignee Info
            consName: normalizedPayload.consignee.name,
            consAddress: normalizedPayload.consignee.address,
            consCity: normalizedPayload.consignee.city,
            consState: normalizedPayload.consignee.state,
            consCountry: normalizedPayload.consignee.country || 'INDIA',
            consPincode: normalizedPayload.consignee.pincode,
            consMobile: normalizedPayload.consignee.mobile,
            consEmail: normalizedPayload.consignee.email,
            consAddressType: normalizedPayload.consignee.address_type || 'Home',

            // Return Info (fallback to Shipper)
            rtnName: normalizedPayload.return_address?.name || normalizedPayload.shipper.name,
            rtnAddress: normalizedPayload.return_address?.address || normalizedPayload.shipper.address,
            rtnCity: normalizedPayload.return_address?.city || normalizedPayload.shipper.city,
            rtnState: normalizedPayload.return_address?.state || normalizedPayload.shipper.state,
            rtnCountry: normalizedPayload.return_address?.country || normalizedPayload.shipper.country || 'INDIA',
            rtnPincode: normalizedPayload.return_address?.pincode || normalizedPayload.shipper.pincode,
            rtnMobile: normalizedPayload.return_address?.mobile || normalizedPayload.shipper.mobile,
            rtnEmail: normalizedPayload.return_address?.email || normalizedPayload.shipper.email,
            rtnAddressType: normalizedPayload.return_address?.address_type || 'Seller',

            // Invoice Info
            invoiceNumber: normalizedPayload.invoice.number,
            invoiceDate: normalizedPayload.invoice.date,
            invoiceValue: normalizedPayload.invoice.value,
            itemQuantity: normalizedPayload.item_quantity
        };

        // UrbaneBolt endpoint expects an array of orders
        const reqPayload = [ubOrder];

        const response = await this._request('POST', '/api/v1/services/manifest/', reqPayload);
        const resData = response.data;

        // Parse result. UrbaneBolt returns successResponse and errorResponse lists
        let shipmentResult = null;
        if (resData && Array.isArray(resData.successResponse) && resData.successResponse.length > 0) {
            shipmentResult = resData.successResponse[0];
        } else if (resData && Array.isArray(resData.errorResponse) && resData.errorResponse.length > 0) {
            const errDetail = resData.errorResponse[0];
            throw new CourierError(
                errDetail.errorMsg || errDetail.message || 'Courier failed to process shipment',
                resData.errorResponse
            );
        } else if (Array.isArray(resData)) {
            shipmentResult = resData[0];
        } else if (resData && Array.isArray(resData.data)) {
            shipmentResult = resData.data[0];
        } else {
            shipmentResult = resData;
        }

        if (!shipmentResult) {
            throw new CourierError('Empty response received from UrbaneBolt.', [resData]);
        }

        // Validate response success. Some endpoints return a status field indicating result
        const isFailed = shipmentResult.status === 'FAILED' || shipmentResult.status === 'Failed' || shipmentResult.success === false || shipmentResult.error;
        if (isFailed) {
            throw new CourierError(
                shipmentResult.message || shipmentResult.error || shipmentResult.errorMsg || 'Courier failed to process shipment',
                [shipmentResult]
            );
        }

        const awb = shipmentResult.awb || shipmentResult.awbNumber || shipmentResult.trackingNumber;
        if (!awb) {
            throw new CourierError('AWB tracking number not returned by UrbaneBolt.', [shipmentResult]);
        }

        return {
            success: true,
            awb: String(awb),
            status: ORDER_STATUS.CREATED,
            raw_request: reqPayload,
            raw_response: resData
        };
    }

    /**
     * Track order shipment.
     */
    async trackShipment(awb) {
        const response = await this._request('GET', '/api/v1/services/tracking-pub/', null, { awb });
        const resData = response.data;

        let trackingInfo = null;
        if (Array.isArray(resData)) {
            trackingInfo = resData[0];
        } else if (resData && Array.isArray(resData.data)) {
            trackingInfo = resData.data[0];
        } else {
            trackingInfo = resData;
        }

        if (!trackingInfo) {
            throw new CourierError('No tracking information found for the provided AWB.', [resData]);
        }

        // Map status
        const rawStatus = trackingInfo.status || trackingInfo.shipmentStatus || trackingInfo.current_status;
        const normalizedStatus = this._mapStatus(rawStatus);

        return {
            status: normalizedStatus,
            raw_response: resData,
            history: trackingInfo.history || trackingInfo.scans || trackingInfo.travel_history || []
        };
    }

    /**
     * Cancel order shipment.
     */
    async cancelShipment(awb) {
        // UrbaneBolt cancel API expects: {"awbs": "200000001170"}
        const reqPayload = { awbs: String(awb) };
        const response = await this._request('POST', '/api/v1/services/cancel/', reqPayload);
        const resData = response.data;

        let cancelInfo = null;
        if (Array.isArray(resData)) {
            cancelInfo = resData[0];
        } else if (resData && Array.isArray(resData.data)) {
            cancelInfo = resData.data[0];
        } else {
            cancelInfo = resData;
        }

        const isFailed = cancelInfo && (cancelInfo.status === 'FAILED' || cancelInfo.success === false || cancelInfo.error);
        if (isFailed) {
            throw new CourierError(
                cancelInfo.message || cancelInfo.error || 'Courier failed to cancel shipment',
                [resData]
            );
        }

        return {
            success: true,
            status: ORDER_STATUS.CANCELLED,
            raw_response: resData
        };
    }
}

module.exports = UrbaneBoltService;
