const Joi = require("joi");

module.exports.listingSchema = Joi.object({
    listing: Joi.object({
        title: Joi.string().required().max(100),
        description: Joi.string().required().max(500),
        location: Joi.string().required().max(100),
        country: Joi.string().required().max(50),
        price: Joi.number().required().min(0).max(1000000),
        image: Joi.string().allow("", null),
        category: Joi.string()
            .valid(
                "Trending",
                "Rooms",
                "Iconic Cities",
                "Castles",
                "Amazing Pools",
                "Farms",
                "Arctic",
                "Homes",
                "Bed & breakfasts",
                "Boats"
            )
            .required(),
    }).required(),
});

module.exports.reviewSchema = Joi.object({
    review: Joi.object({
        rating: Joi.number().required().min(1).max(5),
        comment: Joi.string().required().min(1).max(500),
    }).required(),
});

module.exports.bookingSchema = Joi.object({
    listingId: Joi.string().required(),
    checkIn: Joi.any(),
    checkOut: Joi.any(),
    guests: Joi.number().required().min(1).max(10),
    guestName: Joi.string().allow("", null).max(100),
    guestEmail: Joi.string().allow("", null),
    guestPhone: Joi.string().allow("", null),
    message: Joi.string().allow("", null).max(500),
});

module.exports.signupSchema = Joi.object({
    username: Joi.string().required().min(3).max(30).pattern(/^[a-zA-Z0-9_]+$/),
    email: Joi.string().required().email(),
    password: Joi.string().required().min(6).max(128),
});

module.exports.guestInfoSchema = Joi.object({
    bookingId: Joi.string().required(),
    checkIn: Joi.any(),
    checkOut: Joi.any(),
    guests: Joi.any(),
    guestName: Joi.string().required().min(2).max(100),
    guestEmail: Joi.string().required().email(),
    guestPhone: Joi.string().required().pattern(/^[0-9]{10}$/),
    message: Joi.string().allow("", null).max(500),
});