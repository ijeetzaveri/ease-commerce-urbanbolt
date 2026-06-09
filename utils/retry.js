const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Executes a function and retries it with exponential backoff if it fails due to retryable network/timeout/5xx issues.
 * @param {Function} fn - The async function to run.
 * @param {Number} retries - Number of total retries allowed.
 * @param {Number} delay - Initial delay in ms.
 * @param {Number} backoffFactor - Multiplier for delay after each retry.
 * @returns {Promise<any>} Response from the function.
 */
exports.retryWithBackoff = async (fn, retries = 3, delay = 1000, backoffFactor = 2) => {
    let currentAttempt = 0;
    while (true) {
        try {
            return await fn();
        } catch (error) {
            currentAttempt++;
            
            // Check if error is retryable
            let isRetryable = false;
            
            if (!error.response) {
                // Network error (e.g. DNS failure, connection refused, no response received)
                isRetryable = true;
            } else if (error.response.status >= 500) {
                // Server errors are retryable
                isRetryable = true;
            } else if (error.code === 'ECONNABORTED' || error.message.includes('timeout')) {
                // Timeout is retryable
                isRetryable = true;
            }

            if (!isRetryable || currentAttempt >= retries) {
                throw error;
            }

            const currentDelay = delay * Math.pow(backoffFactor, currentAttempt - 1);
            console.warn(`[Retry Warning] Courier API call failed. Attempt ${currentAttempt}/${retries}. Retrying in ${currentDelay}ms. Error: ${error.message}`);
            await sleep(currentDelay);
        }
    }
};
