
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const path = require("path");
const crypto = require("crypto");

require("dotenv").config({ path: path.join(__dirname, ".env") });

const app = express();
const sessionCookieName = "smartbite_admin";
const sessionDurationMs = 8 * 60 * 60 * 1000;
const customerSessionCookieName = "smartbite_customer";
const customerSessionDurationMs = 30 * 24 * 60 * 60 * 1000;

// ======================================================
// FEATURE 1: MIDDLEWARE
// Middleware handles incoming HTTP requests.
// ======================================================

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "..", "public")));

// Serve frontend homepage
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "..", "public", "index.html"));
});

function constantTimeEqual(left, right) {
  const leftBuffer = Buffer.from(String(left));
  const rightBuffer = Buffer.from(String(right));
  return leftBuffer.length === rightBuffer.length &&
    crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function adminSessionSecret() {
  const secret = process.env.SESSION_SECRET;
  return typeof secret === "string" &&
    secret.length >= 32 &&
    !secret.startsWith("replace-with-")
    ? secret
    : null;
}

function adminCredentialsConfigured() {
  return Boolean(
    process.env.ADMIN_USERNAME &&
    process.env.ADMIN_USERNAME.trim() &&
    process.env.ADMIN_PASSWORD &&
    process.env.ADMIN_PASSWORD.length >= 12 &&
    !process.env.ADMIN_PASSWORD.startsWith("replace-with-") &&
    adminSessionSecret()
  );
}

function signSession(expiration) {
  return crypto
    .createHmac("sha256", adminSessionSecret())
    .update(expiration)
    .digest("hex");
}

function getSessionToken(req) {
  const cookies = (req.headers.cookie || "").split(";");
  const sessionCookie = cookies.find(cookie =>
    cookie.trim().startsWith(`${sessionCookieName}=`)
  );
  return sessionCookie
    ? sessionCookie.trim().slice(sessionCookieName.length + 1)
    : "";
}

function hasAdminSession(req) {
  const secret = adminSessionSecret();
  if (!secret) return false;

  const [expiration, signature, ...extra] = getSessionToken(req).split(".");
  if (
    extra.length ||
    !/^\d+$/.test(expiration || "") ||
    Number(expiration) <= Date.now() ||
    !signature
  ) {
    return false;
  }

  return constantTimeEqual(signature, signSession(expiration));
}

function requireAdmin(req, res, next) {
  if (!hasAdminSession(req)) {
    return res.status(401).json({ message: "Admin sign-in required" });
  }
  next();
}

function needsReplicaSet(error) {
  return typeof error.message === "string" &&
    /Transaction numbers are only allowed|does not support retryable writes|replica set/i
      .test(error.message);
}

const replicaSetRequiredMessage =
  "Checkout requires MongoDB configured as a replica set and retryWrites=false in MONGODB_URI. Follow backend/README.md.";

function setSessionCookie(res, value, maxAge) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `${sessionCookieName}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure}`
  );
}

function getCookie(req, name) {
  const cookie = (req.headers.cookie || "").split(";").find(part =>
    part.trim().startsWith(`${name}=`)
  );
  return cookie ? cookie.trim().slice(name.length + 1) : "";
}

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function hashPassword(password, salt) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (error, derivedKey) => {
      if (error) return reject(error);
      resolve(derivedKey.toString("hex"));
    });
  });
}

function setCustomerSessionCookie(res, value, maxAge) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `${customerSessionCookieName}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure}`
  );
}

async function customerFromRequest(req) {
  const token = getCookie(req, customerSessionCookieName);
  if (!/^[a-f0-9]{64}$/.test(token)) return null;

  const session = await CustomerSession.findOne({
    tokenHash: hashToken(token),
    expiresAt: { $gt: new Date() }
  }).populate("customerId", "name email");

  return session ? session.customerId : null;
}

app.get("/api/auth/session", async (req, res) => {
  if (hasAdminSession(req)) return res.json({ role: "admin" });

  try {
    const customer = await customerFromRequest(req);
    res.json({
      role: customer ? "customer" : null,
      user: customer
        ? { name: customer.name, email: customer.email }
        : null
    });
  } catch (error) {
    console.error("Could not read customer session:", error);
    res.status(500).json({ message: "Could not read sign-in status" });
  }
});

app.post("/api/auth/admin-login", (req, res) => {
  if (!adminCredentialsConfigured()) {
    return res.status(503).json({
      message: "Set ADMIN_USERNAME, an ADMIN_PASSWORD of at least 12 characters, and a random SESSION_SECRET of at least 32 characters in backend/.env"
    });
  }

  const { username, password } = req.body;
  if (
    typeof username !== "string" ||
    typeof password !== "string" ||
    !constantTimeEqual(username, process.env.ADMIN_USERNAME) ||
    !constantTimeEqual(password, process.env.ADMIN_PASSWORD)
  ) {
    return res.status(401).json({ message: "Invalid username or password" });
  }

  const expiration = String(Date.now() + sessionDurationMs);
  setSessionCookie(
    res,
    `${expiration}.${signSession(expiration)}`,
    sessionDurationMs / 1000
  );
  res.json({ role: "admin" });
});

app.post("/api/auth/admin-logout", (req, res) => {
  setSessionCookie(res, "", 0);
  res.json({ message: "Signed out" });
});

