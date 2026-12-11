let cart = [];
let foods = [];
let selectedCategory = "All";
const ORDER_HISTORY_KEY = "smartbiteOrderHistory";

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
  foods = await response.json();
  cart.forEach(item => {
    const updatedFood = foods.find(food => food._id === item.foodId);
    if (updatedFood) item.price = updatedFood.price;
  });
  renderFoods();
  showCart();
  loadRecommendations();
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
    existing.quantity++;
  } else {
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
  const customerName =
    document.getElementById("customerName").value.trim();

  if (!customerName || cart.length === 0) {
    alert("Enter your name and select food!");
    return;
  }

  const response = await fetch("/api/orders", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      customerName,
      items: cart.map(item => ({
        foodId: item.foodId,
        quantity: item.quantity
      }))
    })
  });

  const result = await response.json();

  if (!response.ok) {
    alert(result.message);
    return;
  }

  const historySaved = saveOrderToHistory(result.order);
  document.getElementById("message").innerText = historySaved
    ? result.message + " Total: Rs. " + result.order.total
    : result.message + " Total: Rs. " + result.order.total +
      ". This browser couldn't save your order history.";
  cart = [];
  showCart();
  document.getElementById("customerName").value = "";
  loadRecommendations();
}

function scrollToCart() {
  document.getElementById("customerCart")
    .scrollIntoView({ behavior: "smooth" });
}

function scrollToTop() {
  window.scrollTo({ top: 0, behavior: "smooth" });
}

loadFoods();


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
    /^(hi|hello|hey)(\s+there)?[!,.? ]*$/.test(message) ||
    /^good (morning|afternoon|evening)[!,.? ]*$/.test(message);

  if (isGreeting) {
    if (chatStage === "quantity" && pendingFood) {
      addChatMessage(
        `Hi! 😊 I’m ready to add ${pendingFood.name}. How many would you like (1–20)?`,
        "bot"
      );
    } else if (chatStage === "name") {
      addChatMessage(
        "Hello! 😊 I just need your name to finish preparing the order. What name should I use?",
        "bot"
      );
    } else if (chatStage === "confirm") {
      addChatMessage(
        "Hi again! 😊 Would you like me to place the order? Reply YES to confirm or NO to cancel.",
        "bot"
      );
    } else {
      addChatMessage(
        "Hello! 👋 Welcome to SmartBite. I can suggest something tasty, answer menu questions, or help you place an order. What are you in the mood for?",
        "bot"
      );
    }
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
            customerName: chatCustomerName,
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
          saveOrderToHistory(result.order)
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
        loadRecommendations();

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
