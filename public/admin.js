let demoPage = 1;
let demoTotalPages = 0;

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

async function readResponse(response) {
  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.message || "The request could not be completed.");
  }
  return result;
}

function showAdminMessage(text, isError) {
  const message = document.getElementById("foodAdminMessage");
  message.textContent = text;
  message.classList.toggle("error", Boolean(isError));
}

function showLogin(message, isError) {
  document.getElementById("adminLogin").hidden = false;
  document.getElementById("adminContent").hidden = true;
  document.getElementById("adminLogout").hidden = true;
  const status = document.getElementById("adminLoginMessage");
  status.textContent = message || "";
  status.classList.toggle("error", Boolean(isError));
}

function showAdmin() {
  document.getElementById("adminLogin").hidden = true;
  document.getElementById("adminContent").hidden = false;
  document.getElementById("adminLogout").hidden = false;
}

async function checkAdminSession() {
  try {
    const session = await readResponse(await fetch("/api/auth/session"));
    if (session.role !== "admin") {
      showLogin("", false);
      return;
    }

    showAdmin();
    await loadAdminData();
  } catch (error) {
    showLogin(error.message, true);
  }
}

async function adminLogin(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const formData = new FormData(form);

  try {
    await readResponse(await fetch("/api/auth/admin-login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: formData.get("username"),
        password: formData.get("password")
      })
    }));

    form.reset();
    showAdmin();
    await loadAdminData();
  } catch (error) {
    showLogin(error.message, true);
  }
}

async function adminLogout() {
  try {
    await readResponse(await fetch("/api/auth/admin-logout", {
      method: "POST"
    }));
    showLogin("You have signed out.", false);
  } catch (error) {
    showAdminMessage(error.message, true);
  }
}

async function loadFoods() {
  const foods = await readResponse(await fetch("/api/foods"));
  const list = document.getElementById("foodAdminList");

  list.innerHTML = foods.length
    ? foods.map(food => `
      <form class="food-price-row" onsubmit="updateFoodPrice(event, '${food._id}')">
        <div>
          <strong>${escapeHtml(food.name)}</strong>
          <span>${escapeHtml(food.category)} · ${Number(food.stock)} in stock</span>
        </div>
        <label>
          <span class="sr-only">Price (Rs.) for ${escapeHtml(food.name)}</span>
          <input name="price" type="number" min="0.01" step="0.01"
            value="${Number(food.price)}" required>
        </label>
        <label>
          <span class="sr-only">Stock units for ${escapeHtml(food.name)}</span>
          <input name="stock" type="number" min="0" step="1"
            value="${Number(food.stock)}" required>
        </label>
        <button type="submit">Save</button>
      </form>
    `).join("")
    : '<p class="empty-state">No menu items yet.</p>';
}

async function addFood(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const formData = new FormData(form);

  try {
    const result = await readResponse(await fetch("/api/foods", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: formData.get("name"),
        category: formData.get("category"),
        image: formData.get("image"),
        price: Number(formData.get("price")),
        stock: Number(formData.get("stock"))
      })
    }));

    form.reset();
    showAdminMessage(`${result.food.name} added to the menu.`);
    await loadFoods();
  } catch (error) {
    showAdminMessage(error.message, true);
  }
}

