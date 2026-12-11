
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const path = require("path");

require("dotenv").config({ path: path.join(__dirname, ".env") });

const app = express();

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

// ======================================================
// FEATURE 2: DATABASE CONNECTION
// Mongoose connects Node.js with MongoDB.
// ======================================================

const mongoUri = process.env.MONGODB_URI ||
  "mongodb://127.0.0.1:27017/SmartFoodDB?retryWrites=false";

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

  customerName: {
    type: String,
    required: true,
    trim: true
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
orderSchema.index({ "items.foodId": 1 });

const Order = mongoose.model("Order", orderSchema);


// ======================================================
// FEATURE 8: SEED DATA
// Inserts sample foods when database is empty.
// ======================================================

async function seedFoods() {

  const count = await Food.countDocuments();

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

app.post("/api/foods", async (req, res) => {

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

    res.json(foods);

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


// ======================================================
// FEATURE 12: UPDATE FOOD (UPDATE)
// PATCH /api/foods/:id
// Updates food name, category, price, image and stock.
// ======================================================

app.patch("/api/foods/:id", async (req, res) => {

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
      { new: true, runValidators: true }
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

app.delete("/api/foods/:id", async (req, res) => {

  try {

    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid food ID" });
    }

    const food = await Food.findByIdAndUpdate(
      req.params.id,
      { $set: { available: false } },
      { new: true }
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
// FEATURE 14: MONGODB TRANSACTION
// POST /api/orders
//
// Transaction ensures:
// 1. Stock decreases.
// 2. Order is saved.
// 3. If any operation fails, all changes are rolled back.
//
// IMPORTANT: MongoDB replica set is required.
// ======================================================

app.post("/api/orders", async (req, res) => {

  const session = await mongoose.startSession();

  try {

    const { customerName, items } = req.body;

    if (
      typeof customerName !== "string" ||
      !customerName.trim() ||
      !Array.isArray(items) ||
      items.length === 0
    ) {
      return res.status(400).json({ message: "Invalid order" });
    }

    // Prevent duplicate food entries from being processed separately.
    const quantities = new Map();

    for (const item of items) {

      if (
        !item ||
        !mongoose.isValidObjectId(item.foodId) ||
        !Number.isInteger(Number(item.quantity)) ||
        Number(item.quantity) < 1 ||
        Number(item.quantity) > 20
      ) {
        return res.status(400).json({
          message: "Invalid food ID or quantity"
        });
      }

      const id = item.foodId.toString();

      quantities.set(
        id,
        (quantities.get(id) || 0) + Number(item.quantity)
      );

      if (quantities.get(id) > 20) {
        return res.status(400).json({
          message: "Maximum 20 units per food item"
        });
      }

    }

    let savedItems = [];
    let total = 0;

    // TRANSACTION START
    await session.withTransaction(async () => {

      for (const [foodId, quantity] of quantities) {

        // ATOMIC STOCK UPDATE:
        // Stock is decreased only if sufficient stock exists.
        const food = await Food.findOneAndUpdate(
          {
            _id: foodId,
            available: true,
            stock: { $gte: quantity }
          },
          {
            $inc: { stock: -quantity }
          },
          {
            new: true,
            session
          }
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

      // SAVE ORDER INSIDE THE SAME TRANSACTION.
      const order = new Order({

        customerName: customerName.trim(),
        items: savedItems,
        total

      });

      await order.save({ session });

    });

    // TRANSACTION COMMITTED SUCCESSFULLY
    res.status(201).json({
      message: "Order placed successfully",
      items: savedItems,
      total
    });

  } catch (error) {

    console.error("Order transaction failed:", error);

    res.status(400).json({
      message: error.message || "Order failed"
    });

  } finally {

    // RELEASE DATABASE SESSION
    await session.endSession();

  }

});


// ======================================================
// FEATURE 15: READ ALL ORDERS
// GET /api/orders
// Sorting orders by newest first.
// ======================================================

app.get("/api/orders", async (req, res) => {

  try {

    const orders = await Order.find()
      .sort({ date: -1 })
      .lean();

    res.json(orders);

  } catch (error) {

    res.status(500).json({ message: "Could not fetch orders" });

  }

});


// ======================================================
// FEATURE 16: READ SINGLE ORDER
// GET /api/orders/:id
// ======================================================

app.get("/api/orders/:id", async (req, res) => {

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

app.patch("/api/orders/:id/status", async (req, res) => {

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
      { new: true, runValidators: true }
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

app.patch("/api/orders/:id/cancel", async (req, res) => {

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
          new: true,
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
          { session, new: true }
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

    res.status(400).json({ message: error.message });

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

    await seedFoods();

    app.listen(3000, () => {
      console.log("Server running at http://localhost:3000");
    });

  } catch (error) {

    console.error("Server startup failed:", error);
    process.exit(1);

  }

}

startServer();
