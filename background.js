// Supabase Client Initialization
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js/+esm";

const SUPABASE_URL = "https://xxnmjmtsshelxsjgdkdf.supabase.co";
const SUPABASE_ANON_KEY =
  "";
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
// --- Web Login Status Sync Alarm ---
const WEB_LOGIN_SYNC_ALARM_NAME = "checkWebLoginStatusAlarm";
const USER_EMAIL_FOR_SYNC_KEY = "userEmailForSync"; // Key to store the email of the user trying to log in via extension
const OTP_SENT_FOR_WEB_SYNC_KEY = "otpSentForWebSync";

// Create the alarm when the background script starts
chrome.alarms.get(WEB_LOGIN_SYNC_ALARM_NAME, (alarm) => {
  if (!alarm) {
    chrome.alarms.create(WEB_LOGIN_SYNC_ALARM_NAME, {
      delayInMinutes: 1, // Start after 1 minute
      periodInMinutes: 2, // Check every 2 minutes
    });
    console.log(`Alarm "${WEB_LOGIN_SYNC_ALARM_NAME}" created.`);
  }
});
// background.js

const OPENAI_API_KEY =
  ""; // IMPORTANT: Replace with your actual key or a secure way to get it.
const OPENAI_API_URL = "https://api.openai.com/v1/chat/completions";
const FREE_SUMMARIES_PER_DAY = 3; // Updated as per new model
const ANALYTICS_STORAGE_KEY = "usageAnalytics"; // Renamed from USAGE_STORAGE_KEY
const USER_SETTINGS_KEY = "userSettings";
const FREE_TIER_ALLOWED_CONTENT = ["youtube"]; // 'youtube', 'text', 'pdf'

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
      [ANALYTICS_STORAGE_KEY]: {
        lastResetDate: today,
        dailySummaryCount: 0,
        totalSummaries: 0,
        timeSaved: 0, // in minutes
        popular: "N/A",
        summaryHistory: [], // For premium
      },
      [USER_SETTINGS_KEY]: {
        apiKey: null, // User's own OpenAI key, if they provide one
        preferredLanguage: detectedLang,
        summaryStyle: "default", // 'default', 'academic', 'presentation', 'bullet'
      },
      isSubscribed: false,
      autoSummarize: false, // This might be a premium feature
      // Note: 'usageAnalytics' from previous structure is now merged into ANALYTICS_STORAGE_KEY
    });
    console.log(
      `Extension installed. Analytics, settings, and subscription status initialized. Preferred language: ${detectedLang}`
    );
  } else if (details.reason === "update") {
    const currentStorage = await chrome.storage.local.get([
      ANALYTICS_STORAGE_KEY,
      USER_SETTINGS_KEY,
      "isSubscribed",
      "autoSummarize",
      // Legacy keys for migration if necessary
      "usageData",
      "usageAnalytics",
    ]);

    const updatePayload = {};
    let analytics = currentStorage[ANALYTICS_STORAGE_KEY];
    let userSettings = currentStorage[USER_SETTINGS_KEY];

    // Migrate from old usageData/usageAnalytics if they exist and new one doesn't
    if (
      !analytics &&
      (currentStorage.usageData || currentStorage.usageAnalytics)
    ) {
      const oldUsage = currentStorage.usageData || {};
      const oldAnalyticsDetail = currentStorage.usageAnalytics || {};
      analytics = {
        lastResetDate:
          oldUsage.lastResetDate || new Date().toISOString().split("T")[0],
        dailySummaryCount: oldUsage.summariesToday || 0,
        totalSummaries:
          oldUsage.totalSummariesUsed || oldAnalyticsDetail.summaries || 0,
        timeSaved: oldAnalyticsDetail.timeSaved || 0,
        popular: oldAnalyticsDetail.popular || "N/A",
        summaryHistory: [], // New field
      };
      console.log("Migrating old usage data to new analytics structure.");
    } else if (!analytics) {
      analytics = {
        lastResetDate: new Date().toISOString().split("T")[0],
        dailySummaryCount: 0,
        totalSummaries: 0,
        timeSaved: 0,
        popular: "N/A",
        summaryHistory: [],
      };
    }
    // Ensure all fields exist in analytics
    if (typeof analytics.dailySummaryCount === "undefined")
      analytics.dailySummaryCount = 0;
    if (typeof analytics.totalSummaries === "undefined")
      analytics.totalSummaries = 0;
    if (typeof analytics.summaryHistory === "undefined")
      analytics.summaryHistory = [];
    if (typeof analytics.lastResetDate === "undefined")
      analytics.lastResetDate = new Date().toISOString().split("T")[0];

    updatePayload[ANALYTICS_STORAGE_KEY] = analytics;

    if (!userSettings) {
      userSettings = {
        apiKey: null,
        preferredLanguage: "en",
        summaryStyle: "default",
      };
    }
    if (typeof userSettings.preferredLanguage === "undefined") {
      let detectedLang = "en";
      try {
        const uiLang = chrome.i18n.getUILanguage();
        if (uiLang) {
          const baseLang = uiLang.split("-")[0].toLowerCase();
          if (SUPPORTED_LANGUAGES[baseLang]) detectedLang = baseLang;
        }
      } catch (e) {
        /* ignore */
      }
      userSettings.preferredLanguage = detectedLang;
    }
    if (typeof userSettings.summaryStyle === "undefined") {
      userSettings.summaryStyle = "default";
    }
    updatePayload[USER_SETTINGS_KEY] = userSettings;

    if (typeof currentStorage.isSubscribed === "undefined") {
      updatePayload.isSubscribed = false;
    }
    if (typeof currentStorage.autoSummarize === "undefined") {
      updatePayload.autoSummarize = false; // Default for autoSummarize if missing
    }

    await chrome.storage.local.set(updatePayload);
    // Clean up old keys after migration
    await chrome.storage.local.remove(["usageData", "usageAnalytics"]);
    console.log(
      "Extension updated. Storage migrated/initialized:",
      updatePayload
    );
  }
});

