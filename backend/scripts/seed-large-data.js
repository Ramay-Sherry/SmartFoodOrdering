const mongoose = require("mongoose");
const path = require("path");

require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const uri = process.env.MONGODB_URI ||
  "mongodb://127.0.0.1:27017/SmartFoodDB?retryWrites=false";
const targetCount = 10000;

async function seedLargeDataset() {
  await mongoose.connect(uri);
  const database = mongoose.connection.db;
  const collectionName = "demo_records";
  const exists = await database
    .listCollections({ name: collectionName }, { nameOnly: true })
    .hasNext();

  if (!exists) {
    await database.createCollection(collectionName, {
      validator: {
        $jsonSchema: {
          bsonType: "object",
          required: ["recordNumber", "category", "amount", "createdAt"],
          properties: {
            recordNumber: { bsonType: ["double", "int", "long"], minimum: 1 },
            category: { bsonType: "string", minLength: 1 },
            amount: { bsonType: ["double", "int", "long"], minimum: 0 },
            createdAt: { bsonType: "date" }
          }
        }
      },
      validationLevel: "strict",
      validationAction: "error"
    });
  }

  const collection = database.collection(collectionName);
  await collection.createIndex({ recordNumber: 1 }, { unique: true });

  const count = await collection.countDocuments();
  if (count < targetCount) {
    const lastRecord = await collection.find({})
      .sort({ recordNumber: -1 })
      .limit(1)
      .next();
    const firstRecordNumber = lastRecord ? lastRecord.recordNumber + 1 : 1;
    const documents = Array.from(
      { length: targetCount - count },
      (_, index) => {
        const recordNumber = firstRecordNumber + index;
        return {
          recordNumber,
          category: `Category ${(recordNumber - 1) % 10 + 1}`,
          amount: Number(((recordNumber * 137) % 100000) / 100),
          createdAt: new Date(Date.UTC(2026, 0, 1) + recordNumber * 60000)
        };
      }
    );

    await collection.insertMany(documents, { ordered: true });
  }

  const finalCount = await collection.countDocuments();
  console.log(`demo_records contains ${finalCount} documents.`);
}

seedLargeDataset()
  .catch(error => {
    console.error("Could not seed the large dataset:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
