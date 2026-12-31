# NivasZone – Property Listing & Booking Platform

A full-stack accommodation listing and booking platform where users can discover properties, create listings, make reservations, complete simulated payments, write reviews, and manage bookings.

🔗 **Live Demo:** [NivasZone](https://nivaszone.onrender.com/)

---

## Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Tech Stack](#tech-stack)
- [System Architecture](#system-architecture)
- [Project Structure](#project-structure)
- [Booking and Payment Workflow](#booking-and-payment-workflow)
- [Concurrency Handling](#concurrency-handling)
- [Notification Management](#notification-management)
- [Authentication and Security](#authentication-and-security)
- [External Integrations](#external-integrations)
- [Database Models](#database-models)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Deployment](#deployment)
- [API Routes](#api-routes)
- [Current Limitations](#current-limitations)

---

## Overview

NivasZone is an Airbnb-inspired property listing and booking platform developed using Node.js, Express.js, MongoDB, and EJS.

The application allows users to:

- Browse and search available properties.
- Create and manage property listings.
- Book properties for selected dates.
- Complete simulated payments.
- Write reviews and ratings.
- Manage their profiles and bookings.
- View booking notifications.

The project focuses on backend development, secure authentication, database management, booking validation, and handling concurrent booking requests.

---

## Features

### Authentication and User Management
- User registration, login, and logout using Passport.js.
- Session-based authentication.
- Email OTP verification during signup using Brevo API.
- OTP expiry, resend cooldown, and verification attempt restrictions.
- User profile and avatar management.
- Protected routes and ownership-based authorization.

### Property Listing Management
- Create, view, update, and delete property listings.
- Upload property images using Multer and Cloudinary.
- Search properties by title, location, and country.
- Category-based property filtering.
- Interactive property maps using Mapbox.
- Listing ownership verification.

### Booking Management
- Property booking with check-in and check-out dates.
- Guest information collection.
- Server-side booking validation.
- Date-overlap validation against existing active bookings.
- Prevention of users booking their own properties.
- Temporary 10-minute reservation hold for pending bookings.
- MongoDB transactions and atomic operations to handle concurrent booking requests.
- Booking dashboard to view reservations.

### Payment Management
- Simulated UPI and card payment workflow.
- Payment success and failure handling.
- Payment record creation.
- Booking confirmation after successful payment.
- MongoDB transaction to maintain payment and booking consistency.

### Reviews and Ratings
- Add reviews and ratings to properties.
- Delete reviews.
- Review-author authorization.
- Listing rating management.

### Notification Management
- Create notification documents in MongoDB after successful booking confirmation.
- Store notifications for the respective property owner.
- Retrieve and display stored notifications when the owner opens the notification section.
- Mark individual notifications as read.
- Mark all notifications as read.
- Delete notifications.

### Security and Validation
- Passport.js session-based authentication.
- Password hashing using passport-local-mongoose.
- Joi server-side validation.
- Ownership-based authorization.
- Helmet security headers and Content Security Policy.
- Express rate limiting.
- Separate rate limits for authentication, OTP, booking, payment, and search.
- HTTP-only session cookies.
- Centralized error handling.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js |
| Backend Framework | Express.js |
| Frontend Templating | EJS, ejs-mate |
| Frontend | HTML5, CSS3, Bootstrap, JavaScript |
| Database | MongoDB Atlas |
| ODM | Mongoose |
| Authentication | Passport.js, passport-local-mongoose |
| Session Storage | connect-mongo |
| File Upload | Multer |
| Cloud Image Storage | Cloudinary |
| Maps and Geocoding | Mapbox API |
| Email Service | Brevo API |
| Validation | Joi |
| Security | Helmet, Express Rate Limit |
| Payment | Simulated Payment Gateway |
| Deployment | Render |
| Version Control | Git and GitHub |

---

## System Architecture

NivasZone follows a **three-tier architecture** with an MVC-based backend.

### 1. Presentation Layer
- EJS templates for server-side rendering.
- HTML, CSS, Bootstrap, and JavaScript.
- User interface for listings, bookings, payments, reviews, and notifications.

### 2. Application Layer
- Node.js and Express.js.
- Routes and middleware.
- Controllers and business logic.
- Passport.js authentication.
- Joi validation and ownership authorization.
- Booking and payment processing.
- Mongoose database operations.

### 3. Data Layer
- MongoDB Atlas.
- User, Listing, Booking, Payment, Review, and Notification collections.

### External Services
- Cloudinary – Property and profile image storage.
- Mapbox – Location geocoding and maps.
- Brevo API – Email OTP verification.

### Deployment
The complete application is deployed as a single Express.js application using EJS on Render.

---

## Project Structure

```text
NivasZone/
│
├── controllers/
│   ├── booking.js
│   ├── listings.js
│   ├── notification.js
│   ├── payment.js
│   ├── profile.js
│   ├── reviews.js
│   └── users.js
│
├── models/
│   ├── booking.js
│   ├── listing.js
│   ├── notification.js
│   ├── payment.js
│   ├── review.js
│   └── user.js
│
├── routes/
│   ├── booking.js
│   ├── listing.js
│   ├── notification.js
│   ├── payment.js
│   ├── profile.js
│   ├── review.js
│   └── user.js
│
├── views/
│   ├── bookings/
│   ├── includes/
│   ├── layouts/
│   ├── listings/
│   ├── notifications/
│   ├── payments/
│   ├── profiles/
│   └── users/
│
├── public/
│   ├── css/
│   ├── js/
│   └── LOGO.png
│
├── services/
│   └── notification.service.js
│
├── middleware/
│   └── rateLimiter.js
│
├── init/
│   ├── data.js
│   └── index.js
│
├── utils/
│   ├── ExpressError.js
│   ├── otp.js
│   ├── sendEmail.js
│   ├── wrapAsync.js
│   └── withTransaction.js
│
├── tests/
│   └── booking.concurrency.test.js
│
├── cloudConfig.js
├── middleware.js
├── schema.js
├── app.js
├── package.json
└── .env
```

---

## Booking and Payment Workflow

The booking workflow is designed to prevent conflicting reservations and maintain consistency between booking and payment records.

```text
Browse Properties
       |
       v
Select Property and Dates
       |
       v
Enter Guest Information
       |
       v
Validate Booking Details
       |
       v
Check Existing Bookings
       |
       v
Prevent Overlapping Reservations
       |
       v
Create Pending Booking
       |
       v
10-Minute Temporary Reservation Hold
       |
       v
Proceed to Payment
       |
       v
   Payment Result
      /       \
     /         \
 Success      Failure
   |             |
   v             v
Create Payment   Record Failed
Record           Payment
   |
   v
Confirm Booking
   |
   v
Create Notification Document
   |
   v
Store Notification in MongoDB
   |
   v
Property Owner Retrieves Notification
```

### Booking Validation

Before creating a booking, the backend validates:

- Property existence.
- Check-in and check-out dates.
- Guest count.
- Valid date range.
- Property ownership.
- Existing active reservations.

The application uses the following date-overlap condition:

```javascript
existing.checkIn < requested.checkOut &&
existing.checkOut > requested.checkIn
```

If this condition is true, the requested booking overlaps with an existing reservation and is rejected.

### Temporary Reservation Hold

When a user starts the booking process, a pending reservation is created with a 10-minute hold.

This gives the user time to complete payment. Expired unpaid reservations are treated as inactive during availability checks.

---

## Concurrency Handling

### Problem: Race Condition

Suppose two users try to book the same property for overlapping dates at almost the same time.

Both requests may check availability before either booking is saved. As a result, both requests could pass the availability check and create conflicting reservations.

This is known as a **race condition**.

### Solution: MongoDB Transactions and Atomic Operations

To handle this problem, NivasZone uses MongoDB transactions and an atomic update on a shared listing document.

The booking process:

1. Starts a MongoDB transaction.
2. Performs an atomic update on the listing document using `$inc` on the booking version field.
3. Checks existing active bookings for overlapping dates.
4. Creates a pending booking if the dates are available.
5. Commits the transaction.
6. Retries eligible transaction conflicts with a fresh transaction.

The shared listing update causes competing booking transactions to conflict, allowing a retry to check availability again against the updated database state.

This helps prevent multiple users from successfully creating overlapping reservations for the same property.

### Benefits

- Handles concurrent booking requests.
- Prevents conflicting reservations.
- Maintains booking consistency.
- Allows valid non-overlapping bookings.
- Reduces double-booking risk.

---

## Notification Management

NivasZone uses MongoDB to persist booking notifications for property owners.

### Notification Workflow

```text
Payment Successful
       |
       v
Booking Confirmed
       |
       v
Create Notification Document
       |
       v
Save Notification in MongoDB
       |
       v
Property Owner Opens Notification Section
       |
       v
Backend Retrieves Owner's Notifications
       |
       v
Display Notifications
```

Each notification is associated with the relevant property owner and booking.

Property owners can:
- View their stored notifications.
- Mark notifications as read.
- Mark all notifications as read.
- Delete notifications.

---

## Authentication and Security

NivasZone implements multiple authentication and security mechanisms:

- Passport.js session-based authentication.
- Password hashing through passport-local-mongoose.
- Email OTP verification during registration.
- OTP expiry and resend cooldown.
- Maximum OTP verification attempts.
- HTTP-only session cookies.
- Secure cookies in production.
- Joi server-side validation.
- Helmet security headers.
- Content Security Policy.
- Express rate limiting.
- Separate rate limits for authentication, OTP, booking, payment, and search.
- Ownership-based authorization for property listings.
- Review-author authorization.
- Asynchronous error handling using `wrapAsync`.

---

## External Integrations

### Cloudinary

Used for:
- Property listing image uploads.
- User profile and avatar images.
- Cloud-based image storage.

Multer handles incoming file uploads, while Cloudinary stores the uploaded images.

### Mapbox API

Used for:
- Forward geocoding property locations.
- Converting addresses into geographic coordinates.
- Displaying property locations on interactive maps.

### Brevo API

Used for:
- Sending email OTP verification messages.
- Supporting user registration and email verification.

---

## Database Models

NivasZone uses MongoDB Atlas with Mongoose.

| Model | Purpose |
|---|---|
| User | User authentication and profile information |
| Listing | Property details, ownership, and location |
| Booking | Reservation dates, guest details, and booking status |
| Payment | Payment records and payment status |
| Review | Property reviews and ratings |
| Notification | Stored booking and system notifications |

---

## Getting Started

### Prerequisites

Make sure you have:

- Node.js v18 or above.
- MongoDB Atlas account.
- Cloudinary account.
- Mapbox account.
- Brevo account and API key.
- Git installed.

### 1. Clone the Repository

```bash
git clone https://github.com/yourusername/nivaszone.git

cd nivaszone
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment Variables

Create a `.env` file in the root directory and add the required environment variables.

See the [Environment Variables](#environment-variables) section below.

### 4. Seed the Database

The project includes sample property listing data.

```bash
node init/index.js
```

### 5. Start the Application

```bash
node app.js
```

The application runs at:

```text
http://localhost:8080
```

---

## Environment Variables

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

**Important:** Never commit your `.env` file or expose database credentials, API keys, or other sensitive information on GitHub.

---

## Deployment

NivasZone is deployed on Render as a single full-stack Express.js application.

### Deployment Steps

1. Push the project to GitHub.
2. Log in to [Render](https://render.com/).
3. Create a new Web Service.
4. Connect your GitHub repository.
5. Configure the required environment variables.
6. Set the build command:

```bash
npm install
```

7. Set the start command:

```bash
node app.js
```

8. Deploy the application.

**Note:** Environment variables must be configured in the Render dashboard. The local `.env` file is not automatically available in the deployed environment.

---

## API Routes

### Listings

| Method | Route | Description |
|---|---|---|
| GET | `/listings` | Display all listings |
| POST | `/listings` | Create a new listing |
| GET | `/listings/search` | Search properties |
| GET | `/listings/category/:cat` | Filter by category |
| GET | `/listings/new` | Display listing form |
| GET | `/listings/:id` | Display listing details |
| PUT | `/listings/:id` | Update a listing |
| DELETE | `/listings/:id` | Delete a listing |
| GET | `/listings/:id/edit` | Display edit form |

### Bookings

| Method | Route | Description |
|---|---|---|
| POST | `/bookings/create` | Create a booking |
| GET | `/bookings/booking-summary/:id` | Display booking summary |
| POST | `/bookings/update/:id` | Update booking details |
| GET | `/bookings/review/:id` | Review reservation |
| POST | `/bookings/confirm-booking` | Confirm guest information |
| GET | `/bookings/:id` | Display booking details |
| DELETE | `/bookings/:id` | Booking deletion request |

### Authentication

| Method | Route | Description |
|---|---|---|
| GET | `/signup` | Signup page |
| POST | `/signup` | Create signup request |
| GET | `/verify-otp` | OTP verification page |
| POST | `/verify-otp` | Verify OTP |
| POST | `/resend-otp` | Resend OTP |
| GET | `/login` | Login page |
| POST | `/login` | Authenticate user |
| GET | `/logout` | Logout user |

### Payments

| Method | Route | Description |
|---|---|---|
| POST | `/payments/mock-checkout` | Start simulated checkout |
| GET | `/payments/mock-gateway` | Display mock payment gateway |
| POST | `/payments/mock-success` | Simulate successful payment |
| POST | `/payments/mock-failure` | Simulate failed payment |

### Reviews

| Method | Route | Description |
|---|---|---|
| POST | `/listings/:id/reviews` | Add a review |
| DELETE | `/listings/:id/reviews/:reviewId` | Delete a review |

### Profile

| Method | Route | Description |
|---|---|---|
| GET | `/profile` | Display user profile |
| POST | `/profile` | Update profile |
| POST | `/profile/update` | Update profile |

### Notifications

| Method | Route | Description |
|---|---|---|
| GET | `/notifications` | Retrieve and display notifications |
| PATCH | `/notifications/:id/read` | Mark notification as read |
| PATCH | `/notifications/read-all` | Mark all notifications as read |
| DELETE | `/notifications/:id` | Delete notification |

---

## Payment System

The project currently uses a simulated payment gateway for demonstration purposes.

### Supported Payment Methods

- UPI
- Card

### Payment States

```text
Pending
   |
   v
Simulated Payment
   |
   +------ Success ------> Confirmed Booking
   |
   +------ Failure ------> Failed Payment
                           Booking Not Confirmed
```

After successful payment, the application creates a payment record and updates the booking status using a MongoDB transaction.

**Note:** This is a simulated payment system. It does not process real financial transactions.

---

## Current Limitations and Future Improvements

| Current Limitation | Planned Improvement |
|---|---|
| Payment processing is simulated. | Integrate a real payment gateway such as Razorpay or Stripe. |
| Notifications are retrieved from MongoDB when the owner opens or refreshes the notification section. | Improve the notification experience with real-time delivery. |
| Search functionality supports basic filters. | Add advanced filters based on price, amenities, and distance. |
| Automated test coverage can be expanded. | Add more unit, integration, and concurrency tests. |
| Application monitoring is limited. | Add structured logging, error monitoring, and performance tracking. |

---

## License

This project is developed for educational and portfolio purposes.

