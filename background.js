// background.js

const OPENAI_API_KEY =
  "sk-svcacct-g7rgksM3ZqZ5s9-TKqKGY_bRzh-EmhicovGGXMrzLNt8eHBJa4g5aMWY59QDsRT3BlbkFJetqjuk3-PvDK4ylyImrzw0EuQpoGTvWTejlFLv5XPn9DNQmZHThWMo00Wf8UgA"; // IMPORTANT: Replace with your actual key or a secure way to get it.
const OPENAI_API_URL = "https://api.openai.com/v1/chat/completions";
const FREE_SUMMARIES_PER_DAY = 5;
const USAGE_STORAGE_KEY = "usageData"; // { lastResetDate: 'YYYY-MM-DD', summariesToday: N }
const USER_SETTINGS_KEY = "userSettings"; // Now: { apiKey: 'user_provided_key', preferredLanguage: 'en' }
const SUPPORTED_LANGUAGES = {
  en: "English",
  id: "Indonesian",
  es: "Spanish",
  fr: "French",
  de: "German",
  // Add more as needed
};

// --- Initialization ---
chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === "install") {
    // Initialize usage data
    const today = new Date().toISOString().split("T")[0];
    // Detect browser UI language
    let detectedLang = "en"; // Default to English
    try {
      const uiLang = chrome.i18n.getUILanguage();
      if (uiLang) {
        const baseLang = uiLang.split("-")[0].toLowerCase();
        if (SUPPORTED_LANGUAGES[baseLang]) {
          detectedLang = baseLang;
        }
      }
    } catch (e) {
      console.warn("Could not detect UI language, defaulting to English.", e);
    }

    await chrome.storage.local.set({
      [USAGE_STORAGE_KEY]: {
        lastResetDate: today,
        summariesToday: 0,
        totalSummariesUsed: 0,
      },
      [USER_SETTINGS_KEY]: {
        apiKey: null,
        preferredLanguage: detectedLang,
      },
      isSubscribed: false, // New: Initialize subscription status
      autoSummarize: false, // New: Initialize auto-summarize setting
      usageAnalytics: {
        // New: Initialize usage analytics
        summaries: 0,
        timeSaved: 0, // in minutes
        popular: "N/A",
      },
    });
    console.log(
      `Extension installed. Usage data, subscription status, and analytics initialized. Preferred language set to: ${detectedLang}`
    );
  }
  // Could also handle 'update' reason if needed for migrations
  else if (details.reason === "update") {
    // Ensure new keys are added if they don't exist after an update
    const currentStorage = await chrome.storage.local.get([
      "isSubscribed",
      "autoSummarize",
      "usageAnalytics",
      USER_SETTINGS_KEY,
    ]);
    const updatePayload = {};
    if (typeof currentStorage.isSubscribed === "undefined") {
      updatePayload.isSubscribed = false;
    }
    if (typeof currentStorage.autoSummarize === "undefined") {
      updatePayload.autoSummarize = false;
    }
    if (typeof currentStorage.usageAnalytics === "undefined") {
      updatePayload.usageAnalytics = {
        summaries: 0,
        timeSaved: 0,
        popular: "N/A",
      };
    }

    // Check if preferredLanguage exists, if not, set a default
    // Original update logic for preferredLanguage
    const settings = currentStorage[USER_SETTINGS_KEY];
    if (!settings || typeof settings.preferredLanguage === "undefined") {
      let detectedLang = "en";
      try {
        const uiLang = chrome.i18n.getUILanguage();
        if (uiLang) {
          const baseLang = uiLang.split("-")[0].toLowerCase();
          if (SUPPORTED_LANGUAGES[baseLang]) {
            detectedLang = baseLang;
          }
        }
      } catch (e) {
        /* ignore */
      }
      const updatedSettings = settings || {};
      updatedSettings.preferredLanguage = detectedLang;
      updatePayload[USER_SETTINGS_KEY] = updatedSettings;
      console.log(
        `Extension updated. Preferred language set to: ${detectedLang} if it was missing.`
      );
    }

    if (Object.keys(updatePayload).length > 0) {
      await chrome.storage.local.set(updatePayload);
      console.log(
        "Extension updated. New storage keys initialized if they were missing.",
        updatePayload
      );
    }
  }
});