app.post("/api/auth/register", async (req, res) => {
  const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
    ? req.body
    : {};
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string"
    ? body.email.trim().toLowerCase()
    : "";
  const password = typeof body.password === "string"
    ? body.password
    : "";

  if (
    !name ||
    name.length > 80 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 254 ||
    password.length < 8 ||
    password.length > 128
  ) {
    return res.status(400).json({
      message: "Enter a name, valid email, and password with 8–128 characters."
    });
  }

  try {
    const passwordSalt = crypto.randomBytes(16).toString("hex");
    const passwordHash = await hashPassword(password, passwordSalt);
    const customer = await Customer.create({
      name,
      email,
      passwordSalt,
      passwordHash
    });
    const token = crypto.randomBytes(32).toString("hex");

    await CustomerSession.create({
      customerId: customer._id,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + customerSessionDurationMs)
    });

    setCustomerSessionCookie(
      res,
      token,
      customerSessionDurationMs / 1000
    );
    res.status(201).json({
      role: "customer",
      user: { name: customer.name, email: customer.email }
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: "An account with that email already exists." });
    }
    console.error("Customer registration failed:", error);
    res.status(500).json({ message: "Could not create your account." });
  }
});

app.post("/api/auth/login", async (req, res) => {
  const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
    ? req.body
    : {};
  const email = typeof body.email === "string"
    ? body.email.trim().toLowerCase()
    : "";
  const password = typeof body.password === "string"
    ? body.password
    : "";

  if (!email || email.length > 254 || !password || password.length > 128) {
    return res.status(400).json({ message: "Enter your email and password." });
  }

  try {
    const customer = await Customer.findOne({ email });
    const passwordHash = await hashPassword(
      password,
      customer ? customer.passwordSalt : "smartbite-invalid-login-salt"
    );
    if (!customer || !constantTimeEqual(passwordHash, customer.passwordHash)) {
      return res.status(401).json({ message: "Email or password is incorrect." });
    }

    const token = crypto.randomBytes(32).toString("hex");
    await CustomerSession.create({
      customerId: customer._id,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + customerSessionDurationMs)
    });

    setCustomerSessionCookie(
      res,
      token,
      customerSessionDurationMs / 1000
    );
    res.json({
      role: "customer",
      user: { name: customer.name, email: customer.email }
    });
  } catch (error) {
    console.error("Customer sign-in failed:", error);
    res.status(500).json({ message: "Could not sign in." });
  }
});

app.post("/api/auth/logout", async (req, res) => {
  try {
    const token = getCookie(req, customerSessionCookieName);
    if (/^[a-f0-9]{64}$/.test(token)) {
      await CustomerSession.deleteOne({ tokenHash: hashToken(token) });
    }
    setCustomerSessionCookie(res, "", 0);
    res.json({ message: "Signed out" });
  } catch (error) {
    console.error("Customer sign-out failed:", error);
    res.status(500).json({ message: "Could not sign out." });
  }
});

// ======================================================
// FEATURE 2: DATABASE CONNECTION
// Mongoose connects Node.js with MongoDB.
// ======================================================

const mongoUri = process.env.MONGODB_URI ||
  "mongodb://127.0.0.1:27017/SmartFoodDB?retryWrites=false";

let supportsTransactions = false;

mongoose.connect(mongoUri)
  .then(() => console.log("MongoDB Connected"))
  .catch(err => console.error("Database Error:", err));


// ======================================================
// FEATURE 3: FOOD SCHEMA
// Schema defines the structure of food documents.
// ======================================================

const foodSchema = new mongoose.Schema({

  name: {
    type: String,
    required: true,
    trim: true
  },

  category: {
    type: String,
    required: true,
    trim: true
  },

  price: {
    type: Number,
    required: true,
    min: 0.01
  },

  image: {
    type: String,
    default: "🍽️"
  },

  // STOCK MANAGEMENT:
  // Stores the available quantity of each food item.
  stock: {
    type: Number,
    default: 100,
    min: 0
  },

  // SOFT DELETE:
  // false means the item is unavailable but not permanently deleted.
  available: {
    type: Boolean,
    default: true
  }

}, { timestamps: true });


// ======================================================
// FEATURE 4: DATABASE INDEXING
// Indexes improve the speed of frequently used queries.
// ======================================================

// Compound index for menu filtering.
foodSchema.index({ available: 1, category: 1 });

// Index for searching food by name.
foodSchema.index({ name: 1 });

const Food = mongoose.model("Food", foodSchema);

const customerSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 80
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    maxlength: 254
  },
  passwordSalt: {
    type: String,
    required: true
  },
  passwordHash: {
    type: String,
    required: true
  }
}, { timestamps: true });

const Customer = mongoose.model("Customer", customerSchema);

const customerSessionSchema = new mongoose.Schema({
  customerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Customer",
    required: true
  },
  tokenHash: {
    type: String,
    required: true,
    unique: true
  },
  expiresAt: {
    type: Date,
    required: true,
    index: { expires: 0 }
  }
}, { timestamps: true });

const CustomerSession = mongoose.model("CustomerSession", customerSessionSchema);


// ======================================================
// FEATURE 5: FOOD IMAGE FUNCTION
// Automatically selects an emoji based on food name.
// ======================================================

