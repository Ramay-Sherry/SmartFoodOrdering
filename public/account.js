const accountForms = document.getElementById("accountForms");
const accountSignedIn = document.getElementById("accountSignedIn");
const accountMessage = document.getElementById("accountMessage");
let accountMode = "login";

function showAccountMessage(message, isError) {
  accountMessage.textContent = message || "";
  accountMessage.classList.toggle("error", Boolean(isError));
}

function setAccountMode(mode) {
  accountMode = mode;
  const registering = mode === "register";
  document.getElementById("accountTitle").textContent =
    registering ? "Create your account" : "Sign in";
  document.getElementById("loginForm").hidden = registering;
  document.getElementById("registerForm").hidden = !registering;
  document.getElementById("showLogin").classList.toggle("account-switch-active", !registering);
  document.getElementById("showRegister").classList.toggle("account-switch-active", registering);
  showAccountMessage("", false);
}

async function readJsonResponse(response) {
  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.message || "The request could not be completed.");
  }
  return result;
}

function showCustomerAccount(user) {
  accountForms.hidden = true;
  accountSignedIn.hidden = false;
  document.getElementById("signedInName").textContent = user.name;
  document.getElementById("signedInEmail").textContent = user.email;
}

async function loadAccount() {
  try {
    const session = await readJsonResponse(
      await fetch("/api/auth/session", { credentials: "same-origin" })
    );
    if (session.role === "customer") {
      showCustomerAccount(session.user);
    } else {
      accountForms.hidden = false;
      accountSignedIn.hidden = true;
    }
  } catch (error) {
    showAccountMessage(error.message, true);
  }
}

async function submitAccountForm(event, endpoint) {
  event.preventDefault();
  const form = event.currentTarget;
  const submitButton = form.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  showAccountMessage("", false);

  try {
    const formData = new FormData(form);
    const payload = Object.fromEntries(formData.entries());
    const result = await readJsonResponse(await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(payload)
    }));
    showCustomerAccount(result.user);
  } catch (error) {
    showAccountMessage(error.message, true);
  } finally {
    submitButton.disabled = false;
  }
}

document.getElementById("showLogin").addEventListener("click", () => {
  setAccountMode("login");
});
document.getElementById("showRegister").addEventListener("click", () => {
  setAccountMode("register");
});
document.getElementById("loginForm").addEventListener("submit", event => {
  submitAccountForm(event, "/api/auth/login");
});
document.getElementById("registerForm").addEventListener("submit", event => {
  submitAccountForm(event, "/api/auth/register");
});
document.getElementById("signOutButton").addEventListener("click", async () => {
  const button = document.getElementById("signOutButton");
  button.disabled = true;
  const status = document.getElementById("signedInMessage");
  status.textContent = "";
  status.classList.remove("error");

  try {
    await readJsonResponse(await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "same-origin"
    }));
    accountSignedIn.hidden = true;
    accountForms.hidden = false;
    setAccountMode(accountMode);
    document.getElementById("loginForm").reset();
    showAccountMessage("You have signed out.", false);
  } catch (error) {
    status.textContent = error.message;
    status.classList.add("error");
  } finally {
    button.disabled = false;
  }
});

loadAccount();
