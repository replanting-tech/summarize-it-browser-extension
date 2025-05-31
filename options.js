document.addEventListener("DOMContentLoaded", () => {
  const subscriptionStatusEl = document.getElementById("subscription-status");
  const premiumMessageEl = document.getElementById("premium-message");
  const freeMessageEl = document.getElementById("free-message");
  const manageSubscriptionBtn = document.getElementById(
    "manage-subscription-btn"
  );
  const analyticsSection = document.getElementById("analytics-section");
  const summariesGeneratedEl = document.getElementById("summaries-generated");
  const timeSavedEl = document.getElementById("time-saved");
  const popularContentEl = document.getElementById("popular-content");
  const autoSummarizeToggle = document.getElementById("auto-summarize-toggle");

  // Function to update UI based on subscription status
  function updateUI(
    isSubscribed,
    analytics = { summaries: 0, timeSaved: 0, popular: "N/A" },
    autoSummarize = false
  ) {
    if (isSubscribed) {
      subscriptionStatusEl.textContent = "Premium Tier";
      subscriptionStatusEl.classList.add("premium");
      premiumMessageEl.style.display = "block";
      freeMessageEl.style.display = "none";
      analyticsSection.style.display = "block";
      summariesGeneratedEl.textContent = analytics.summaries;
      timeSavedEl.textContent = `${analytics.timeSaved} minutes`;
      popularContentEl.textContent = analytics.popular;
      autoSummarizeToggle.disabled = false;
      autoSummarizeToggle.checked = autoSummarize;
      manageSubscriptionBtn.textContent = "Manage Subscription (Simulated)";
    } else {
      subscriptionStatusEl.textContent = "Free Tier";
      subscriptionStatusEl.classList.remove("premium");
      premiumMessageEl.style.display = "none";
      freeMessageEl.style.display = "block";
      analyticsSection.style.display = "none";
      autoSummarizeToggle.disabled = true;
      autoSummarizeToggle.checked = false;
      manageSubscriptionBtn.textContent = "Upgrade to Premium (Simulated)";
    }
  }

  // Load current status from storage
  chrome.storage.local.get(
    ["isSubscribed", "usageAnalytics", "autoSummarize"],
    (result) => {
      const isSubscribed = result.isSubscribed || false;
      const usageAnalytics = result.usageAnalytics || {
        summaries: 0,
        timeSaved: 0,
        popular: "N/A",
      };
      const autoSummarize = result.autoSummarize || false;
      updateUI(isSubscribed, usageAnalytics, autoSummarize);
    }
  );

  // Simulate subscription management
  manageSubscriptionBtn.addEventListener("click", () => {
    chrome.storage.local.get(
      ["isSubscribed", "usageAnalytics", "autoSummarize"],
      (result) => {
        const currentIsSubscribed = result.isSubscribed || false;
        const newIsSubscribed = !currentIsSubscribed;
        const usageAnalytics = result.usageAnalytics || {
          summaries: 0,
          timeSaved: 0,
          popular: "N/A",
        };
        const autoSummarize = result.autoSummarize || false;

        chrome.storage.local.set({ isSubscribed: newIsSubscribed }, () => {
          updateUI(newIsSubscribed, usageAnalytics, autoSummarize);
          alert(
            `Subscription status changed to: ${
              newIsSubscribed ? "Premium" : "Free"
            }. Reload any open pages for changes to take effect.`
          );
        });
      }
    );
  });

  // Handle auto-summarize toggle
  autoSummarizeToggle.addEventListener("change", (event) => {
    chrome.storage.local.set({ autoSummarize: event.target.checked }, () => {
      console.log(`Auto-summarize set to ${event.target.checked}`);
      // Optionally, send a message to background or content scripts if immediate action is needed
    });
  });
});