function foodImageFor(name, category) {

  const itemName = name.toLowerCase();

  if (/pizza/.test(itemName)) return "🍕";
  if (/burger|hamburger|zinger/.test(itemName)) return "🍔";
  if (/fries|chips/.test(itemName)) return "🍟";
  if (/chicken|wing/.test(itemName)) return "🍗";
  if (/sandwich/.test(itemName)) return "🥪";
  if (/roll|wrap/.test(itemName)) return "🌯";
  if (/coffee|tea|drink|juice/.test(itemName)) return "🥤";

  const images = {
    pizza: "🍕",
    burger: "🍔",
    roll: "🌯",
    snacks: "🍟",
    drinks: "🥤"
  };

  return images[category.toLowerCase()] || "🍽️";
}


// ======================================================
// FEATURE 6: ORDER SCHEMA
// Stores customer orders and their details.
// ======================================================

const orderSchema = new mongoose.Schema({

  customerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Customer",
    default: null
  },

  customerName: {
    type: String,
    required: true,
    trim: true
  },

  paymentMethod: {
    type: String,
    enum: ["Cash on delivery", "Demo card"],
    default: "Cash on delivery"
  },

  paymentStatus: {
    type: String,
    enum: ["Pending", "Demo - not charged"],
    default: "Pending"
  },

  items: [{

    // Reference to original Food document.
    foodId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Food",
      required: true
    },

    name: String,

    quantity: {
      type: Number,
      required: true,
      min: 1
    },

    // Price snapshot at the time of ordering.
    price: Number

  }],

  total: {
    type: Number,
    required: true,
    min: 0
  },

  status: {
    type: String,
    enum: ["Pending", "Preparing", "Completed", "Cancelled"],
    default: "Pending"
  },

  date: {
    type: Date,
    default: Date.now
  }

}, { timestamps: true });


// ======================================================
// FEATURE 7: ORDER INDEXING
// Speeds up order history and bestseller queries.
// ======================================================

orderSchema.index({ date: -1 });
orderSchema.index({ status: 1, date: -1 });
orderSchema.index({ "items.foodId": 1 });
orderSchema.index({ customerId: 1, date: -1 });

const Order = mongoose.model("Order", orderSchema);

const reviewSchema = new mongoose.Schema({
  foodId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Food",
    required: true
  },
  customerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Customer",
    required: true
  },
  rating: {
    type: Number,
    required: true,
    min: 1,
    max: 5,
    validate: Number.isInteger
  },
  comment: {
    type: String,
    required: true,
    trim: true,
    maxlength: 1000
  },
  adminReply: {
    type: String,
    default: "",
    trim: true,
    maxlength: 1000
  },
  adminReplyAt: {
    type: Date,
    default: null
  }
}, { timestamps: true });

reviewSchema.index({ customerId: 1, foodId: 1 }, { unique: true });
reviewSchema.index({ foodId: 1, createdAt: -1 });

const Review = mongoose.model("Review", reviewSchema);


// ======================================================
// FEATURE 8: SEED DATA
// Inserts sample foods when database is empty.
// ======================================================

async function seedFoods() {

  const count = await Food.countDocuments();

  await Food.updateMany(
    { $or: [{ stock: { $exists: false } }, { stock: null }] },
    { $set: { stock: 100 } }
  );

  if (count === 0) {

    await Food.insertMany([
      { name: "Zinger Burger", category: "Burger", price: 550, image: "🍔" },
      { name: "Pizza", category: "Pizza", price: 1200, image: "🍕" },
      { name: "French Fries", category: "Snacks", price: 250, image: "🍟" },
      { name: "Chicken Roll", category: "Roll", price: 300, image: "🌯" },
      { name: "Sandwich", category: "Snacks", price: 400, image: "🥪" },
      { name: "Cold Drink", category: "Drinks", price: 150, image: "🥤" }
    ]);

    console.log("Sample foods inserted");
  }
}


// ======================================================
// FEATURE 9: CREATE FOOD (CREATE)
// POST /api/foods
// Admin adds a new food item.
// ======================================================

app.post("/api/foods", requireAdmin, async (req, res) => {

  try {

    const { name, category, image } = req.body;
    const price = Number(req.body.price);
    const stock = req.body.stock === undefined
      ? 100
      : Number(req.body.stock);

    // INPUT VALIDATION
    if (
      typeof name !== "string" || !name.trim() ||
      typeof category !== "string" || !category.trim() ||
      !Number.isFinite(price) || price <= 0 ||
      !Number.isInteger(stock) || stock < 0
    ) {
      return res.status(400).json({
        message: "Invalid food details"
      });
    }

    // CREATE OPERATION
    const food = await Food.create({

      name: name.trim(),
      category: category.trim(),
      price,
      stock,

      image: typeof image === "string" && image.trim()
        ? image.trim()
        : foodImageFor(name, category)

    });

    res.status(201).json({
      message: "Food added successfully",
      food
    });

  } catch (error) {

    console.error(error);

    res.status(500).json({
      message: "Could not add food"
    });

  }

});


// ======================================================
// FEATURE 10: READ ALL FOODS (READ)
// GET /api/foods
// .select() retrieves only required fields.
// .lean() returns plain JavaScript objects.
// ======================================================

