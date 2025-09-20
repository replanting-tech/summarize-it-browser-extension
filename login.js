document.addEventListener("DOMContentLoaded", () => {
  // OTP (Magic Link) Login Elements
  const otpLoginForm = document.getElementById("otpLoginForm");
  const otpEmailInput = document.getElementById("otpEmail");
  const otpLoginButton = document.getElementById("otpLoginButton");
  const otpInputGroup = document.getElementById("otpInputGroup");
  const otpCodeInput = document.getElementById("otpCode");

  // Message Elements
  const errorMessageElement = document.getElementById("errorMessage");
  const infoMessageElement = document.getElementById("infoMessage");

  const OTP_SENT_FOR_WEB_SYNC_KEY = "otpSentForWebSync";
  const USER_EMAIL_PENDING_OTP_KEY = "userEmailPendingOtp";

  async function clearOtpSyncFlags() {
    await chrome.storage.local.remove([
      OTP_SENT_FOR_WEB_SYNC_KEY,
      USER_EMAIL_PENDING_OTP_KEY,
    ]);
  }

  function showOtpInputUI(email) {
    if (email) {
      otpEmailInput.value = email;
      otpEmailInput.readOnly = true; // Prevent changing email when OTP is expected
    }
    otpInputGroup.style.display = "block";
    otpLoginButton.textContent = "Verify OTP Code";
    infoMessageElement.textContent =
      "An OTP has been sent to your email. Please enter it above.";
    otpCodeInput.focus();
  }

  function hideOtpInputUI() {
    otpInputGroup.style.display = "none";
    otpCodeInput.value = "";
    otpEmailInput.readOnly = false;
    otpLoginButton.textContent = "Send Magic Link";
  }

  // Check on load if we are expecting an OTP
  chrome.storage.local.get(
    [OTP_SENT_FOR_WEB_SYNC_KEY, USER_EMAIL_PENDING_OTP_KEY],
    (result) => {
      if (
        result[OTP_SENT_FOR_WEB_SYNC_KEY] &&
        result[USER_EMAIL_PENDING_OTP_KEY]
      ) {
        showOtpInputUI(result[USER_EMAIL_PENDING_OTP_KEY]);
      }
    }
  );

  // Listen for messages from background to prompt for OTP
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "promptForOtpInput" && request.email) {
      showOtpInputUI(request.email);
      sendResponse({ received: true });
    }
    // Keep the message channel open for other listeners if any
    return true;
  });

  if (otpLoginForm) {
    otpLoginForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      errorMessageElement.textContent = "";
      infoMessageElement.textContent = "";
      otpLoginButton.disabled = true;

      const email = otpEmailInput.value.trim();
      const otpCode = otpCodeInput.value.trim();

      if (otpInputGroup.style.display === "block") {
        // --- OTP Verification Mode ---
        otpLoginButton.textContent = "Verifying OTP...";
        if (!otpCode) {
          errorMessageElement.textContent = "OTP Code is required.";
          otpLoginButton.disabled = false;
          otpLoginButton.textContent = "Verify OTP Code";
          return;
        }

        try {
          const response = await chrome.runtime.sendMessage({
            action: "supabaseVerifyOtp",
            email: email, // Email should be pre-filled and read-only
            token: otpCode,
            type: "magiclink", // Or 'email' if that's what Supabase expects for these OTPs
          });

          if (response.error) {
            console.error("OTP verification error:", response.error);
            errorMessageElement.textContent =
              response.error.message || "Invalid OTP or an error occurred.";
            await clearOtpSyncFlags(); // Clear flags on error to allow retry or new magic link
            hideOtpInputUI(); // Revert to magic link mode
          } else if (response.data && response.data.session) {
            // onAuthStateChange in background will handle actual login state update
            infoMessageElement.textContent = "Login successful! Redirecting...";
            await clearOtpSyncFlags();
            // Redirect to options or close, background will handle UI updates elsewhere
            setTimeout(() => {
              if (chrome.runtime.openOptionsPage) {
                chrome.runtime.openOptionsPage();
              } else {
                window.location.href = "options.html";
              }
              window.close(); // Attempt to close the login tab
            }, 1500);
          } else {
            errorMessageElement.textContent =
              "OTP verification failed. Please try again or request a new magic link.";
            await clearOtpSyncFlags();
            hideOtpInputUI();
          }
        } catch (error) {
          console.error("Error during OTP verification:", error);
          errorMessageElement.textContent = `An error occurred: ${
            error.message || "Please try again."
          }`;
          await clearOtpSyncFlags();
          hideOtpInputUI();
        } finally {
          if (errorMessageElement.textContent) {
            // If error, re-enable button for current mode
            otpLoginButton.disabled = false;
            otpLoginButton.textContent = "Verify OTP Code";
          }
        }
      } else {
        // --- Send Magic Link Mode ---
        otpLoginButton.textContent = "Sending Link...";
        if (!email) {
          errorMessageElement.textContent =
            "Email is required to send a magic link.";
          otpLoginButton.disabled = false;
          otpLoginButton.textContent = "Send Magic Link";
          return;
        }
        // Clear any pending OTP sync flags if user requests a new magic link
        await clearOtpSyncFlags();
        hideOtpInputUI(); // Ensure OTP input is hidden

        try {
          const response = await chrome.runtime.sendMessage({
            action: "supabaseSignInWithOtp", // This now also stores email for sync in background
            email: email,
          });

          if (response.error) {
            console.error("Magic link sending error:", response.error);
            errorMessageElement.textContent =
              response.error.message ||
              "Failed to send magic link. Please try again.";
          } else {
            infoMessageElement.textContent =
              "Magic link sent! Please check your email to complete login. You can close this page.";
            // otpEmailInput.value = ""; // Don't clear if we might need it for OTP later
          }
        } catch (error) {
          console.error("Error during magic link sending:", error);
          errorMessageElement.textContent = `An error occurred: ${
            error.message || "Please try again."
          }`;
        } finally {
          otpLoginButton.disabled = false;
          otpLoginButton.textContent = "Send Magic Link";
        }
      }
    });
  }
});