async function updateFoodPrice(event, foodId) {
  event.preventDefault();
  const formData = new FormData(event.currentTarget);

  try {
    const result = await readResponse(await fetch(`/api/foods/${foodId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        price: Number(formData.get("price")),
        stock: Number(formData.get("stock"))
      })
    }));

    showAdminMessage(`${result.food.name} price and stock updated.`);
    await loadFoods();
  } catch (error) {
    showAdminMessage(error.message, true);
  }
}

async function loadOrders() {
  const ordersList = document.getElementById("orders");
  ordersList.innerHTML = '<p class="empty-state">Loading orders…</p>';

  try {
    const orders = await readResponse(await fetch("/api/orders"));
    ordersList.innerHTML = orders.length
      ? orders.map(order => `
        <article class="order-row">
          <div>
            <strong>${escapeHtml(order.customerName)}</strong>
            <span>${order.items.map(item =>
              `${escapeHtml(item.name)} × ${Number(item.quantity)}`
            ).join(", ")}</span>
            <small>${escapeHtml(order.paymentMethod || "Cash on delivery")} · ${escapeHtml(order.paymentStatus || "Pending")}</small>
            <small>${new Date(order.date).toLocaleString()}</small>
          </div>
          <div>
            <strong>Rs. ${Number(order.total).toFixed(2)}</strong>
            <small>${escapeHtml(order.status)}</small>
            <label class="order-status-control">
              <span class="sr-only">Update status for order ${escapeHtml(order._id)}</span>
              <select id="orderStatus-${escapeHtml(order._id)}"
                ${order.status === "Cancelled" ? "disabled" : ""}>
                ${["Pending", "Preparing", "Completed"].map(status => `
                  <option value="${status}" ${order.status === status ? "selected" : ""}>
                    ${status}
                  </option>
                `).join("")}
                ${order.status === "Cancelled"
                  ? '<option value="Cancelled" selected>Cancelled</option>'
                  : ""}
              </select>
            </label>
            <button type="button" class="order-status-save"
              onclick="updateOrderStatus('${escapeHtml(order._id)}')"
              ${order.status === "Cancelled" ? "disabled" : ""}>
              Update
            </button>
          </div>
        </article>
      `).join("")
      : '<p class="empty-state">No customer orders yet.</p>';
  } catch (error) {
    ordersList.innerHTML = `<p class="admin-error">${escapeHtml(error.message)}</p>`;
  }
}

async function updateOrderStatus(orderId) {
  const statusControl = document.getElementById(`orderStatus-${orderId}`);
  const message = document.getElementById("ordersAdminMessage");
  message.textContent = "";
  message.classList.remove("error");

  try {
    await readResponse(await fetch(`/api/orders/${orderId}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: statusControl.value })
    }));
    message.textContent = "Order status updated.";
    await loadOrders();
  } catch (error) {
    message.textContent = error.message;
    message.classList.add("error");
  }
}

async function loadAdminReviews() {
  const reviewsList = document.getElementById("customerReviews");
  reviewsList.innerHTML = '<p class="empty-state">Loading reviews…</p>';

  try {
    const reviews = await readResponse(await fetch("/api/admin/reviews"));
    reviewsList.innerHTML = reviews.length
      ? reviews.map(review => `
        <article class="admin-review">
          <div class="admin-review-heading">
            <div>
              <strong>${escapeHtml(review.foodName)}</strong>
              <span>${escapeHtml(review.customerName)} · ${Number(review.rating)}/5 ★</span>
            </div>
            <small>${new Date(review.createdAt).toLocaleString()}</small>
          </div>
          <p class="admin-review-comment">${escapeHtml(review.comment)}</p>
          <form class="admin-review-reply" onsubmit="replyToReview(event, '${escapeHtml(review._id)}')">
            <label for="reviewReply-${escapeHtml(review._id)}">Reply to customer</label>
            <textarea id="reviewReply-${escapeHtml(review._id)}" name="reply"
              maxlength="1000" required>${escapeHtml(review.adminReply || "")}</textarea>
            <button type="submit">${review.adminReply ? "Update reply" : "Send reply"}</button>
          </form>
        </article>
      `).join("")
      : '<p class="empty-state">No customer reviews yet.</p>';
  } catch (error) {
    reviewsList.innerHTML = `<p class="admin-error">${escapeHtml(error.message)}</p>`;
  }
}

async function replyToReview(event, reviewId) {
  event.preventDefault();
  const form = event.currentTarget;
  const reply = new FormData(form).get("reply");
  const message = document.getElementById("reviewsAdminMessage");
  message.textContent = "";
  message.classList.remove("error");

  try {
    await readResponse(await fetch(`/api/admin/reviews/${reviewId}/reply`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reply })
    }));
    message.textContent = "Reply saved.";
    await loadAdminReviews();
  } catch (error) {
    message.textContent = error.message;
    message.classList.add("error");
  }
}

async function loadSalesReport() {
  const reportElement = document.getElementById("salesReport");
  reportElement.innerHTML = '<p class="empty-state">Loading aggregation report…</p>';

  try {
    const report = await readResponse(await fetch("/api/admin/sales-report"));
    reportElement.innerHTML = report.length
      ? report.map(item => `
        <article class="sales-report-item">
          <span>${escapeHtml(item.category)}</span>
          <strong>${Number(item.unitsSold)} sold</strong>
          <small>${Number(item.orderCount)} orders · Rs. ${Number(item.revenue).toFixed(2)}</small>
        </article>
      `).join("")
      : '<p class="empty-state">No sales data is available yet.</p>';
  } catch (error) {
    reportElement.innerHTML = `<p class="admin-error">${escapeHtml(error.message)}</p>`;
  }
}