app.get("/api/foods", async (req, res) => {

  try {

    const foods = await Food.find({ available: true })
      .select("name category price image stock")
      .sort({ category: 1, name: 1 })
      .lean();

    const reviewSummaries = foods.length
      ? await Review.aggregate([
        { $match: { foodId: { $in: foods.map(food => food._id) } } },
        {
          $group: {
            _id: "$foodId",
            averageRating: { $avg: "$rating" },
            reviewCount: { $sum: 1 }
          }
        }
      ])
      : [];
    const summaryByFoodId = new Map(reviewSummaries.map(summary => [
      summary._id.toString(),
      summary
    ]));

    res.json(foods.map(food => {
      const summary = summaryByFoodId.get(food._id.toString());
      return {
        ...food,
        averageRating: summary ? Number(summary.averageRating.toFixed(1)) : 0,
        reviewCount: summary ? summary.reviewCount : 0
      };
    }));

  } catch (error) {

    res.status(500).json({
      message: "Could not fetch foods"
    });

  }

});


// ======================================================
// FEATURE 11: READ SINGLE FOOD
// GET /api/foods/:id
// Finds one food using its MongoDB ObjectId.
// ======================================================

app.get("/api/foods/:id", async (req, res) => {

  try {

    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid food ID" });
    }

    const food = await Food.findOne({
      _id: req.params.id,
      available: true
    }).lean();

    if (!food) {
      return res.status(404).json({ message: "Food not found" });
    }

    res.json(food);

  } catch (error) {

    res.status(500).json({ message: "Could not fetch food" });

  }

});

app.get("/api/foods/:id/reviews", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid food ID." });
    }

    const reviews = await Review.find({ foodId: req.params.id })
      .sort({ createdAt: -1 })
      .populate("customerId", "name")
      .lean();
    const customer = await customerFromRequest(req);
    const viewerReview = customer
      ? reviews.find(review =>
        review.customerId && review.customerId._id.equals(customer._id)
      )
      : null;

    res.json({
      reviews: reviews.map(review => ({
        _id: review._id,
        customerName: review.customerId ? review.customerId.name : "Customer",
        rating: review.rating,
        comment: review.comment,
        adminReply: review.adminReply,
        adminReplyAt: review.adminReplyAt,
        createdAt: review.createdAt
      })),
      viewerReview: viewerReview
        ? {
          rating: viewerReview.rating,
          comment: viewerReview.comment
        }
        : null,
      canReview: Boolean(customer)
    });
  } catch (error) {
    console.error("Could not load food reviews:", error);
    res.status(500).json({ message: "Could not load reviews." });
  }
});

app.put("/api/foods/:id/reviews", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid food ID." });
    }

    const customer = await customerFromRequest(req);
    if (!customer) {
      return res.status(401).json({ message: "Sign in to leave a review." });
    }

    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {};
    const rating = Number(body.rating);
    const comment = typeof body.comment === "string" ? body.comment.trim() : "";
    if (!Number.isInteger(rating) || rating < 1 || rating > 5 || !comment || comment.length > 1000) {
      return res.status(400).json({
        message: "Choose a 1–5 star rating and enter a review up to 1000 characters."
      });
    }

    const foodExists = await Food.exists({
      _id: req.params.id,
      available: true
    });
    if (!foodExists) {
      return res.status(404).json({ message: "Food not found." });
    }

    const review = await Review.findOneAndUpdate(
      { foodId: req.params.id, customerId: customer._id },
      {
        $set: {
          rating,
          comment
        }
      },
      {
        upsert: true,
        returnDocument: "after",
        runValidators: true,
        setDefaultsOnInsert: true
      }
    );

    res.json({
      message: "Review saved.",
      review: {
        rating: review.rating,
        comment: review.comment
      }
    });
  } catch (error) {
    console.error("Could not save food review:", error);
    res.status(500).json({ message: "Could not save your review." });
  }
});


// ======================================================
// FEATURE 12: UPDATE FOOD (UPDATE)
// PATCH /api/foods/:id
// Updates food name, category, price, image and stock.
// ======================================================

app.patch("/api/foods/:id", requireAdmin, async (req, res) => {

  try {

    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid food ID" });
    }

    const { name, category, image, price, stock } = req.body;

    const updates = {};

    if (name !== undefined) {
      if (typeof name !== "string" || !name.trim()) {
        return res.status(400).json({ message: "Invalid name" });
      }
      updates.name = name.trim();
    }

    if (category !== undefined) {
      if (typeof category !== "string" || !category.trim()) {
        return res.status(400).json({ message: "Invalid category" });
      }
      updates.category = category.trim();
    }

    if (price !== undefined) {
      if (!Number.isFinite(Number(price)) || Number(price) <= 0) {
        return res.status(400).json({ message: "Invalid price" });
      }
      updates.price = Number(price);
    }

    if (stock !== undefined) {
      if (!Number.isInteger(Number(stock)) || Number(stock) < 0) {
        return res.status(400).json({ message: "Invalid stock" });
      }
      updates.stock = Number(stock);
    }

    if (image !== undefined) {
      if (typeof image !== "string") {
        return res.status(400).json({ message: "Invalid image" });
      }
      updates.image = image.trim();
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ message: "No valid fields provided" });
    }

    // UPDATE OPERATION
    const food = await Food.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      { returnDocument: "after", runValidators: true }
    );

    if (!food) {
      return res.status(404).json({ message: "Food not found" });
    }

    res.json({
      message: "Food updated successfully",
      food
    });

  } catch (error) {

    res.status(500).json({ message: "Could not update food" });

  }

});


