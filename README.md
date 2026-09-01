# NivasZone 🏡

A full-stack accommodation listing and booking platform where users can discover properties, create listings, make reservations, complete demo payments, write reviews, and receive real-time booking notifications.

🔗 **Live Demo:** https://nivaszone.onrender.com

---

## Tech Stack

| **Layer**               | **Technology**                        |
| ----------------------- | ------------------------------------- |
| Runtime                 | Node.js                               |
| Framework               | Express.js                            |
| Templating              | EJS + ejs-mate                        |
| Database                | MongoDB + Mongoose                    |
| Authentication          | Passport.js + passport-local-mongoose |
| Session Store           | connect-mongo                         |
| File Upload             | Multer + Cloudinary                   |
| Maps & Geocoding        | Mapbox                                |
| Validation              | Joi                                   |
| Styling                 | HTML5 + CSS3 + Bootstrap              |
| Email / OTP             | Brevo SMTP API                        |
| Real-time Communication | Socket.IO                             |
| Security                | Helmet + Express Rate Limit           |
| Payment                 | Mock Payment Gateway                  |
| Deployment              | Render                                |

---

## Features

* **Authentication** — User signup, login, logout, and session-based authentication with Passport.js
* **OTP Verification** — Email-based OTP verification during signup with expiry and attempt restrictions
* **Listings CRUD** — Create, read, update, and delete property listings
* **Image Upload** — Upload listing and profile images using Cloudinary
* **Map Integration** — Location geocoding and interactive Mapbox map integration
* **Category Filtering** — Browse listings by categories such as Trending, Rooms, Castles, Farms, Boats, and more
* **Search** — Search listings by title, location, or country
* **Booking System** — Select check-in/check-out dates and number of guests
* **Booking Validation** — Prevent past dates, invalid date ranges, overlapping reservations, and self-booking
* **10-Minute Booking Hold** — Pending unpaid reservations remain active for a limited 10-minute period
* **Booking Dashboard** — Users can view their recent and existing bookings
* **Guest Information** — Collect guest name, email, phone number, and additional message
* **Mock Payment Gateway** — Simulated UPI/card payment flow with success and failure states
* **Booking Confirmation** — Successful payment confirms the booking automatically
* **Reviews & Ratings** — Authenticated users can add ratings and comments to listings
* **Review Authorization** — Only review authors can delete their reviews
* **Listing Authorization** — Only listing owners can edit or delete their listings
* **Real-Time Notifications** — Socket.IO provides real-time booking notifications to listing owners
* **Notification Management** — View, mark as read, mark all as read, and delete notifications
* **Profile Management** — Update username, email, phone number, and profile avatar
* **Flash Messages** — Success and error feedback throughout the application
* **Server-Side Validation** — Joi validation for listings, reviews, bookings, signup, and guest information
* **Rate Limiting** — Protection for authentication, OTP, booking, payment, search, and overall application traffic
* **Security Headers** — Helmet-based Content Security Policy and security headers
* **Responsive UI** — Mobile-friendly interface with dedicated styling for major application pages

---

## Project Structure

```text
NivasZone/
├── controllers/
│   ├── booking.js              # Booking and reservation logic
│   ├── listings.js             # Listing CRUD, search and categories
│   ├── notification.js         # Notification management
│   ├── payment.js              # Mock payment processing
│   ├── profile.js              # Profile operations
│   ├── reviews.js              # Review creation and deletion
│   └── users.js                # Authentication, OTP and user operations
│
├── models/
│   ├── booking.js              # Booking schema
│   ├── listing.js              # Listing schema with GeoJSON geometry
│   ├── notification.js         # Notification schema
│   ├── payment.js              # Payment schema
│   ├── review.js               # Review and rating schema
│   └── user.js                 # User schema
│
├── routes/
│   ├── booking.js              # Booking routes
│   ├── listing.js              # Listing routes
│   ├── notification.js         # Notification routes
│   ├── payment.js              # Payment routes
│   ├── profile.js              # Profile routes
│   ├── review.js               # Review routes
│   └── user.js                 # Authentication routes
│
├── views/
│   ├── bookings/               # Booking pages
│   ├── includes/               # Navbar, footer and flash messages
│   ├── layouts/                # EJS layout
│   ├── listings/               # Listing and booking pages
│   ├── notifications/          # Notification pages
│   ├── payments/               # Payment pages
│   ├── profiles/               # Profile page
│   └── users/                  # Login, signup, OTP and dashboard
│
├── public/
│   ├── css/                    # Application stylesheets
│   ├── js/                     # Client-side JavaScript
│   └── LOGO.png                # NivasZone logo
│
├── services/
│   └── notification.service.js # Booking notification service
│
├── socket/
│   └── socket.js               # Socket.IO connection and notifications
│
├── middleware/
│   └── rateLimiter.js          # Application rate limiting
│
├── init/
│   ├── data.js                 # Sample listing data
│   └── index.js                # Database initialization
│
├── utils/
│   ├── ExpressError.js         # Custom Express error class
│   ├── otp.js                  # OTP generation
│   ├── sendEmail.js            # OTP email service
│   └── wrapAsync.js             # Async error handling wrapper
│
├── cloudConfig.js              # Cloudinary configuration
├── middleware.js               # Authentication, validation and upload middleware
├── schema.js                   # Joi validation schemas
├── app.js                      # Application entry point
├── package.json                # Dependencies and project configuration
└── .env                        # Environment variables (not committed)
```

