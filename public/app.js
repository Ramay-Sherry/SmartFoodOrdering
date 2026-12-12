let cart = [];
let foods = [];
let selectedCategory = "All";
const ORDER_HISTORY_KEY = "smartbiteOrderHistory";
const CART_KEY = "smartbiteCart";
const DEMO_CARD_KEY = "smartbiteDemoCard";
let currentCustomer = null;

function restoreCart() {
  try {
    const savedCart = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
    if (!Array.isArray(savedCart)) {
      throw new Error("Saved cart is not a list.");
    }

    cart = savedCart
      .filter(item =>
        item &&
        typeof item.foodId === "string" &&
        Number.isInteger(item.quantity) &&
        item.quantity > 0 &&
        item.quantity <= 20
      )
      .map(item => ({ foodId: item.foodId, quantity: item.quantity }));
  } catch (error) {
    console.error("Could not restore the saved cart:", error);
    cart = [];
  }
}

function persistCart() {
  try {
    localStorage.setItem(
      CART_KEY,
      JSON.stringify(cart.map(item => ({
        foodId: item.foodId,
        quantity: item.quantity
      })))
    );
    return true;
  } catch (error) {
    console.error("Could not save the cart on this browser:", error);
    return false;
  }
}

function getDemoCard() {
  try {
    const card = JSON.parse(localStorage.getItem(DEMO_CARD_KEY) || "null");
    return card && card.brand === "Demo Visa" && card.last4 === "4242"
      ? card
      : null;
  } catch (error) {
    console.error("Could not read the demo payment method:", error);
    return null;
  }
}

function updateAccountDisplay() {
  const accountLink = document.getElementById("accountLink");
  const profileName = document.getElementById("profileName");
  const profileRole = document.getElementById("profileRole");
  const profileAvatar = document.getElementById("profileAvatar");
  const nameField = document.getElementById("customerNameField");
  const nameInput = document.getElementById("customerName");

  if (currentCustomer) {
    profileName.textContent = currentCustomer.name;
    profileRole.textContent = "My account";
    profileAvatar.textContent = currentCustomer.name
      .split(/\s+/)
      .slice(0, 2)
      .map(part => part[0])
      .join("")
      .toUpperCase();
    accountLink.setAttribute("aria-label", "Manage customer account");
    nameField.hidden = true;
    nameInput.value = currentCustomer.name;
  } else {
    profileName.textContent = "Sign in";
    profileRole.textContent = "Customer account";
    profileAvatar.textContent = "SI";
    accountLink.setAttribute("aria-label", "Sign in or create a customer account");
    nameField.hidden = false;
    nameInput.value = "";
  }
}

async function loadCustomerSession() {
  const response = await fetch("/api/auth/session", {
    credentials: "same-origin"
  });
  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.message || "Could not check your account.");
  }

  currentCustomer = result.role === "customer" ? result.user : null;
  updateAccountDisplay();

  const card = getDemoCard();
  const demoOption = document.querySelector('#paymentMethod option[value="Demo card"]');
  demoOption.disabled = !card;
  if (!card && document.getElementById("paymentMethod").value === "Demo card") {
    document.getElementById("paymentMethod").value = "Cash on delivery";
  }

  document.getElementById("paymentCardBrand").textContent = card ? "VISA" : "DEMO";
  document.getElementById("paymentCardLabel").textContent = card
    ? "Demo Visa added"
    : "Add demo card";
  document.getElementById("paymentCardDetails").textContent = card
    ? "Ending in 4242"
    : "No real card is stored";
}

function saveOrderToHistory(order) {
  try {
    const savedOrders = JSON.parse(
      localStorage.getItem(ORDER_HISTORY_KEY) || "[]"
    );
    const history = Array.isArray(savedOrders) ? savedOrders : [];
    const updatedHistory = [
      order,
      ...history.filter(savedOrder => savedOrder._id !== order._id)
    ].slice(0, 50);

    localStorage.setItem(ORDER_HISTORY_KEY, JSON.stringify(updatedHistory));
    return true;
  } catch (error) {
    console.error("Could not save order history on this browser:", error);
    return false;
  }
}