// --- Freemium Usage Management ---
async function getUsageData() {
  let data = await chrome.storage.local.get([
    USAGE_STORAGE_KEY,
    "isSubscribed",
  ]);
  let usage = data[USAGE_STORAGE_KEY];
  const isSubscribed = data.isSubscribed || false;
  const today = new Date().toISOString().split("T")[0];

  if (!isSubscribed && (!usage || usage.lastResetDate !== today)) {
    // Reset daily count if it's a new day or first time FOR FREE USERS
    usage = {
      lastResetDate: today,
      summariesToday: 0,
      totalSummariesUsed: usage ? usage.totalSummariesUsed : 0, // Keep total history
    };
    await chrome.storage.local.set({ [USAGE_STORAGE_KEY]: usage });
  } else if (!usage) {
    // Initialize if somehow missing, even for subscribed user (though totalSummariesUsed might be off)
    usage = {
      lastResetDate: today,
      summariesToday: 0, // Not strictly needed for subscribed, but good for consistency
      totalSummariesUsed: 0,
    };
    await chrome.storage.local.set({ [USAGE_STORAGE_KEY]: usage });
  }
  return { ...usage, isSubscribed }; // Return usage and subscription status
}

async function canUseSummary() {
  const usageInfo = await getUsageData();
  if (usageInfo.isSubscribed) {
    return true; // Premium users have unlimited summaries
  }
  return usageInfo.summariesToday < FREE_SUMMARIES_PER_DAY;
}

async function recordSummaryUsage() {
  let {
    [USAGE_STORAGE_KEY]: usage,
    isSubscribed,
    usageAnalytics,
  } = await chrome.storage.local.get([
    USAGE_STORAGE_KEY,
    "isSubscribed",
    "usageAnalytics",
  ]);

  const today = new Date().toISOString().split("T")[0];

  // Ensure usage and usageAnalytics are initialized
  if (!usage) {
    usage = { lastResetDate: today, summariesToday: 0, totalSummariesUsed: 0 };
  }
  if (!usageAnalytics) {
    usageAnalytics = { summaries: 0, timeSaved: 0, popular: "N/A" };
  }

  if (!isSubscribed) {
    // For free users, update daily count
    if (usage.lastResetDate !== today) {
      // Double check for safety, though getUsageData should handle it
      usage.summariesToday = 0;
      usage.lastResetDate = today;
    }
    usage.summariesToday += 1;
  }

  usage.totalSummariesUsed += 1; // Track for all users

  // Update general analytics
  usageAnalytics.summaries = (usageAnalytics.summaries || 0) + 1;
  usageAnalytics.timeSaved = (usageAnalytics.timeSaved || 0) + 5; // Estimate 5 mins saved per summary

  await chrome.storage.local.set({
    [USAGE_STORAGE_KEY]: usage,
    usageAnalytics: usageAnalytics,
  });
  return { ...usage, isSubscribed }; // Return updated usage and subscription status
}

// --- YouTube Transcript Fetching ---
// Basic function to extract transcript from YouTube.
// Note: This is a simplified example. Robust transcript fetching can be complex
// due to varying page structures and reliance on YouTube's internal APIs or timed text tracks.
async function getYouTubeTranscript(videoId) {
  try {
    // This is a common pattern, but YouTube might change it.
    // It tries to fetch the auto-generated captions if available.
    const response = await fetch(`https://www.youtube.com/watch?v=${videoId}`);
    const html = await response.text();

    // Look for player_response in the HTML
    const playerResponseRegex = /ytInitialPlayerResponse\s*=\s*({.+?});/;
    const match = html.match(playerResponseRegex);

    if (match && match[1]) {
      const playerResponse = JSON.parse(match[1]);
      const captionTracks =
        playerResponse?.captions?.playerCaptionsTracklistRenderer
          ?.captionTracks;

      if (captionTracks && captionTracks.length > 0) {
        // Prefer English, or take the first available auto-generated one
        let transcriptUrl = "";
        const englishTrack = captionTracks.find(
          (track) => track.languageCode === "en" && track.kind !== "asr"
        ); // Prefer non-ASR
        const englishAsrTrack = captionTracks.find(
          (track) => track.languageCode === "en" && track.kind === "asr"
        );
        const anyAsrTrack = captionTracks.find((track) => track.kind === "asr"); // Auto-generated

        if (englishTrack) transcriptUrl = englishTrack.baseUrl;
        else if (englishAsrTrack) transcriptUrl = englishAsrTrack.baseUrl;
        else if (anyAsrTrack) transcriptUrl = anyAsrTrack.baseUrl;
        else transcriptUrl = captionTracks[0].baseUrl; // Fallback to the first one

        if (transcriptUrl) {
          transcriptUrl += "&fmt=json3"; // Request JSON format for easier parsing
          const transcriptResponse = await fetch(transcriptUrl);
          const transcriptJson = await transcriptResponse.json();

          let fullTranscript = "";
          if (transcriptJson && transcriptJson.events) {
            transcriptJson.events.forEach((event) => {
              if (event.segs) {
                event.segs.forEach((seg) => {
                  fullTranscript += seg.utf8 + " ";
                });
              }
            });
            return fullTranscript.trim();
          }
        }
      }
    }
    return null; // No transcript found
  } catch (error) {
    console.error("Error fetching YouTube transcript:", error);
    return null;
  }
}