---

## Getting Started

### Prerequisites

* Node.js v18+
* MongoDB Atlas account
* Cloudinary account
* Mapbox account
* Brevo account/API key for OTP email verification

### Installation

```bash
# Clone the repo
git clone https://github.com/yourusername/nivaszone.git
cd nivaszone

# Install dependencies
npm install
```

### Environment Variables

Create a `.env` file in the root directory:

```env
ATLASDB_URL=mongodb+srv://<username>:<password>@cluster.mongodb.net/nivaszone

SESSION_SECRET=your_session_secret

CLOUD_NAME=your_cloudinary_cloud_name
CLOUD_API_KEY=your_cloudinary_api_key
CLOUD_API_SECRET=your_cloudinary_api_secret

MAPBOX_TOKEN=your_mapbox_token

BREVO_API_KEY=your_brevo_api_key

NODE_ENV=development
```

> **Important:** Never commit your `.env` file or expose API keys, database credentials, or other secrets publicly.

### Seed the Database

The project contains sample listing data inside the `init` directory.

```bash
node init/index.js
```

### Run Locally

```bash
node app.js
```

The application runs at:

```text
http://localhost:8080
```

---

## Deployment (Render)

1. Push the project to GitHub
2. Create a new **Web Service** on [Render](https://render.com/)
3. Connect your GitHub repository
4. Set all required environment variables in the Render Dashboard
5. Set the build command:

```bash
npm install
```

6. Set the start command:

```bash
node app.js
```

7. Deploy the application

> **Note:** Render does not use your local `.env` file. Environment variables must be configured in the Render Dashboard.

---

## API Routes

### Listings

| **Method** | **Route**                 | **Description**             |
| ---------- | ------------------------- | --------------------------- |
| GET        | `/listings`               | Display all listings        |
| POST       | `/listings`               | Create a new listing        |
| GET        | `/listings/search`        | Search listings             |
| GET        | `/listings/category/:cat` | Filter listings by category |
| GET        | `/listings/new`           | Display new listing form    |
| GET        | `/listings/:id`           | Display listing details     |
| PUT        | `/listings/:id`           | Update listing              |
| DELETE     | `/listings/:id`           | Delete listing              |
| GET        | `/listings/:id/edit`      | Display edit listing form   |

### Bookings

| **Method** | **Route**                       | **Description**             |
| ---------- | ------------------------------- | --------------------------- |
| POST       | `/bookings/create`              | Create a booking            |
| GET        | `/bookings/booking-summary/:id` | Display booking summary     |
| POST       | `/bookings/update/:id`          | Update booking dates/guests |
| GET        | `/bookings/review/:id`          | Review reservation          |
| POST       | `/bookings/confirm-booking`     | Confirm guest information   |
| GET        | `/bookings/:id`                 | Display booking details     |
| DELETE     | `/bookings/:id`                 | Booking deletion request    |

### Reviews

| **Method** | **Route**                         | **Description** |
| ---------- | --------------------------------- | --------------- |
| POST       | `/listings/:id/reviews`           | Add a review    |
| DELETE     | `/listings/:id/reviews/:reviewId` | Delete a review |

### Authentication

| **Method** | **Route**     | **Description**       |
| ---------- | ------------- | --------------------- |
| GET        | `/signup`     | Signup form           |
| POST       | `/signup`     | Create signup request |
| GET        | `/verify-otp` | OTP verification page |
| POST       | `/verify-otp` | Verify OTP            |
| POST       | `/resend-otp` | Resend OTP            |
| GET        | `/login`      | Login form            |
| POST       | `/login`      | Authenticate user     |
| GET        | `/logout`     | Logout user           |

### Payments

| **Method** | **Route**                 | **Description**              |
| ---------- | ------------------------- | ---------------------------- |
| POST       | `/payments/mock-checkout` | Start mock checkout          |
| GET        | `/payments/mock-gateway`  | Display mock payment gateway |
| POST       | `/payments/mock-success`  | Simulate successful payment  |
| POST       | `/payments/mock-failure`  | Simulate failed payment      |

### Profile

| **Method** | **Route**         | **Description**      |
| ---------- | ----------------- | -------------------- |
| GET        | `/profile`        | Display user profile |
| POST       | `/profile`        | Update profile       |
| POST       | `/profile/update` | Update profile       |

### Notifications

| **Method** | **Route**                 | **Description**                |
| ---------- | ------------------------- | ------------------------------ |
| GET        | `/notifications`          | Display notifications          |
| PATCH      | `/notifications/:id/read` | Mark notification as read      |
| PATCH      | `/notifications/read-all` | Mark all notifications as read |
| DELETE     | `/notifications/:id`      | Delete notification            |

---

## Booking Flow

```text
Browse Listings
      ↓
Select Property
      ↓
Select Check-in / Check-out Dates
      ↓
Select Number of Guests
      ↓
Create Booking
      ↓
Review Reservation
      ↓
Enter Guest Information
      ↓
Booking Summary
      ↓
Mock Payment Gateway
      ↓
 ┌───────────────┐
 │               │
 ▼               ▼
Payment Success  Payment Failure
 │               │
 ▼               ▼
Booking          Booking Remains
Confirmed        Pending
 │
 ▼
Notification Sent
to Listing Owner
```

---

## Authentication & Security

NivasZone implements multiple security and validation mechanisms:

* Passport.js session-based authentication
* Password hashing through `passport-local-mongoose`
* OTP verification during registration
* OTP expiry after 60 seconds
* Maximum OTP verification attempts
* OTP resend cooldown
* Joi server-side validation
* Helmet security headers
* Content Security Policy
* HTTP-only session cookies
* Secure cookies in production
* Express rate limiting
* Separate rate limits for authentication, OTP, booking, payment, and search operations
* Authorization middleware for listing owners and review authors

---

## Real-Time Notifications

NivasZone uses **Socket.IO** to provide real-time notifications.

When a booking is successfully paid:

```text
User completes payment
        ↓
Booking becomes confirmed
        ↓
Payment record created
        ↓
Notification created
        ↓
Listing owner identified
        ↓
Socket.IO notification sent
        ↓
Owner receives real-time notification
```

Notifications can also be:

* Viewed
* Marked as read
* Marked as read all at once
* Deleted

---

## Image & Map Integration

### Cloudinary

Cloudinary is used for:

* Property listing images
* User profile/avatar images
* Cloud-based image storage

### Mapbox

Mapbox is used for:

* Forward geocoding listing locations
* Converting property locations into geographic coordinates
* Displaying listing locations on interactive maps

---

## Payment System

The project currently contains a **Mock Payment Gateway** for demonstration purposes.

Supported payment methods:

* UPI
* Card

Payment states:

```text
Pending
   ↓
Mock Payment
   ├── Success → Confirmed Booking
   │
   └── Failure → Payment Failed / Booking Remains Pending
```

> **Note:** This is a simulated payment system and does not process real financial transactions.

---

## Database Models

The application uses MongoDB with Mongoose and contains the following main models:

| **Model**    | **Purpose**                                   |
| ------------ | --------------------------------------------- |
| User         | Authentication and user profile information   |
| Listing      | Property listing information and location     |
| Booking      | Reservation, dates, guests and booking status |
| Payment      | Payment records and payment status            |
| Review       | Listing reviews and ratings                   |
| Notification | Booking and system notifications              |

---

## Listing Categories

NivasZone supports the following listing categories:

* Trending
* Rooms
* Iconic Cities
* Castles
* Amazing Pools
* Farms
* Arctic
* Homes
* Bed & Breakfasts
* Boats

---

## License

This project is developed for educational and portfolio purposes.