// --- Freemium Usage & Analytics Management ---
async function getAnalyticsData() {
  let data = await chrome.storage.local.get([
    ANALYTICS_STORAGE_KEY,
    "isSubscribed",
  ]);
  let analytics = data[ANALYTICS_STORAGE_KEY];
  const isSubscribed = data.isSubscribed || false;
  const today = new Date().toISOString().split("T")[0];

  if (!analytics) {
    // Initialize if completely missing
    analytics = {
      lastResetDate: today,
      dailySummaryCount: 0,
      totalSummaries: 0,
      timeSaved: 0,
      popular: "N/A",
      summaryHistory: [],
    };
  }

  if (!isSubscribed && analytics.lastResetDate !== today) {
    // Reset daily count for free users if it's a new day
    analytics.dailySummaryCount = 0;
    analytics.lastResetDate = today;
  }
  // Ensure all fields are present even if loaded from older version without them
  if (typeof analytics.dailySummaryCount === "undefined")
    analytics.dailySummaryCount = 0;
  if (typeof analytics.totalSummaries === "undefined")
    analytics.totalSummaries = 0;
  if (typeof analytics.summaryHistory === "undefined")
    analytics.summaryHistory = [];
  if (typeof analytics.lastResetDate === "undefined")
    analytics.lastResetDate = today;

  await chrome.storage.local.set({ [ANALYTICS_STORAGE_KEY]: analytics });
  return { ...analytics, isSubscribed };
}

async function canUseSummary(contentType = "text") {
  // contentType: 'youtube', 'text', 'pdf'
  const analytics = await getAnalyticsData();
  if (analytics.isSubscribed) {
    // Premium users can summarize any allowed type (text, video, PDF)
    // For now, we assume all these types are handled by the summarization logic.
    // A check like `['youtube', 'text', 'pdf'].includes(contentType)` could be added if needed.
    return { canUse: true, isPremium: true };
  }

  // Free user checks
  if (analytics.dailySummaryCount >= FREE_SUMMARIES_PER_DAY) {
    return {
      canUse: false,
      reason: "limit_reached",
      isPremium: false,
      remaining: 0,
    };
  }
  if (!FREE_TIER_ALLOWED_CONTENT.includes(contentType.toLowerCase())) {
    return { canUse: false, reason: "content_not_allowed", isPremium: false };
  }
  return {
    canUse: true,
    isPremium: false,
    remaining: FREE_SUMMARIES_PER_DAY - analytics.dailySummaryCount,
  };
}

async function recordAnalyticsOnSummary(
  originalText,
  summaryText,
  contentType = "text"
) {
  let { [ANALYTICS_STORAGE_KEY]: analytics, isSubscribed } =
    await chrome.storage.local.get([ANALYTICS_STORAGE_KEY, "isSubscribed"]);

  const today = new Date().toISOString().split("T")[0];

  if (!analytics) {
    // Should be initialized by getAnalyticsData, but as a fallback
    analytics = {
      lastResetDate: today,
      dailySummaryCount: 0,
      totalSummaries: 0,
      timeSaved: 0,
      popular: "N/A",
      summaryHistory: [],
    };
  }
  // Ensure all fields are present
  if (typeof analytics.dailySummaryCount === "undefined")
    analytics.dailySummaryCount = 0;
  if (typeof analytics.totalSummaries === "undefined")
    analytics.totalSummaries = 0;
  if (typeof analytics.summaryHistory === "undefined")
    analytics.summaryHistory = [];
  if (typeof analytics.lastResetDate === "undefined")
    analytics.lastResetDate = today;

  if (!isSubscribed) {
    if (analytics.lastResetDate !== today) {
      // Should be handled by getAnalyticsData
      analytics.dailySummaryCount = 0;
      analytics.lastResetDate = today;
    }
    analytics.dailySummaryCount += 1;
  }

  analytics.totalSummaries = (analytics.totalSummaries || 0) + 1;
  analytics.timeSaved = (analytics.timeSaved || 0) + 5; // Estimate 5 mins saved

  if (isSubscribed) {
    // Add to history for premium users (limit history size if needed)
    analytics.summaryHistory = analytics.summaryHistory || [];
    analytics.summaryHistory.unshift({
      // Add to the beginning
      timestamp: new Date().toISOString(),
      originalTextPreview: originalText.substring(0, 200), // Store a preview
      summaryText: summaryText,
      type: contentType,
    });
    if (analytics.summaryHistory.length > 100) {
      // Keep last 100 history items
      analytics.summaryHistory.pop();
    }
  }
  // TODO: Update popular content type logic if desired

  await chrome.storage.local.set({ [ANALYTICS_STORAGE_KEY]: analytics });
  return { ...analytics, isSubscribed };
}