// --- OpenAI Summarization ---
async function summarizeWithOpenAI(textToSummarize, isYoutube = false) {
  const settingsData = await chrome.storage.local.get(USER_SETTINGS_KEY);
  const userSettings = settingsData[USER_SETTINGS_KEY] || {};
  const apiKey = userSettings.apiKey || OPENAI_API_KEY;
  const preferredLanguage = userSettings.preferredLanguage || "en"; // Default to English if not set
  const languageName = SUPPORTED_LANGUAGES[preferredLanguage] || "English";

  if (!apiKey || apiKey === "YOUR_OPENAI_API_KEY") {
    return {
      error:
        "OpenAI API key not configured. Please set it in the extension options.",
    };
  }

  const basePromptType = isYoutube
    ? "YouTube video transcript"
    : "web page content";

  const systemPrompt = `You are a helpful assistant that summarizes text.
Please summarize the following text in ${languageName}.
Format your ${languageName} summary for readability. Use the following guidelines:
- Start with a concise overall summary sentence (1-2 sentences) in ${languageName}.
- Use bullet points (e.g., using '-' or '*') for key takeaways or important details, in ${languageName}.
- Use bold text (e.g., using **text** or <b>text</b>) to highlight very important terms or conclusions, in ${languageName}.
- Add 1-2 relevant emoticons to make the summary more engaging, if appropriate for the content.
- Ensure the output is plain text in ${languageName} with these markdown-like or simple HTML formatting cues (e.g., **bold** for bold, * item for bullets).
- Be objective and stick to the information provided in the text.`;

  const userPrompt = `Please summarize the following ${basePromptType} in ${languageName}. Format it for readability as instructed (overall summary, bullet points, bolding, emoticons):\n\n${textToSummarize}`;

  const maxTokensForSummary = isYoutube ? 500 : 350; // Increased slightly more for language + formatting

  try {
    const response = await fetch(OPENAI_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-3.5-turbo", // Or your preferred model
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        max_tokens: maxTokensForSummary,
        temperature: 0.6,
      }),
    });

    if (!response.ok) {
      const errorData = await response.json();
      console.error("OpenAI API Error:", errorData);
      return {
        error: `OpenAI API error: ${
          errorData.error?.message || response.statusText
        }`,
      };
    }

    const data = await response.json();
    if (data.choices && data.choices.length > 0 && data.choices[0].message) {
      return { summary: data.choices[0].message.content.trim() };
    } else {
      return { error: "No summary returned from OpenAI." };
    }
  } catch (error) {
    console.error("Error calling OpenAI API:", error);
    return { error: `Failed to connect to OpenAI: ${error.message}` };
  }
}

