// content.js

/**
 * Tries to extract the main readable content from the page.
 * This is a simplified version. A more robust solution might use a library like Readability.js.
 */
function getMainContent() {
  // Try common article containers
  const articleSelectors = [
    "article",
    ".post-content",
    ".entry-content",
    ".main-content",
    "#main",
    "#content",
  ];
  for (const selector of articleSelectors) {
    const element = document.querySelector(selector);
    if (element) {
      return element.innerText;
    }
  }

  // Fallback: try to get text from the body, excluding common non-content areas
  const bodyClone = document.body.cloneNode(true);
  const selectorsToRemove = [
    "nav",
    "header",
    "footer",
    "aside",
    "script",
    "style",
    ".sidebar",
    "#sidebar",
  ];
  selectorsToRemove.forEach((sel) => {
    bodyClone.querySelectorAll(sel).forEach((el) => el.remove());
  });
  return bodyClone.innerText.replace(/\s\s+/g, " ").trim(); // Basic cleanup
}

/**
 * Checks if the current page is a YouTube video page and extracts the video ID.
 */
function getYouTubeVideoId() {
  if (
    window.location.hostname.includes("youtube.com") &&
    window.location.pathname.startsWith("/watch")
  ) {
    const urlParams = new URLSearchParams(window.location.search);
    return urlParams.get("v");
  }
  return null;
}

// Function to trigger summarization (can be called automatically or by user)
function triggerSummarization(isAuto = false) {
  console.log(
    `Summarization triggered (${isAuto ? "auto" : "manual"}) on general page.`
  );
  const videoId = getYouTubeVideoId(); // This content script might run on YouTube if manifest matches
  if (videoId) {
    // This case should ideally be handled by youtube_content_script.js due to manifest matching,
    // but as a fallback or if manifest changes:
    chrome.runtime.sendMessage(
      {
        action: "summarize",
        isYoutube: true,
        videoId: videoId,
        content: `YouTube video ID: ${videoId}`, // Background will fetch transcript
      },
      (response) => {
        if (chrome.runtime.lastError) {
          console.error(
            "Error sending summarize message for YouTube from content.js:",
            chrome.runtime.lastError.message
          );
          return;
        }
        if (response && response.error) {
          console.error(
            "Error summarizing YouTube from content.js:",
            response.error
          );
        } else if (response && response.summary) {
          console.log(
            "Auto-summary (YouTube via content.js):",
            response.summary
          );
          // TODO: Display this summary if needed, though youtube_content_script handles its own UI
        }
      }
    );
  } else {
    const pageContent = getMainContent();
    if (pageContent && pageContent.length > 50) {
      chrome.runtime.sendMessage(
        {
          action: "summarize",
          isYoutube: false,
          content: pageContent,
        },
        (response) => {
          if (chrome.runtime.lastError) {
            console.error(
              "Error sending summarize message for article:",
              chrome.runtime.lastError.message
            );
            return;
          }
          if (response && response.error) {
            console.error("Error summarizing article:", response.error);
          } else if (response && response.summary) {
            console.log("Auto-summary (article):", response.summary);
            // For general pages, displaying the auto-summary might be complex.
            // We might inject a small, non-intrusive UI element or send a notification.
            // For now, just logging it.
            // A simple alert for demonstration:
            if (isAuto)
              alert(
                "AI Content Summarizer:\nPage automatically summarized (check console for details for now)."
              );
          }
        }
      );
    } else {
      console.log("Not enough content to auto-summarize on this page.");
    }
  }
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "extractContent") {
    const videoId = getYouTubeVideoId();
    if (videoId) {
      // This path should ideally not be hit frequently if youtube_content_script.js is active on YouTube watch pages
      sendResponse({
        isYoutube: true,
        videoId: videoId,
        content: `YouTube video ID: ${videoId}`,
      });
    } else {
      const pageContent = getMainContent();
      if (pageContent && pageContent.length > 50) {
        sendResponse({
          isYoutube: false,
          content: pageContent,
        });
      } else {
        sendResponse({
          error: "Could not extract sufficient content from the page.",
        });
      }
    }
    return true; // Indicates that the response is sent asynchronously
  }
});

// Check for auto-summarization on page load (for general articles)
// This content script is excluded from youtube.com/watch by manifest, so this check is for other pages.
if (!getYouTubeVideoId()) {
  // Ensure this isn't a YouTube watch page
  chrome.runtime.sendMessage(
    { action: "getSubscriptionStatus" },
    (response) => {
      if (chrome.runtime.lastError) {
        console.error(
          "content.js: Error getting subscription status:", // Added script name
          chrome.runtime.lastError.message
        );
        return;
      }
      console.log(
        "content.js: Received subscription status from background:",
        response
      ); // Added log
      if (response && response.isSubscribed && response.autoSummarize) {
        console.log(
          "content.js: User is subscribed and auto-summarize is ON. Triggering auto-summary." // Added script name
        );
        // Adding a small delay to ensure page is fully loaded, though DOMContentLoaded might be better
        setTimeout(() => {
          triggerSummarization(true);
        }, 1000); // 1 second delay
      } else {
        let reason = "Unknown reason"; // Default reason
        if (!response) reason = "No response from background.";
        else if (!response.isSubscribed) reason = "User not subscribed.";
        else if (!response.autoSummarize)
          reason = "Auto-summarize setting is OFF.";
        console.log(
          `content.js: Auto-summarize check: Not triggering. Reason: ${reason}`,
          response // Added script name and detailed reason
        );
      }
    }
  );
}
