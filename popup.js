document.addEventListener("DOMContentLoaded", () => {
  const summarizeBtn = document.getElementById("summarizeBtn");
  const summaryOutput = document.getElementById("summaryOutput");
  const remainingSummariesSpan = document.getElementById("remainingSummaries");
  const languageSelectorPopup = document.getElementById(
    "languageSelectorPopup"
  );

  // New UI elements
  const subscriptionStatusTextEl = document.getElementById(
    "subscriptionStatusText"
  );
  const optionsBtn = document.getElementById("optionsBtn");
  const premiumFeaturesDiv = document.getElementById("premiumFeatures");
  const autoSummarizeTogglePopup = document.getElementById(
    "autoSummarizeTogglePopup"
  );
  const exportPdfBtn = document.getElementById("exportPdfBtn");
  const exportNotionBtn = document.getElementById("exportNotionBtn"); // Keep for completeness
  const exportGoogleDocsBtn = document.getElementById("exportGoogleDocsBtn"); // Keep for completeness
  const upgradeMessageDiv = document.getElementById("upgradeMessage");
  const upgradeBtnPopup = document.getElementById("upgradeBtnPopup");
  const usageInfoDiv = document.getElementById("usageInfo");

  function populateLanguageSelector(
    selectorElement,
    supportedLanguages,
    currentLang
  ) {
    if (!selectorElement || !supportedLanguages) return;
    selectorElement.innerHTML = ""; // Clear existing options

    for (const langCode in supportedLanguages) {
      const option = document.createElement("option");
      option.value = langCode;
      option.textContent = supportedLanguages[langCode];
      if (langCode === currentLang) {
        option.selected = true;
      }
      selectorElement.appendChild(option);
    }
  }

  // Consolidated function to update UI based on usage and subscription
  function updateUIDisplay(data) {
    const { remaining, isSubscribed, autoSummarize } = data;

    if (isSubscribed) {
      subscriptionStatusTextEl.textContent = "Premium Tier";
      subscriptionStatusTextEl.className = "premium";
      usageInfoDiv.style.display = "none"; // Hide free tier summary count
      premiumFeaturesDiv.style.display = "block";
      upgradeMessageDiv.style.display = "none";
      autoSummarizeTogglePopup.checked = autoSummarize || false;
      autoSummarizeTogglePopup.disabled = false;
      exportPdfBtn.disabled = false;
      // exportNotionBtn.disabled = false; // Would enable if implemented
      // exportGoogleDocsBtn.disabled = false; // Would enable if implemented

      if (summarizeBtn.textContent !== "Summarizing...") {
        summarizeBtn.disabled = false;
        summarizeBtn.textContent = "Summarize Page";
      }
    } else {
      // Free Tier
      subscriptionStatusTextEl.textContent = "Free Tier";
      subscriptionStatusTextEl.className = "free";
      usageInfoDiv.style.display = "block";
      premiumFeaturesDiv.style.display = "none";
      upgradeMessageDiv.style.display = "block";
      autoSummarizeTogglePopup.checked = false;
      autoSummarizeTogglePopup.disabled = true;
      exportPdfBtn.disabled = true;

      if (typeof remaining === "number") {
        remainingSummariesSpan.textContent = remaining;
        if (remaining <= 0) {
          summarizeBtn.disabled = true;
          summarizeBtn.textContent = "No Summaries Left";
          if (
            !summaryOutput.innerHTML ||
            summaryOutput.innerHTML === "Summarizing..."
          ) {
            summaryOutput.innerHTML =
              "You have used all your free summaries. Upgrade to Premium for more.";
          }
        } else {
          if (summarizeBtn.textContent !== "Summarizing...") {
            summarizeBtn.disabled = false;
            summarizeBtn.textContent = "Summarize Page";
          }
        }
      } else {
        remainingSummariesSpan.textContent = "N/A";
      }
    }
  }

  function requestAndUpdateUI() {
    chrome.runtime.sendMessage({ action: "getUsageInfo" }, (response) => {
      if (chrome.runtime.lastError) {
        console.error(
          "Error getting usage info:",
          chrome.runtime.lastError.message
        );
        // Fallback display for error
        subscriptionStatusTextEl.textContent = "Error";
        remainingSummariesSpan.textContent = "N/A";
        populateLanguageSelector(languageSelectorPopup, null, null);
        return;
      }
      if (response) {
        updateUIDisplay({
          remaining: response.remaining,
          isSubscribed: response.isSubscribed,
          autoSummarize: response.autoSummarize,
        });

        if (response.supportedLanguages && response.preferredLanguage) {
          populateLanguageSelector(
            languageSelectorPopup,
            response.supportedLanguages,
            response.preferredLanguage
          );
        }
      } else {
        // Fallback if response is empty
        subscriptionStatusTextEl.textContent = "Unavailable";
        remainingSummariesSpan.textContent = "N/A";
        populateLanguageSelector(languageSelectorPopup, null, null);
      }
    });
  }

  // Get initial UI state when popup opens
  requestAndUpdateUI();

  // Listen for storage changes that might affect UI (e.g., from options page)
  chrome.storage.onChanged.addListener((changes, namespace) => {
    if (
      namespace === "local" &&
      (changes.isSubscribed ||
        changes.autoSummarize ||
        changes.usageData ||
        changes.usageAnalytics)
    ) {
      requestAndUpdateUI();
    }
  });

  // Listen for direct messages from background script
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "updateUsageDisplay") {
      updateUIDisplay({
        remaining: request.remaining,
        isSubscribed: request.isSubscribed,
        autoSummarize: request.autoSummarize, // background now sends this
      });
    } else if (request.action === "languagePreferenceChanged") {
      if (
        request.supportedLanguages &&
        request.newLanguage &&
        languageSelectorPopup
      ) {
        // Check if the change originated from this popup to avoid loop, though background broadcasts should be fine
        if (languageSelectorPopup.value !== request.newLanguage) {
          populateLanguageSelector(
            languageSelectorPopup,
            request.supportedLanguages,
            request.newLanguage
          );
        }
      } else if (request.action === "loginStatusChanged") {
        console.log("Popup received loginStatusChanged:", request.isLoggedIn);
        // Re-fetch and update UI as login status might affect subscription info
        requestAndUpdateUI();
      }
    }
  });

  if (languageSelectorPopup) {
    languageSelectorPopup.addEventListener("change", (event) => {
      const newLang = event.target.value;
      chrome.runtime.sendMessage(
        { action: "saveLanguagePreference", language: newLang },
        (response) => {
          if (chrome.runtime.lastError) {
            console.error(
              "Error saving language preference:",
              chrome.runtime.lastError.message
            );
            // Optionally revert selector or show error message in UI
            // For now, just log it. User might need to retry.
            requestAndUpdateUsage(); // Re-fetch to ensure UI consistency
          } else if (response && response.success) {
            console.log("Language preference saved:", newLang);
            // Optionally, clear summary or indicate that next summary will be in new language
            summaryOutput.innerHTML = `Language changed to ${
              languageSelectorPopup.options[languageSelectorPopup.selectedIndex]
                .text
            }.<br>Next summary will be in this language.`;
          } else {
            console.error(
              "Failed to save language preference:",
              response?.error
            );
            requestAndUpdateUsage(); // Re-fetch to ensure UI consistency
          }
        }
      );
    });
  }

  function formatSummaryTextAsHTML(text) {
    if (!text) return "";
    // Basic Markdown to HTML conversion
    let html = text
      .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>") // Bold **text**
      .replace(/__(.*?)__/g, "<strong>$1</strong>") // Bold __text__
      .replace(/\*(.*?)\*/g, "<em>$1</em>") // Italics *text*
      .replace(/_(.*?)_/g, "<em>$1</em>"); // Italics _text_

    // Convert lines starting with * or - to <li>, wrapped in <ul>
    const lines = html.split("\n");
    let inList = false;
    html = lines
      .map((line) => {
        if (line.match(/^[\*\-]\s+/)) {
          const listItem = `<li>${line.replace(/^[\*\-]\s+/, "")}</li>`;
          if (!inList) {
            inList = true;
            return `<ul>${listItem}`;
          }
          return listItem;
        } else {
          if (inList) {
            inList = false;
            return `</ul>${line}`;
          }
          return line;
        }
      })
      .join("\n"); // Join with \n first, then replace with <br> for non-list lines

    if (inList) {
      // Close any open list
      html += "</ul>";
    }

    // Replace remaining newlines with <br>, but not inside <ul> or after <li>
    // This is a bit tricky; a simpler approach is to just replace all \n with <br>
    // and rely on CSS for list item display. For now, let's do a broad replace.
    return html.replace(/\n/g, "<br>");
  }

  summarizeBtn.addEventListener("click", () => {
    summaryOutput.innerHTML = "Summarizing...";
    summarizeBtn.disabled = true; // Disable while processing
    summarizeBtn.textContent = "Summarizing...";

    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0] && tabs[0].id) {
        chrome.scripting.executeScript(
          {
            target: { tabId: tabs[0].id },
            files: ["content.js"], // Ensure content.js is appropriate or use specific one
          },
          () => {
            if (chrome.runtime.lastError) {
              summaryOutput.innerHTML =
                "Error injecting script: " + chrome.runtime.lastError.message;
              requestAndUpdateUI(); // Re-evaluate button state
              return;
            }
            chrome.tabs.sendMessage(
              tabs[0].id,
              { action: "extractContent" }, // Assuming content.js handles this
              (response) => {
                if (chrome.runtime.lastError) {
                  summaryOutput.innerHTML =
                    "Error communicating with page: " +
                    chrome.runtime.lastError.message;
                  requestAndUpdateUI();
                  return;
                }
                if (response && response.error) {
                  summaryOutput.innerHTML = "Error: " + response.error;
                  requestAndUpdateUI();
                } else if (response && response.content) {
                  chrome.runtime.sendMessage(
                    {
                      action: "summarize",
                      content: response.content,
                      isYoutube: response.isYoutube, // Pass these if content.js provides them
                      videoId: response.videoId,
                    },
                    (summaryResponse) => {
                      if (chrome.runtime.lastError) {
                        summaryOutput.innerHTML =
                          "Error summarizing: " +
                          chrome.runtime.lastError.message;
                      } else if (summaryResponse && summaryResponse.error) {
                        summaryOutput.innerHTML =
                          "Error: " + summaryResponse.error;
                      } else if (summaryResponse && summaryResponse.summary) {
                        summaryOutput.innerHTML = formatSummaryTextAsHTML(
                          summaryResponse.summary
                        );
                      } else {
                        summaryOutput.innerHTML = "Failed to get summary.";
                      }
                      requestAndUpdateUI(); // This will re-evaluate button states based on new usage
                    }
                  );
                } else {
                  summaryOutput.innerHTML =
                    "No content extracted or unexpected response.";
                  requestAndUpdateUI();
                }
              }
            );
          }
        );
      } else {
        summaryOutput.innerHTML = "Could not find active tab.";
        requestAndUpdateUI();
      }
    });
  });

  // Event listener for Options button
  if (optionsBtn) {
    optionsBtn.addEventListener("click", () => {
      console.log(
        "Options button clicked. Type of chrome.runtime.openOptionsPage:",
        typeof chrome.runtime.openOptionsPage
      );
      if (typeof chrome.runtime.openOptionsPage === "function") {
        chrome.runtime.openOptionsPage();
      } else {
        console.error(
          "chrome.runtime.openOptionsPage is not a function. Available chrome.runtime keys:",
          Object.keys(chrome.runtime).join(", ")
        );
        alert("Could not open options page. See console for details.");
      }
    });
  }
  if (upgradeBtnPopup) {
    upgradeBtnPopup.addEventListener("click", () => {
      console.log(
        "Upgrade button clicked. Type of chrome.runtime.openOptionsPage:",
        typeof chrome.runtime.openOptionsPage
      );
      if (typeof chrome.runtime.openOptionsPage === "function") {
        chrome.runtime.openOptionsPage();
      } else {
        console.error(
          "chrome.runtime.openOptionsPage is not a function. Available chrome.runtime keys:",
          Object.keys(chrome.runtime).join(", ")
        );
        alert("Could not open options page. See console for details.");
      }
    });
  }

  // Event listener for Auto-Summarize toggle in popup
  if (autoSummarizeTogglePopup) {
    autoSummarizeTogglePopup.addEventListener("change", (event) => {
      chrome.storage.local.set({ autoSummarize: event.target.checked }, () => {
        console.log(`Popup: Auto-summarize set to ${event.target.checked}`);
        // Optionally, notify background if immediate action is needed elsewhere
      });
    });
  }

  // Event listener for Export PDF button
  if (exportPdfBtn) {
    exportPdfBtn.addEventListener("click", () => {
      const summaryText = summaryOutput.innerText; // Get plain text to avoid sending HTML
      if (
        summaryText &&
        summaryText !== "Summarizing..." &&
        !summaryText.startsWith("Error")
      ) {
        chrome.runtime.sendMessage(
          { action: "exportToPdf", content: summaryText },
          (response) => {
            if (chrome.runtime.lastError) {
              alert(
                "Error initiating PDF export: " +
                  chrome.runtime.lastError.message
              );
            } else if (response && response.error) {
              alert("Error exporting to PDF: " + response.error);
            } else if (response && response.success) {
              alert(
                "Summary sent for PDF export (simulated). Check downloads if implemented."
              );
            }
          }
        );
      } else {
        alert("No summary available to export or summary is an error message.");
      }
    });
  }
});