// ======================================================
// FEATURE 13: DELETE FOOD (DELETE)
// DELETE /api/foods/:id
// SOFT DELETE: marks food unavailable.
// Food remains stored in MongoDB.
// ======================================================

app.delete("/api/foods/:id", requireAdmin, async (req, res) => {

  try {

    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid food ID" });
    }

    const food = await Food.findByIdAndUpdate(
      req.params.id,
      { $set: { available: false } },
      { returnDocument: "after" }
    );

    if (!food) {
      return res.status(404).json({ message: "Food not found" });
    }

    res.json({
      message: "Food removed from menu",
      food
    });

  } catch (error) {

    res.status(500).json({ message: "Could not delete food" });

  }

});


// ======================================================
// FEATURE 14: ORDER PLACEMENT
// POST /api/orders
// ======================================================

async function reserveOrderItems(quantities, session) {
  const savedItems = [];
  let total = 0;

  for (const [foodId, quantity] of quantities) {
    const options = { returnDocument: "after" };
    if (session) options.session = session;

    const food = await Food.findOneAndUpdate(
      {
        _id: foodId,
        available: true,
        stock: { $gte: quantity }
      },
      { $inc: { stock: -quantity } },
      options
    );

    if (!food) {
      throw new Error("Food unavailable or insufficient stock");
    }

    savedItems.push({
      foodId: food._id,
      name: food.name,
      quantity,
      price: food.price
    });
    total += food.price * quantity;
  }

  return { savedItems, total };
}

function newOrder({ customer, customerName, paymentMethod, savedItems, total }) {
  return new Order({
    customerId: customer ? customer._id : null,
    customerName,
    paymentMethod,
    paymentStatus: paymentMethod === "Demo card"
      ? "Demo - not charged"
      : "Pending",
    items: savedItems,
    total
  });
}

async function placeOrderWithCompensation(orderDetails, quantities) {
  const reservedItems = [];

  try {
    const savedItems = [];
    let total = 0;

    for (const [foodId, quantity] of quantities) {
      const food = await Food.findOneAndUpdate(
        {
          _id: foodId,
          available: true,
          stock: { $gte: quantity }
        },
        { $inc: { stock: -quantity } },
        { returnDocument: "after" }
      );

      if (!food) {
        throw new Error("Food unavailable or insufficient stock");
      }

      reservedItems.push({ foodId: food._id, quantity });
      savedItems.push({
        foodId: food._id,
        name: food.name,
        quantity,
        price: food.price
      });
      total += food.price * quantity;
    }

    const order = newOrder({ ...orderDetails, savedItems, total });
    await order.save();
    return order;
  } catch (error) {
    const rollbackErrors = [];
    for (const item of reservedItems.reverse()) {
      try {
        const result = await Food.updateOne(
          { _id: item.foodId },
          { $inc: { stock: item.quantity } }
        );
        if (result.matchedCount !== 1) {
          throw new Error(`Food ${item.foodId} is missing`);
        }
      } catch (rollbackError) {
        rollbackErrors.push(rollbackError);
      }
    }

    if (rollbackErrors.length) {
      console.error("Order stock rollback was incomplete:", rollbackErrors);
      throw new Error(
        "Order failed and stock could not be fully restored. Contact the administrator."
      );
    }
    throw error;
  }
}

app.post("/api/orders", async (req, res) => {
  let session;

  try {
    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {};
    const customer = await customerFromRequest(req);
    const customerName = customer
      ? customer.name
      : typeof body.customerName === "string"
        ? body.customerName.trim()
        : "";
    const { items } = body;
    const paymentMethod = body.paymentMethod || "Cash on delivery";

    if (
      !customerName ||
      customerName.length > 80 ||
      !Array.isArray(items) ||
      items.length === 0
    ) {
      return res.status(400).json({ message: "Enter your name and select food." });
    }

    if (!["Cash on delivery", "Demo card"].includes(paymentMethod)) {
      return res.status(400).json({ message: "Invalid payment method." });
    }

    const quantities = new Map();
    for (const item of items) {
      if (
        !item ||
        !mongoose.isValidObjectId(item.foodId) ||
        !Number.isInteger(Number(item.quantity)) ||
        Number(item.quantity) < 1 ||
        Number(item.quantity) > 20
      ) {
        return res.status(400).json({ message: "Invalid food ID or quantity." });
      }

      const id = item.foodId.toString();
      quantities.set(id, (quantities.get(id) || 0) + Number(item.quantity));
      if (quantities.get(id) > 20) {
        return res.status(400).json({
          message: "Maximum 20 units per food item."
        });
      }
    }

    const orderDetails = {
      customer,
      customerName,
      paymentMethod
    };
    let order;

    if (supportsTransactions) {
      session = await mongoose.startSession();
      order = await session.withTransaction(async () => {
        const { savedItems, total } = await reserveOrderItems(
          quantities,
          session
        );
        const transactionalOrder = newOrder({
          ...orderDetails,
          savedItems,
          total
        });
        await transactionalOrder.save({ session });
        return transactionalOrder;
      });
    } else {
      order = await placeOrderWithCompensation(orderDetails, quantities);
    }

    res.status(201).json({
      message: paymentMethod === "Demo card"
        ? "Order placed. Demo card was not charged."
        : "Order placed successfully. Pay on delivery.",
      order
    });
  } catch (error) {
    console.error("Order placement failed:", error);
    if (needsReplicaSet(error)) {
      return res.status(503).json({ message: replicaSetRequiredMessage });
    }
    res.status(error.message.includes("Food unavailable") ? 409 : 500).json({
      message: error.message || "Order failed."
    });
  } finally {
    if (session) await session.endSession();
  }
});