async function loadFoods() {
  const response = await fetch("/api/foods");
  if (!response.ok) {
    throw new Error("Could not load the menu. Please refresh the page.");
  }
  const result = await response.json();
  if (!Array.isArray(result)) {
    throw new Error("The server returned an invalid menu.");
  }
  foods = result;
  const cartChanges = [];
  cart = cart.filter(item => {
    const updatedFood = foods.find(food => food._id === item.foodId);
    if (!updatedFood || Number(updatedFood.stock) < 1) {
      cartChanges.push(`${item.name || "An item"} is no longer available`);
      return false;
    }

    if (item.quantity > Number(updatedFood.stock)) {
      item.quantity = Number(updatedFood.stock);
      cartChanges.push(`${updatedFood.name} quantity adjusted to available stock`);
    }

    item.name = updatedFood.name;
    item.image = updatedFood.image || foodImageFor(updatedFood);
    item.price = updatedFood.price;
    return true;
  });
  renderFoods();
  showCart();
  if (cartChanges.length) {
    document.getElementById("message").textContent = cartChanges.join(". ") + ".";
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function foodImageFor(food) {
  const name = food.name.toLowerCase();

  if (/pizza/.test(name)) return "🍕";
  if (/burger|hamburger|zinger/.test(name)) return "🍔";
  if (/hot.?dog|sausage/.test(name)) return "🌭";
  if (/taco/.test(name)) return "🌮";
  if (/fries|chips|nugget/.test(name)) return "🍟";
  if (/chicken|wing/.test(name)) return "🍗";
  if (/sandwich|toast/.test(name)) return "🥪";
  if (/roll|wrap|burrito/.test(name)) return "🌯";
  if (/cake|donut|doughnut|dessert|ice cream/.test(name)) return "🍰";
  if (/coffee|tea|drink|juice|soda|shake/.test(name)) return "🥤";

  const categoryImages = {
    pizza: "🍕",
    burger: "🍔",
    roll: "🌯",
    taco: "🌮",
    snacks: "🍟",
    drinks: "🥤"
  };

  return categoryImages[food.category.toLowerCase()] || "🍽️";
}

function renderFoods() {
  const search = document.getElementById("searchInput").value.trim().toLowerCase();
  const filtered = foods.filter(food => {
    const categoryMatches =
      selectedCategory === "All" ||
      food.category === selectedCategory ||
      (selectedCategory === "Pizza" && food.category === "Pizza");
    const searchMatches =
      !search || food.name.toLowerCase().includes(search);
    return categoryMatches && searchMatches;
  });

  document.getElementById("foodMenu").innerHTML =
    filtered.map(food => `
      <article class="food-card">
        <button class="favorite" onclick="toggleFavorite(this)" aria-label="Favorite">♡</button>
        <div class="food-emoji">${escapeHtml(food.image || foodImageFor(food))}</div>
        <h3>${escapeHtml(food.name)}</h3>
        <p>${escapeHtml(food.category)}</p>
        <div class="food-footer">
          <strong>Rs. ${food.price}</strong>
          <button class="add-button" onclick="addToCart('${food._id}')"
            ${Number(food.stock) > 0 ? "" : "disabled"}
            aria-label="${Number(food.stock) > 0 ? "Add " + escapeHtml(food.name) + " to cart" : "Out of stock"}">
            ${Number(food.stock) > 0 ? "＋" : "×"}
          </button>
        </div>
      </article>
    `).join("") ||
    '<p class="empty-state">No matching food found.</p>';
}

function selectCategory(category) {
  selectedCategory = category === "All" ? "All" : category;
  document.querySelectorAll(".category").forEach(button => {
    button.classList.toggle("active", category === "All"
      ? button.dataset.category === "Pizza"
      : button.dataset.category === selectedCategory);
  });
  renderFoods();
}

function clearCategory() {
  selectCategory("All");
}

function filterFoods() {
  renderFoods();
}

function toggleFavorite(button) {
  button.classList.toggle("selected");
  button.textContent = button.classList.contains("selected") ? "♥" : "♡";
}

function addToCart(id) {
  const food = foods.find(item => item._id === id);
  if (!food) return;

  const existing = cart.find(item => item.foodId === id);

  if (existing) {
    if (existing.quantity >= 20 || existing.quantity >= Number(food.stock)) {
      document.getElementById("message").textContent =
        "The selected quantity is at the available limit.";
      return;
    }
    existing.quantity++;
  } else {
    if (Number(food.stock) < 1) return;
    cart.push({
      foodId: id,
      name: food.name,
      image: food.image || foodImageFor(food),
      price: food.price,
      quantity: 1
    });
  }

  showCart();
}

function showCart() {
  const cartDiv = document.getElementById("cart");

  cartDiv.innerHTML = cart.length
    ? cart.map(item => `
      <article class="cart-item">
        <div class="cart-emoji">${escapeHtml(item.image || "🍽️")}</div>
        <div class="cart-copy">
          <strong>${escapeHtml(item.name)}</strong>
          <span>${item.quantity} × Rs. ${item.price}</span>
        </div>
        <div class="cart-actions">
          <strong>Rs. ${item.price * item.quantity}</strong>
          <button onclick="removeItem('${item.foodId}')">Remove</button>
        </div>
      </article>
    `).join("")
    : '<p class="empty-cart">Your cart is empty</p>';

  const total = cart.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  );

  document.getElementById("total").innerText = "Total: Rs. " + total;
  persistCart();
}

function removeItem(id) {
  cart = cart.filter(item => item.foodId !== id);
  showCart();
}

function clearCart() {
  cart = [];
  showCart();
}

async function loadRecommendations() {
  const response = await fetch("/api/recommendations");
  await response.json();
}

async function placeOrder() {
  const customerName = currentCustomer
    ? currentCustomer.name
    : document.getElementById("customerName").value.trim();
  const paymentMethod = document.getElementById("paymentMethod").value;
  const message = document.getElementById("message");
  const button = document.getElementById("placeOrderButton");

  if (!customerName || cart.length === 0) {
    message.textContent = cart.length === 0
      ? "Add an item to your order first."
      : "Enter your name before placing the order.";
    return;
  }

  if (paymentMethod === "Demo card" && !getDemoCard()) {
    message.textContent = "Add the demo card before selecting it.";
    return;
  }

  button.disabled = true;
  button.textContent = "Placing order…";
  message.textContent = "";
  try {
    const response = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customerName,
        paymentMethod,
        items: cart.map(item => ({
          foodId: item.foodId,
          quantity: item.quantity
        }))
      })
    });

    const result = await response.json();

    if (!response.ok) {
      message.textContent = result.message || "Could not place the order.";
      return;
    }

    const historySaved = currentCustomer || saveOrderToHistory(result.order);
    message.textContent = historySaved
      ? result.message + " Total: Rs. " + result.order.total
      : result.message + " Total: Rs. " + result.order.total +
        ". This browser couldn't save your order history.";
    cart = [];
    showCart();
    if (!currentCustomer) document.getElementById("customerName").value = "";
    try {
      await loadFoods();
    } catch (error) {
      console.error("Could not refresh the menu after ordering:", error);
      message.textContent += " Refresh the page to update stock.";
    }
  } catch (error) {
    message.textContent = error.message ||
      "Could not reach the server. Your cart is unchanged; please try again.";
  } finally {
    button.disabled = false;
    button.textContent = "Place Order";
  }
}

