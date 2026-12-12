function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function formatCurrency(value) {
  return "Rs. " + Number(value).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

async function loadOrders() {
  const list = document.getElementById("ordersList");
  const message = document.getElementById("ordersMessage");
  list.innerHTML = '<p class="empty-state">Loading orders…</p>';
  message.textContent = "";
  message.classList.remove("error");

  try {
    const sessionResponse = await fetch("/api/auth/session", {
      credentials: "same-origin"
    });
    const session = await sessionResponse.json();
    if (!sessionResponse.ok) {
      throw new Error(session.message || "Could not check your account.");
    }

    let orders;
    if (session.role === "customer") {
      const response = await fetch("/api/orders/mine", {
        credentials: "same-origin"
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message || "Could not load your orders.");
      }
      orders = result;
    } else {
      const storedOrders =
        localStorage.getItem("smartbiteOrderHistory") || "[]";
      orders = JSON.parse(storedOrders);
    }

    if (!Array.isArray(orders)) {
      throw new Error("Order history on this browser is invalid.");
    }

    const totalItems = orders.reduce((sum, order) =>
      sum + order.items.reduce((itemSum, item) =>
        itemSum + Number(item.quantity), 0), 0);
    const totalValue = orders.reduce((sum, order) =>
      sum + Number(order.total), 0);

    document.getElementById("orderCount").textContent = orders.length;
    document.getElementById("itemCount").textContent = totalItems;
    document.getElementById("orderValue").textContent =
      formatCurrency(totalValue);

    list.innerHTML = orders.length
      ? orders.map(order => {
        const orderDate = new Date(order.date);
        const dateLabel = Number.isNaN(orderDate.getTime())
          ? "Date unavailable"
          : orderDate.toLocaleString();
        const status = String(order.status || "Pending");
        const statusClass = status.toLowerCase().replace(/[^a-z0-9-]/g, "");

        return `
          <article class="order-detail-card">
            <header class="order-detail-header">
              <div>
                <span class="order-label">Order</span>
                <h3>#${escapeHtml(String(order._id).slice(-8).toUpperCase())}</h3>
              </div>
              <span class="order-status status-${statusClass}">${escapeHtml(status)}</span>
            </header>

            <div class="order-detail-meta">
              <span><small>Customer</small><strong>${escapeHtml(order.customerName)}</strong></span>
              <span><small>Placed</small><strong>${escapeHtml(dateLabel)}</strong></span>
              <span><small>Total</small><strong>${formatCurrency(order.total)}</strong></span>
              <span><small>Payment</small><strong>${escapeHtml(order.paymentMethod || "Cash on delivery")}${order.paymentStatus === "Demo - not charged" ? " · Not charged" : ""}</strong></span>
            </div>

            <div class="order-items">
              <h4>Items</h4>
              ${order.items.map(item => `
                <div class="order-item-line">
                  <span>${escapeHtml(item.name)} <b>× ${Number(item.quantity)}</b></span>
                  <strong>${formatCurrency(Number(item.price) * Number(item.quantity))}</strong>
                </div>
              `).join("")}
            </div>
          </article>
        `;
      }).join("")
      : '<div class="orders-empty"><span>🧾</span><h3>No orders yet</h3><p>Your placed orders will appear here.</p><a href="/">Browse the menu</a></div>';
  } catch (error) {
    list.innerHTML = "";
    message.textContent = error.message;
    message.classList.add("error");
  }
}

loadOrders();