// ======================================================
// FEATURE 15: READ ALL ORDERS
// GET /api/orders
// Sorting orders by newest first.
// ======================================================

app.get("/api/orders", requireAdmin, async (req, res) => {

  try {

    const orders = await Order.find()
      .sort({ date: -1 })
      .lean();

    res.json(orders);

  } catch (error) {

    res.status(500).json({ message: "Could not fetch orders" });

  }

});

app.get("/api/orders/mine", async (req, res) => {
  try {
    const customer = await customerFromRequest(req);
    if (!customer) {
      return res.status(401).json({ message: "Sign in to view your orders." });
    }

    const orders = await Order.find({ customerId: customer._id })
      .sort({ date: -1 })
      .lean();
    res.json(orders);
  } catch (error) {
    console.error("Could not fetch customer orders:", error);
    res.status(500).json({ message: "Could not fetch your orders." });
  }
});

app.get("/api/admin/reviews", requireAdmin, async (req, res) => {
  try {
    const reviews = await Review.find()
      .sort({ createdAt: -1 })
      .populate("customerId", "name")
      .populate("foodId", "name")
      .lean();

    res.json(reviews.map(review => ({
      _id: review._id,
      customerName: review.customerId ? review.customerId.name : "Customer",
      foodName: review.foodId ? review.foodId.name : "Removed food",
      rating: review.rating,
      comment: review.comment,
      adminReply: review.adminReply,
      createdAt: review.createdAt
    })));
  } catch (error) {
    console.error("Could not load admin reviews:", error);
    res.status(500).json({ message: "Could not load customer reviews." });
  }
});

app.patch("/api/admin/reviews/:id/reply", requireAdmin, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid review ID." });
    }

    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {};
    const reply = typeof body.reply === "string" ? body.reply.trim() : "";
    if (!reply || reply.length > 1000) {
      return res.status(400).json({
        message: "Enter a reply up to 1000 characters."
      });
    }

    const review = await Review.findByIdAndUpdate(
      req.params.id,
      { $set: { adminReply: reply, adminReplyAt: new Date() } },
      { returnDocument: "after", runValidators: true }
    );
    if (!review) {
      return res.status(404).json({ message: "Review not found." });
    }

    res.json({ message: "Reply saved.", review });
  } catch (error) {
    console.error("Could not save admin review reply:", error);
    res.status(500).json({ message: "Could not save the reply." });
  }
});


// ======================================================
// FEATURE 16: READ SINGLE ORDER
// GET /api/orders/:id
// ======================================================

app.get("/api/orders/:id", requireAdmin, async (req, res) => {

  try {

    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid order ID" });
    }

    const order = await Order.findById(req.params.id).lean();

    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    res.json(order);

  } catch (error) {

    res.status(500).json({ message: "Could not fetch order" });

  }

});


// ======================================================
// FEATURE 17: UPDATE ORDER STATUS
// PATCH /api/orders/:id/status
// Admin changes order status.
// ======================================================

app.patch("/api/orders/:id/status", requireAdmin, async (req, res) => {

  try {

    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid order ID" });
    }

    const allowedStatuses = ["Pending", "Preparing", "Completed"];

    if (!allowedStatuses.includes(req.body.status)) {
      return res.status(400).json({ message: "Invalid order status" });
    }

    const order = await Order.findByIdAndUpdate(
      req.params.id,
      { $set: { status: req.body.status } },
      { returnDocument: "after", runValidators: true }
    );

    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    res.json({
      message: "Order status updated",
      order
    });

  } catch (error) {

    res.status(500).json({ message: "Could not update order" });

  }

});


// ======================================================
// FEATURE 18: CANCEL ORDER USING TRANSACTION
// PATCH /api/orders/:id/cancel
//
// Cancels pending order and restores its stock.
// Both operations succeed or fail together.
// ======================================================

app.patch("/api/orders/:id/cancel", requireAdmin, async (req, res) => {

  const session = await mongoose.startSession();

  try {

    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid order ID" });
    }

    let cancelledOrder;

    await session.withTransaction(async () => {

      const order = await Order.findOneAndUpdate(
        {
          _id: req.params.id,
          status: "Pending"
        },
        {
          $set: { status: "Cancelled" }
        },
        {
          returnDocument: "after",
          session
        }
      );

      if (!order) {
        throw new Error("Order not found or cannot be cancelled");
      }

      // RESTORE STOCK FOR EVERY ORDER ITEM.
      for (const item of order.items) {

        const food = await Food.findByIdAndUpdate(
          item.foodId,
          { $inc: { stock: item.quantity } },
          { session, returnDocument: "after" }
        );

        if (!food) {
          throw new Error("Food record missing; cancellation rolled back");
        }

      }

      cancelledOrder = order;

    });

    res.json({
      message: "Order cancelled and stock restored",
      order: cancelledOrder
    });

  } catch (error) {

    res.status(needsReplicaSet(error) ? 503 : 400).json({
      message: needsReplicaSet(error)
        ? replicaSetRequiredMessage
        : error.message
    });

  } finally {

    await session.endSession();

  }

});


