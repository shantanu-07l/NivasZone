if(process.env.NODE_ENV!="production"){
  require(`dotenv`).config();
}

const express = require("express");
const app = express();
const http = require("http");
const { Server } = require("socket.io");
const { initializeSocket } = require("./socket/socket");
const helmet = require("helmet");
const { globalLimiter } = require("./middleware/rateLimiter");

app.set("trust proxy", 1);
const mongoose = require("mongoose");

const path = require("path");
const methodOverride = require("method-override");
const ejsMate = require("ejs-mate");
const session = require("express-session");
const MongoStore = require("connect-mongo").default;
const flash = require("connect-flash");

// authentication-passport
const passport = require("passport");
const LocalStrategy = require("passport-local");
const User = require("./models/user.js");
const { notificationCount } = require("./middleware");

const listingRouter = require("./routes/listing.js");
const reviewRouter = require("./routes/review.js");
const userRouter = require("./routes/user.js");
const bookingRouter = require("./routes/booking.js");
const paymentsRouter = require("./routes/payment");
const profileRouter = require("./routes/profile"); 
const notificationRouter = require("./routes/notification");

const dbUrl = process.env.ATLASDB_URL;

main()
  .then(() => {
    console.log("connected to DB");
  })
  .catch((err) => {
    console.log(err);
  });

async function main() {
  await mongoose.connect(dbUrl);
  console.log("Connected Database:", mongoose.connection.name);
}

// Helmet Security Headers with custom Content-Security-Policy
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", "https://cdn.jsdelivr.net", "https://api.mapbox.com", "https://cdnjs.cloudflare.com"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://cdn.jsdelivr.net", "https://cdnjs.cloudflare.com", "https://fonts.googleapis.com", "https://api.mapbox.com"],
        imgSrc: ["'self'", "data:", "blob:", "https://res.cloudinary.com", "https://cdn-icons-png.flaticon.com", "https://i.imgur.com", "https://images.unsplash.com"],
        connectSrc: ["'self'", "https://api.mapbox.com", "https://events.mapbox.com", "ws:", "wss:"],
        fontSrc: ["'self'", "https://fonts.gstatic.com", "https://cdnjs.cloudflare.com"],
        workerSrc: ["'self'", "blob:"],
        objectSrc: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: false,
  })
);

// App-wide rate limiting
app.use(globalLimiter);

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(methodOverride("_method"));
app.engine("ejs", ejsMate);
app.use(express.static(path.join(__dirname, "public")));

// session and flash
const store = MongoStore.create({
  mongoUrl: dbUrl,
  crypto: {
    secret: process.env.SESSION_SECRET || "thisshouldbeabettersecret",
  },
  touchAfter: 24 * 3600,
});
store.on("error", (err) => {
  console.log("ERROR in Mongo Session Store:", err);
});

const sessionOptions = {
  store,
  secret: process.env.SESSION_SECRET || "thisshouldbeabettersecret",
  resave: false,
  saveUninitialized: false,
  cookie: {
    expires: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    maxAge: 7 * 24 * 60 * 60 * 1000,
    httpOnly: true,
    sameSite: "lax",
  },
};

if (process.env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
  sessionOptions.cookie.secure = true;
  sessionOptions.cookie.sameSite = "none";
}

app.use(session(sessionOptions));
app.use(flash());

// passport-local
app.use(passport.initialize());
app.use(passport.session());
passport.use(new LocalStrategy(User.authenticate()));
passport.serializeUser(User.serializeUser());
passport.deserializeUser(User.deserializeUser());

app.use(notificationCount);

app.use((req, res, next) => {
  res.locals.success = req.flash("success");
  res.locals.error = req.flash("error");
  res.locals.currUser = req.user;
  next();
});

// Express Routes
app.use("/listings", listingRouter);
app.use("/listings/:id/reviews", reviewRouter);
app.use("/", userRouter);
app.use("/bookings", bookingRouter); 
app.use("/payments", paymentsRouter);
app.use("/profile", profileRouter);
app.use("/notifications", notificationRouter);

app.get("/", (req, res) => {
  res.redirect("/listings");
});

// wrong route
app.use((req, res, next) => {
  res.status(404).render("error.ejs", { message: "Page Not Found!" });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error("Error object:", err);
  let { statusCode = 500, message = "Something Went Wrong!" } = err;
  res.status(statusCode).render("error.ejs", { message });
});

const server = http.createServer(app);
const io = new Server(server);
initializeSocket(io);

server.listen(8080, () => {
  console.log("Server is listening on port 8080");
});



