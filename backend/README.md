# SmartBite MongoDB lab features

## Setup

1. Open a terminal in the `backend` folder and install the packages with `npm install`.
2. Copy `.env.example` to `.env` and set an `ADMIN_PASSWORD` of at least 12 characters and a random `SESSION_SECRET` of at least 32 characters. Add these values to an existing `.env` rather than replacing your existing settings.
3. Configure MongoDB as a single-node replica set for transactions. In the MongoDB configuration file, set:

   ```yaml
   replication:
     replSetName: rs0
   ```

   Restart the MongoDB service, then run `mongosh` and execute `rs.initiate()`. Wait until `rs.status().ok` is `1`.
4. Set `MONGODB_URI` in `.env` to include `?replicaSet=rs0&retryWrites=false`.
5. From the `backend` folder, seed the 10,000-document performance collection:

   ```powershell
   npm run seed:large-data
   ```

6. Start the website from the project root:

   ```powershell
   npm start
   ```

   This starts the backend, waits for it to be ready, and opens the homepage.
   Keep the terminal open while using the app. Alternatively, from the
   `backend` folder, run `npm start` and open `http://localhost:3000/` yourself.
   MongoDB must be running locally or `MONGODB_URI` must point to a reachable
   MongoDB instance; the server waits for MongoDB before it starts listening.

Customers can create an account from the **Sign in** link. Passwords are stored as salted scrypt hashes, and signed-in order history is saved to that account. Guest ordering remains available.

Checkout supports cash on delivery and a simulated Visa ending in 4242. The demo card is only a local display preference: the app never accepts or stores real card details, and demo-card orders are not charged.

Signed-in customers can leave or edit one 1–5 star review per menu item. Reviews and average ratings appear on the customer menu, and admins can reply from the **Customer reviews** section. Admins can also update order statuses from **Customer orders** and edit menu prices and stock from **Update prices and stock**.

On a MongoDB replica set, order placement and cancellation use transactions. On a standalone local MongoDB server, order placement uses atomic stock reservations with compensating rollback; that fallback is suitable for this demo but is not a multi-document transaction. Transaction demonstration tools still require a replica set. MongoDB Atlas replica sets also work.

## Demonstrating the eight database features

Open `http://localhost:3000/` for the customer menu. Open `http://localhost:3000/admin.html` and sign in using the configured admin credentials. The admin session is held in an HTTP-only, signed, eight-hour cookie. Customer pages can browse the menu and place orders; menu editing, order administration, review replies, sales reports, and database demonstrations require the admin role.

1. **Validation:** The large-data seed creates a MongoDB `$jsonSchema` validator on `demo_records`. Use **Test validation** to attempt an invalid insert and see MongoDB reject it.
2. **Indexes:** Mongoose creates indexes for menu availability/category, food names, and order status/date and item references. The large-data seed creates a unique `recordNumber` index.
3. **Query optimization:** Use **Compare query plans** to compare `executionStats` for a collection scan with a `recordNumber`-indexed query. The report shows documents examined and execution time.
4. **Aggregation:** **Sales by category** uses `$match`, `$lookup`, `$group`, and `$sort` to report units sold, orders, and revenue.
5. **Transactions:** Order placement atomically decrements inventory and creates the order. **Test transaction rollback** deliberately aborts an inventory update and confirms stock was restored. This requires a replica set.
6. **Concurrency:** Stock is decremented with an atomic `stock >= requested quantity` condition inside the transaction. If two orders compete for the last item, only the request that can reserve it succeeds.
7. **Access control:** Customers can browse and order. Menu changes, order administration, sales reports, and database demonstrations require the configured admin credentials; unauthenticated admin API requests are rejected.
8. **Large data:** `npm run seed:large-data` uses `insertMany` to seed at least 10,000 `demo_records`. The admin page displays 20 records per page through a bounded pagination API.

Existing food documents without a stock value receive an initial stock of 100 during server startup. New menu items can set their stock in the admin panel.

Run `npm test` from the `backend` folder to check JavaScript syntax. Never publish `backend/.env` or real credentials; the repository ignores that file.