// ======================================================
// FEATURE 19: AGGREGATION PIPELINE
// GET /api/recommendations
//
// $unwind: separates order items.
// $group: calculates total quantities.
// $sort: sorts popular foods.
// $limit: returns top 3.
// ======================================================

app.get("/api/recommendations", async (req, res) => {

  try {

    const popular = await Order.aggregate([

      { $match: { status: { $ne: "Cancelled" } } },

      { $unwind: "$items" },

      {
        $group: {
          _id: "$items.foodId",
          totalOrders: { $sum: "$items.quantity" }
        }
      },

      { $sort: { totalOrders: -1 } },

      { $limit: 3 }

    ]);

    // If there are no orders, return default menu items.
    if (popular.length === 0) {

      const foods = await Food.find({ available: true })
        .limit(3)
        .lean();

      return res.json(foods);

    }

    const foods = await Food.find({
      _id: { $in: popular.map(item => item._id) },
      available: true
    }).lean();

    // Preserve popularity ranking.
    const foodMap = new Map(
      foods.map(food => [food._id.toString(), food])
    );

    res.json(
      popular.flatMap(item => {
        const food = foodMap.get(item._id.toString());

        return food
          ? [{ ...food, totalOrders: item.totalOrders }]
          : [];
      })
    );

  } catch (error) {

    res.status(500).json({
      message: "Could not load recommendations"
    });

  }

});


// ======================================================
// FEATURE 20: BESTSELLER REPORT
// GET /api/bestsellers
//
// Uses MongoDB aggregation to find top 3 foods.
// Cancelled orders are excluded.
// ======================================================

app.get("/api/bestsellers", async (req, res) => {

  try {

    const popular = await Order.aggregate([

      { $match: { status: { $ne: "Cancelled" } } },

      { $unwind: "$items" },

      {
        $group: {
          _id: "$items.foodId",
          unitsSold: { $sum: "$items.quantity" }
        }
      },

      { $sort: { unitsSold: -1, _id: 1 } },

      { $limit: 3 }

    ]);

    if (popular.length === 0) {
      return res.json([]);
    }

    const foods = await Food.find({
      _id: { $in: popular.map(item => item._id) },
      available: true
    }).lean();

    const foodMap = new Map(
      foods.map(food => [food._id.toString(), food])
    );

    const result = popular.flatMap(item => {

      const food = foodMap.get(item._id.toString());

      return food
        ? [{ ...food, unitsSold: item.unitsSold }]
        : [];

    });

    res.json(result);

  } catch (error) {

    res.status(500).json({
      message: "Could not load bestsellers"
    });

  }

});

app.get("/api/admin/sales-report", requireAdmin, async (req, res) => {
  try {
    const report = await Order.aggregate([
      { $match: { status: { $ne: "Cancelled" } } },
      { $unwind: "$items" },
      {
        $lookup: {
          from: Food.collection.name,
          localField: "items.foodId",
          foreignField: "_id",
          as: "food"
        }
      },
      { $unwind: "$food" },
      {
        $group: {
          _id: "$food.category",
          unitsSold: { $sum: "$items.quantity" },
          orderIds: { $addToSet: "$_id" },
          revenue: {
            $sum: { $multiply: ["$items.price", "$items.quantity"] }
          }
        }
      },
      {
        $project: {
          _id: 0,
          category: "$_id",
          unitsSold: 1,
          orderCount: { $size: "$orderIds" },
          revenue: 1
        }
      },
      { $sort: { category: 1 } }
    ]);

    res.json(report);
  } catch (error) {
    console.error("Could not build sales report:", error);
    res.status(500).json({ message: "Could not load sales report" });
  }
});

app.post("/api/admin/validation-check", requireAdmin, async (req, res) => {
  try {
    const database = mongoose.connection.db;
    const hasDemoCollection = await database
      .listCollections({ name: "demo_records" }, { nameOnly: true })
      .hasNext();

    if (!hasDemoCollection) {
      return res.status(503).json({
        message: "Run npm run seed:large-data to configure the MongoDB validator."
      });
    }

    try {
      await database.collection("demo_records").insertOne({
        recordNumber: "invalid",
        category: "",
        amount: -1,
        createdAt: "not-a-date"
      });
    } catch (error) {
      if (error.code === 121) {
        return res.json({
          rejected: true,
          message: "MongoDB rejected the invalid document as expected."
        });
      }
      throw error;
    }

    res.status(500).json({
      rejected: false,
      message: "The demo_records collection does not have the expected validator."
    });
  } catch (error) {
    console.error("MongoDB validation demo failed:", error);
    res.status(500).json({ message: "Could not test MongoDB validation" });
  }
});

