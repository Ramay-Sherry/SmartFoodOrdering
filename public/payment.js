document.getElementById("paymentForm").addEventListener("submit", event => {
  event.preventDefault();

  const form = event.currentTarget;
  const status = document.getElementById("paymentStatus");

  if (!form.reportValidity()) return;

  form.reset();
  status.textContent =
    "Demo only: no payment was made, and card details were not saved or sent.";
});