// --- Message Handling ---
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "summarize") {
    (async () => {
      if (!(await canUseSummary())) {
        sendResponse({
          error:
            "You have reached your daily summary limit. Upgrade to Premium for unlimited summaries!",
        });
        // Update popup display immediately
        chrome.storage.local.get(
          [USAGE_STORAGE_KEY, "isSubscribed"],
          (result) => {
            const usage = result[USAGE_STORAGE_KEY];
            const isSubscribed = result.isSubscribed || false;
            let remaining = 0;
            if (!isSubscribed) {
              remaining = Math.max(
                0,
                FREE_SUMMARIES_PER_DAY - (usage?.summariesToday || 0)
              );
            }

            chrome.runtime
              .sendMessage({
                action: "updateUsageDisplay",
                remaining: remaining,
                isSubscribed: isSubscribed,
              })
              .catch((e) =>
                console.log(
                  "Error sending updateUsageDisplay from summarize limit:",
                  e
                )
              );
          }
        );
        return;
      }

      let contentToSummarize = request.content;
      if (request.isYoutube && request.videoId) {
        const transcript = await getYouTubeTranscript(request.videoId);
        if (transcript) {
          contentToSummarize = transcript;
        } else {
          sendResponse({ error: "Could not fetch YouTube transcript." });
          return;
        }
      }

      if (!contentToSummarize || contentToSummarize.length < 50) {
        // Basic check
        sendResponse({ error: "Not enough content to summarize." });
        return;
      }

      const summaryResult = await summarizeWithOpenAI(
        contentToSummarize,
        request.isYoutube
      );

      if (summaryResult.summary) {
        const updatedUsage = await recordSummaryUsage();
        sendResponse({ summary: summaryResult.summary });
        // Update popup display and options page (if open) after successful summary
        const finalUsage = await chrome.storage.local.get([
          USAGE_STORAGE_KEY,
          "isSubscribed",
          "usageAnalytics",
          "autoSummarize",
        ]);
        let remainingDisplay = 0;
        if (!finalUsage.isSubscribed) {
          remainingDisplay = Math.max(
            0,
            FREE_SUMMARIES_PER_DAY -
              (finalUsage[USAGE_STORAGE_KEY]?.summariesToday || 0)
          );
        }

        chrome.runtime
          .sendMessage({
            action: "updateUsageDisplay",
            remaining: remainingDisplay,
            isSubscribed: finalUsage.isSubscribed,
            usageAnalytics: finalUsage.usageAnalytics,
            autoSummarize: finalUsage.autoSummarize,
          })
          .catch((e) =>
            console.log(
              "Error sending updateUsageDisplay from summarize success:",
              e
            )
          );
      } else {
        sendResponse({ error: summaryResult.error || "Failed to summarize." });
      }
    })();
    return true; // Indicates asynchronous response
  } else if (request.action === "getUsageInfo") {
    (async () => {
      const usageInfo = await getUsageData(); // This now returns { ...usage, isSubscribed }
      const settingsData = await chrome.storage.local.get([
        USER_SETTINGS_KEY,
        "usageAnalytics",
        "autoSummarize",
      ]);
      const preferredLanguage =
        settingsData[USER_SETTINGS_KEY]?.preferredLanguage || "en";
      const analytics = settingsData.usageAnalytics || {
        summaries: 0,
        timeSaved: 0,
        popular: "N/A",
      };
      const autoSummarizeSetting = settingsData.autoSummarize || false;

      let remainingForDisplay = 0;
      if (!usageInfo.isSubscribed) {
        remainingForDisplay = Math.max(
          0,
          FREE_SUMMARIES_PER_DAY - (usageInfo.summariesToday || 0)
        );
      }

      sendResponse({
        remaining: remainingForDisplay,
        isSubscribed: usageInfo.isSubscribed,
        preferredLanguage: preferredLanguage,
        supportedLanguages: SUPPORTED_LANGUAGES,
        usageAnalytics: analytics,
        autoSummarize: autoSummarizeSetting,
        totalSummariesUsed: usageInfo.totalSummariesUsed || 0,
      });
    })();
    return true;
  } else if (request.action === "getSubscriptionStatus") {
    // New handler for content scripts
    (async () => {
      const { isSubscribed, autoSummarize } = await chrome.storage.local.get([
        "isSubscribed",
        "autoSummarize",
      ]);
      console.log(
        "Background: getSubscriptionStatus request received. Sending:",
        { isSubscribed, autoSummarize }
      );
      sendResponse({
        isSubscribed: isSubscribed || false,
        autoSummarize: autoSummarize || false,
      });
    })();
    return true;
  } else if (request.action === "exportToPdf") {
    (async () => {
      const { isSubscribed } = await chrome.storage.local.get("isSubscribed");
      if (!isSubscribed) {
        sendResponse({
          error: "PDF export is a premium feature. Please upgrade.",
        });
        return;
      }
      if (request.content) {
        try {
          // Simulate PDF creation by creating a downloadable text file
          // Convert Blob to data URL for service worker compatibility with chrome.downloads
          const reader = new FileReader();
          reader.onload = function () {
            const dataUrl = reader.result;
            chrome.downloads.download(
              {
                url: dataUrl,
                filename: "summary.txt", // In a real scenario, this would be summary.pdf
                saveAs: true,
              },
              (downloadId) => {
                if (chrome.runtime.lastError) {
                  console.error(
                    "Download failed:",
                    chrome.runtime.lastError.message
                  );
                  sendResponse({
                    error:
                      "Failed to initiate download: " +
                      chrome.runtime.lastError.message,
                  });
                } else {
                  console.log("Download initiated with ID:", downloadId);
                  sendResponse({ success: true });
                }
              }
            );
          };
          reader.onerror = function () {
            console.error("FileReader error during export:", reader.error);
            sendResponse({
              error: "An error occurred during file preparation for export.",
            });
          };
          const blob = new Blob([request.content.replace(/\n/g, "\r\n")], {
            // Ensure Windows-style newlines for Notepad
            type: "text/plain;charset=utf-8",
          });
          reader.readAsDataURL(blob);
        } catch (e) {
          console.error("Error during PDF export simulation:", e);
          sendResponse({
            error: "An error occurred during export: " + e.message,
          });
        }
      } else {
        sendResponse({ error: "No content provided for export." });
      }
    })();
    return true;
  } else if (request.action === "saveLanguagePreference") {
    if (request.language && SUPPORTED_LANGUAGES[request.language]) {
      (async () => {
        const settingsData = await chrome.storage.local.get(USER_SETTINGS_KEY);
        let currentSettings = settingsData[USER_SETTINGS_KEY] || {};
        currentSettings.preferredLanguage = request.language;
        await chrome.storage.local.set({
          [USER_SETTINGS_KEY]: currentSettings,
        });
        sendResponse({ success: true, newLanguage: request.language });
        // Notify open UIs about the language change
        chrome.runtime
          .sendMessage({
            action: "languagePreferenceChanged",
            newLanguage: request.language,
            supportedLanguages: SUPPORTED_LANGUAGES,
          })
          .catch((e) => console.log("Error broadcasting language change:", e)); // Catch if no UI is open
      })();
      return true; // Indicates asynchronous response
    } else {
      sendResponse({ success: false, error: "Invalid language selected." });
    }
  }
  // Add other message handlers if needed
});

