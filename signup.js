document.addEventListener("DOMContentLoaded", () => {
  const signupForm = document.getElementById("signupForm");
  const emailInput = document.getElementById("email");
  const passwordInput = document.getElementById("password");
  const confirmPasswordInput = document.getElementById("confirmPassword");
  const signupButton = document.getElementById("signupButton");
  const errorMessageElement = document.getElementById("errorMessage");

  signupForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    errorMessageElement.textContent = ""; // Clear previous errors
    signupButton.disabled = true;
    signupButton.textContent = "Signing Up...";

    const email = emailInput.value.trim();
    const password = passwordInput.value;
    const confirmPassword = confirmPasswordInput.value;

    if (password !== confirmPassword) {
      errorMessageElement.textContent = "Passwords do not match.";
      signupButton.disabled = false;
      signupButton.textContent = "Sign Up";
      return;
    }

    if (password.length < 6) {
      errorMessageElement.textContent =
        "Password must be at least 6 characters long.";
      signupButton.disabled = false;
      signupButton.textContent = "Sign Up";
      return;
    }

    try {
      const response = await chrome.runtime.sendMessage({
        action: "supabaseSignUp",
        email: email,
        password: password,
      });

      if (response.error) {
        console.error("Sign up error:", response.error);
        errorMessageElement.textContent =
          response.error.message || "Sign up failed. Please try again.";
      } else if (response.user) {
        // Handle successful sign-up
        // Check if email confirmation is required
        if (
          response.user.identities &&
          response.user.identities.length > 0 &&
          !response.user.email_confirmed_at
        ) {
          errorMessageElement.textContent =
            "Sign up successful! Please check your email to confirm your account.";
          // Optionally redirect or clear form
          signupForm.reset();
        } else {
          errorMessageElement.textContent =
            "Sign up successful! You can now log in.";
          // Redirect to login page or options page after a delay
          setTimeout(() => {
            window.location.href = "login.html";
          }, 2000);
        }
      } else {
        errorMessageElement.textContent =
          "An unexpected error occurred during sign up.";
      }
    } catch (error) {
      console.error("Error during sign up message sending:", error);
      errorMessageElement.textContent = `An error occurred: ${
        error.message || "Please try again."
      }`;
    } finally {
      signupButton.disabled = false;
      signupButton.textContent = "Sign Up";
    }
  });
});
