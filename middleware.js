const Listing=require("./models/listing");
const Review=require("./models/review");
const Notification = require("./models/notification");

const ExpressError=require("./utils/ExpressError.js");

const {listingSchema,reviewSchema,bookingSchema,signupSchema,guestInfoSchema}=require("./schema.js");

const multer = require("multer");
const { storage } = require("./cloudConfig");


// Multer upload with size limit (5MB) and file type filter
const upload = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
    fileFilter: (req, file, cb) => {
        if (file.mimetype.startsWith("image/")) {
            cb(null, true);
        } else {
            cb(new ExpressError(400, "Only image files (jpg, jpeg, png, webp) are allowed!"), false);
        }
    }
});

//ISLoggedIn Middleware
module.exports.isLoggedIn=(req,res,next) =>{
    if(!req.isAuthenticated()){
        req.session.redirectUrl=req.originalUrl;
        req.flash("error","You must be logged in!");
        return res.redirect("/login");
    }
    next();
};

//Redirect URL store in locals
module.exports.saveRedirectUrl=(req,res,next) =>{
    if(req.session.redirectUrl){
        res.locals.redirectUrl=req.session.redirectUrl;
    }
    next();
};

//IsOwner of Listing Middleware
module.exports.isOwner=async(req,res,next) =>{
    let {id}=req.params;
    let listing=await Listing.findById(id);
    if (!listing) {
        req.flash("error", "Listing not found!");
        return res.redirect("/listings");
    }
    if(!listing.owner.equals(res.locals.currUser._id)){
        req.flash("error","You are not the owner of this listing.");
        return res.redirect(`/listings/${id}`);
    }
    next();
};

//Review Auther Middleware
module.exports.isreviewAuthor=async(req,res,next) =>{
    let {id,reviewId}=req.params;
    let review=await Review.findById(reviewId);
    if (!review) {
        req.flash("error", "Review not found!");
        return res.redirect(`/listings/${id}`);
    }
    if(!review.author.equals(res.locals.currUser._id)){
        req.flash("error","You are not the author of this review.");
        return res.redirect(`/listings/${id}`);
    }
    next();
};

//Joi Valdidation/Server-side Validation for Listing data
module.exports.validateListing=(req,res,next)=>{
  let {error}=listingSchema.validate(req.body);
  if(error){
    let errmsg=error.details.map((el) => el.message).join(" ");
    throw new ExpressError(400,errmsg);
  }else{
    next();
  }
};

//Joi Valdidation/Server-side Validation for Review data
module.exports.validateReview=(req,res,next)=>{
  let {error}=reviewSchema.validate(req.body);
  if(error){
    let errmsg=error.details.map((el) => el.message).join(" ");
    throw new ExpressError(400,errmsg);
  }else{
    next();
  }
};

//Joi Valdidation/Server-side Validation for Booking data
module.exports.validateBooking=(req,res,next)=>{
  let {error}=bookingSchema.validate(req.body);
  if(error){
    let errmsg=error.details.map((el) => el.message).join(" ");
    throw new ExpressError(400,errmsg);
  }else{
    next();
  }
};

//Joi Valdidation/Server-side Validation for Signup data
module.exports.validateSignup=(req,res,next)=>{
  let {error}=signupSchema.validate(req.body);
  if(error){
    let errmsg=error.details.map((el) => el.message).join(" ");
    throw new ExpressError(400,errmsg);
  }else{
    next();
  }
};

//Joi Valdidation/Server-side Validation for GuestInfo data
module.exports.validateGuestInfo=(req,res,next)=>{
  let {error}=guestInfoSchema.validate(req.body);
  if(error){
    let errmsg=error.details.map((el) => el.message).join(" ");
    throw new ExpressError(400,errmsg);
  }else{
    next();
  }
};

//Notification Count MiddleWare
module.exports.notificationCount = async (req, res, next) => {
    try {
        if (!req.user) {
            res.locals.unreadNotificationCount = 0;
            return next();
        }

        const unreadNotificationCount = await Notification.countDocuments({
            receiver: req.user._id,
            isRead: false,
        });

        res.locals.unreadNotificationCount = unreadNotificationCount;

        next();
    } catch (err) {
        console.error("Notification Count Error:", err);
        res.locals.unreadNotificationCount = 0;
        next();
    }
};

//Export UUpload for Restriction on file Upload
module.exports.upload=upload;