// --- Supabase Integration ---

// -- Auth Functions --
async function supabaseGetUser() {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

async function supabaseSignUp(email, password) {
  const { data, error } = await supabase.auth.signUp({
    email: email,
    password: password,
  });
  if (error) {
    console.error("Supabase SignUp Error:", error);
    return { error };
  }
  // Optionally, create a user profile entry here
  if (data.user) {
    await createUserProfile(data.user.id, email);
  }
  return { user: data.user };
}

async function supabaseSignIn(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email,
    password: password,
  });
  if (error) {
    console.error("Supabase SignIn Error:", error);
    return { error };
  }
  // Sync local subscription status on sign-in
  if (data.user) {
    await syncSubscriptionStatus(data.user.id);
  }
  return { user: data.user };
}

async function supabaseSignInWithOtp(email) {
  const { data, error } = await supabase.auth.signInWithOtp({
    email: email,
    options: {
      // Optional: Email redirect URL. If not provided, it uses the site URL from Supabase settings.
      // emailRedirectTo: chrome.runtime.getURL('options.html'), // Example: redirect to options page after email link click
    },
  });
  if (error) {
    console.error("Supabase SignInWithOtp Error:", error);
    return { error };
  }
  // The user will be signed in when they click the link in their email.
  // onAuthStateChange will handle the session.
  return { data }; // data here is usually null or an empty object for OTP, success is implied if no error
}

async function supabaseSignOut() {
  const { error } = await supabase.auth.signOut();
  if (error) {
    console.error("Supabase SignOut Error:", error);
    return { error };
  }
  // Clear local subscription status on sign out
  await chrome.storage.local.set({ isSubscribed: false, supabaseUserId: null });
  return { success: true };
}

// Listen for auth state changes to sync local storage
supabase.auth.onAuthStateChange(async (event, session) => {
  console.log("Supabase Auth Event:", event, session);
  if (event === "SIGNED_IN" && session?.user) {
    await chrome.storage.local.set({ supabaseUserId: session.user.id });
    await syncSubscriptionStatus(session.user.id);
  } else if (event === "SIGNED_OUT") {
    await chrome.storage.local.set({
      isSubscribed: false,
      supabaseUserId: null,
    });
  } else if (event === "USER_UPDATED" && session?.user) {
    // e.g. if email is confirmed or password changed
    await syncSubscriptionStatus(session.user.id); // Re-check subscription
  }
});

// -- User Profile Functions --
async function createUserProfile(userId, email) {
  const { data, error } = await supabase
    .from("profiles")
    .insert([
      { id: userId, email: email, created_at: new Date().toISOString() },
    ]);
  if (error) {
    console.error("Error creating user profile:", error);
    return { error };
  }
  return { data };
}

async function getUserProfile(userId) {
  if (!userId) return { error: "User ID not provided for getUserProfile" };
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .single();
  if (error && error.code !== "PGRST116") {
    // PGRST116: "Searched item was not found" - not a critical error if profile doesn't exist yet
    console.error("Error fetching user profile:", error);
    return { error };
  }
  return { profile: data };
}

// -- Subscription Functions --
async function getSubscriptionStatus(userId) {
  if (!userId)
    return {
      error: "User ID not provided for getSubscriptionStatus",
      isSubscribed: false,
    };
  const { data, error } = await supabase
    .from("subscriptions")
    .select("status, current_period_end")
    .eq("user_id", userId)
    .in("status", ["active", "trialing"]) // Only consider active or trialing subscriptions
    .order("current_period_end", { ascending: false }) // Get the latest one if multiple (shouldn't happen with good logic)
    .limit(1)
    .single();

  if (error && error.code !== "PGRST116") {
    // PGRST116: "Searched item was not found"
    console.error("Error fetching subscription status:", error);
    return { error, isSubscribed: false };
  }

  if (data && (data.status === "active" || data.status === "trialing")) {
    // Optionally check current_period_end if it's relevant for your model
    // const periodEndDate = new Date(data.current_period_end);
    // if (periodEndDate > new Date()) {
    //   return { isSubscribed: true, status: data.status };
    // }
    return { isSubscribed: true, status: data.status, subscriptionData: data };
  }
  return { isSubscribed: false, subscriptionData: null };
}

