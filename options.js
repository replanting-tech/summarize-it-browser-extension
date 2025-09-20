document.addEventListener("DOMContentLoaded", () => {
  // Account elements
  const userInfoDiv = document.getElementById("user-info");
  const userEmailSpan = document.getElementById("user-email");
  const logoutButton = document.getElementById("logout-button");
  const authLinksDiv = document.getElementById("auth-links");

  // Subscription Status Elements
  const subscriptionStatusEl = document.getElementById("subscription-status");
  const freeTierInfoDiv = document.getElementById("free-tier-info");
  const premiumTierInfoDiv = document.getElementById("premium-tier-info");
  const dailySummaryCountSpan = document.getElementById("daily-summary-count");
  const manageSubscriptionBtn = document.getElementById(
    "manage-subscription-btn"
  ); // Still exists in premium-tier-info

  // Pricing Section Elements
  const upgradeToPremiumBtn = document.getElementById("upgrade-to-premium-btn");
  const selectFreeBtn = document.getElementById("select-free-btn");

  // Settings Elements
  const autoSummarizeToggle = document.getElementById("auto-summarize-toggle");
  const summaryStyleSelect = document.getElementById("summary-style-select");

  // Usage Analytics Elements
  const usageAnalyticsSection = document.getElementById(
    "usage-analytics-section"
  ); // Renamed from analyticsSection
  const summariesGeneratedEl = document.getElementById("summaries-generated");
  const timeSavedEl = document.getElementById("time-saved");
  const popularContentEl = document.getElementById("popular-content");
  const viewHistoryBtn = document.getElementById("view-history-btn");

  // Function to update UI based on auth and subscription status
  function updateUI(
    user,
    isSubscribed,
    usageData,
    autoSummarize,
    currentSummaryStyle
  ) {
    if (user) {
      userInfoDiv.style.display = "block";
      userEmailSpan.textContent = user.email;
      authLinksDiv.style.display = "none";

      if (isSubscribed) {
        subscriptionStatusEl.textContent = "Premium Subscriber";
        subscriptionStatusEl.classList.add("premium");
        subscriptionStatusEl.classList.remove("free"); // Ensure free class is removed

        freeTierInfoDiv.style.display = "none";
        premiumTierInfoDiv.style.display = "block";

        usageAnalyticsSection.style.display = "block";
        if (usageData) {
          summariesGeneratedEl.textContent = usageData.summaries || 0;
          timeSavedEl.textContent = `${usageData.timeSaved || 0} minutes`;
          popularContentEl.textContent = usageData.popular || "N/A";
          // dailySummaryCountSpan is part of freeTierInfoDiv, so not updated here directly
        }

        autoSummarizeToggle.disabled = false;
        autoSummarizeToggle.checked = autoSummarize;
        summaryStyleSelect.disabled = false;
        summaryStyleSelect.value = currentSummaryStyle || "default";
        viewHistoryBtn.disabled = false;

        manageSubscriptionBtn.style.display = "inline-block"; // Show manage button
        upgradeToPremiumBtn.textContent = "View Premium Features"; // Or hide, depending on UX
        upgradeToPremiumBtn.disabled = true; // Or style differently
        selectFreeBtn.disabled = true; // User is premium
      } else {
        // Free Tier or Logged in but not subscribed
        subscriptionStatusEl.textContent = "Free Plan";
        subscriptionStatusEl.classList.remove("premium");
        subscriptionStatusEl.classList.add("free");

        freeTierInfoDiv.style.display = "block";
        premiumTierInfoDiv.style.display = "none";
        if (usageData) {
          dailySummaryCountSpan.textContent =
            usageData.dailySummaryCount !== undefined
              ? usageData.dailySummaryCount
              : 0;
        }

        usageAnalyticsSection.style.display = "none"; // Hide for free tier as per new HTML structure
        // Or show limited version if design changes

        autoSummarizeToggle.disabled = true;
        autoSummarizeToggle.checked = false;
        summaryStyleSelect.disabled = true;
        summaryStyleSelect.value = "default";
        viewHistoryBtn.disabled = true;

        manageSubscriptionBtn.style.display = "none"; // Hide manage button for free users
        upgradeToPremiumBtn.textContent = "Upgrade to Premium";
        upgradeToPremiumBtn.disabled = false;
        selectFreeBtn.disabled = true; // Already on free plan
      }
    } else {
      // Not logged in
      userInfoDiv.style.display = "none";
      authLinksDiv.style.display = "block";
      subscriptionStatusEl.textContent = "Login to view";
      subscriptionStatusEl.classList.remove("premium", "free");

      freeTierInfoDiv.style.display = "none"; // Hide specific tier info
      premiumTierInfoDiv.style.display = "none";

      usageAnalyticsSection.style.display = "none";
      autoSummarizeToggle.disabled = true;
      autoSummarizeToggle.checked = false;
      summaryStyleSelect.disabled = true;
      summaryStyleSelect.value = "default";
      viewHistoryBtn.disabled = true;

      manageSubscriptionBtn.style.display = "none";
      upgradeToPremiumBtn.textContent = "Upgrade to Premium";
      upgradeToPremiumBtn.disabled = false; // Allow click to potentially lead to login/signup then upgrade
      selectFreeBtn.disabled = false; // Or true, as they are effectively "free" but not logged in
    }
  }

  async function loadInitialData() {
    try {
      const userResponse = await chrome.runtime.sendMessage({
        action: "supabaseGetUser",
      });
      const user = userResponse?.user;

      const storedData = await chrome.storage.local.get([
        "isSubscribed",
        "usageAnalytics", // Should contain: summaries, timeSaved, popular, dailySummaryCount
        "autoSummarize",
        "summaryStyle",
        // "subscriptionDetails", // If needed for more detailed info
      ]);

      let isSubscribed = storedData.isSubscribed || false;
      const usageAnalytics = storedData.usageAnalytics || {
        summaries: 0,
        timeSaved: 0,
        popular: "N/A",
        dailySummaryCount: 0,
      };
      const autoSummarize = storedData.autoSummarize || false;
      const summaryStyle = storedData.summaryStyle || "default";

      if (!user) {
        isSubscribed = false; // Ensure UI reflects non-subscribed state if not logged in
      }

      updateUI(user, isSubscribed, usageAnalytics, autoSummarize, summaryStyle);
    } catch (error) {
      console.error("Error loading initial data for options page:", error);
      updateUI(
        null,
        false,
        { summaries: 0, timeSaved: 0, popular: "N/A", dailySummaryCount: 0 },
        false,
        "default"
      ); // Fallback UI
    }
  }

  // Logout functionality
  if (logoutButton) {
    logoutButton.addEventListener("click", async () => {
      try {
        const response = await chrome.runtime.sendMessage({
          action: "supabaseSignOut",
        });
        if (response.error) {
          alert(`Logout failed: ${response.error.message}`);
        } else if (response.success) {
          // UI will be updated by the onMessage listener for "userLoggedOut"
          alert("Logged out successfully.");
          window.location.reload(); // Reload to ensure clean state
        }
      } catch (error) {
        alert(`Error during logout: ${error.message}`);
      }
    });
  }

  // Subscription Management Buttons
  if (manageSubscriptionBtn) {
    manageSubscriptionBtn.addEventListener("click", () => {
      alert("Redirecting to manage your subscription (Simulated).");
      // In a real app: window.open('YOUR_STRIPE_PORTAL_LINK', '_blank');
    });
  }

  if (upgradeToPremiumBtn) {
    upgradeToPremiumBtn.addEventListener("click", async () => {
      const userResponse = await chrome.runtime.sendMessage({
        action: "supabaseGetUser",
      });
      if (!userResponse?.user) {
        alert("Please log in or sign up to upgrade to Premium.");
        // Optionally redirect to login: window.location.href = "login.html";
        return;
      }
      alert("Redirecting to upgrade page (Simulated).");
      // In a real app: window.open('YOUR_UPGRADE_CHECKOUT_LINK', '_blank');
    });
  }

  // Handle auto-summarize toggle
  autoSummarizeToggle.addEventListener("change", async (event) => {
    const { user } = await chrome.runtime.sendMessage({
      action: "supabaseGetUser",
    });
    const { isSubscribed } = await chrome.storage.local.get("isSubscribed");

    if (user && isSubscribed) {
      chrome.storage.local.set({ autoSummarize: event.target.checked }, () => {
        console.log(`Auto-summarize set to ${event.target.checked}`);
      });
    } else {
      event.target.checked = false; // Revert
      alert(
        "Automatic summarization is a Premium feature. Please upgrade your plan."
      );
      // Optionally re-fetch and update UI to ensure consistency
      loadInitialData();
    }
  });

  // Handle summary style select
  summaryStyleSelect.addEventListener("change", async (event) => {
    const { user } = await chrome.runtime.sendMessage({
      action: "supabaseGetUser",
    });
    const { isSubscribed } = await chrome.storage.local.get("isSubscribed");

    if (user && isSubscribed) {
      chrome.storage.local.set({ summaryStyle: event.target.value }, () => {
        console.log(`Summary style set to ${event.target.value}`);
      });
    } else {
      event.target.value =
        (await chrome.storage.local.get("summaryStyle")).summaryStyle ||
        "default"; // Revert
      alert(
        "Personalized summary styles are a Premium feature. Please upgrade your plan."
      );
      loadInitialData();
    }
  });

  // Handle View History Button
  if (viewHistoryBtn) {
    viewHistoryBtn.addEventListener("click", async () => {
      const { user } = await chrome.runtime.sendMessage({
        action: "supabaseGetUser",
      });
      const { isSubscribed } = await chrome.storage.local.get("isSubscribed");
      if (user && isSubscribed) {
        alert("Displaying summary history (Simulated).");
        // Logic to display history would go here
      } else {
        alert("Summary history is a Premium feature.");
      }
    });
  }

  // Listen for messages from background script (e.g., after login/logout, subscription update)
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (
      request.action === "userLoggedIn" ||
      request.action === "userLoggedOut" ||
      request.action === "subscriptionStatusUpdated" ||
      request.action === "loginStatusChanged" // Added this line
    ) {
      console.log("Options page received message:", request.action);
      loadInitialData(); // Reload data and update UI
    }
    return true; // Keep message channel open for async response if needed elsewhere
  });

  // Initial load
  loadInitialData();
});
