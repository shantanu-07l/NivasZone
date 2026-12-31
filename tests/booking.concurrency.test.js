const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const mongoose = require("mongoose");
const { MongoServerError } = require("mongodb");

const Listing = require("../models/listing");
const Booking = require("../models/booking");
const Payment = require("../models/payment");
const User = require("../models/user");
const bookingController = require("../controllers/booking");
const paymentController = require("../controllers/payment");
const { withTransaction } = require("../utils/withTransaction");

const findMongodPath = () => {
  if (process.env.MONGOD_PATH && fs.existsSync(process.env.MONGOD_PATH)) {
    return process.env.MONGOD_PATH;
  }
  const baseDir = "C:\\Program Files\\MongoDB\\Server";
  if (fs.existsSync(baseDir)) {
    const versions = fs.readdirSync(baseDir).sort().reverse();
    for (const ver of versions) {
      const candidate = path.join(baseDir, ver, "bin", "mongod.exe");
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
  }
  return "mongod";
};

const getFreePort = () =>
  new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
    server.on("error", reject);
  });

const waitForPort = (port, timeoutMs = 15000) =>
  new Promise((resolve, reject) => {
    const startedAt = Date.now();
    const attempt = () => {
      const socket = net.createConnection({ host: "127.0.0.1", port }, () => {
        socket.end();
        resolve();
      });
      socket.on("error", () => {
        socket.destroy();
        if (Date.now() - startedAt > timeoutMs) {
          return reject(new Error(`Timed out waiting for mongod on port ${port}`));
        }
        setTimeout(attempt, 150);
      });
    };
    attempt();
  });

const startLocalReplicaSet = async () => {
  const mongodBin = findMongodPath();
  const port = await getFreePort();
  const dbPath = fs.mkdtempSync(path.join(os.tmpdir(), "nivaszone-tx-test-"));

  const proc = spawn(
    mongodBin,
    ["--replSet", "rs0", "--port", String(port), "--dbpath", dbPath, "--bind_ip", "127.0.0.1"],
    { stdio: "ignore" }
  );

  await waitForPort(port);

  const directUri = `mongodb://127.0.0.1:${port}/nivaszone_test?directConnection=true`;
  const client = await mongoose.createConnection(directUri).asPromise();
  try {
    await client.db.admin().command({
      replSetInitiate: {
        _id: "rs0",
        members: [{ _id: 0, host: `127.0.0.1:${port}` }],
      },
    });
  } catch (err) {
    if (!/already initialized/i.test(err.message)) {
      throw err;
    }
  }

  // Wait until node becomes primary
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const status = await client.db.admin().command({ hello: 1 });
    if (status.isWritablePrimary || status.ismaster) {
      break;
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  await client.close();

  return {
    uri: `mongodb://127.0.0.1:${port}/nivaszone_test?replicaSet=rs0`,
    stop: async () => {
      proc.kill("SIGTERM");
      await new Promise((r) => setTimeout(r, 500));
      fs.rmSync(dbPath, { recursive: true, force: true });
    },
  };
};

const createMockReqRes = ({ body = {}, user, session = {} }) => {
  const flash = [];
  const resState = {
    redirectUrl: null,
    renderedView: null,
    renderedData: null,
    headers: {},
  };

  const req = {
    body,
    user,
    session,
    flash(type, message) {
      flash.push({ type, message });
    },
  };

  const res = {
    setHeader(k, v) {
      resState.headers[k] = v;
    },
    redirect(url) {
      resState.redirectUrl = url;
      return url;
    },
    render(view, data) {
      resState.renderedView = view;
      resState.renderedData = data;
      return view;
    },
  };

  return { req, res, flash, resState };
};

const assertNoOverlappingActiveBookings = async (listingId) => {
  const active = await Booking.find({
    listingId,
    status: { $in: ["pending", "confirmed"] },
  })
    .sort({ checkIn: 1 })
    .lean();

  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i];
      const b = active[j];
      const overlaps = a.checkIn < b.checkOut && a.checkOut > b.checkIn;
      assert.equal(
        overlaps,
        false,
        `Found overlapping active bookings: ${a._id} and ${b._id}`
      );
    }
  }
};

