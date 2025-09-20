// youtube_content_script.js

(async () => {
  const EMBEDDED_PANEL_ID = "aiSummarizerEmbeddedPanel";
  const ACTION_BUTTON_ID = "aiSummarizerActionButton";

  // Debounce to prevent multiple injections on rapid page changes (SPA behavior)
  let injectionInProgress = false;

  // UI element references
  let summarizeInPanelBtn;
  let embeddedSummaryOutput;
  let embeddedRemainingSummariesSpan;
  let summarizeActionButton; // Button next to subscribe
  let languageSelectorPanel; // For the embedded panel
  let embeddedSubscriptionStatusEl; // For subscription status in panel
  let embeddedPremiumFeaturesDiv; // Div for premium features in panel
  let embeddedAutoSummarizeToggle; // Checkbox for auto-summarize in panel
  let embeddedExportPdfBtn; // Export PDF button in panel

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

  async function injectSummarizerUI() {
    if (
      document.getElementById(EMBEDDED_PANEL_ID) ||
      document.getElementById(ACTION_BUTTON_ID)
    ) {
      initializeUIReferences();
      setupAllEventListeners();
      requestAndUpdatePanelUI(); // Updated function name
      checkAndTriggerAutoSummarize(); // Check for auto-summarize after UI is ready
      return;
    }
    if (injectionInProgress) return;
    injectionInProgress = true;

    try {
      // 1. Inject the Embedded Panel
      const panelHtmlUrl = chrome.runtime.getURL("youtube_embedded_panel.html");
      const response = await fetch(panelHtmlUrl);
      if (!response.ok) {
        console.error("Failed to load embedded panel HTML:", response.status);
        injectionInProgress = false;
        return;
      }
      const html = await response.text();
      const panelWrapper = document.createElement("div");
      panelWrapper.innerHTML = html;
      const panelElement = panelWrapper.firstChild;

      const secondaryInner = await waitForElement("#secondary-inner");
      if (secondaryInner && panelElement) {
        secondaryInner.prepend(panelElement);
      } else {
        console.error(
          "Could not find #secondary-inner to inject embedded panel."
        );
      }

      // 2. Inject the "Summarize" Action Button (if not already part of the panel)
      // if (!document.getElementById(ACTION_BUTTON_ID)) {
      //   summarizeActionButton = document.createElement("button");
      //   summarizeActionButton.id = ACTION_BUTTON_ID;
      //   summarizeActionButton.className = "ai-summarizer-action-button";
      //   summarizeActionButton.textContent = "Summarize";

      //   const subscribeButtonRenderer = await waitForElement(
      //     "ytd-subscribe-button-renderer"
      //   );
      //   const ownerButtonsContainer =
      //     subscribeButtonRenderer?.closest("#owner-sub-count") ||
      //     subscribeButtonRenderer?.closest(".ytd-video-owner-renderer") ||
      //     subscribeButtonRenderer?.closest(
      //       "#top-row.ytd-watch-metadata #subscribe-button"
      //     ) ||
      //     document.querySelector(
      //       "#meta-contents #subscribe-button.ytd-video-secondary-info-renderer"
      //     );

      //   if (ownerButtonsContainer && subscribeButtonRenderer) {
      //     const actualSubscribeButtonParent =
      //       subscribeButtonRenderer.parentElement;
      //     if (actualSubscribeButtonParent) {
      //       actualSubscribeButtonParent.appendChild(summarizeActionButton);
      //     } else {
      //       ownerButtonsContainer.appendChild(summarizeActionButton);
      //     }
      //   } else {
      //     console.error(
      //       'Could not find a suitable place for the "Summarize" action button near subscribe.'
      //     );
      //     const metaButtons = document.querySelector(
      //       "#meta-contents #buttons.ytd-c4-tabbed-header-renderer"
      //     );
      //     if (metaButtons) {
      //       metaButtons.appendChild(summarizeActionButton);
      //     } else {
      //       console.error("Ultimate fallback for action button failed.");
      //     }
      //   }
      // }

      initializeUIReferences();
      setupAllEventListeners();
      requestAndUpdatePanelUI(); // Updated function name
      checkAndTriggerAutoSummarize(); // Check for auto-summarize after UI is ready
    } catch (error) {
      console.error("Error loading or injecting summarizer UI:", error);
    } finally {
      injectionInProgress = false;
    }
  }

  function initializeUIReferences() {
    summarizeInPanelBtn = document.getElementById("summarizeVideoInPanelBtn");
    embeddedSummaryOutput = document.getElementById("embeddedSummaryOutput");
    embeddedRemainingSummariesSpan = document.getElementById(
      "embeddedRemainingSummaries"
    );
    languageSelectorPanel = document.getElementById("languageSelectorPanel");

    // New elements for premium features in panel
    embeddedSubscriptionStatusEl = document.getElementById(
      "embeddedSubscriptionStatus"
    );
    embeddedPremiumFeaturesDiv = document.getElementById(
      "embeddedPremiumFeatures"
    );
    embeddedAutoSummarizeToggle = document.getElementById(
      "embeddedAutoSummarizeToggle"
    );
    embeddedExportPdfBtn = document.getElementById("embeddedExportPdfBtn");

    if (!summarizeActionButton) {
      // If action button was created outside panel HTML
      summarizeActionButton = document.getElementById(ACTION_BUTTON_ID);
    }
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
        const trimmedLine = line.trim();
        if (trimmedLine.match(/^[\*\-]\s+/)) {
          const listItemContent = trimmedLine.replace(/^[\*\-]\s+/, "");
          // Ensure list items are not empty before creating <li>
          const listItem = listItemContent ? `<li>${listItemContent}</li>` : "";
          if (!inList) {
            inList = true;
            return `<ul>${listItem}`;
          }
          return listItem;
        } else {
          if (inList) {
            inList = false;
            // Add current line after closing the list, if it's not empty
            return trimmedLine ? `</ul>${line}` : "</ul>";
          }
          return line;
        }
      })
      .join("\n");

    if (inList) {
      // Close any open list
      html += "</ul>";
    }

    // Replace remaining newlines (that are not part of list structure) with <br>
    // This is a simplified approach. For perfect rendering, a more complex parser is needed.
    // We avoid double <br> if a <ul> was just closed.
    html = html.replace(/<\/ul>\n/g, "</ul>"); // Remove newline after </ul>
    return html.replace(/\n/g, "<br>");
  }

  function handleSummarizeAction() {
    if (
      !embeddedSummaryOutput ||
      (!summarizeInPanelBtn && !summarizeActionButton)
    ) {
      console.error("Summarize UI elements not fully initialized for action.");
      return;
    }

    embeddedSummaryOutput.innerHTML = "Summarizing video..."; // Use innerHTML
    if (summarizeInPanelBtn) summarizeInPanelBtn.disabled = true;
    if (summarizeActionButton) summarizeActionButton.disabled = true;

    const videoId = getYouTubeVideoIdFromUrl();
    if (!videoId) {
      embeddedSummaryOutput.textContent = // Keep as textContent for errors
        "Error: Could not identify YouTube video ID.";
      if (summarizeInPanelBtn) summarizeInPanelBtn.disabled = false;
      if (summarizeActionButton) summarizeActionButton.disabled = false;
      return;
    }

    chrome.runtime.sendMessage(
      {
        action: "summarize",
        content: `YouTube video ID: ${videoId}`,
        isYoutube: true,
        videoId: videoId,
      },
      (response) => {
        if (chrome.runtime.lastError) {
          embeddedSummaryOutput.textContent =
            "Error: " + chrome.runtime.lastError.message;
        } else if (response && response.error) {
          embeddedSummaryOutput.textContent = "Error: " + response.error;
        } else if (response && response.summary) {
          embeddedSummaryOutput.innerHTML = formatSummaryTextAsHTML(
            response.summary
          );
          // Scroll the panel into view if summary is long
          const panel = document.getElementById(EMBEDDED_PANEL_ID);
          if (panel)
            panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
        } else {
          embeddedSummaryOutput.textContent = "Failed to get summary.";
        }
        requestAndUpdatePanelUI(); // Updated function name
      }
    );
  }

  function setupAllEventListeners() {
    if (summarizeInPanelBtn && !summarizeInPanelBtn.dataset.listenerAttached) {
      summarizeInPanelBtn.addEventListener("click", handleSummarizeAction);
      summarizeInPanelBtn.dataset.listenerAttached = "true";
    }
    if (
      summarizeActionButton &&
      !summarizeActionButton.dataset.listenerAttached
    ) {
      summarizeActionButton.addEventListener("click", handleSummarizeAction);
      summarizeActionButton.dataset.listenerAttached = "true";
    }
    if (
      languageSelectorPanel &&
      !languageSelectorPanel.dataset.listenerAttached
    ) {
      languageSelectorPanel.addEventListener("change", (event) => {
        const newLang = event.target.value;
        chrome.runtime.sendMessage(
          { action: "saveLanguagePreference", language: newLang },
          (response) => {
            if (chrome.runtime.lastError) {
              console.error(
                "Panel: Error saving language:",
                chrome.runtime.lastError.message
              );
            } else if (response && response.success) {
              console.log("Panel: Language preference saved:", newLang);
              if (embeddedSummaryOutput)
                embeddedSummaryOutput.innerHTML = `Language changed. Next summary in ${
                  languageSelectorPanel.options[
                    languageSelectorPanel.selectedIndex
                  ].text
                }.`;
            } else {
              console.error("Panel: Failed to save language:", response?.error);
            }
            requestAndUpdatePanelUI(); // Refresh UI
          }
        );
      });
      languageSelectorPanel.dataset.listenerAttached = "true";
    }

    // Listeners for new premium feature controls in the panel
    if (
      embeddedAutoSummarizeToggle &&
      !embeddedAutoSummarizeToggle.dataset.listenerAttached
    ) {
      embeddedAutoSummarizeToggle.addEventListener("change", (event) => {
        chrome.storage.local.set(
          { autoSummarize: event.target.checked },
          () => {
            console.log(`Panel: Auto-summarize set to ${event.target.checked}`);
          }
        );
      });
      embeddedAutoSummarizeToggle.dataset.listenerAttached = "true";
    }

    if (
      embeddedExportPdfBtn &&
      !embeddedExportPdfBtn.dataset.listenerAttached
    ) {
      embeddedExportPdfBtn.addEventListener("click", () => {
        const summaryText = embeddedSummaryOutput.innerText;
        if (
          summaryText &&
          summaryText !== "Summarizing video..." &&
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
                alert("Summary sent for PDF export (simulated).");
              }
            }
          );
        } else {
          alert("No summary available to export.");
        }
      });
      embeddedExportPdfBtn.dataset.listenerAttached = "true";
    }

    const openOptionsPageLink = document.getElementById(
      "openOptionsPageFromPanel"
    );
    // if (openOptionsPageLink && !openOptionsPageLink.dataset.listenerAttached) {
    //   openOptionsPageLink.addEventListener("click", (e) => {
    //     e.preventDefault();
    //     console.log(
    //       "Open options link clicked. Type of chrome.runtime.openOptionsPage:",
    //       typeof chrome.runtime.openOptionsPage
    //     );
    //     if (typeof chrome.runtime.openOptionsPage === "function") {
    //       chrome.runtime.openOptionsPage();
    //     } else {
    //       console.error(
    //         "chrome.runtime.openOptionsPage is not a function. Available chrome.runtime keys:",
    //         Object.keys(chrome.runtime).join(", ")
    //       );
    //       alert("Could not open options page. See console for details.");
    //     }
    //   });
    //   openOptionsPageLink.dataset.listenerAttached = "true";
    // }
  }

  function getYouTubeVideoIdFromUrl() {
    const urlParams = new URLSearchParams(window.location.search);
    return urlParams.get("v");
  }

  // Updated function to handle full UI state based on subscription and usage
  function updatePanelUIDisplay(data) {
    const { remaining, isSubscribed, autoSummarize } = data;

    // Update subscription status text if element exists
    if (embeddedSubscriptionStatusEl) {
      embeddedSubscriptionStatusEl.textContent = isSubscribed
        ? "Premium Tier"
        : "Free Tier";
      embeddedSubscriptionStatusEl.className = isSubscribed
        ? "status-premium"
        : "status-free";
    }

    // Toggle premium features visibility and state
    if (embeddedPremiumFeaturesDiv) {
      embeddedPremiumFeaturesDiv.style.display = isSubscribed
        ? "block"
        : "none";
    }
    if (embeddedAutoSummarizeToggle) {
      embeddedAutoSummarizeToggle.checked = autoSummarize || false;
      embeddedAutoSummarizeToggle.disabled = !isSubscribed;
    }
    if (embeddedExportPdfBtn) {
      embeddedExportPdfBtn.disabled = !isSubscribed;
    }

    // Handle free tier limitations
    const freeTierUsageInfoEl = document.getElementById(
      "embeddedFreeTierUsage"
    ); // Assuming this ID exists in panel HTML
    if (freeTierUsageInfoEl) {
      freeTierUsageInfoEl.style.display = isSubscribed ? "none" : "block";
    }

    if (!isSubscribed) {
      const isValidCount = typeof remaining === "number";
      if (embeddedRemainingSummariesSpan) {
        embeddedRemainingSummariesSpan.textContent = isValidCount
          ? remaining
          : "N/A";
      }
      const canSummarizeFree = isValidCount && remaining > 0;

      if (summarizeInPanelBtn) {
        summarizeInPanelBtn.disabled = !canSummarizeFree;
        summarizeInPanelBtn.textContent = canSummarizeFree
          ? "✨ Summarize Video"
          : "✨ No Summaries Left";
      }
      if (summarizeActionButton) {
        summarizeActionButton.disabled = !canSummarizeFree;
      }
      if (!canSummarizeFree && embeddedSummaryOutput) {
        const currentText = embeddedSummaryOutput.textContent;
        if (
          currentText === "Summarizing video..." ||
          currentText.startsWith("Click the button")
        ) {
          embeddedSummaryOutput.textContent =
            "You have used all your free summaries. Upgrade for unlimited!";
        }
      }
    } else {
      // Premium user
      if (embeddedRemainingSummariesSpan)
        embeddedRemainingSummariesSpan.textContent = "Unlimited"; // Or hide it
      if (summarizeInPanelBtn) {
        summarizeInPanelBtn.disabled = false;
        summarizeInPanelBtn.textContent = "✨ Summarize Video";
      }
      if (summarizeActionButton) {
        summarizeActionButton.disabled = false;
      }
    }
  }

  function requestAndUpdatePanelUI() {
    // Renamed from requestAndUpdateUsageInPanel
    chrome.runtime.sendMessage({ action: "getUsageInfo" }, (response) => {
      if (chrome.runtime.lastError) {
        console.error(
          "Panel: Error getting full usage info:",
          chrome.runtime.lastError.message
        );
        updatePanelUIDisplay({
          remaining: null,
          isSubscribed: false,
          autoSummarize: false,
        });
        if (languageSelectorPanel)
          populateLanguageSelector(languageSelectorPanel, null, null);
        return;
      }
      if (response) {
        updatePanelUIDisplay({
          remaining: response.remaining,
          isSubscribed: response.isSubscribed,
          autoSummarize: response.autoSummarize,
        });
        if (
          languageSelectorPanel &&
          response.supportedLanguages &&
          response.preferredLanguage
        ) {
          populateLanguageSelector(
            languageSelectorPanel,
            response.supportedLanguages,
            response.preferredLanguage
          );
        }
      } else {
        updatePanelUIDisplay({
          remaining: null,
          isSubscribed: false,
          autoSummarize: false,
        });
        if (languageSelectorPanel)
          populateLanguageSelector(languageSelectorPanel, null, null);
      }
    });
  }

  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "updateUsageDisplay") {
      // This message now carries more data
      updatePanelUIDisplay({
        remaining: request.remaining,
        isSubscribed: request.isSubscribed,
        autoSummarize: request.autoSummarize,
        // usageAnalytics: request.usageAnalytics // if needed in panel
      });
    } else if (request.action === "languagePreferenceChanged") {
      if (
        languageSelectorPanel &&
        request.supportedLanguages &&
        request.newLanguage
      ) {
        // Check if the change originated from this panel to avoid loop
        if (languageSelectorPanel.value !== request.newLanguage) {
          populateLanguageSelector(
            languageSelectorPanel,
            request.supportedLanguages,
            request.newLanguage
          );
        }
      }
    }
  });

  // Helper to wait for an element to appear in the DOM (for SPAs)
  function waitForElement(selector, timeout = 10000, interval = 100) {
    return new Promise((resolve, reject) => {
      let elapsedTime = 0;
      const timer = setInterval(() => {
        const element = document.querySelector(selector);
        if (element) {
          clearInterval(timer);
          resolve(element);
        }
        elapsedTime += interval;
        if (elapsedTime >= timeout) {
          clearInterval(timer);
          console.warn(`Element ${selector} not found after ${timeout}ms.`);
          resolve(null); // Resolve with null instead of rejecting to allow graceful failure
        }
      }, interval);
    });
  }

  // --- Main Injection Logic ---
  // YouTube is a SPA, so we need to observe for page changes (navigations)
  // and re-inject if necessary.

  // Initial injection attempt
  if (
    document.readyState === "complete" ||
    document.readyState === "interactive"
  ) {
    injectSummarizerUI(); // This will now also call checkAndTriggerAutoSummarize
  } else {
    document.addEventListener(
      "DOMContentLoaded",
      () => {
        injectSummarizerUI(); // This will now also call checkAndTriggerAutoSummarize
      },
      { once: true }
    );
  }

  function checkAndTriggerAutoSummarize() {
    chrome.runtime.sendMessage(
      { action: "getSubscriptionStatus" },
      (response) => {
        if (chrome.runtime.lastError) {
          console.error(
            // Added script name for clarity
            "youtube_content_script.js: Error getting subscription status for auto-summary:",
            chrome.runtime.lastError.message
          );
          return;
        }
        console.log(
          "youtube_content_script.js: Received subscription status from background:",
          response
        ); // Added log
        if (response && response.isSubscribed && response.autoSummarize) {
          console.log(
            // Added script name
            "youtube_content_script.js: User is subscribed and auto-summarize is ON. Triggering auto-summary."
          );
          // Ensure UI is ready before trying to summarize, especially the output area
          if (embeddedSummaryOutput) {
            // Check if a summary already exists or is in progress to avoid re-summarizing on minor page updates
            if (
              !embeddedSummaryOutput.innerHTML ||
              embeddedSummaryOutput.innerHTML.includes("Click the button") || // Original placeholder
              embeddedSummaryOutput.innerHTML.includes(
                "Click 'Summarize Video'"
              ) || // New placeholder from HTML
              embeddedSummaryOutput.innerHTML === ""
            ) {
              handleSummarizeAction(); // This is the existing function to summarize
            } else {
              console.log(
                // Added script name
                "youtube_content_script.js: Auto-summary: Summary already present or in progress."
              );
            }
          } else {
            console.warn(
              // Added script name
              "youtube_content_script.js: Auto-summary: embeddedSummaryOutput not ready yet. Retrying in a bit."
            );
            setTimeout(checkAndTriggerAutoSummarize, 1000); // Retry if UI not ready
          }
        } else {
          let reason = "Unknown reason"; // Default reason
          if (!response) reason = "No response from background.";
          else if (!response.isSubscribed) reason = "User not subscribed.";
          else if (!response.autoSummarize)
            reason = "Auto-summarize setting is OFF.";
          console.log(
            // Added script name and detailed reason
            `youtube_content_script.js: Auto-summarize check: Not triggering. Reason: ${reason}`,
            response
          );
        }
      }
    );
  }

  // Observe for URL changes (YouTube SPA navigation)
  let lastUrl = location.href;
  new MutationObserver(() => {
    const currentUrl = location.href;
    if (currentUrl !== lastUrl) {
      lastUrl = currentUrl;
      // Check if we are on a watch page before trying to inject
      if (window.location.pathname === "/watch") {
        // Delay slightly to allow YouTube's own scripts to modify the DOM
        setTimeout(injectSummarizerUI, 500);
      } else {
        // If not on a watch page, remove existing UI if any (optional, but good for cleanup)
        const panel = document.getElementById(EMBEDDED_PANEL_ID);
        if (panel) panel.remove();
        const actionBtn = document.getElementById(ACTION_BUTTON_ID);
        if (actionBtn) actionBtn.remove();
      }
    }
  }).observe(document.body, { subtree: true, childList: true });
})();