// Sync local isSubscribed with Supabase
async function syncSubscriptionStatus(userId) {
  if (!userId) {
    console.log(
      "syncSubscriptionStatus: No user ID, setting local isSubscribed to false."
    );
    await chrome.storage.local.set({ isSubscribed: false });
    return false;
  }
  console.log("syncSubscriptionStatus: Fetching for user", userId);
  const { isSubscribed, error, subscriptionData } = await getSubscriptionStatus(
    userId
  );
  if (error) {
    console.error(
      "syncSubscriptionStatus: Error fetching subscription from Supabase, setting local isSubscribed to false.",
      error
    );
    await chrome.storage.local.set({ isSubscribed: false });
    return false;
  }
  console.log("syncSubscriptionStatus: Fetched from Supabase:", {
    isSubscribed,
    subscriptionData,
  });
  await chrome.storage.local.set({
    isSubscribed: isSubscribed,
    subscriptionDetails: subscriptionData,
  });
  // Notify other parts of the extension
  chrome.runtime
    .sendMessage({
      action: "subscriptionStatusUpdated",
      isSubscribed: isSubscribed,
      subscriptionDetails: subscriptionData,
    })
    .catch((e) =>
      console.log("Error sending subscriptionStatusUpdated message:", e)
    );
  return isSubscribed;
}

