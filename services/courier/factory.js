const fs = require('fs');
const path = require('path');
const { UnknownCourierError } = require('../../utils/errors');

const registry = {};


/**
 * Dynamically loads and registers all courier integrations found in this directory.
 * Excludes helper files (base.js, factory.js) and hidden files.
 */
const loadCouriers = () => {
    try {
        const files = fs.readdirSync(__dirname);
        for (const file of files) {
            if (file === 'base.js' || file === 'factory.js' || file.startsWith('.') || !file.endsWith('.js')) {
                continue;
            }
            const name = path.basename(file, '.js').toLowerCase();
            try {
                const ServiceClass = require(path.join(__dirname, file));
                registry[name] = ServiceClass;
                console.log(`Successfully registered courier partner: ${name}`);
            } catch (error) {
                console.error(`Failed to load courier partner from file ${file}:`, error);
            }
        }
    } catch (err) {
        console.error('Error scanning courier directory:', err);
    }
};

// Perform initial directory scan
loadCouriers();

/**
 * Gets an instance of the requested courier service.
 * @param {String} partnerName - Name of the courier partner (case-insensitive).
 * @returns {BaseCourierService} An instance of a concrete courier service.
 * @throws {Error} If courier partner is not supported.
 */
exports.getCourierService = (partnerName) => {
    if (!partnerName) {
        const error = new Error('Courier partner identifier is required.');
        error.code = 'VALIDATION_ERROR';
        throw error;
    }
    
    const ServiceClass = registry[partnerName.toLowerCase()];
    if (!ServiceClass) {
        throw new UnknownCourierError(
            `Unsupported courier partner: '${partnerName}'`,
            Object.keys(registry)
        );
    }
    
    return new ServiceClass();
};

/**
 * Retrieves the list of currently supported courier partners.
 * @returns {String[]} Array of supported courier partner names.
 */
exports.getSupportedCouriers = () => {
    return Object.keys(registry);
};
