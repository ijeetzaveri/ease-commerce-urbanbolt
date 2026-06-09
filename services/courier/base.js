/**
 * Base class representing a pluggable courier partner integration.
 * All concrete courier integrations (e.g. UrbaneBolt, Delhivery) must extend this class.
 */
class BaseCourierService {
    /**
     * Create a shipment with the courier partner.
     * @param {Object} normalizedPayload - Our unified internal order format.
     * @returns {Promise<Object>} Normalized shipment response.
     * @throws {Error} If method is not implemented or api call fails.
     */
    async createShipment(normalizedPayload) {
        throw new Error('Method createShipment() must be implemented.');
    }

    /**
     * Track a shipment using the AWB number.
     * @param {String} awb - The AWB tracking number.
     * @returns {Promise<Object>} Normalized tracking response.
     * @throws {Error} If method is not implemented or api call fails.
     */
    async trackShipment(awb) {
        throw new Error('Method trackShipment() must be implemented.');
    }

    /**
     * Cancel a shipment using the AWB number.
     * @param {String} awb - The AWB tracking number.
     * @returns {Promise<Object>} Normalized cancellation response.
     * @throws {Error} If method is not implemented or api call fails.
     */
    async cancelShipment(awb) {
        throw new Error('Method cancelShipment() must be implemented.');
    }
}

module.exports = BaseCourierService;