// Example: Call syncSubscriptionStatus on startup for the current user if logged in
(async () => {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (session?.user) {
    console.log(
      "Initial auth check: User is logged in. Syncing subscription status."
    );
    await chrome.storage.local.set({ supabaseUserId: session.user.id });
    await syncSubscriptionStatus(session.user.id);
  } else {
    console.log(
      "Initial auth check: No active session. Clearing local subscription."
    );
    await chrome.storage.local.set({
      isSubscribed: false,
      supabaseUserId: null,
    });
  }
})();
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
async function summarizeWithOpenAI(
  textToSummarize,
  contentType = "text",
  summaryStyle = "default"
) {
  const settingsData = await chrome.storage.local.get(USER_SETTINGS_KEY);
  const userSettings = settingsData[USER_SETTINGS_KEY] || {};
  const apiKey = userSettings.apiKey || OPENAI_API_KEY; // User's own key takes precedence
  const preferredLanguage = userSettings.preferredLanguage || "en";
  const languageName = SUPPORTED_LANGUAGES[preferredLanguage] || "English";
  // summaryStyle is now passed as a parameter, defaults to "default"

  if (
    !apiKey ||
    apiKey === "YOUR_OPENAI_API_KEY" ||
    apiKey.startsWith("sk-svcacct-g7rgksM3ZqZ5s9-TKqKGY_bRzh")
  ) {
    // The default key is a placeholder and should not be used for actual calls if user hasn't set one.
    // Or, if we intend to use a backend proxy, this logic changes.
    // For now, assume if it's the placeholder, it's not configured.
    // The check `apiKey.startsWith("sk-svcacct-g7rgksM3ZqZ5s9-TKqKGY_bRzh")` is to catch if the default key is still there.
    // This default key should ideally be removed or managed via a secure backend.
    // For this exercise, we'll allow the default key to proceed if no user key,
    // but in production, this needs to be handled securely.
    // If OPENAI_API_KEY is meant to be *the* key for the extension, then this check is different.
    // Assuming OPENAI_API_KEY is the fallback if user provides no key.
  }
  if (!apiKey) {
    // Stricter check: if no key at all (neither user's nor default)
    return {
      error:
        "OpenAI API key not configured. Please set it in the extension options.",
    };
  }

  const basePromptType =
    contentType === "youtube"
      ? "YouTube video transcript"
      : contentType === "pdf"
      ? "PDF document content"
      : "web page content";

  let styleInstructions = "";
  switch (summaryStyle) {
    case "academic":
      styleInstructions =
        "Present the summary in a formal, academic style, focusing on key arguments, methodology (if applicable), and conclusions. Avoid colloquialisms. Use precise language.";
      break;
    case "presentation":
      styleInstructions =
        "Structure the summary as if for a presentation: clear, concise points suitable for slides. Highlight the most impactful information. Use action-oriented language where appropriate.";
      break;
    case "bullet":
      styleInstructions =
        "Provide the summary primarily as a list of bullet points. Each bullet should capture a distinct piece of information or takeaway. Start with a very brief introductory sentence if necessary.";
      break;
    default: // "default" style
      styleInstructions =
        "Format your summary for general readability. Use a mix of a short overall summary and bullet points for key details. Use bold text for emphasis and include 1-2 relevant emoticons if appropriate.";
      break;
  }

  const systemPrompt = `You are a helpful assistant that summarizes text in ${languageName}.
${styleInstructions}
Ensure the output is plain text in ${languageName} with markdown-like formatting (e.g., **bold** for bold, - item for bullets).
Be objective and stick to the information provided in the text.`;

  const userPrompt = `Please summarize the following ${basePromptType} in ${languageName}, adhering to the specified style:\n\n${textToSummarize}`;

  const maxTokensForSummary =
    contentType === "youtube" ? 500 : contentType === "pdf" ? 600 : 350;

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
      const contentType = request.isYoutube
        ? "youtube"
        : request.contentType || "text"; // 'youtube', 'text', 'pdf'
      const usageCheck = await canUseSummary(contentType);

      if (!usageCheck.canUse) {
        let errorMessage = "Failed to summarize.";
        if (usageCheck.reason === "limit_reached") {
          errorMessage =
            "Batas ringkasan harian gratis tercapai. Upgrade ke Premium untuk ringkasan tanpa batas!";
        } else if (usageCheck.reason === "content_not_allowed") {
          errorMessage =
            "Jenis konten ini hanya untuk pengguna Premium. Upgrade untuk meringkas teks dan PDF.";
        }
        sendResponse({ error: errorMessage });
        // Update UI about usage
        const analyticsData = await getAnalyticsData();
        chrome.runtime
          .sendMessage({
            action: "updateUsageDisplay",
            dailySummaryCount: analyticsData.dailySummaryCount,
            isSubscribed: analyticsData.isSubscribed,
            // other analytics data if needed by UI
          })
          .catch((e) =>
            console.log(
              "Error sending updateUsageDisplay from summarize limit:",
              e
            )
          );
        return;
      }

      let contentToSummarize = request.content;
      if (contentType === "youtube" && request.videoId) {
        const transcript = await getYouTubeTranscript(request.videoId);
        if (transcript) {
          contentToSummarize = transcript;
        } else {
          sendResponse({ error: "Tidak dapat mengambil transkrip YouTube." });
          return;
        }
      }
      // Placeholder for PDF content extraction if contentType === 'pdf'
      // For now, assume request.content contains PDF text if contentType is 'pdf'

      if (!contentToSummarize || contentToSummarize.length < 50) {
        sendResponse({ error: "Konten tidak cukup untuk diringkas." });
        return;
      }

      const userSettings =
        (await chrome.storage.local.get(USER_SETTINGS_KEY))[
          USER_SETTINGS_KEY
        ] || {};
      const currentSummaryStyle = userSettings.summaryStyle || "default";

      const summaryResult = await summarizeWithOpenAI(
        contentToSummarize,
        contentType,
        currentSummaryStyle
      );

      if (summaryResult.summary) {
        const updatedAnalytics = await recordAnalyticsOnSummary(
          contentToSummarize,
          summaryResult.summary,
          contentType
        );
        sendResponse({ summary: summaryResult.summary });

        // Update UI about usage
        chrome.runtime
          .sendMessage({
            action: "updateUsageDisplay",
            dailySummaryCount: updatedAnalytics.dailySummaryCount,
            isSubscribed: updatedAnalytics.isSubscribed,
            totalSummaries: updatedAnalytics.totalSummaries,
            timeSaved: updatedAnalytics.timeSaved,
            // autoSummarize status if needed
          })
          .catch((e) =>
            console.log(
              "Error sending updateUsageDisplay from summarize success:",
              e
            )
          );
      } else {
        sendResponse({ error: summaryResult.error || "Gagal meringkas." });
      }
    })();
    return true; // Indicates asynchronous response
  } else if (request.action === "getUsageInfo") {
    // For popup and options page
    (async () => {
      const analytics = await getAnalyticsData(); // Contains isSubscribed, dailySummaryCount, totalSummaries etc.
      const settingsData = await chrome.storage.local.get([
        USER_SETTINGS_KEY,
        "autoSummarize",
      ]);
      const userSettings = settingsData[USER_SETTINGS_KEY] || {};

      sendResponse({
        // From analytics
        dailySummaryCount: analytics.dailySummaryCount,
        isSubscribed: analytics.isSubscribed,
        totalSummaries: analytics.totalSummaries,
        timeSaved: analytics.timeSaved,
        summaryHistory: analytics.isSubscribed ? analytics.summaryHistory : [], // Only send history if premium

        // From userSettings
        preferredLanguage: userSettings.preferredLanguage || "en",
        summaryStyle: userSettings.summaryStyle || "default",
        supportedLanguages: SUPPORTED_LANGUAGES,
        autoSummarize: settingsData.autoSummarize || false, // This is a general setting, might be premium too
      });
    })();
    return true;
  } else if (request.action === "getSubscriptionStatus") {
    // For content scripts needing quick status
    (async () => {
      // This should primarily return isSubscribed and features relevant to content scripts
      const { isSubscribed, autoSummarize } = await chrome.storage.local.get([
        "isSubscribed",
        "autoSummarize",
      ]);
      const userSettings =
        (await chrome.storage.local.get(USER_SETTINGS_KEY))[
          USER_SETTINGS_KEY
        ] || {};

      sendResponse({
        isSubscribed: isSubscribed || false,
        autoSummarize: autoSummarize || false, // If auto-summarize is a premium feature
        canAskAI: isSubscribed || false, // "Tanya ke ringkasan"
        canExport: isSubscribed || false, // Export feature
        summaryStyleAccess: isSubscribed || false, // Access to different styles
      });
    })();
    return true;
  } else if (request.action === "exportSummary") {
    // Renamed from exportToPdf, can handle different formats
    (async () => {
      const { isSubscribed } = await chrome.storage.local.get("isSubscribed");
      if (!isSubscribed) {
        sendResponse({
          error: "Fitur ekspor hanya untuk pengguna Premium. Silakan upgrade.",
        });
        return;
      }
      const format = request.format || "txt"; // 'txt', 'pdf', 'notion', 'docs'
      if (request.content) {
        // Simulate export. Actual Notion/Docs would need API integration.
        // For PDF, a proper library or backend service would be used.
        // For now, all export as .txt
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
        let currentSettings = settingsData[USER_SETTINGS_KEY] || {
          apiKey: null,
          summaryStyle: "default",
        }; // Ensure object exists
        currentSettings.preferredLanguage = request.language;
        await chrome.storage.local.set({
          [USER_SETTINGS_KEY]: currentSettings,
        });
        sendResponse({ success: true, newLanguage: request.language });
        chrome.runtime
          .sendMessage({
            action: "settingsChanged", // Generic settings update message
            newSettings: currentSettings,
          })
          .catch((e) => console.log("Error broadcasting settings change:", e));
      })();
      return true;
    } else {
      sendResponse({ success: false, error: "Bahasa tidak valid." });
    }
  } else if (request.action === "saveSummaryStyle") {
    // New handler for Premium
    (async () => {
      const { isSubscribed } = await chrome.storage.local.get("isSubscribed");
      if (!isSubscribed) {
        sendResponse({
          error: "Gaya ringkasan personal adalah fitur Premium.",
        });
        return;
      }
      if (
        request.style &&
        ["default", "academic", "presentation", "bullet"].includes(
          request.style
        )
      ) {
        const settingsData = await chrome.storage.local.get(USER_SETTINGS_KEY);
        let currentSettings = settingsData[USER_SETTINGS_KEY] || {
          apiKey: null,
          preferredLanguage: "en",
        };
        currentSettings.summaryStyle = request.style;
        await chrome.storage.local.set({
          [USER_SETTINGS_KEY]: currentSettings,
        });
        sendResponse({ success: true, newStyle: request.style });
        chrome.runtime
          .sendMessage({
            action: "settingsChanged",
            newSettings: currentSettings,
          })
          .catch((e) => console.log("Error broadcasting style change:", e));
      } else {
        sendResponse({ success: false, error: "Gaya tidak valid." });
      }
    })();
    return true;
  } else if (request.action === "askSummary") {
    // New handler for Premium "Tanya ke Ringkasan"
    (async () => {
      const { isSubscribed } = await chrome.storage.local.get("isSubscribed");
      if (!isSubscribed) {
        sendResponse({
          error: "Fitur 'Tanya ke Ringkasan' hanya untuk pengguna Premium.",
        });
        return;
      }
      const { summaryText, userQuestion } = request;
      if (!summaryText || !userQuestion) {
        sendResponse({ error: "Ringkasan atau pertanyaan tidak disediakan." });
        return;
      }
      // Placeholder for actual OpenAI call to answer question based on summary
      // This would involve a new prompt structure.
      console.log(
        `User asked: "${userQuestion}" about summary: "${summaryText.substring(
          0,
          100
        )}..."`
      );
      // Simulate AI response
      sendResponse({
        answer: `Jawaban simulasi untuk pertanyaan Anda tentang ringkasan: "${userQuestion}" (Fitur sedang dikembangkan).`,
      });

      // Example of what a real call might look like (simplified):
      // const settings = (await chrome.storage.local.get(USER_SETTINGS_KEY))[USER_SETTINGS_KEY] || {};
      // const langName = SUPPORTED_LANGUAGES[settings.preferredLanguage || 'en'] || 'English';
      // const askPrompt = `Based on the following summary in ${langName}:\n\n"${summaryText}"\n\nPlease answer this question in ${langName}: "${userQuestion}"`;
      // const aiResponse = await callOpenAIForQuestion(askPrompt, settings.apiKey || OPENAI_API_KEY); // New function needed
      // sendResponse(aiResponse);
    })();
    return true;
  } else if (request.action === "getSummaryHistory") {
    // New handler for Premium
    (async () => {
      const { isSubscribed } = await chrome.storage.local.get("isSubscribed");
      if (!isSubscribed) {
        sendResponse({
          error: "Riwayat ringkasan hanya untuk pengguna Premium.",
          history: [],
        });
        return;
      }
      const analytics = (await chrome.storage.local.get(ANALYTICS_STORAGE_KEY))[
        ANALYTICS_STORAGE_KEY
      ];
      sendResponse({ success: true, history: analytics?.summaryHistory || [] });
    })();
    return true;
  }
  // --- Original Supabase Auth Handlers ---
  // These should remain largely unchanged unless auth flow itself is modified by freemium tiers
  else if (request.action === "supabaseGetUser") {
    (async () => {
      const user = await supabaseGetUser();
      sendResponse({ user });
    })();
    return true;
  } else if (request.action === "supabaseSignUp") {
    (async () => {
      const { email, password } = request;
      const result = await supabaseSignUp(email, password);
      sendResponse(result);
    })();
    return true;
  } else if (request.action === "supabaseSignIn") {
    (async () => {
      const { email, password } = request;
      const result = await supabaseSignIn(email, password);
      sendResponse(result);
    })();
    return true;
  } else if (request.action === "supabaseSignInWithOtp") {
    (async () => {
      const { email } = request;
      // Store the email for web login sync purposes
      await chrome.storage.local.set({ [USER_EMAIL_FOR_SYNC_KEY]: email });
      console.log(`Stored ${email} for web login sync.`);
      const result = await supabaseSignInWithOtp(email);
      sendResponse(result);
    })();
    return true;
  } else if (request.action === "supabaseSignOut") {
    (async () => {
      const result = await supabaseSignOut();
      sendResponse(result);
    })();
    return true;
  } else if (request.action === "getUserProfile") {
    (async () => {
      const user = await supabaseGetUser(); // Ensure we have a user
      if (user) {
        const result = await getUserProfile(user.id);
        sendResponse(result);
      } else {
        sendResponse({ error: "User not authenticated." });
      }
    })();
    return true;
  } else if (request.action === "getSubscriptionData") {
    // Renamed for clarity from previous thoughts
    (async () => {
      const { supabaseUserId, isSubscribed, subscriptionDetails } =
        await chrome.storage.local.get([
          "supabaseUserId",
          "isSubscribed",
          "subscriptionDetails",
        ]);
      if (supabaseUserId) {
        // Optionally re-sync or just return stored details
        // For now, returning stored details which are updated by onAuthStateChange and syncSubscriptionStatus
        sendResponse({
          userId: supabaseUserId,
          isSubscribed,
          subscriptionDetails,
        });
      } else {
        sendResponse({
          userId: null,
          isSubscribed: false,
          error: "User not authenticated or no stored ID.",
        });
      }
    })();
    return true;
  } else if (request.action === "supabaseVerifyOtp") {
    (async () => {
      const { email, token, type = "magiclink" } = request; // Default type to 'magiclink' or 'email'
      if (!email || !token) {
        sendResponse({
          error: { message: "Email and OTP token are required." },
        });
        return;
      }
      console.log(
        `Background: Verifying OTP for ${email} with token ${token} and type ${type}`
      );
      try {
        const { data, error } = await supabase.auth.verifyOtp({
          email,
          token,
          type,
        });

        if (error) {
          console.error("Supabase verifyOtp error:", error);
          sendResponse({ error });
          // Do NOT clear OTP_SENT_FOR_WEB_SYNC_KEY here, let user retry or request new magic link from UI
        } else {
          console.log("Supabase verifyOtp success:", data);
          // onAuthStateChange will handle SIGNED_IN event, which should then clear OTP_SENT_FOR_WEB_SYNC_KEY.
          // Or we can clear it here upon successful verification.
          await chrome.storage.local.remove([
            OTP_SENT_FOR_WEB_SYNC_KEY,
            "userEmailPendingOtp",
          ]);
          sendResponse({ data });
          // The onAuthStateChange listener should now fire and update isLoggedIn, supabaseUserId, and sync subscription.
        }
      } catch (e) {
        console.error("Exception during supabaseVerifyOtp:", e);
        sendResponse({
          error: { message: e.message || "An unexpected error occurred." },
        });
      }
    })();
    return true;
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
    const analyticsData = await getAnalyticsData(); // This will trigger reset if it's a new day
    console.log(
      "Daily usage check/reset triggered by alarm. Current daily count:",
      analyticsData.dailySummaryCount
    );

    // Notify open UIs about the potential reset
    const userSettings =
      (await chrome.storage.local.get(USER_SETTINGS_KEY))[USER_SETTINGS_KEY] ||
      {};
    const autoSummarize =
      (await chrome.storage.local.get("autoSummarize")).autoSummarize || false;

    chrome.runtime
      .sendMessage({
        action: "updateUsageDisplay", // Options page and popup can listen for this
        dailySummaryCount: analyticsData.dailySummaryCount,
        isSubscribed: analyticsData.isSubscribed,
        totalSummaries: analyticsData.totalSummaries,
        timeSaved: analyticsData.timeSaved,
        autoSummarize: autoSummarize,
        summaryStyle: userSettings.summaryStyle || "default",
        // No need to send full history here, only if specifically requested
      })
      .catch((e) =>
        console.log(
          "Popup/Options not open or error sending usage update from alarm:",
          e
        )
      );
  }
});
// Listener for the web login status sync alarm
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === WEB_LOGIN_SYNC_ALARM_NAME) {
    console.log(`Alarm "${WEB_LOGIN_SYNC_ALARM_NAME}" triggered.`);

    const { [USER_EMAIL_FOR_SYNC_KEY]: userEmailForSync } =
      await chrome.storage.local.get(USER_EMAIL_FOR_SYNC_KEY);

    if (!userEmailForSync) {
      console.log(
        `${WEB_LOGIN_SYNC_ALARM_NAME}: No user email stored for sync. Aborting.`
      );
      return;
    }

    // Check current extension auth state
    const {
      data: { user: currentExtensionUser },
    } = await supabase.auth.getUser();

    if (
      currentExtensionUser &&
      currentExtensionUser.email === userEmailForSync
    ) {
      console.log(
        `${WEB_LOGIN_SYNC_ALARM_NAME}: Extension is already authenticated for ${userEmailForSync}. No action needed.`
      );
      // Ensure otpSentForWebSync is false if we are already logged in
      await chrome.storage.local.remove(OTP_SENT_FOR_WEB_SYNC_KEY);
      return;
    }

    // Query the database for last_web_activity_at
    try {
      const { data: profileData, error: profileError } = await supabase
        .from("profiles")
        .select("last_web_activity_at") // Ensure this is the correct column name
        .eq("email", userEmailForSync)
        .single();

      if (profileError) {
        if (profileError.code === "PGRST116") {
          // "Searched item was not found"
          console.log(
            `${WEB_LOGIN_SYNC_ALARM_NAME}: Profile not found for ${userEmailForSync}.`
          );
        } else {
          console.error(
            `${WEB_LOGIN_SYNC_ALARM_NAME}: Error fetching profile for ${userEmailForSync}:`,
            profileError
          );
        }
        return;
      }

      if (profileData && profileData.last_web_activity_at) {
        const lastWebActivityTime = new Date(
          profileData.last_web_activity_at
        ).getTime();
        const tenMinutesAgo = Date.now() - 10 * 60 * 1000; // 10 minutes ago

        if (lastWebActivityTime > tenMinutesAgo) {
          console.log(
            `${WEB_LOGIN_SYNC_ALARM_NAME}: Recent web activity detected for ${userEmailForSync}. Extension not authenticated. Initiating OTP.`
          );

          // Send OTP to the user
          const { error: otpError } = await supabase.auth.signInWithOtp({
            email: userEmailForSync,
          });

          if (otpError) {
            console.error(
              `${WEB_LOGIN_SYNC_ALARM_NAME}: Error sending OTP to ${userEmailForSync}:`,
              otpError
            );
          } else {
            console.log(
              `${WEB_LOGIN_SYNC_ALARM_NAME}: OTP sent to ${userEmailForSync} for web sync.`
            );
            await chrome.storage.local.set({
              [OTP_SENT_FOR_WEB_SYNC_KEY]: true,
              userEmailPendingOtp: userEmailForSync,
            });
            // Notify UI to show OTP input if it's open
            chrome.runtime
              .sendMessage({
                action: "promptForOtpInput",
                email: userEmailForSync,
              })
              .catch((e) =>
                console.log("Error sending promptForOtpInput message:", e)
              );
          }
        } else {
          console.log(
            `${WEB_LOGIN_SYNC_ALARM_NAME}: No recent web activity for ${userEmailForSync}. Last activity: ${new Date(
              lastWebActivityTime
            )}`
          );
          // If activity is old and we were waiting for OTP, clear the flag
          await chrome.storage.local.remove(OTP_SENT_FOR_WEB_SYNC_KEY);
        }
      } else {
        console.log(
          `${WEB_LOGIN_SYNC_ALARM_NAME}: No last_web_activity_at found for ${userEmailForSync}.`
        );
      }
    } catch (e) {
      console.error(
        `${WEB_LOGIN_SYNC_ALARM_NAME}: Exception during database check:`,
        e
      );
    }
  }
});

// IMPORTANT: Ensure that when supabaseSignInWithOtp(email) is called from your UI (e.g., login.js),
// you also store the email:
// await chrome.storage.local.set({ [USER_EMAIL_FOR_SYNC_KEY]: email });
// This is crucial for the alarm to know which user's activity to check.

console.log("Background script loaded and updated for Freemium Model.");