function scrollToCart() {
  document.getElementById("customerCart")
    .scrollIntoView({ behavior: "smooth" });
}

function scrollToTop() {
  window.scrollTo({ top: 0, behavior: "smooth" });
}

restoreCart();
loadCustomerSession().catch(error => {
  console.error("Could not load your account:", error);
  document.getElementById("message").textContent =
    "Account status could not be checked. Refresh the page before ordering.";
});
loadFoods().catch(error => {
  document.getElementById("foodMenu").innerHTML =
    `<p class="empty-state">${escapeHtml(error.message)}</p>`;
});


// =================================
// Menu-aware local food assistant
// =================================

let chatCart = [];
let pendingFood = null;
let chatStage = "food";
let chatCustomerName = "";

function addChatMessage(message, sender) {
  const chat = document.getElementById("chatMessages");
  const div = document.createElement("div");

  div.className = sender === "user"
    ? "user-message"
    : "bot-message";

  div.textContent = message;
  chat.appendChild(div);
  chat.scrollTop = chat.scrollHeight;
}

function toggleChat(forceOpen) {
  const panel = document.getElementById("chatPanel");
  const launcher = document.getElementById("chatLauncher");
  const shouldOpen = typeof forceOpen === "boolean"
    ? forceOpen
    : panel.hidden;

  panel.hidden = !shouldOpen;
  launcher.setAttribute("aria-expanded", String(shouldOpen));

  if (shouldOpen) {
    document.getElementById("chatInput").focus({ preventScroll: true });
  } else {
    launcher.focus();
  }
}

