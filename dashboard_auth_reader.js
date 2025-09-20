// dashboard_auth_reader.js
console.log("Dashboard Auth Reader content script loaded.");

try {
  const localStorageKey = "sb-xxnmjmtsshelxsjgdkdf-auth-token";
  const authDataString = localStorage.getItem(localStorageKey);

  if (authDataString) {
    console.log("Auth data found in localStorage:", authDataString);
    const authData = JSON.parse(authDataString);

    if (authData && authData.access_token && authData.refresh_token) {
      console.log("Sending tokens to background script:", {
        access_token: authData.access_token,
        refresh_token: authData.refresh_token,
        user: authData.user, // Sending the whole user object might be useful
      });
      chrome.runtime.sendMessage(
        {
          action: "tokensFromDashboard",
          access_token: authData.access_token,
          refresh_token: authData.refresh_token,
          user_details: authData.user, // Send the user details from localStorage
        },
        (response) => {
          if (chrome.runtime.lastError) {
            console.error(
              "Error sending tokens to background:",
              chrome.runtime.lastError.message
            );
          } else {
            console.log("Background script responded:", response);
          }
        }
      );
    } else {
      console.log(
        "Access token or refresh token not found in parsed authData."
      );
    }
  } else {
    console.log(`localStorage item '${localStorageKey}' not found.`);
  }
} catch (error) {
  console.error("Error in dashboard_auth_reader.js:", error);
}
