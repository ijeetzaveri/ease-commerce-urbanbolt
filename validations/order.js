const { Joi } = require('express-validation');
const { PAYMENT_MODE, SERVICE_TYPE } = require('../utils/constants');

const shipperConsigneeSchema = Joi.object({
    name: Joi.string().required(),
    address: Joi.string().required(),
    city: Joi.string().required(),
    state: Joi.string().required(),
    country: Joi.string().default('INDIA'),
    pincode: Joi.alternatives().try(Joi.string(), Joi.number()).required(),
    mobile: Joi.alternatives().try(Joi.string(), Joi.number()).required(),
    email: Joi.string().email().required(),
    address_type: Joi.string().optional()
});

const singleOrderBodySchema = Joi.object({
    courier_partner: Joi.string().required(),
    declared_value: Joi.number().min(0).required(),
    item_description: Joi.string().required(),
    collectable_value: Joi.number().min(0).required(),
    dimensions: Joi.object({
        length: Joi.number().min(0).required(),
        breadth: Joi.number().min(0).required(),
        height: Joi.number().min(0).required()
    }).required(),
    weight: Joi.number().min(0).required(),
    service_type: Joi.string().valid(...Object.values(SERVICE_TYPE)).default(SERVICE_TYPE.SDD),
    payment_mode: Joi.string().valid(...Object.values(PAYMENT_MODE)).required(),
    shipper: shipperConsigneeSchema.required(),
    consignee: shipperConsigneeSchema.required(),
    return_address: shipperConsigneeSchema.optional(),
    invoice: Joi.object({
        date: Joi.string().regex(/^\d{4}-\d{2}-\d{2}$/).required(), // YYYY-MM-DD
        value: Joi.number().min(0).required()
    }).required(),
    item_quantity: Joi.number().integer().min(1).default(1)
});

exports.createOrderSchema = {
    body: singleOrderBodySchema
};

exports.bulkOrderSchema = {
    body: Joi.array().items(singleOrderBodySchema).min(1).max(100).required()
};