async function runValidationDemo() {
  const resultElement = document.getElementById("validationResult");
  resultElement.textContent = "Testing MongoDB document validation…";

  try {
    const result = await readResponse(await fetch("/api/admin/validation-check", {
      method: "POST"
    }));
    resultElement.textContent = result.message;
    resultElement.classList.toggle("success", result.rejected);
    resultElement.classList.toggle("error", !result.rejected);
  } catch (error) {
    resultElement.textContent = error.message;
    resultElement.classList.add("error");
  }
}

async function runTransactionRollback() {
  const resultElement = document.getElementById("transactionResult");
  resultElement.textContent = "Running transaction rollback test…";

  try {
    const result = await readResponse(await fetch("/api/admin/transaction-rollback", {
      method: "POST"
    }));
    resultElement.textContent =
      `${result.message} Stock: ${result.stockBefore} → ${result.stockAfter}.`;
    resultElement.classList.toggle("success", result.rolledBack);
    resultElement.classList.toggle("error", !result.rolledBack);
  } catch (error) {
    resultElement.textContent = error.message;
    resultElement.classList.add("error");
  }
}

async function runQueryPlan() {
  const resultElement = document.getElementById("queryPlanResult");
  resultElement.textContent = "Comparing collection scan and indexed query…";

  try {
    const result = await readResponse(await fetch("/api/admin/query-plan"));
    resultElement.innerHTML = `
      <strong>${Number(result.documentsInCollection).toLocaleString()} demo records</strong>
      <span>Before index (${escapeHtml(result.before.stage)}): ${Number(result.before.totalDocsExamined).toLocaleString()} documents examined, ${Number(result.before.executionTimeMillis)} ms</span>
      <span>After index (${escapeHtml(result.after.stage)}): ${Number(result.after.totalDocsExamined).toLocaleString()} documents examined, ${Number(result.after.executionTimeMillis)} ms</span>
    `;
    resultElement.classList.add("success");
    resultElement.classList.remove("error");
  } catch (error) {
    resultElement.textContent = error.message;
    resultElement.classList.add("error");
    resultElement.classList.remove("success");
  }
}

async function loadDemoRecords(page) {
  const recordList = document.getElementById("demoRecords");
  recordList.innerHTML = '<p class="empty-state">Loading demo records…</p>';
  demoPage = page;

  try {
    const result = await readResponse(await fetch(
      `/api/admin/demo-records?page=${demoPage}&limit=20`
    ));
    demoTotalPages = result.totalPages;
    document.getElementById("demoDatasetSummary").textContent =
      `${Number(result.total).toLocaleString()} documents · 20 per page`;
    document.getElementById("demoPageLabel").textContent =
      `Page ${result.page} of ${result.totalPages || 1}`;
    document.getElementById("previousPage").disabled = result.page <= 1;
    document.getElementById("nextPage").disabled =
      result.page >= result.totalPages;
    recordList.innerHTML = result.records.length
      ? result.records.map(record => `
        <div class="demo-record-row">
          <strong>#${Number(record.recordNumber)}</strong>
          <span>${escapeHtml(record.category)}</span>
          <span>Rs. ${Number(record.amount).toFixed(2)}</span>
          <small>${new Date(record.createdAt).toLocaleDateString()}</small>
        </div>
      `).join("")
      : '<p class="empty-state">No records yet. Run npm run seed:large-data in the backend folder.</p>';
  } catch (error) {
    recordList.innerHTML = `<p class="admin-error">${escapeHtml(error.message)}</p>`;
  }
}

function changeDemoPage(amount) {
  const nextPage = demoPage + amount;
  if (nextPage >= 1 && nextPage <= demoTotalPages) {
    loadDemoRecords(nextPage);
  }
}

async function loadAdminData() {
  showAdminMessage("");
  await Promise.all([
    loadFoods(),
    loadOrders(),
    loadAdminReviews(),
    loadSalesReport(),
    loadDemoRecords(1)
  ]);
}

document.getElementById("adminLoginForm")
  .addEventListener("submit", adminLogin);
document.getElementById("foodForm")
  .addEventListener("submit", addFood);

checkAdminSession();