app.post("/api/admin/transaction-rollback", requireAdmin, async (req, res) => {
  const session = await mongoose.startSession();
  const rollbackMarker = "SMARTBITE_TEST_ROLLBACK";

  try {
    const food = await Food.findOne({ available: true, stock: { $gte: 1 } })
      .select("stock")
      .lean();

    if (!food) {
      return res.status(409).json({
        message: "Add an available menu item with stock before testing rollback."
      });
    }

    const stockBefore = food.stock;

    try {
      await session.withTransaction(async () => {
        const update = await Food.updateOne(
          { _id: food._id, stock: { $gte: 1 } },
          { $inc: { stock: -1 } },
          { session }
        );
        if (update.modifiedCount !== 1) {
          throw new Error("Could not reserve stock for the rollback test");
        }
        throw new Error(rollbackMarker);
      });
    } catch (error) {
      if (error.message !== rollbackMarker) throw error;
    }

    const foodAfter = await Food.findById(food._id).select("stock").lean();
    if (!foodAfter || foodAfter.stock !== stockBefore) {
      throw new Error("The transaction rollback did not restore stock");
    }

    res.json({
      rolledBack: true,
      message: "Transaction aborted and stock was restored.",
      stockBefore,
      stockAfter: foodAfter.stock
    });
  } catch (error) {
    console.error("Transaction rollback demo failed:", error);
    res.status(500).json({
      message: "Could not run transaction rollback test. Confirm MongoDB is a replica set."
    });
  } finally {
    await session.endSession();
  }
});

function findExplainStage(plan, wantedStage) {
  if (!plan || typeof plan !== "object") return null;
  if (plan.stage === wantedStage) return plan;

  for (const value of Object.values(plan)) {
    if (Array.isArray(value)) {
      for (const child of value) {
        const match = findExplainStage(child, wantedStage);
        if (match) return match;
      }
    } else if (value && typeof value === "object") {
      const match = findExplainStage(value, wantedStage);
      if (match) return match;
    }
  }

  return null;
}

app.get("/api/admin/query-plan", requireAdmin, async (req, res) => {
  try {
    const database = mongoose.connection.db;
    const hasDemoCollection = await database
      .listCollections({ name: "demo_records" }, { nameOnly: true })
      .hasNext();

    if (!hasDemoCollection) {
      return res.status(503).json({
        message: "Run npm run seed:large-data before comparing query plans."
      });
    }

    const collection = database.collection("demo_records");
    const documentsInCollection = await collection.countDocuments();
    const filter = { recordNumber: { $gte: 1 } };
    const before = await collection.find(filter)
      .hint({ $natural: 1 })
      .explain("executionStats");
    const after = await collection.find(filter)
      .hint({ recordNumber: 1 })
      .explain("executionStats");
    const beforeStage = findExplainStage(
      before.executionStats.executionStages,
      "COLLSCAN"
    );
    const afterStage = findExplainStage(
      after.executionStats.executionStages,
      "IXSCAN"
    );

    res.json({
      documentsInCollection,
      before: {
        stage: beforeStage ? "COLLSCAN" : before.queryPlanner.winningPlan.stage,
        totalDocsExamined: before.executionStats.totalDocsExamined,
        executionTimeMillis: before.executionStats.executionTimeMillis
      },
      after: {
        stage: afterStage ? "IXSCAN" : after.queryPlanner.winningPlan.stage,
        totalDocsExamined: after.executionStats.totalDocsExamined,
        executionTimeMillis: after.executionStats.executionTimeMillis
      }
    });
  } catch (error) {
    console.error("Query plan comparison failed:", error);
    res.status(500).json({
      message: "Could not compare query plans. Run the large-data seed and confirm its index exists."
    });
  }
});

app.get("/api/admin/demo-records", requireAdmin, async (req, res) => {
  const page = Number(req.query.page || 1);
  const requestedLimit = Number(req.query.limit || 20);

  if (
    !Number.isInteger(page) ||
    page < 1 ||
    !Number.isInteger(requestedLimit) ||
    requestedLimit < 1
  ) {
    return res.status(400).json({ message: "Page and limit must be positive integers" });
  }

  const limit = Math.min(requestedLimit, 100);

  try {
    const database = mongoose.connection.db;
    const hasDemoCollection = await database
      .listCollections({ name: "demo_records" }, { nameOnly: true })
      .hasNext();

    if (!hasDemoCollection) {
      return res.status(503).json({
        message: "Run npm run seed:large-data to create the demo dataset."
      });
    }

    const collection = database.collection("demo_records");
    const total = await collection.countDocuments();
    const totalPages = Math.ceil(total / limit);
    const records = await collection.find({})
      .sort({ recordNumber: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .toArray();

    res.json({ page, limit, total, totalPages, records });
  } catch (error) {
    console.error("Could not load demo records:", error);
    res.status(500).json({ message: "Could not load demo records" });
  }
});


// ======================================================
// FEATURE 21: GLOBAL ERROR HANDLING
// Handles unmatched API routes.
// ======================================================

app.use((req, res) => {

  res.status(404).json({
    message: "API route not found"
  });

});


// ======================================================
// FEATURE 22: START SERVER
// Server starts only after successful DB connection
// and sample food initialization.
// ======================================================

async function startServer() {

  try {

    await mongoose.connection.asPromise();
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    supportsTransactions = Boolean(hello.setName || hello.msg === "isdbgrid");
    console.log(
      supportsTransactions
        ? "MongoDB transactions available"
        : "Standalone MongoDB detected; using guarded order rollback"
    );

    await Promise.all([
      Customer.init(),
      CustomerSession.init(),
      Order.init(),
      Review.init()
    ]);

    await seedFoods();

    const port = Number(process.env.PORT) || 3000;
    app.listen(port, () => {
      console.log(`Server running at http://localhost:${port}`);
    });

  } catch (error) {

    console.error("Server startup failed:", error);
    process.exit(1);

  }

}

startServer();