function sendQuickMessage(message) {
  const input = document.getElementById("chatInput");
  input.value = message;
  sendMessage();
}

function getQuantity(message) {
  const words = {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5
  };

  const match = message.match(/\d+/);

  if (match) return Number(match[0]);

  for (const word in words) {
    if (message.includes(word)) return words[word];
  }

  return null;
}

function findFood(message) {
  return foods.find(food => {
    const nameMatches = message.includes(food.name.toLowerCase());
    const categoryMatches = message.includes(food.category.toLowerCase());
    return nameMatches || categoryMatches;
  });
}

async function sendMessage() {
  const input = document.getElementById("chatInput");
  const rawMessage = input.value.trim();
  const message = rawMessage.toLowerCase();

  if (!message) return;

  addChatMessage(rawMessage, "user");
  input.value = "";
  const suggestions = document.querySelector(".chat-suggestions");
  if (suggestions) suggestions.remove();

  const isGreeting =
    /^(hi+|h+i+|hello+|helo+|hlo+|hey+|greetings|howdy)(\s+there)?[!,.? ]*$/.test(message) ||
    /^(?:good\s+)?(morning|afternoon|evening|night)[!,.? ]*$/.test(message) ||
    /^what'?s up[!,.? ]*$/.test(message);

  if (isGreeting) {
    pendingFood = null;
    chatStage = "food";
    chatCustomerName = "";
    addChatMessage(
      "Welcome to our menu! What would you like to order?",
      "bot"
    );
    return;
  }

  if (/\b(category|categories)\b/.test(message)) {
    if (foods.length === 0) {
      addChatMessage("The menu is still loading. Please ask me again in a moment.", "bot");
      return;
    }

    const categories = [...new Map(
      foods
        .map(food => food.category.trim())
        .filter(Boolean)
        .map(category => [category.toLowerCase(), category])
    ).values()].sort((first, second) => first.localeCompare(second));

    addChatMessage(
      `We currently have ${categories.length} menu categories: ${categories.join(", ")}.`,
      "bot"
    );
    return;
  }

  if (/\b(best[- ]?sell(?:er|ing)?|hot[- ]?sell(?:er|ing)?|top[- ]?sell(?:er|ing)?|most popular|most ordered|selling item)\b/.test(message)) {
    try {
      const response = await fetch("/api/bestsellers");
      const bestsellers = await response.json();

      if (!response.ok) {
        throw new Error(bestsellers.message || "Could not check order history.");
      }

      if (bestsellers.length === 0) {
        addChatMessage(
          "There aren’t any orders yet, so I can’t identify a best seller. Once customers place orders, ask me again!",
          "bot"
        );
        return;
      }

      const topSeller = bestsellers[0];
      const ranking = bestsellers.map((food, index) =>
        `${index + 1}. ${food.name} — ${food.unitsSold} sold`
      );
      addChatMessage(
        `Our top seller so far is ${topSeller.name} (${topSeller.unitsSold} sold). Here are the top items:\n${ranking.join("\n")}`,
        "bot"
      );
    } catch (error) {
      addChatMessage(
        "I couldn’t access the sales data just now. Please try again.",
        "bot"
      );
    }
    return;
  }

  // Ask for quantity
  if (chatStage === "quantity") {
    const quantity = getQuantity(message);

    if (!quantity || quantity < 1 || quantity > 20) {
      addChatMessage(
        "Please enter a quantity between 1 and 20.",
        "bot"
      );
      return;
    }

    chatCart.push({
      foodId: pendingFood._id,
      name: pendingFood.name,
      price: pendingFood.price,
      quantity
    });

    addChatMessage(
      pendingFood.name + " x " + quantity +
      " added! Would you like anything else? Type CHECKOUT when finished.",
      "bot"
    );

    pendingFood = null;
    chatStage = "food";
    return;
  }

  // Ask customer name
  if (chatStage === "name") {
    chatCustomerName = rawMessage;
    chatStage = "confirm";

    const total = chatCart.reduce(
      (sum, item) => sum + item.price * item.quantity, 0
    );

    addChatMessage(
      "Your order:\n" +
      chatCart.map(item =>
        item.name + " x " + item.quantity
      ).join("\n") +
      "\nTotal: Rs. " + total +
      "\n\nDo you confirm? Type YES or NO.",
      "bot"
    );

    return;
  }

  // Confirm order
  if (chatStage === "confirm") {
    if (message === "yes") {
      try {
        const response = await fetch("/api/orders", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            customerName: currentCustomer
              ? currentCustomer.name
              : chatCustomerName,
            paymentMethod: document.getElementById("paymentMethod").value,
            items: chatCart.map(item => ({
              foodId: item.foodId,
              quantity: item.quantity
            }))
          })
        });

        const result = await response.json();

        if (!response.ok) {
          addChatMessage(result.message, "bot");
          return;
        }

        addChatMessage(
          currentCustomer || saveOrderToHistory(result.order)
            ? "🎉 Order placed successfully!\nTotal: Rs. " +
              result.order.total + "\nYou can view it on the Orders page."
            : "🎉 Order placed successfully!\nTotal: Rs. " +
              result.order.total +
              "\nThis browser couldn't save your order history.",
          "bot"
        );

        chatCart = [];
        chatStage = "food";
        chatCustomerName = "";
      } catch (error) {
        addChatMessage("Server error. Try again.", "bot");
      }

    } else if (message === "no") {
      chatCart = [];
      chatStage = "food";
      addChatMessage("Order cancelled. What would you like instead?", "bot");

    } else {
      addChatMessage("Please type YES or NO.", "bot");
    }

    return;
  }

  // Checkout
  if (message === "checkout") {
    if (chatCart.length === 0) {
      addChatMessage("Your cart is empty!", "bot");
      return;
    }

    chatStage = "name";
    addChatMessage("Great! What is your name?", "bot");
    return;
  }

  const food = findFood(message);

  if (!food && /recommend|suggest|popular|show menu|menu|help|something/.test(message)) {
    if (foods.length === 0) {
      addChatMessage("The menu is still loading. Please try again in a moment.", "bot");
      return;
    }

    const suggestions = foods.slice(0, 3).map(food =>
      `${food.image || foodImageFor(food)} ${food.name} — Rs. ${food.price}`
    );
    addChatMessage(
      "Here are a few picks from today's menu:\n" +
      suggestions.join("\n") +
      "\n\nType a food name to add it to your order.",
      "bot"
    );
    return;
  }

  // Find requested food
  if (food) {
    const quantity = getQuantity(message);

    if (quantity) {
      if (quantity > 20) {
        addChatMessage("Maximum quantity is 20.", "bot");
        return;
      }

      chatCart.push({
        foodId: food._id,
        name: food.name,
        price: food.price,
        quantity
      });

      addChatMessage(
        quantity + " " + food.name +
        " added! Type CHECKOUT when finished.",
        "bot"
      );

    } else {
      pendingFood = food;
      chatStage = "quantity";

      addChatMessage(
        food.name + " costs Rs. " + food.price +
        ". How many would you like?",
        "bot"
      );
    }

    return;
  }

  addChatMessage(
    "I couldn’t match that to a menu item. Try a food name, category, or ask me to recommend something.",
    "bot"
  );
}

document.getElementById("chatForm").addEventListener("submit", event => {
  event.preventDefault();
  sendMessage();
});
