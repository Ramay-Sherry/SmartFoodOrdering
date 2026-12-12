const DEMO_CARD_KEY = "smartbiteDemoCard";

function showPaymentStatus(message, isError) {
  const status = document.getElementById("paymentStatus");
  status.textContent = message;
  status.classList.toggle("error", Boolean(isError));
}

function hasDemoCard() {
  try {
    const card = JSON.parse(localStorage.getItem(DEMO_CARD_KEY) || "null");
    return Boolean(card && card.brand === "Demo Visa" && card.last4 === "4242");
  } catch (error) {
    console.error("Could not read the demo payment method:", error);
    return false;
  }
}

function renderDemoCard() {
  const saved = hasDemoCard();
  document.getElementById("saveDemoCard").textContent =
    saved ? "Payment card added" : "Add Payment Card";
  document.getElementById("saveDemoCard").disabled = saved;
  document.getElementById("removeDemoCard").hidden = !saved;
  showPaymentStatus(
    saved ? "Demo Visa ending in 4242 is ready for simulated checkout." : "",
    false
  );
}

document.getElementById("saveDemoCard").addEventListener("click", () => {
  try {
    localStorage.setItem(
      DEMO_CARD_KEY,
      JSON.stringify({ brand: "Demo Visa", last4: "4242" })
    );
    renderDemoCard();
  } catch (error) {
    console.error("Could not save the demo payment method:", error);
    showPaymentStatus("This browser could not save the demo card.", true);
  }
});

document.getElementById("removeDemoCard").addEventListener("click", () => {
  try {
    localStorage.removeItem(DEMO_CARD_KEY);
    renderDemoCard();
  } catch (error) {
    console.error("Could not remove the demo payment method:", error);
    showPaymentStatus("This browser could not remove the demo card.", true);
  }
});

renderDemoCard();