const futureDate = (daysFromNow) => {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + daysFromNow);
  return d.toISOString().slice(0, 10);
};

describe("NivasZone Booking & Payment Concurrency Integration Tests", () => {
  let replicaSet = null;
  let owner;
  let userA;
  let userB;
  let listing1;
  let listing2;

  before(async () => {
    const uri = process.env.MONGODB_TEST_URI;
    if (uri) {
      await mongoose.connect(uri);
    } else {
      replicaSet = await startLocalReplicaSet();
      await mongoose.connect(replicaSet.uri);
    }

    await Promise.all([
      Listing.syncIndexes(),
      Booking.syncIndexes(),
      Payment.syncIndexes(),
    ]);
  });

  after(async () => {
    await mongoose.disconnect();
    if (replicaSet) {
      await replicaSet.stop();
    }
  });

  beforeEach(async () => {
    await Promise.all([
      Booking.deleteMany({}),
      Payment.deleteMany({}),
      Listing.deleteMany({}),
      User.deleteMany({}),
    ]);

    [owner, userA, userB] = await User.create([
      { username: "owner1", email: "owner1@test.com" },
      { username: "userA", email: "usera@test.com" },
      { username: "userB", email: "userb@test.com" },
    ]);

    [listing1, listing2] = await Listing.create([
      {
        title: "Seaside Villa",
        price: 5000,
        location: "Goa",
        country: "India",
        owner: owner._id,
        category: "Homes",
        geometry: { type: "Point", coordinates: [73.8567, 15.2993] },
      },
      {
        title: "Mountain Cabin",
        price: 3500,
        location: "Manali",
        country: "India",
        owner: owner._id,
        category: "Homes",
        geometry: { type: "Point", coordinates: [77.1892, 32.2432] },
      },
    ]);
  });

  it("Test 1: Two users simultaneously book the same listing for exact same dates -> only one succeeds", async () => {
    const checkIn = futureDate(10);
    const checkOut = futureDate(13);

    const ctxA = createMockReqRes({
      user: { _id: userA._id },
      body: {
        listingId: listing1._id.toString(),
        checkIn,
        checkOut,
        guests: 2,
        guestName: "User A",
        guestEmail: "a@test.com",
        guestPhone: "9999999991",
      },
    });
    const ctxB = createMockReqRes({
      user: { _id: userB._id },
      body: {
        listingId: listing1._id.toString(),
        checkIn,
        checkOut,
        guests: 2,
        guestName: "User B",
        guestEmail: "b@test.com",
        guestPhone: "9999999992",
      },
    });

    await Promise.all([
      bookingController.createBooking(ctxA.req, ctxA.res),
      bookingController.createBooking(ctxB.req, ctxB.res),
    ]);

    const outcomes = [ctxA, ctxB];
    const succeeded = outcomes.filter((c) =>
      c.resState.redirectUrl?.startsWith("/bookings/review/")
    );
    const rejected = outcomes.filter((c) =>
      c.resState.redirectUrl === `/listings/${listing1._id}`
    );

    assert.equal(succeeded.length, 1);
    assert.equal(rejected.length, 1);
    assert.equal(rejected[0].flash[0].type, "error");

    const dbBookings = await Booking.find({ listingId: listing1._id });
    assert.equal(dbBookings.length, 1);
    await assertNoOverlappingActiveBookings(listing1._id);
  });

  it("Test 2: Two users simultaneously book the same listing for overlapping dates -> only one succeeds", async () => {
    const ctxA = createMockReqRes({
      user: { _id: userA._id },
      body: {
        listingId: listing1._id.toString(),
        checkIn: futureDate(20),
        checkOut: futureDate(25),
        guests: 2,
        guestName: "User A",
        guestEmail: "a@test.com",
        guestPhone: "9999999991",
      },
    });
    const ctxB = createMockReqRes({
      user: { _id: userB._id },
      body: {
        listingId: listing1._id.toString(),
        checkIn: futureDate(22),
        checkOut: futureDate(27),
        guests: 2,
        guestName: "User B",
        guestEmail: "b@test.com",
        guestPhone: "9999999992",
      },
    });

    await Promise.all([
      bookingController.createBooking(ctxA.req, ctxA.res),
      bookingController.createBooking(ctxB.req, ctxB.res),
    ]);

    const succeeded = [ctxA, ctxB].filter((c) =>
      c.resState.redirectUrl?.startsWith("/bookings/review/")
    );
    assert.equal(succeeded.length, 1);

    const dbBookings = await Booking.find({ listingId: listing1._id });
    assert.equal(dbBookings.length, 1);
    await assertNoOverlappingActiveBookings(listing1._id);
  });

  it("Test 3: Two users book the same listing for non-overlapping dates (including checkout=checkin) -> both succeed", async () => {
    const ctxA = createMockReqRes({
      user: { _id: userA._id },
      body: {
        listingId: listing1._id.toString(),
        checkIn: futureDate(30),
        checkOut: futureDate(34),
        guests: 2,
        guestName: "User A",
        guestEmail: "a@test.com",
        guestPhone: "9999999991",
      },
    });
    const ctxB = createMockReqRes({
      user: { _id: userB._id },
      body: {
        listingId: listing1._id.toString(),
        checkIn: futureDate(34),
        checkOut: futureDate(38),
        guests: 2,
        guestName: "User B",
        guestEmail: "b@test.com",
        guestPhone: "9999999992",
      },
    });

    await Promise.all([
      bookingController.createBooking(ctxA.req, ctxA.res),
      bookingController.createBooking(ctxB.req, ctxB.res),
    ]);

    assert.ok(ctxA.resState.redirectUrl.startsWith("/bookings/review/"));
    assert.ok(ctxB.resState.redirectUrl.startsWith("/bookings/review/"));

    const dbBookings = await Booking.find({ listingId: listing1._id });
    assert.equal(dbBookings.length, 2);
    await assertNoOverlappingActiveBookings(listing1._id);
  });

  it("Test 4: Two users book two different listings simultaneously -> both succeed", async () => {
    const checkIn = futureDate(40);
    const checkOut = futureDate(43);

    const ctxA = createMockReqRes({
      user: { _id: userA._id },
      body: {
        listingId: listing1._id.toString(),
        checkIn,
        checkOut,
        guests: 2,
        guestName: "User A",
        guestEmail: "a@test.com",
        guestPhone: "9999999991",
      },
    });
    const ctxB = createMockReqRes({
      user: { _id: userB._id },
      body: {
        listingId: listing2._id.toString(),
        checkIn,
        checkOut,
        guests: 2,
        guestName: "User B",
        guestEmail: "b@test.com",
        guestPhone: "9999999992",
      },
    });

    await Promise.all([
      bookingController.createBooking(ctxA.req, ctxA.res),
      bookingController.createBooking(ctxB.req, ctxB.res),
    ]);

    assert.ok(ctxA.resState.redirectUrl.startsWith("/bookings/review/"));
    assert.ok(ctxB.resState.redirectUrl.startsWith("/bookings/review/"));

    const [count1, count2] = await Promise.all([
      Booking.countDocuments({ listingId: listing1._id }),
      Booking.countDocuments({ listingId: listing2._id }),
    ]);
    assert.equal(count1, 1);
    assert.equal(count2, 1);
  });

  it("Test 5: Active 10-minute reservation hold blocks a second overlapping booking", async () => {
    const checkIn = new Date(futureDate(50));
    const checkOut = new Date(futureDate(53));

    await Booking.create({
      listingId: listing1._id,
      userId: userA._id,
      checkIn,
      checkOut,
      guests: 2,
      totalPrice: 17700,
      status: "pending",
      isPaid: false,
      createdAt: new Date(Date.now() - 2 * 60 * 1000), // 2 mins ago (active hold)
    });

    const ctxB = createMockReqRes({
      user: { _id: userB._id },
      body: {
        listingId: listing1._id.toString(),
        checkIn: futureDate(50),
        checkOut: futureDate(53),
        guests: 2,
        guestName: "User B",
        guestEmail: "b@test.com",
        guestPhone: "9999999992",
      },
    });

    await bookingController.createBooking(ctxB.req, ctxB.res);

    assert.equal(ctxB.resState.redirectUrl, `/listings/${listing1._id}`);
    assert.equal(ctxB.flash[0].type, "error");

    const dbBookings = await Booking.find({ listingId: listing1._id });
    assert.equal(dbBookings.length, 1);
    assert.equal(dbBookings[0].userId.toString(), userA._id.toString());
    await assertNoOverlappingActiveBookings(listing1._id);
  });

  it("Test 6: Expired pending reservation is cancelled and does not block a new booking", async () => {
    const checkIn = new Date(futureDate(60));
    const checkOut = new Date(futureDate(63));

    const expiredBooking = await Booking.create({
      listingId: listing1._id,
      userId: userA._id,
      checkIn,
      checkOut,
      guests: 2,
      totalPrice: 17700,
      status: "pending",
      isPaid: false,
      createdAt: new Date(Date.now() - 15 * 60 * 1000), // 15 mins ago (expired)
    });

    const ctxB = createMockReqRes({
      user: { _id: userB._id },
      body: {
        listingId: listing1._id.toString(),
        checkIn: futureDate(60),
        checkOut: futureDate(63),
        guests: 2,
        guestName: "User B",
        guestEmail: "b@test.com",
        guestPhone: "9999999992",
      },
    });

    await bookingController.createBooking(ctxB.req, ctxB.res);

    assert.ok(ctxB.resState.redirectUrl.startsWith("/bookings/review/"));

    const oldInDb = await Booking.findById(expiredBooking._id);
    assert.equal(oldInDb.status, "cancelled");

    const activeBookings = await Booking.find({
      listingId: listing1._id,
      status: { $in: ["pending", "confirmed"] },
    });
    assert.equal(activeBookings.length, 1);
    assert.equal(activeBookings[0].userId.toString(), userB._id.toString());
    await assertNoOverlappingActiveBookings(listing1._id);
  });

  it("Test 7: Same payment-success request submitted concurrently twice -> only 1 payment & 1 confirmed booking", async () => {
    const booking = await Booking.create({
      listingId: listing1._id,
      userId: userA._id,
      checkIn: new Date(futureDate(70)),
      checkOut: new Date(futureDate(72)),
      guests: 2,
      totalPrice: 11800,
      guestName: "User A",
      guestEmail: "a@test.com",
      guestPhone: "9999999991",
      status: "pending",
      isPaid: false,
    });

    const idempotencyKey = "idem-key-concurrent-payment-001";
    const session = {
      paymentIdempotencyKeys: {
        [booking._id.toString()]: [idempotencyKey],
      },
    };

    const payload = {
      bookingId: booking._id.toString(),
      upiId: "usera@okaxis",
      amount: "11800.00",
      paymentStatus: "success",
      idempotencyKey,
    };

    const ctx1 = createMockReqRes({ user: { _id: userA._id }, body: { ...payload }, session });
    const ctx2 = createMockReqRes({ user: { _id: userA._id }, body: { ...payload }, session });

    await Promise.all([
      paymentController.paymentSuccess(ctx1.req, ctx1.res),
      paymentController.paymentSuccess(ctx2.req, ctx2.res),
    ]);

    const payments = await Payment.find({ bookingId: booking._id, status: "success" });
    assert.equal(payments.length, 1);

    const updatedBooking = await Booking.findById(booking._id);
    assert.equal(updatedBooking.status, "confirmed");
    assert.equal(updatedBooking.isPaid, true);
    assert.equal(updatedBooking.paymentId.toString(), payments[0]._id.toString());
  });

  it("Test 8: Transaction fails mid-way during booking creation -> no partial booking or lock version change", async () => {
    const originalSave = Booking.prototype.save;
    Booking.prototype.save = async function () {
      throw new Error("Simulated DB write failure mid-transaction");
    };

    const ctx = createMockReqRes({
      user: { _id: userA._id },
      body: {
        listingId: listing1._id.toString(),
        checkIn: futureDate(80),
        checkOut: futureDate(82),
        guests: 2,
        guestName: "User A",
        guestEmail: "a@test.com",
        guestPhone: "9999999991",
      },
    });

    try {
      await assert.rejects(
        () => bookingController.createBooking(ctx.req, ctx.res),
        /Simulated DB write failure mid-transaction/
      );
    } finally {
      Booking.prototype.save = originalSave;
    }

    const bookingsCount = await Booking.countDocuments({ listingId: listing1._id });
    assert.equal(bookingsCount, 0);

    const listingInDb = await Listing.findById(listing1._id);
    assert.equal(listingInDb.bookingVersion, 0);
  });

  it("Test 9: Transaction retry behavior on WriteConflict (112) + 5-way concurrent booking stress test", async () => {
    // 9a. Verify withTransaction retries on WriteConflict and succeeds cleanly
    let attempts = 0;
    const versionAfterRetry = await withTransaction(async (session) => {
      attempts++;
      const updated = await Listing.findByIdAndUpdate(
        listing1._id,
        { $inc: { bookingVersion: 1 } },
        { session, returnDocument: "after" }
      );
      if (attempts === 1) {
        throw new MongoServerError({
          message: "WriteConflict",
          code: 112,
          codeName: "WriteConflict",
          errorLabels: ["TransientTransactionError"],
        });
      }
      return updated.bookingVersion;
    });

    assert.equal(attempts, 2);
    assert.equal(versionAfterRetry, 1);

    // 9b. 5 concurrent booking requests on the same listing & dates -> exactly 1 succeeds
    const checkIn = futureDate(90);
    const checkOut = futureDate(93);
    const contexts = Array.from({ length: 5 }, (_, idx) =>
      createMockReqRes({
        user: { _id: idx % 2 === 0 ? userA._id : userB._id },
        body: {
          listingId: listing1._id.toString(),
          checkIn,
          checkOut,
          guests: 2,
          guestName: `User ${idx}`,
          guestEmail: `user${idx}@test.com`,
          guestPhone: `999999990${idx}`,
        },
      })
    );

    await Promise.all(
      contexts.map((c) => bookingController.createBooking(c.req, c.res))
    );

    const winners = contexts.filter((c) =>
      c.resState.redirectUrl?.startsWith("/bookings/review/")
    );
    assert.equal(winners.length, 1);

    const activeCount = await Booking.countDocuments({
      listingId: listing1._id,
      status: { $in: ["pending", "confirmed"] },
    });
    assert.equal(activeCount, 1);
    await assertNoOverlappingActiveBookings(listing1._id);
  });

  it("Test 10: Booking ownership enforcement in updateBooking, confirmBooking, and paymentSuccess", async () => {
    const checkIn = new Date(futureDate(100));
    const checkOut = new Date(futureDate(102));

    const bookingA = await Booking.create({
      listingId: listing1._id,
      userId: userA._id,
      checkIn,
      checkOut,
      guests: 2,
      totalPrice: 11800,
      status: "pending",
      isPaid: false,
    });

    // User B tries to update User A's booking
    const updateCtx = createMockReqRes({
      user: { _id: userB._id },
      body: { checkIn: futureDate(101), checkOut: futureDate(103), guests: 3 },
    });
    updateCtx.req.params = { id: bookingA._id.toString() };
    await bookingController.updateBooking(updateCtx.req, updateCtx.res);
    assert.equal(updateCtx.resState.redirectUrl, "/dashboard");
    assert.equal(updateCtx.flash[0].type, "error");

    // User B tries to confirm User A's booking
    const confirmCtx = createMockReqRes({
      user: { _id: userB._id },
      body: {
        bookingId: bookingA._id.toString(),
        guestName: "Attacker",
        guestEmail: "attacker@test.com",
        guestPhone: "0000000000",
      },
    });
    await bookingController.confirmBooking(confirmCtx.req, confirmCtx.res);
    assert.equal(confirmCtx.resState.redirectUrl, "/dashboard");
    assert.equal(confirmCtx.flash[0].type, "error");

    // User B tries to pay for User A's booking
    const payCtx = createMockReqRes({
      user: { _id: userB._id },
      body: {
        bookingId: bookingA._id.toString(),
        upiId: "userb@okaxis",
        amount: "11800.00",
        paymentStatus: "success",
      },
    });
    await paymentController.paymentSuccess(payCtx.req, payCtx.res);
    assert.equal(payCtx.resState.redirectUrl, "/dashboard");
    assert.equal(payCtx.flash[0].type, "error");

    const unchanged = await Booking.findById(bookingA._id);
    assert.equal(unchanged.guests, 2);
    assert.equal(unchanged.isPaid, false);
    assert.equal(unchanged.status, "pending");
  });
});
