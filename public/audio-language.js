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

  const DV_TAG = /\b(?:dolby[ .-]?vision|dovi|dv)\b/i;
  const HDR10_PLUS_TAG = /\bhdr10\s*(?:\+|plus\b)/i;
  const HDR10_TAG = /\bhdr10\b/i;
  const HDR_TAG = /\bhdr\b/i;
  const HLG_TAG = /\bhlg\b/i;
  const BIT10_TAG = /\b(?:10[ .-]?bit|hi10p|main10)\b/i;
  const IMAX_TAG = /\bimax(?:[ .-]?enhanced)?\b/i;
  const JUNK_CAM_TAG = /\b(?:hd[ .-]?cam|hq[ .-]?cam|new[ .-]?cam|cam[ .-]?rip|hd[ .-]?ts|hd[ .-]?tc|ts[ .-]?rip|telesync|telecine|dvd[ .-]?scr|web[ .-]?scr|screener|workprint|pre[ .-]?dvd|pdvd|hc[ .-]?hdrip|kor[ .-]?sub|mic[ .-]?dub|line[ .-]?audio|r[56])\b/i;
  const JUNK_SHORT_TAG = /\b(?:CAM|TC|SCR)\b/;
  const TS_TAG = /\bTS\b/;
  const REMUX_TAG = /\b(?:bd|uhd[ .-]?)?remux\b/i;
  const BLURAY_TAG = /\b(?:blu[ .-]?ray|uhd[ .-]?bd)\b/i;
  const BDRIP_TAG = /\b(?:bdrip|brrip)\b/i;
  const WEBDL_TAG = /\bweb[ .-]?dl\b/i;
  const WEBRIP_TAG = /\bweb[ .-]?rip\b/i;
  const WEB_TAG = /\bweb\b/i;
  const HDTV_TAG = /\bhdtv\b/i;
  const DVDRIP_TAG = /\bdvdrip\b/i;
  const AV1_TAG = /\bav1\b/i;
  const HEVC_TAG = /\b(?:hevc|[xh][. ]?265)\b/i;
  const VP9_TAG = /\bvp9\b/i;
  const AVC_TAG = /\b(?:[xh][. ]?264|avc)\b/i;
  const XVID_TAG = /\b(?:xvid|divx)\b/i;
  const ATMOS_TAG = /\batmos\b/i;
  const TRUEHD_TAG = /\btrue[ .-]?hd\b/i;
  const DTS_HD_MA_TAG = /\bdts[ .-]?hd[ .-]?ma\b|\bdts[ :.-]?x\b/i;
  const DTS_HD_TAG = /\bdts[ .-]?hd\b/i;
  const DTS_TAG = /\bdts\b/i;
  const LOSSLESS_AUDIO_TAG = /\b(?:flac|lpcm|pcm)\b/i;
  const EAC3_TAG = /\b(?:e[ .-]?ac[ .-]?3|ddp|dd\+|eac3)\b/i;
  const AC3_TAG = /\b(?:ac[ .-]?3|ac3|dd(?=[ .-]?[257][.]\d))\b/i;
  const OPUS_TAG = /\bopus\b/i;
  const AAC_TAG = /\b(?:he[ .-]?)?aac(?:[ .-]?lc)?\b/i;
  const CH8_TAG = /\b(?:7\.1|8ch)\b/i;
  const CH6_TAG = /\b(?:5\.1|6ch)\b/i;
  const CH2_TAG = /\b(?:2\.0|2ch|stereo)\b/i;

  function parseSizeGB(label, sizeBytes) {
    const bytes = Number(sizeBytes);
    if (Number.isFinite(bytes) && bytes > 0) return bytes / (1024 ** 3);
    const match = String(label || '').match(/\b(\d+(?:[.,]\d+)?)\s*(GB|MB)\b/i);
    if (!match) return 0;
    const val = parseFloat(match[1].replace(',', '.'));
    if (!Number.isFinite(val) || val <= 0) return 0;
    return match[2].toUpperCase() === 'MB' ? val / 1024 : val;
  }

  function resRank(q) {
    const m = String(q || '').toLowerCase();
    if (m === '4k' || m === '2160p' || m === 'uhd') return 2160;
    const n = parseInt(m, 10);
    return Number.isFinite(n) ? n : 0;
  }

  function inferResolution(label, quality) {
    const declared = resRank(quality);
    if (declared > 0) return declared;
    const raw = String(label || '').replace(/_/g, ' ');
    const m = raw.match(/\b(4k|uhd|(?:2160|1440|1080|900|720|576|540|480|360|240)p)\b/i);
    if (m) return resRank(m[1]);
    const dims = raw.match(/\b\d{3,4}\s*[x×]\s*(\d{3,4})\b/i);
    return dims ? Number(dims[1]) || 0 : 0;
  }

  function qualityProfile(label, quality, sizeBytes) {
    const raw = String(label || '').replace(/_/g, ' ');
    const isTsExt = /\.ts(?:\s|$)/i.test(String(label || '').trim());
    const cleaned = isTsExt ? raw.replace(/\.ts\b/gi, '') : raw;
    const resolution = inferResolution(raw, quality);
    const tags = [];
    let score = 0;

    // Dominant resolution tier
    if (resolution >= 2160) score += 4000;
    else if (resolution >= 1440) score += 3000;
    else if (resolution >= 1080) score += 2000;
    else if (resolution >= 720) score += 1000;
    else if (resolution >= 540) score += 600;
    else if (resolution >= 480) score += 400;
    else if (resolution >= 240) score += 200;
    else score += 800;

    // Penalize CAM / Telesync / Screener captures heavily
    if (JUNK_CAM_TAG.test(cleaned) || JUNK_SHORT_TAG.test(cleaned) || (!isTsExt && TS_TAG.test(cleaned))) {
      score -= 5000;
      tags.push('CAM');
    }

    // Dynamic range (Dolby Vision, HDR10+, HDR10, HDR, HLG) + 10-bit + IMAX
    const hasDV = DV_TAG.test(raw);
    const hasHDR10Plus = HDR10_PLUS_TAG.test(raw);
    const hasHDR10 = !hasHDR10Plus && HDR10_TAG.test(raw);
    const hasHDR = !hasHDR10Plus && !hasHDR10 && HDR_TAG.test(raw);
    const hasHLG = HLG_TAG.test(raw);
    const hasAnyHDR = hasHDR10Plus || hasHDR10 || hasHDR;

    if (hasDV && hasAnyHDR) score += 280;
    else if (hasDV) score += 240;
    else if (hasHDR10Plus) score += 210;
    else if (hasHDR10) score += 170;
    else if (hasHDR || hasHLG) score += 140;

    if (hasDV) tags.push('DV');
    if (hasHDR10Plus) tags.push('HDR10+');
    else if (hasHDR10) tags.push('HDR10');
    else if (hasHDR) tags.push('HDR');
    if (hasHLG) tags.push('HLG');

    if (BIT10_TAG.test(raw)) { score += 50; tags.push('10-bit'); }
    if (IMAX_TAG.test(raw)) { score += 35; tags.push('IMAX'); }
    if (/\b(?:repack|proper)\b/i.test(raw)) score += 10;

    // Mastering / release source tier
    if (REMUX_TAG.test(raw)) { score += 220; tags.push('Remux'); }
    else if (BLURAY_TAG.test(raw)) { score += 140; tags.push('BluRay'); }
    else if (BDRIP_TAG.test(raw)) { score += 95; tags.push('BDRip'); }
    else if (WEBDL_TAG.test(raw)) { score += 115; tags.push('WEB-DL'); }
    else if (WEBRIP_TAG.test(raw)) { score += 75; tags.push('WEBRip'); }
    else if (WEB_TAG.test(raw)) { score += 90; tags.push('WEB'); }
    else if (HDTV_TAG.test(raw)) { score += 30; tags.push('HDTV'); }
    else if (DVDRIP_TAG.test(raw)) { score -= 20; tags.push('DVDRip'); }

    // Video codec efficiency
    if (AV1_TAG.test(raw)) score += 55;
    else if (HEVC_TAG.test(raw)) score += 45;
    else if (VP9_TAG.test(raw)) score += 30;
    else if (AVC_TAG.test(raw)) score += 20;
    else if (XVID_TAG.test(raw)) score -= 30;

    // Audio codec + channel tier
    if (ATMOS_TAG.test(raw)) { score += 80; tags.push('Atmos'); }
    else if (TRUEHD_TAG.test(raw)) score += 75;
    else if (DTS_HD_MA_TAG.test(raw)) score += 70;
    else if (DTS_HD_TAG.test(raw)) score += 55;
    else if (LOSSLESS_AUDIO_TAG.test(raw)) score += 50;
    else if (EAC3_TAG.test(raw)) score += 40;
    else if (DTS_TAG.test(raw)) score += 35;
    else if (AC3_TAG.test(raw)) score += 25;
    else if (OPUS_TAG.test(raw)) score += 20;
    else if (AAC_TAG.test(raw)) score += 15;

    if (CH8_TAG.test(raw)) score += 20;
    else if (CH6_TAG.test(raw)) score += 12;
    else if (CH2_TAG.test(raw)) score += 5;

    // Gentle bitrate / file-size tiebreaker within the 6 GB cap
    const sizeGB = parseSizeGB(raw, sizeBytes);
    if (sizeGB > 0) score += Math.round((Math.min(sizeGB, 6) / 6) * 40);

    return {
      score,
      resolution,
      hasDV,
      hasHDR: hasDV || hasAnyHDR || hasHLG,
      tags
    };
  }

  function qualityScore(label, quality, sizeBytes) {
    return qualityProfile(label, quality, sizeBytes).score;
  }

  function qualityTags(label, quality) {
    return qualityProfile(label, quality).tags;
  }

  // Always keep foreign-only (rank 0) below English-capable (rank >= 1).
  // Among English-capable streams: cached first -> optional user stream mode
  // ('best' | 'hdr' | 'mp4' | 'fast') -> overall qualityScore desc -> pure English tiebreak.
  function hasMp4Hint(s) {
    const mime = String(s?.mimeType || '').toLowerCase();
    if (mime === 'video/mp4' || mime === 'video/quicktime' || mime === 'video/x-m4v') return true;
    return /\b(?:mp4|m4v|mov)\b|\.(?:mp4|m4v|mov)(?:$|[?#])/i.test(String(s?.info || '') + ' ' + String(s?.name || '') + ' ' + String(s?.url || ''));
  }

  function isCamStream(s) {
    if (!s) return false;
    if (typeof s.isCam === 'boolean') return s.isCam;
    const raw = typeof s === 'string'
      ? s
      : [s.info, s.name, s.title, s.description, s.url].filter(Boolean).join(' ');
    const isTsExt = /\.ts(?:\s|$|[?#])/i.test(String(raw || '').trim());
    const cleaned = (isTsExt ? String(raw).replace(/\.ts\b/gi, '') : String(raw || '')).replace(/[._]+/g, ' ');
    return JUNK_CAM_TAG.test(cleaned) || JUNK_SHORT_TAG.test(cleaned) || (!isTsExt && TS_TAG.test(cleaned));
  }

  // Quality floor tier (lower is better):
  //   0 = Clean HD+ (720p, 1080p, 1440p, 4K, or untagged non-CAM/non-DVDRip)
  //   1 = Low quality / SD (<720p such as 240p/360p/480p/540p/576p, or DVDRip without HD)
  //   2 = CAM / Telesync / Telecine / Screener / PreDVD rip
  function streamQualityTier(s) {
    if (!s) return 0;
    if (typeof s.qualityTier === 'number' && Number.isFinite(s.qualityTier)) return s.qualityTier;
    if (isCamStream(s)) return 2;
    const raw = typeof s === 'string'
      ? s
      : [s.info, s.name, s.title, s.description, s.url].filter(Boolean).join(' ');
    const res = inferResolution(raw, typeof s === 'object' ? s.quality || s.resolution : '');
    if (res > 0 && res < 720) return 1;
    if (res < 720 && DVDRIP_TAG.test(String(raw || '').replace(/[._]+/g, ' '))) return 1;
    return 0;
  }

  function isUnplayableContainerHint(s) {
    const mime = String(s?.mimeType || '').toLowerCase();
    if (/^video\/(?:x-matroska|x-msvideo|avi|x-flv|x-ms-wmv)$/.test(mime)) return true;
    const text = String(s?.info || '') + ' ' + String(s?.name || '') + ' ' + String(s?.url || '');
    if (/\.(?:mkv|avi|flv|wmv)(?:$|[?#])/i.test(text)) return true;
    if (/\b(?:mkv|avi|xvid|divx)\b/i.test(text) && !/\b(?:mp4|m4v|mov)\b/i.test(text)) return true;
    return false;
  }

  function hasAppleBadAudioHint(s) {
    const text = String(s?.info || '') + ' ' + String(s?.name || '');
    return /\b(?:true[ .-]?hd|dts(?:[ .-]?hd(?:[ .-]?ma)?)?)\b/i.test(text) &&
      !/\b(?:aac|ac[ .-]?3|e[ .-]?ac[ .-]?3|ddp|dd\+|mp3)\b/i.test(text);
  }

  function isUnsupportedVideoCodecHint(s) {
    if (!s) return false;
    const text = typeof s === 'string'
      ? s
      : [
          s.video,
          s.videoCodec,
          s.codec,
          s.inspected && s.inspected.video,
          s.inspected && s.inspected.codec,
          s.info,
          s.name,
          s.title,
          s.description,
          s.url
        ].filter(Boolean).join(' ');
    return /(?:^|[^a-z0-9])(?:vvc1?|vvi1|h\.?\s*266|mpeg-i\s*part\s*3|v_mpegi)(?:[^a-z0-9]|$)/i.test(text);
  }

  function streamResolutionRank(s) {
    const label = String(s?.quality || s?.resolution || s?.info || s?.name || '');
    if (is4KStream(s)) return 2160;
    if (/\b1440p\b/i.test(label)) return 1440;
    if (/\b1080[pi]\b|\bfhd\b/i.test(label)) return 1080;
    if (/\b720p\b|\bhd\b/i.test(label)) return 720;
    if (/\b480p\b|\b576p\b/i.test(label)) return 480;
    return 0;
  }

  function compatCodecRank(s) {
    if (!s || isUnsupportedVideoCodecHint(s)) return -10;
    const text = [
      s.video,
      s.videoCodec,
      s.codec,
      s.inspected && s.inspected.video,
      s.info,
      s.name,
      s.title,
      s.description
    ].filter(Boolean).join(' ');
    const inspectedTracks = Array.isArray(s.inspected && s.inspected.tracks) ? s.inspected.tracks : null;

    // Video compatibility: H.264 is universal (browsers, AirPlay, all Chromecasts);
    // HEVC works on newer 4K TVs; AV1 is least supported across AirPlay/older TVs.
    let videoRank = 1;
    if (/\b(?:av01|av1|v_av1)\b/i.test(text) || /(?:^|[^a-z0-9])(?:av01|v_av1)(?:[^a-z0-9]|$)/i.test(text)) {
      videoRank = -2;
    } else if (/(?:^|[^a-z0-9])(?:hvc1|hev1|hevc|h\.?\s*265|x265|v_mpegh)(?:[^a-z0-9]|$)/i.test(text)) {
      videoRank = 0;
    } else if (/(?:^|[^a-z0-9])(?:avc[13]?|h\.?\s*264|x264|v_mpeg4\/iso\/avc)(?:[^a-z0-9]|$)/i.test(text)) {
      videoRank = 2;
    }

    // Audio compatibility: AAC / MP3 play everywhere with sound; AC-3 / E-AC-3 need
    // Dolby pass-through on TVs and often play silent in browsers; DTS / TrueHD fail widely.
    let audioRank = 0;
    if (inspectedTracks && inspectedTracks.length) {
      const codecs = inspectedTracks.map(t => normalizeCastAudioCodec(t.codec));
      if (codecs.some(c => c === 'AAC' || c === 'MP3')) audioRank = 2;
      else if (codecs.some(c => c === 'OPUS' || c === 'VORBIS' || c === 'FLAC')) audioRank = 1;
      else if (codecs.some(c => c === 'E-AC-3' || c === 'AC-3')) audioRank = -1;
      else if (codecs.some(c => /^(?:DTS|TRUEHD|MLP)/.test(c))) audioRank = -3;
    } else if (/\b(?:aac|mp3)\b/i.test(text)) {
      audioRank = 2;
    } else if (/\b(?:opus|vorbis|flac)\b/i.test(text)) {
      audioRank = 1;
    } else if (/\b(?:true[ .-]?hd|dts(?:[ .-]?hd(?:[ .-]?ma)?)?)\b/i.test(text)) {
      audioRank = -3;
    } else if (/\b(?:e[ .-]?ac[ .-]?3|ddp|dd\+|ac[ .-]?3|atmos)\b/i.test(text)) {
      audioRank = -1;
    }

    return videoRank + audioRank;
  }

  function appleCompatTier(s) {
    if (isUnplayableContainerHint(s) || isUnsupportedVideoCodecHint(s)) return 0;
    const inspectedTracks = Array.isArray(s?.inspected && s.inspected.tracks) ? s.inspected.tracks : null;
    const inspectedOnlyBadAudio = Boolean(
      inspectedTracks && inspectedTracks.length &&
      !inspectedTracks.some(t => /^(?:AAC|MP3|OPUS|VORBIS|FLAC|AC-3|E-AC-3)$/.test(normalizeCastAudioCodec(t.codec)))
    );
    const badAudio = inspectedOnlyBadAudio || hasAppleBadAudioHint(s);
    if (hasMp4Hint(s)) return badAudio ? 2 : 3;
    return badAudio ? 1 : 2;
  }

  function hasHdrHint(s) {
    return /\b(?:dv|dolby[ .-]?vision|dovi|hdr10\+?|hdr|hlg)\b/i.test(String(s?.info || '') + ' ' + String(s?.name || ''));
  }

  function compareSources(a, b, prefs) {
    const aRank = typeof a.langRank === 'number' ? a.langRank : 2;
    const bRank = typeof b.langRank === 'number' ? b.langRank : 2;
    const aEligible = aRank > 0 ? 1 : 0;
    const bEligible = bRank > 0 ? 1 : 0;
    if (aEligible !== bEligible) return bEligible - aEligible;
    const cachedDiff = Number(Boolean(b.cached)) - Number(Boolean(a.cached));
    if (cachedDiff !== 0) return cachedDiff;

    // Never put CAM rips or low-quality SD streams ahead of clean HD+ streams,
    // even if the CAM/SD file is an MP4/M4V/MOV.
    const tierDiff = streamQualityTier(a) - streamQualityTier(b);
    if (tierDiff !== 0) return tierDiff;

    const mode = prefs && prefs.streamMode ? String(prefs.streamMode) : 'best';
    const preferMp4 = mode === 'mp4' ||
      Boolean(prefs && prefs.preferMp4 === true) ||
      (mode === 'best' && !(prefs && prefs.preferMp4 === false));
    if (preferMp4) {
      const compatDiff = appleCompatTier(b) - appleCompatTier(a);
      if (compatDiff !== 0) return compatDiff;
      const mp4Diff = Number(hasMp4Hint(b)) - Number(hasMp4Hint(a));
      if (mp4Diff !== 0) return mp4Diff;
      const aRes = streamResolutionRank(a);
      const bRes = streamResolutionRank(b);
      if (aRes === bRes) {
        const codecDiff = compatCodecRank(b) - compatCodecRank(a);
        if (codecDiff !== 0) return codecDiff;
      }
    } else if (mode === 'hdr') {
      const hdrDiff = Number(hasHdrHint(b)) - Number(hasHdrHint(a));
      if (hdrDiff !== 0) return hdrDiff;
    } else if (mode === 'fast') {
      const aGB = parseSizeGB(a.info || '', a.sizeBytes || 0);
      const bGB = parseSizeGB(b.info || '', b.sizeBytes || 0);
      const aFast = aGB > 0 && aGB <= 3 ? 1 : 0;
      const bFast = bGB > 0 && bGB <= 3 ? 1 : 0;
      if (aFast !== bFast) return bFast - aFast;
      if (aGB > 0 && bGB > 0 && Math.abs(aGB - bGB) >= 0.25) return aGB - bGB;
    }

    const aScore = Number.isFinite(a.qualityScore) ? a.qualityScore : qualityScore(a.info || '', a.quality);
    const bScore = Number.isFinite(b.qualityScore) ? b.qualityScore : qualityScore(b.info || '', b.quality);
    if (aScore !== bScore) return bScore - aScore;
    return bRank - aRank;
  }

  function normalizeCastAudioCodec(codec) {
    const c = String(codec || '').trim().toUpperCase().replace(/^A_/, '');
    if (c === 'AAC' || /^AAC\//.test(c) || c === 'MP4A') return 'AAC';
    if (c === 'MP3' || c === 'MPEG/L3' || c === '.MP3') return 'MP3';
    if (c === 'OPUS') return 'OPUS';
    if (c === 'VORBIS') return 'VORBIS';
    if (c === 'FLAC') return 'FLAC';
    if (c === 'EAC3' || c === 'E-AC-3' || c === 'EC-3') return 'E-AC-3';
    if (c === 'AC3' || c === 'AC-3') return 'AC-3';
    return c;
  }

  // Stratified Cast receiver compatibility score for an inspected audio track.
  // Returns -1 only for genuinely unsupported formats (DTS, TrueHD, MLP, AV1, etc.)
  // or non-default tracks in non-selectable containers.
  // Tiers:
  //   Main preferred language (+160) > secondary/commentary (+80) > other (+0)
  //   MP4 H.264 stereo AAC > WebM VP8/VP9 stereo Opus/Vorbis > MP4 surround > MKV H.264/HEVC
  function castTrackScore(info, index, preferredLanguage = 'eng') {
    const tracks = info && Array.isArray(info.tracks) ? info.tracks : [];
    const track = tracks[index];
    if (!track) return -1;
    const defaultIndex = Math.max(0, tracks.findIndex(t => t && t.enabled));
    if (!info.selectable && defaultIndex !== index) return -1;

    const container = String(info.container || '').toLowerCase();
    const video = String(info.video || '');
    const codec = normalizeCastAudioCodec(track.codec);

    const mp4Video = container === 'mp4' && /^(?:avc1|avc3|hvc1|hev1)$/i.test(video);
    const webmVideo = container === 'webm' && /^V_VP[89]$/i.test(video);
    const mkvVideo = container === 'mkv' && /^(?:V_MPEG4\/ISO\/AVC|V_MPEGH\/ISO\/HEVC|V_VP[89])$/i.test(video);
    if (!mp4Video && !webmVideo && !mkvVideo) return -1;

    const mp4Audio = mp4Video && /^(?:AAC|MP3|AC-3|E-AC-3|FLAC)$/.test(codec);
    const webmAudio = webmVideo && /^(?:OPUS|VORBIS)$/.test(codec);
    const mkvAudio = mkvVideo && /^(?:AAC|MP3|OPUS|VORBIS|FLAC|AC-3|E-AC-3)$/.test(codec);
    if (!mp4Audio && !webmAudio && !mkvAudio) return -1;

    const matchesLang = matchesPreferredLanguage(track, preferredLanguage);
    const langScore = matchesLang ? (isSecondaryEnglishTrack(track) ? 80 : 160) : 0;

    const containerScore = container === 'mp4' ? 20 : container === 'webm' ? 18 : 6;
    const videoScore = /^(?:avc1|avc3|V_MPEG4\/ISO\/AVC)$/i.test(video) ? 12
      : /^V_VP[89]$/i.test(video) ? 8
      : 4;
    const audioScore = codec === 'AAC' ? 14
      : codec === 'MP3' ? 10
      : (codec === 'OPUS' || codec === 'VORBIS') ? 9
      : codec === 'FLAC' ? 7
      : codec === 'E-AC-3' ? 5
      : 3;
    const channels = Number(track.channels) || 0;
    const channelScore = channels === 2 ? 14 : channels === 1 ? 9 : channels > 2 ? 1 : 5;
    const defaultScore = track.enabled ? 1 : 0;

    return langScore + containerScore + videoScore + audioScore + channelScore + defaultScore;
  }

  function isAppleMobileDevice(env) {
    const nav = env || (typeof navigator !== 'undefined' ? navigator : null);
    if (!nav) return false;
    const ua = String(nav.userAgent || '');
    const platform = String(nav.platform || '');
    const touchPoints = Number(nav.maxTouchPoints || 0);
    if (/iPhone|iPod|iPad/i.test(ua)) return true;
    // iPadOS 13+ reports Macintosh / MacIntel in its user agent.
    if (platform === 'MacIntel' && touchPoints > 1) return true;
    return false;
  }

  function isMobileDevice(env) {
    const nav = env || (typeof navigator !== 'undefined' ? navigator : null);
    if (!nav) return false;
    if (nav.userAgentData && nav.userAgentData.mobile === true) return true;
    if (isAppleMobileDevice(nav)) return true;
    const ua = String(nav.userAgent || '');
    if (/Android|webOS|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua)) return true;
    return false;
  }

  function is4KStream(item) {
    if (!item) return false;
    if (typeof item === 'string') return inferResolution(item, '') >= 2160;
    const declared = item.resolution || item.quality || item.videoQuality || item.video_resolution || '';
    if (resRank(declared) >= 2160) return true;
    const height = Number(item.height || item.videoHeight || 0);
    const width = Number(item.width || 0);
    if (height >= 2160 || width >= 3840) return true;
    const text = [item.info, item.name, item.title, item.description, item.url].filter(Boolean).join(' ');
    return inferResolution(text, declared) >= 2160;
  }

  function filterStreamsForDevice(list, mobile, allow4kOnPc = true) {
    const items = Array.isArray(list) ? list : [];
    const isMob = typeof mobile === 'boolean' ? mobile : isMobileDevice();
    if (!isMob && allow4kOnPc !== false) return items.slice();
    return items.filter(item => !is4KStream(item));
  }

  const api = {
    normalizeLanguage,
    englishLanguageRank,
    languageLabel,
    isEnglishTrack,
    isForeignTrack,
    isSecondaryEnglishTrack,
    matchesPreferredLanguage,
    castTrackScore,
    parseSizeGB,
    qualityProfile,
    qualityScore,
    qualityTags,
    resRank,
    hasMp4Hint,
    isCamStream,
    streamQualityTier,
    isUnplayableContainerHint,
    isUnsupportedVideoCodecHint,
    streamResolutionRank,
    compatCodecRank,
    appleCompatTier,
    compareSources,
    isAppleMobileDevice,
    isMobileDevice,
    is4KStream,
    filterStreamsForDevice
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.AudioLanguage = api;
})();
