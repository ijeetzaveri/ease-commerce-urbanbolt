require('dotenv').config();

exports.config = {
    PORT: process.env.PORT || 3000,
    DB_CONNECTION_STRING: process.env.DB_CONNECTION_STRING || 'mongodb://127.0.0.1:27017/ease-commerce',
    URBANEBOLT: {
        BASE_URL: process.env.URBANEBOLT_BASE_URL || 'https://uat.urbanebolt.in',
        USERNAME: process.env.URBANEBOLT_USERNAME || '',
        PASSWORD: process.env.URBANEBOLT_PASSWORD || '',
        CUSTOMER_CODE: process.env.URBANEBOLT_CUSTOMER_CODE || 'UEBCUS0008'
    },
    COURIER: {
        RETRY_COUNT: parseInt(process.env.COURIER_RETRY_COUNT, 10) || 3,
        RETRY_DELAY: parseInt(process.env.COURIER_RETRY_DELAY, 10) || 1000,
        TIMEOUT: parseInt(process.env.COURIER_TIMEOUT, 10) || 10000
    }
};

// Expose newConfig to align with user-product-demo structure
exports.newConfig = {
    DB_CONNECTION_STRING: process.env.DB_CONNECTION_STRING || 'mongodb://127.0.0.1:27017/ease-commerce'
};
