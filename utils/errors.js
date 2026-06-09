class AppError extends Error {
    constructor(message, statusCode, code, details = []) {
        super(message);
        this.statusCode = statusCode;
        this.code = code;
        this.details = details;
        Error.captureStackTrace(this, this.constructor);
    }
}

class ValidationError extends AppError {
    constructor(message, details = []) {
        super(message || 'Validation Failed', 400, 'VALIDATION_ERROR', details);
    }
}

class UnknownCourierError extends AppError {
    constructor(message, supportedCouriers = []) {
        super(message || 'Unknown courier partner', 400, 'UNKNOWN_COURIER', supportedCouriers);
    }
}

class CourierError extends AppError {
    constructor(message, details = []) {
        super(message || 'Courier API Error', 400, 'COURIER_API_ERROR', details);
    }
}

class SystemFailureError extends AppError {
    constructor(message, details = []) {
        super(message || 'Courier Connection Failure', 502, 'SYSTEM_FAILURE', details);
    }
}

module.exports = {
    AppError,
    ValidationError,
    UnknownCourierError,
    CourierError,
    SystemFailureError
};
