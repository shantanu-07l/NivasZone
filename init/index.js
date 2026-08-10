// Load environment variables
if (process.env.NODE_ENV !== "production") {
  require("dotenv").config({ path: "../.env" });
}

const mongoose = require("mongoose");
const initData = require("./data.js");
const Listing = require("../models/listing");

// Categories
const categories = [
  "Trending",
  "Rooms",
  "Iconic Cities",
  "Castles",
  "Amazing Pools",
  "Farms",
  "Arctic",
  "Homes",
  "Bed & breakfasts",
  "Boats",
];

const MONGO_URL = process.env.ATLASDB_URL;

// 👇 Your existing user ID
const OWNER_ID = new mongoose.Types.ObjectId(
  "6a79e5d3f3aeaebf8eaa4301"
);

// Connect DB
async function main() {
  if (!MONGO_URL) {
    throw new Error("ATLASDB_URL is undefined.");
  }

  await mongoose.connect(MONGO_URL);
  console.log("✅ Connected to DB");
}

const initDB = async () => {
  try {
    // Delete old listings
    await Listing.deleteMany({});
    console.log("🗑️ Old listings deleted");

    // Prepare new listings
    const updatedData = initData.data.map((listing) => ({
      ...listing,

      // Same owner for all listings
      owner: OWNER_ID,

      geometry: {
        type: "Point",
        coordinates: [77.2090, 28.6139],
      },

      category:
        categories[Math.floor(Math.random() * categories.length)],
    }));

    // Insert Listings
    await Listing.insertMany(updatedData);

    console.log("✅ Listings inserted successfully");
    console.log(`👤 Owner ID: ${OWNER_ID}`);

    mongoose.connection.close();
  } catch (err) {
    console.error(err);
    mongoose.connection.close();
  }
};

main()
  .then(initDB)
  .catch(console.error);
