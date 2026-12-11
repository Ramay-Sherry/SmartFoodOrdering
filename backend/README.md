# SmartBite MongoDB lab features

## Setup

1. Install the backend packages with `npm install`.
2. Copy `.env.example` to `.env` and set a strong `ADMIN_PASSWORD` and random `SESSION_SECRET`. Add these values to an existing `.env` rather than replacing your existing settings.
3. Configure MongoDB as a single-node replica set for transactions. In the MongoDB configuration file, set:

   ```yaml
   replication:
     replSetName: rs0
   ```

   Restart the MongoDB service, then run `mongosh` and execute `rs.initiate()`. Wait until `rs.status().ok` is `1`.
4. Set `MONGODB_URI` in `.env` to include `?replicaSet=rs0&retryWrites=false`.
5. Seed the 10,000-document performance collection:

   ```powershell
   npm run seed:large-data
   ```

6. Start the website:

   ```powershell
   npm start
   ```

Transactions intentionally return an explanatory error when connected to a standalone MongoDB server. MongoDB Atlas replica sets also work.

## Demonstrating the eight database features

Open `http://localhost:3000/admin.html` and sign in using the configured admin credentials. Customer pages can browse the menu and place orders; menu editing, order reports, and database demonstrations require the admin role.

1. **Validation:** MongoDB `$jsonSchema` validators enforce food and order field types, required values, and numeric bounds. Use **Test validation** to attempt an invalid insert and see MongoDB reject it.
2. **Indexes:** Startup creates a single-field `foods.category` index and compound indexes for food availability/category and order status/date. `users`-managed order pages also use the date index.
3. **Query optimization:** Use **Compare query plans** to compare `executionStats` for a collection scan with a category-indexed query. The report shows documents examined and execution time.
4. **Aggregation:** **Sales by category** uses `$match`, `$lookup`, `$group`, and `$sort` to report units sold, orders, and revenue.
5. **Transactions:** Order placement atomically decrements inventory and creates the order. **Test transaction rollback** deliberately aborts an inventory update and confirms stock was restored. This requires a replica set.
6. **Concurrency:** Stock is decremented with an atomic `stock >= requested quantity` condition inside the transaction. If two orders compete for the last item, only the request that can reserve it succeeds.
7. **Access control:** Customers can browse and order. The admin panel requires the configured admin credentials; admin APIs use an HTTP-only, signed, eight-hour cookie. Unauthenticated admin API requests are rejected.
8. **Large data:** `npm run seed:large-data` uses `insertMany` to seed at least 10,000 `demo_records`. The admin page displays 20 records per page through a bounded pagination API.

Existing food documents receive an initial stock of 100 during server startup. New menu items can set their stock in the admin panel.