// Periodically check and reset daily usage (e.g., using alarms if needed for more robust reset)
// For simplicity, the reset is handled on first access each day in getUsageData.
// An alarm could be used for a more proactive reset.
chrome.alarms.create("dailyUsageReset", {
  periodInMinutes: 60, // Check every hour
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === "dailyUsageReset") {
    await getUsageData(); // This will trigger reset if it's a new day
    console.log("Daily usage check/reset triggered by alarm.");
    // Optionally, notify popup/options if it's open
    const usageInfo = await getUsageData(); // Contains isSubscribed
    const storedData = await chrome.storage.local.get([
      "usageAnalytics",
      "autoSummarize",
    ]); // Get both
    let remainingForDisplay = 0;
    if (!usageInfo.isSubscribed) {
      remainingForDisplay = Math.max(
        0,
        FREE_SUMMARIES_PER_DAY - (usageInfo.summariesToday || 0)
      );
    }
    chrome.runtime
      .sendMessage({
        action: "updateUsageDisplay", // Options page and popup can listen for this
        remaining: remainingForDisplay,
        isSubscribed: usageInfo.isSubscribed,
        usageAnalytics: storedData.usageAnalytics,
        autoSummarize: storedData.autoSummarize, // Pass autoSummarize status
      })
      .catch((e) =>
        console.log(
          "Popup/Options not open or error sending usage update from alarm:",
          e
        )
      );
  }
});

console.log("Background script loaded.");
