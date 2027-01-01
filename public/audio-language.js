'use strict';

// Shared English-audio detection and release-label ranking helpers.
// Used by movie-addon.js, movies.js, and stream-player.js (plus Node tests).
(function () {
  const ENGLISH_TAG = /\b(?:eng(?:lish)?|en[-_](?:us|gb|au|ca))\b/i;
  const ENGLISH_FLAG = /(?:🇬🇧|🇺🇸|🇦🇺|🇨🇦|🇳🇿|🇮🇪)/;
  const MULTI_TAG = /\b(?:multi(?:[- ]?(?:audio|lang(?:uage)?|sub))?|dual(?:[- ]?audio)?)\b/i;
  const FOREIGN_WORD = /\b(?:french|français|francais|vostfr|truefrench|subfrench|german|deutsch|spanish|español|espanol|latino|castellano|italian|italiano|russian|ukrainian|portuguese|português|dublado|polish|polski|turkish|hindi|tamil|telugu|malayalam|kannada|bengali|punjabi|marathi|arabic|korean|japanese|chinese|mandarin|cantonese|thai|vietnamese|indonesian|czech|hungarian|romanian|greek|dutch|swedish|norwegian|danish|finnish|hebrew|persian|farsi)\b/i;
  const FOREIGN_LOWER_CODE = /\b(?:rus|fra|fre|deu|ukr|jpn|jap|kor|chi|zho|hin|tam|tel|kan|ben|pun|vie|tha|nld|heb|fas|ptbr|pt-br|vff|vfq|vf2|vfi)\b/i;
  const FOREIGN_UPPER_CODE = /\b(?:GER|SPA|ESP|ITA|POR|POL|TUR|ARA|CZE|HUN|RUM|RON|IND|SWE|NOR|DAN|FIN|CAT|PER|MAL)\b/;
  const FOREIGN_FLAG = /(?:🇫🇷|🇪🇸|🇮🇹|🇩🇪|🇵🇹|🇧🇷|🇵🇱|🇹🇷|🇮🇳|🇯🇵|🇰🇷|🇨🇳|🇸🇦|🇺🇦|🇨🇿|🇭🇺|🇷🇴|🇳🇱|🇸🇪|🇳🇴|🇩🇰|🇫🇮|🇬🇷|🇮🇱|🇮🇷|🇹🇭|🇻🇳|🇮🇩|🇲🇽|🇦🇷|🇨🇴|🇷🇺)/;
  const FOREIGN_SCRIPT = /[\u0400-\u04FF\u0600-\u06FF\u0900-\u097F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/;
  const NEUTRAL_LANG = /^(?:und|mul|zxx|qaa)$/;

  function normalizeLanguage(lang) {
    return String(lang || '').trim().toLowerCase().replace(/_/g, '-');
  }

  function hasExplicitEnglish(text) {
    return ENGLISH_TAG.test(text) || ENGLISH_FLAG.test(text);
  }

  function hasForeignMarker(text) {
    return FOREIGN_WORD.test(text) ||
      FOREIGN_LOWER_CODE.test(text) ||
      FOREIGN_UPPER_CODE.test(text) ||
      FOREIGN_FLAG.test(text) ||
      FOREIGN_SCRIPT.test(text);
  }

  // Release-label rank:
  //   2 = Pure English or untagged original
  //   1 = Multi / dual-audio including English (or untagged MULTI/DUAL)
  //   0 = Foreign-only release without English indicators
  function englishLanguageRank(label) {
    const raw = String(label || '').replace(/[._]+/g, ' ');
    const english = hasExplicitEnglish(raw);
    const foreign = hasForeignMarker(raw);
    const multi = MULTI_TAG.test(raw);
    if (foreign && !english) return 0;
    if (multi || (foreign && english)) return 1;
    return 2;
  }

  // Canonical label for UI display without leaking raw provider titles.
  function languageLabel(label) {
    const raw = String(label || '').replace(/[._]+/g, ' ');
    const rank = englishLanguageRank(raw);
    if (rank === 0) return 'Non-English';
    if (rank === 1) return 'Multi';
    return hasExplicitEnglish(raw) ? 'English' : '';
  }

  // Actual embedded audio-track checks (ISO-639-1, ISO-639-2, BCP-47, and name).
  function isEnglishTrack(track) {
    if (!track) return false;
    const lang = normalizeLanguage(track.language);
    const name = String(track.name || '');
    const nameEnglish = ENGLISH_TAG.test(name);
    const nameForeign = FOREIGN_WORD.test(name) || FOREIGN_SCRIPT.test(name);
    if (/^(?:en|eng)(?:-|$)/.test(lang)) {
      // Guard against dual-audio MKVs that leave Language=eng on a dubbed track.
      if (nameForeign && !nameEnglish) return false;
      return true;
    }
    if (!lang || NEUTRAL_LANG.test(lang)) {
      return nameEnglish;
    }
    return false;
  }

  function isForeignTrack(track) {
    if (!track || isEnglishTrack(track)) return false;
    const lang = normalizeLanguage(track.language);
    if (lang && !NEUTRAL_LANG.test(lang)) return true;
    const name = String(track.name || '');
    return FOREIGN_WORD.test(name) || FOREIGN_SCRIPT.test(name);
  }

  function matchesPreferredLanguage(track, preferred) {
    if (!track || !preferred) return false;
    const pref = normalizeLanguage(preferred);
    if (/^(?:en|eng)(?:-|$)/.test(pref)) return isEnglishTrack(track);
    const lang = normalizeLanguage(track.language);
    if (!lang || NEUTRAL_LANG.test(lang)) return false;
    return lang === pref || lang.split('-')[0] === pref.split('-')[0];
  }

  const SECONDARY_TRACK = /\b(?:commentary|director|audio[- ]?description|descriptive|narration|described[- ]?video)\b/i;

  function isSecondaryEnglishTrack(track) {
    if (!track) return false;
    return SECONDARY_TRACK.test(String(track.name || ''));
  }

  function resRank(q) {
    const m = String(q || '').toLowerCase();
    if (m === '4k' || m === '2160p' || m === 'uhd') return 2160;
    const n = parseInt(m, 10);
    return Number.isFinite(n) ? n : 0;
  }

  // Always keep foreign-only (rank 0) below English-capable (rank >= 1).
  // Among English-capable streams: resolution desc -> cached first -> pure English over Multi.
  function compareSources(a, b) {
    const aRank = typeof a.langRank === 'number' ? a.langRank : 2;
    const bRank = typeof b.langRank === 'number' ? b.langRank : 2;
    const aEligible = aRank > 0 ? 1 : 0;
    const bEligible = bRank > 0 ? 1 : 0;
    if (aEligible !== bEligible) return bEligible - aEligible;
    const resDiff = resRank(b.quality) - resRank(a.quality);
    if (resDiff !== 0) return resDiff;
    const cachedDiff = Number(Boolean(b.cached)) - Number(Boolean(a.cached));
    if (cachedDiff !== 0) return cachedDiff;
    return bRank - aRank;
  }

  const api = {
    normalizeLanguage,
    englishLanguageRank,
    languageLabel,
    isEnglishTrack,
    isForeignTrack,
    isSecondaryEnglishTrack,
    matchesPreferredLanguage,
    resRank,
    compareSources
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.AudioLanguage = api;
})();
