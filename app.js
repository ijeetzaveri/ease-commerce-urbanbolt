var express = require('express');
var path = require('path');
var cookieParser = require('cookie-parser');
var logger = require('morgan');
const { ValidationError } = require('express-validation');

const { connectDB } = require('./config/db');
const { AppError } = require('./utils/errors');
var indexRouter = require('./routes/index');

var app = express();

// Initialize DB Connection
connectDB().catch(err => {
    console.error('Failed to initialize database connection. Exiting...', err);
    process.exit(1);
});

app.use(logger('dev'));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

// Mount API routes
app.use('/api/v1', indexRouter);

// Global Error Handler
app.use((err, req, res, next) => {
    let statusCode = 500;
    let errorCode = 'INTERNAL_SERVER_ERROR';
    let errorMessage = err.message || 'Something went wrong on the server.';
    let details = [];

    // Check if error is validation error from express-validation
    if (err instanceof ValidationError) {
        statusCode = err.statusCode || 400;
        errorCode = 'VALIDATION_ERROR';
        errorMessage = 'Request validation failed.';
        
        // Extract Joi validation error details
        const detailsSource = err.details.body || err.details.query || err.details.params;
        if (Array.isArray(detailsSource)) {
            details = detailsSource.map(item => ({
                field: item.path.join('.'),
                message: item.message.replace(/"/g, '')
            }));
        } else {
            details = [err.details];
        }
    } 
    // Check if error is our custom application error
    else if (err instanceof AppError) {
        statusCode = err.statusCode;
        errorCode = err.code;
        errorMessage = err.message;
        details = err.details;
    } 
    // Other unexpected errors (e.g. database error, syntax error)
    else {
        console.error('[Unhandled Server Error]', err);
    }

    return res.status(statusCode).json({
        status: false,
        error: {
            code: errorCode,
            message: errorMessage,
            details: details
        }
    });
});

module.exports = app;
