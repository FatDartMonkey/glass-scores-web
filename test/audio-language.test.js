'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const lang = require('../public/audio-language.js');
const addon = require('../public/movie-addon.js');

test('englishLanguageRank classifies English, Multi, and foreign-only release labels', () => {
  assert.equal(lang.englishLanguageRank('Breaking.Bad.S01E01.1080p.BluRay.x264'), 2);
  assert.equal(lang.englishLanguageRank('Movie.2024.1080p.ENG.WEB-DL.AAC'), 2);
  assert.equal(lang.englishLanguageRank('Anime.Movie.2024.1080p.ENGLISH.DUBBED.WEB-DL'), 2);
  assert.equal(lang.englishLanguageRank('The.Final.Normal.Police.Cat.1080p.WEB-DL'), 2);

  assert.equal(lang.englishLanguageRank('Breaking.Bad.S01E01.1080p.BluRay 🇬🇧 / 🇷🇺'), 1);
  assert.equal(lang.englishLanguageRank('Breaking.Bad.S01E01.1080p.RUS.ENG.WEB-DL'), 1);
  assert.equal(lang.englishLanguageRank('Movie.2024.1080p.MULTi.WEB-DL'), 1);
  assert.equal(lang.englishLanguageRank('Movie.2024.1080p.Dual.Audio.Hindi.Eng'), 1);

  assert.equal(lang.englishLanguageRank('Movie.2024.2160p.TRUEFRENCH.WEB-DL 🇫🇷'), 0);
  assert.equal(lang.englishLanguageRank('Movie.2024.2160p.MULTi.TRUEFRENCH.WEB-DL'), 0);
  assert.equal(lang.englishLanguageRank('Movie.2024.1080p.Latino.WEB-DL 🇪🇸'), 0);
  assert.equal(lang.englishLanguageRank('Фильм.2024.1080p.WEB-DL'), 0);
  assert.equal(lang.englishLanguageRank('Movie.2024.1080p.VOSTFR.WEB-DL'), 0);
});

test('languageLabel returns only canonical labels without raw title text', () => {
  assert.equal(lang.languageLabel('Movie.2024.1080p.BluRay.x264'), '');
  assert.equal(lang.languageLabel('Movie.2024.1080p.ENG.WEB-DL'), 'English');
  assert.equal(lang.languageLabel('Movie.2024.1080p.RUS.ENG.WEB-DL'), 'Multi');
  assert.equal(lang.languageLabel('Movie.2024.2160p.FRENCH.WEB-DL'), 'Non-English');
});

test('track matching normalizes ISO-639-1, ISO-639-2, BCP-47, and track names', () => {
  assert.equal(lang.isEnglishTrack({ language: 'eng', name: '' }), true);
  assert.equal(lang.isEnglishTrack({ language: 'en', name: '' }), true);
  assert.equal(lang.isEnglishTrack({ language: 'en-US', name: '' }), true);
  assert.equal(lang.isEnglishTrack({ language: 'en_GB', name: '' }), true);
  assert.equal(lang.isEnglishTrack({ language: 'und', name: 'English Stereo' }), true);
  assert.equal(lang.isEnglishTrack({ language: 'eng', name: 'Русский' }), false);
  assert.equal(lang.isEnglishTrack({ language: 'rus', name: '' }), false);
  assert.equal(lang.isEnglishTrack({ language: 'fra', name: '' }), false);
  assert.equal(lang.isEnglishTrack({ language: 'und', name: '' }), false);

  assert.equal(lang.isForeignTrack({ language: 'rus', name: '' }), true);
  assert.equal(lang.isForeignTrack({ language: 'fr-FR', name: '' }), true);
  assert.equal(lang.isForeignTrack({ language: 'eng', name: 'Русский' }), true);
  assert.equal(lang.isForeignTrack({ language: 'und', name: '' }), false);
  assert.equal(lang.isForeignTrack({ language: 'eng', name: '' }), false);

  assert.equal(lang.matchesPreferredLanguage({ language: 'en-US', name: '' }, 'eng'), true);
  assert.equal(lang.matchesPreferredLanguage({ language: 'eng', name: '' }, 'en'), true);
  assert.equal(lang.matchesPreferredLanguage({ language: 'fra', name: '' }, 'eng'), false);
  assert.equal(lang.matchesPreferredLanguage({ language: 'fr-CA', name: '' }, 'fra'), false);
  assert.equal(lang.matchesPreferredLanguage({ language: 'fr-CA', name: '' }, 'fr'), true);

  assert.equal(lang.isSecondaryEnglishTrack({ language: 'eng', name: 'Director Commentary' }), true);
  assert.equal(lang.isSecondaryEnglishTrack({ language: 'eng', name: 'English Audio Description' }), true);
  assert.equal(lang.isSecondaryEnglishTrack({ language: 'eng', name: 'English 5.1' }), false);
  assert.equal(lang.isSecondaryEnglishTrack({ language: 'eng', name: '' }), false);
});

test('compareSources puts English-capable sources above foreign-only regardless of resolution', () => {
  const items = [
    { id: '4k-fr', quality: '4K', cached: true, langRank: 0 },
    { id: '1080-multi', quality: '1080p', cached: true, langRank: 1 },
    { id: '1080-eng', quality: '1080p', cached: true, langRank: 2 },
    { id: '4k-multi', quality: '2160p', cached: true, langRank: 1 },
    { id: '1080-uncached', quality: '1080p', cached: false, langRank: 2 }
  ];
  items.sort(lang.compareSources);
  assert.deepEqual(items.map(x => x.id), [
    '4k-multi',
    '1080-eng',
    '1080-multi',
    '1080-uncached',
    '4k-fr'
  ]);
});

test('movie-addon sources() sorts English 1080p ahead of French-only 4K', () => {
  const key = randomUUID();
  const sources = addon.sources([
    { url: 'https://cdn.torbox.app/fr4k', name: '[TB+] Torrentio 4k', title: 'Movie.2024.2160p.TRUEFRENCH.WEB-DL 🇫🇷 4.5 GB' },
    { url: 'https://cdn.torbox.app/en1080', name: '[TB+] Torrentio 1080p', title: 'Movie.2024.1080p.ENG.BluRay 2.1 GB' },
    { url: 'https://torrentio.strem.fun/resolve/torbox/' + key + '/dual', name: '[TB+] Torrentio 1080p', title: 'Movie.2024.1080p.RUS.ENG.WEB-DL 2.3 GB' }
  ]);
  assert.equal(sources.length, 3);
  assert.equal(sources[0].url, 'https://cdn.torbox.app/en1080');
  assert.ok(sources[0].info.includes('English'));
  assert.equal(sources[1].info.includes('Multi'), true);
  assert.equal(sources[2].url, 'https://cdn.torbox.app/fr4k');
  assert.ok(sources[2].info.includes('Non-English'));
  assert.ok(!sources[1].info.includes(key));
});

test('qualityScore ranks DV/HDR10+/Remux/Atmos/codec/size accurately and rejects CAM/TS', () => {
  const dvHdrRemux = lang.qualityScore('Movie.2024.2160p.UHD.BluRay.Remux.DV.HDR10+.10bit.HEVC.TrueHD.Atmos.7.1', '4K', 5.5 * 1024 ** 3);
  const dvWebDl = lang.qualityScore('Movie.2024.2160p.WEB-DL.DoVi.HEVC.DDP5.1.Atmos', '4K', 4.8 * 1024 ** 3);
  const hdr10Bluray = lang.qualityScore('Movie.2024.2160p.BluRay.HDR10.x265.DDP5.1', '4K', 5.0 * 1024 ** 3);
  const sdrWebrip = lang.qualityScore('Movie.2024.2160p.WEBRip.x265.AAC.2.0', '4K', 3.0 * 1024 ** 3);
  const hd1080 = lang.qualityScore('Movie.2024.1080p.BluRay.x264.DTS.5.1', '1080p', 4.2 * 1024 ** 3);
  const hd720 = lang.qualityScore('Movie.2024.720p.WEB-DL.x264.AAC', '720p', 1.4 * 1024 ** 3);
  const fake4kCam = lang.qualityScore('Movie.2024.2160p.HDCAM.AAC', '4K', 2.0 * 1024 ** 3);

  assert.ok(dvHdrRemux > dvWebDl);
  assert.ok(dvWebDl > hdr10Bluray);
  assert.ok(hdr10Bluray > sdrWebrip);
  assert.ok(sdrWebrip > hd1080);
  assert.ok(hd1080 > hd720);
  assert.ok(hd720 > fake4kCam);

  const profile = lang.qualityProfile('Movie.2024.2160p.IMAX.BluRay.DV.HDR10+.10-bit.Atmos', '4K');
  assert.equal(profile.hasDV, true);
  assert.equal(profile.hasHDR, true);
  assert.deepEqual(profile.tags, ['DV', 'HDR10+', '10-bit', 'IMAX', 'BluRay', 'Atmos']);

  // .ts file extension must not be flagged as a Telesync CAM capture
  const tsProfile = lang.qualityProfile('Movie.2024.1080p.WEB-DL.AAC.ts', '1080p');
  assert.ok(!tsProfile.tags.includes('CAM'));
  assert.ok(tsProfile.score > 2000);
});

test('movie-addon sources() chooses 4K DV HDR10 Atmos over 4K SDR and CAM', () => {
  const sources = addon.sources([
    { url: 'https://cdn.torbox.app/cam', name: '[TB+] Torrentio 4k', title: 'Movie.2024.2160p.HDCAM.AAC 2.0 GB' },
    { url: 'https://cdn.torbox.app/sdr', name: '[TB+] Torrentio 4k', title: 'Movie.2024.2160p.WEBRip.x265.AAC 2.8 GB' },
    { url: 'https://cdn.torbox.app/dv', name: '[TB+] Torrentio 4k', title: 'Movie.2024.2160p.WEB-DL.DV.HDR10+.10bit.HEVC.DDP5.1.Atmos 5.1 GB' },
    { url: 'https://cdn.torbox.app/hdr', name: '[TB+] Torrentio 4k', title: 'Movie.2024.2160p.BluRay.HDR10.x265.DDP5.1 4.6 GB' },
    { url: 'https://cdn.torbox.app/hd', name: '[TB+] Torrentio 1080p', title: 'Movie.2024.1080p.WEB-DL.x264.AAC 2.1 GB' }
  ]);
  assert.deepEqual(sources.map(s => s.url.split('/').pop()), ['dv', 'hdr', 'sdr', 'hd', 'cam']);
  assert.ok(sources[0].info.includes('DV'));
  assert.ok(sources[0].info.includes('HDR10+'));
  assert.ok(sources[0].info.includes('Atmos'));
});

test('castTrackScore allows MKV, WebM, and surround tracks while ranking universal MP4 H.264 AAC 2.0 and main English highest', () => {
  const mk = (container, video, tracks, selectable = true) => ({ container, video, tracks, selectable });

  const mp4EngStereo = lang.castTrackScore(mk('mp4', 'avc1', [{ language: 'eng', codec: 'AAC', channels: 2, enabled: true }]), 0);
  const webmEngOpus = lang.castTrackScore(mk('webm', 'V_VP9', [{ language: 'eng', codec: 'OPUS', channels: 2, enabled: true }]), 0);
  const mp4Eng51 = lang.castTrackScore(mk('mp4', 'avc1', [{ language: 'eng', codec: 'AAC', channels: 6, enabled: true }]), 0);
  const mkvEngAac2 = lang.castTrackScore(mk('mkv', 'V_MPEG4/ISO/AVC', [{ language: 'eng', codec: 'AAC/MPEG4/LC', channels: 2, enabled: true }]), 0);
  const mkvEngHevcEac3 = lang.castTrackScore(mk('mkv', 'V_MPEGH/ISO/HEVC', [{ language: 'eng', codec: 'EAC3', channels: 6, enabled: true }]), 0);
  const mkvEngAc371 = lang.castTrackScore(mk('mkv', 'V_MPEG4/ISO/AVC', [{ language: 'eng', codec: 'AC3', channels: 8, enabled: true }]), 0);
  const mkvEngFlac = lang.castTrackScore(mk('mkv', 'V_MPEG4/ISO/AVC', [{ language: 'eng', codec: 'FLAC', channels: 2, enabled: true }]), 0);
  const mp4EngCommentary = lang.castTrackScore(mk('mp4', 'avc1', [{ language: 'eng', name: 'Director Commentary', codec: 'AAC', channels: 2, enabled: true }]), 0);
  const mp4RusStereo = lang.castTrackScore(mk('mp4', 'avc1', [{ language: 'rus', codec: 'AAC', channels: 2, enabled: true }]), 0);

  // All valid MKV, WebM, surround, AC-3, E-AC-3, FLAC tracks are accepted
  for (const s of [mp4EngStereo, webmEngOpus, mp4Eng51, mkvEngAac2, mkvEngHevcEac3, mkvEngAc371, mkvEngFlac, mp4EngCommentary, mp4RusStereo]) {
    assert.ok(s >= 0, `expected non-negative score, got ${s}`);
  }

  // Exact stratified ordering
  assert.ok(mp4EngStereo > webmEngOpus);
  assert.ok(webmEngOpus > mp4Eng51);
  assert.ok(mp4Eng51 > mkvEngAac2);
  assert.ok(mkvEngAac2 > mkvEngHevcEac3);
  assert.ok(mkvEngHevcEac3 > mp4EngCommentary);
  assert.ok(mp4EngCommentary > mp4RusStereo);

  // Genuinely unsupported formats and non-selectable non-default tracks are rejected
  assert.equal(lang.castTrackScore(mk('mkv', 'V_MPEG4/ISO/AVC', [{ language: 'eng', codec: 'DTS', channels: 6, enabled: true }]), 0), -1);
  assert.equal(lang.castTrackScore(mk('mkv', 'V_MPEGH/ISO/HEVC', [{ language: 'eng', codec: 'TRUEHD', channels: 8, enabled: true }]), 0), -1);
  assert.equal(lang.castTrackScore(mk('mp4', 'av01', [{ language: 'eng', codec: 'AAC', channels: 2, enabled: true }]), 0), -1);
  assert.equal(lang.castTrackScore(mk('mkv', 'V_AV1', [{ language: 'eng', codec: 'OPUS', channels: 2, enabled: true }]), 0), -1);
  assert.equal(lang.castTrackScore(mk('mp4', 'avc1', [
    { language: 'rus', codec: 'AAC', channels: 2, enabled: true },
    { language: 'eng', codec: 'AAC', channels: 2, enabled: false }
  ], false), 1), -1);
});

test('isMobileDevice distinguishes mobile phones/tablets from PCs and touchscreen laptops', () => {
  // Mobile devices
  assert.equal(lang.isMobileDevice({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1' }), true);
  assert.equal(lang.isMobileDevice({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15' }), true);
  assert.equal(lang.isMobileDevice({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 }), true);
  assert.equal(lang.isMobileDevice({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36' }), true);
  assert.equal(lang.isMobileDevice({ userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-X910) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36' }), true);
  assert.equal(lang.isMobileDevice({ userAgent: 'Mozilla/5.0 (X11; Linux)', userAgentData: { mobile: true } }), true);

  // Desktop PCs (including Windows touchscreen laptops)
  assert.equal(lang.isMobileDevice({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36', platform: 'Win32', maxTouchPoints: 0 }), false);
  assert.equal(lang.isMobileDevice({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36', platform: 'Win32', maxTouchPoints: 10 }), false);
  assert.equal(lang.isMobileDevice({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 Safari/605.1.15', platform: 'MacIntel', maxTouchPoints: 0 }), false);
  assert.equal(lang.isMobileDevice({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36', platform: 'Linux x86_64', maxTouchPoints: 0 }), false);
  assert.equal(lang.isMobileDevice({ userAgent: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36', platform: 'Linux x86_64', maxTouchPoints: 10 }), false);
});

test('is4KStream and filterStreamsForDevice allow 4K on PCs and strip 4K on mobile', () => {
  const s4k = { quality: '4K', info: '5.2 GB · DV · HDR10+' };
  const s2160 = { resolution: '2160p', name: 'Movie 2160p WEB-DL' };
  const sUhd = { name: 'Movie.2025.UHD.BluRay.HEVC' };
  const sDims = { title: 'Movie 3840x2160 HEVC' };
  const sSize = { width: 3840, height: 1600 };
  const s1440 = { quality: '1440p', info: '3.2 GB' };
  const s1080 = { quality: '1080p', info: '2.8 GB · HDR' };
  const s720 = { resolution: '720p', name: 'Movie 720p WEB-DL' };
  const sUnknown = { quality: 'Video', info: '1.1 GB' };

  for (const item of [s4k, s2160, sUhd, sDims, sSize]) {
    assert.equal(lang.is4KStream(item), true);
  }
  for (const item of [s1440, s1080, s720, sUnknown]) {
    assert.equal(lang.is4KStream(item), false);
  }

  const all = [s4k, s2160, sUhd, sDims, sSize, s1440, s1080, s720, sUnknown];
  assert.deepEqual(lang.filterStreamsForDevice(all, false), all);
  assert.deepEqual(lang.filterStreamsForDevice(all, true), [s1440, s1080, s720, sUnknown]);
  assert.deepEqual(lang.filterStreamsForDevice(all, false, false), [s1440, s1080, s720, sUnknown]);
  assert.deepEqual(lang.filterStreamsForDevice([s4k, s2160], true), []);
});

test('compareSources honors streamMode (hdr, mp4, fast) while keeping English and cached first', () => {
  const mk = (id, info, quality, sizeBytes, langRank = 2, cached = true) => ({
    id, info, quality, sizeBytes, langRank, cached,
    qualityScore: lang.qualityScore(info, quality, sizeBytes),
    container: /\bmp4\b/i.test(info) ? 'mp4' : 'mkv'
  });

  const sdrBig = mk('sdr-big', '1080p BluRay x264', '1080p', 6 * 1024 ** 3);
  const hdrSmall = mk('hdr-small', '1080p WEB-DL DV HDR10+ HEVC', '1080p', 2.4 * 1024 ** 3);
  const mp4Fast = mk('mp4-fast', '1080p WEB-DL MP4 AAC', '1080p', 1.8 * 1024 ** 3);
  const frHdr = mk('fr-hdr', '2160p DV HDR10+ MP4', '4K', 2.0 * 1024 ** 3, 0, true);

  const byHdr = [sdrBig, hdrSmall, mp4Fast, frHdr].sort((a, b) => lang.compareSources(a, b, { streamMode: 'hdr' }));
  assert.equal(byHdr[0].id, 'hdr-small');
  assert.equal(byHdr[byHdr.length - 1].id, 'fr-hdr');

  const byMp4 = [sdrBig, hdrSmall, mp4Fast, frHdr].sort((a, b) => lang.compareSources(a, b, { streamMode: 'mp4' }));
  assert.equal(byMp4[0].id, 'mp4-fast');
  assert.equal(byMp4[byMp4.length - 1].id, 'fr-hdr');

  const byFast = [sdrBig, hdrSmall, mp4Fast, frHdr].sort((a, b) => lang.compareSources(a, b, { streamMode: 'fast' }));
  assert.equal(byFast[0].id, 'mp4-fast');
  assert.equal(byFast[1].id, 'hdr-small');
  assert.equal(byFast[byFast.length - 1].id, 'fr-hdr');
});

test('isAppleMobileDevice and preferMp4 prioritize MP4 over MKV/DTS while keeping English and cached first', () => {
  assert.equal(lang.isAppleMobileDevice({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1' }), true);
  assert.equal(lang.isAppleMobileDevice({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15' }), true);
  assert.equal(lang.isAppleMobileDevice({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 }), true);
  assert.equal(lang.isAppleMobileDevice({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130.0.0.0 Mobile Safari/537.36' }), false);
  assert.equal(lang.isAppleMobileDevice({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0 Safari/537.36', platform: 'Win32', maxTouchPoints: 0 }), false);

  assert.equal(lang.isUnplayableContainerHint({ info: '2.4 GB · MKV · DDP5.1' }), true);
  assert.equal(lang.isUnplayableContainerHint({ mimeType: 'video/x-matroska', info: '2.4 GB' }), true);
  assert.equal(lang.isUnplayableContainerHint({ info: '1.9 GB · AVI · XviD' }), true);
  assert.equal(lang.isUnplayableContainerHint({ info: '2.1 GB · MP4 · AAC' }), false);
  assert.equal(lang.isUnplayableContainerHint({ mimeType: 'video/mp4', info: '2.1 GB' }), false);
  assert.equal(lang.hasMp4Hint({ mimeType: 'video/mp4', info: '2.1 GB' }), true);
  assert.equal(lang.hasMp4Hint({ info: '2.1 GB · M4V · AAC' }), true);

  const mk = (id, info, quality, sizeBytes, extra = {}) => ({
    id, info, quality, sizeBytes, langRank: 2, cached: true,
    qualityScore: lang.qualityScore(info, quality, sizeBytes),
    ...extra
  });
  const mkvRemux = mk('mkv-remux', '1080p BluRay Remux HEVC MKV TrueHD Atmos', '1080p', 5.5 * 1024 ** 3);
  const unknownDts = mk('unknown-dts', '1080p BluRay DTS-HD MA', '1080p', 4.5 * 1024 ** 3);
  const unknownAac = mk('unknown-aac', '1080p WEB-DL AAC', '1080p', 2.4 * 1024 ** 3);
  const mp4Aac = mk('mp4-aac', '1080p WEB-DL MP4 AAC 2.0', '1080p', 2.1 * 1024 ** 3);
  const mp4Fr = mk('mp4-fr', '1080p WEB-DL MP4 AAC', '1080p', 2.1 * 1024 ** 3, { langRank: 0 });
  const mkvMime = mk('mkv-mime', '1080p WEB-DL AAC', '1080p', 2.6 * 1024 ** 3, { mimeType: 'video/x-matroska' });

  // Standard default on all devices picks MP4 AAC -> unknown AAC -> unknown DTS -> MKV -> foreign
  const defaultOrder = [mkvRemux, unknownDts, unknownAac, mp4Aac, mp4Fr, mkvMime].sort((a, b) => lang.compareSources(a, b, {}));
  assert.equal(defaultOrder[0].id, 'mp4-aac');
  assert.equal(defaultOrder[1].id, 'unknown-aac');
  assert.equal(defaultOrder[2].id, 'unknown-dts');
  assert.equal(defaultOrder[defaultOrder.length - 1].id, 'mp4-fr');
  assert.ok(defaultOrder.indexOf(mkvMime) > defaultOrder.indexOf(unknownDts));

  // Explicit opt-out (preferMp4: false) still allows raw highest-score MKV Remux first
  const rawQualityOrder = [mkvRemux, unknownDts, unknownAac, mp4Aac, mp4Fr, mkvMime].sort((a, b) => lang.compareSources(a, b, { preferMp4: false }));
  assert.equal(rawQualityOrder[0].id, 'mkv-remux');

  // iOS/Safari preferMp4 produces the same universal compatible order
  const iosOrder = [mkvRemux, unknownDts, unknownAac, mp4Aac, mp4Fr, mkvMime].sort((a, b) => lang.compareSources(a, b, { preferMp4: true }));
  assert.deepEqual(iosOrder.map(x => x.id), defaultOrder.map(x => x.id));
});

test('MP4/M4V/MOV load first with highest quality while CAM rips and low-quality SD stay strictly below HD+', () => {
  assert.equal(lang.hasMp4Hint({ mimeType: 'video/x-m4v', info: '2.1 GB' }), true);
  assert.equal(lang.hasMp4Hint({ info: '2.1 GB · MOV · AAC' }), true);
  assert.equal(lang.hasMp4Hint({ info: '2.1 GB · M4V · AAC' }), true);

  assert.equal(lang.isCamStream({ info: '1080p HDCAM MP4 AAC' }), true);
  assert.equal(lang.isCamStream({ info: '1080p PreDVD M4V AAC' }), true);
  assert.equal(lang.isCamStream({ info: '720p HDTS MOV AAC' }), true);
  assert.equal(lang.isCamStream({ info: '1080p WEB-DL AAC.ts' }), false);
  assert.equal(lang.isCamStream({ info: '1080p BluRay MP4 AAC' }), false);

  assert.equal(lang.streamQualityTier({ info: '1080p BluRay MP4 AAC', quality: '1080p' }), 0);
  assert.equal(lang.streamQualityTier({ info: '480p DVDRip MP4 AAC', quality: '480p' }), 1);
  assert.equal(lang.streamQualityTier({ info: '360p MP4 AAC', quality: '360p' }), 1);
  assert.equal(lang.streamQualityTier({ info: '1080p HDCAM MP4 AAC', quality: '1080p' }), 2);

  const mk = (id, info, quality, sizeBytes) => ({
    id, info, quality, sizeBytes, langRank: 2, cached: true,
    qualityScore: lang.qualityScore(info, quality, sizeBytes)
  });

  const camMp4 = mk('cam-mp4', '1080p HDCAM MP4 AAC 2.0', '1080p', 2.0 * 1024 ** 3);
  const sdMp4 = mk('sd-mp4', '480p WEB-DL MP4 AAC 2.0', '480p', 0.9 * 1024 ** 3);
  const hd720Mp4 = mk('720-mp4', '720p WEB-DL MP4 AAC 2.0', '720p', 1.5 * 1024 ** 3);
  const hd1080Mov = mk('1080-mov', '1080p BluRay MOV AAC 5.1', '1080p', 4.1 * 1024 ** 3);
  const uhd4kM4v = mk('4k-m4v', '2160p WEB-DL DV HDR10+ M4V DDP5.1', '4K', 5.2 * 1024 ** 3);
  const hd1080Mkv = mk('1080-mkv', '1080p BluRay Remux MKV TrueHD', '1080p', 5.5 * 1024 ** 3);

  const ordered = [camMp4, sdMp4, hd720Mp4, hd1080Mov, uhd4kM4v, hd1080Mkv].sort((a, b) => lang.compareSources(a, b, {}));
  assert.deepEqual(ordered.map(x => x.id), [
    '4k-m4v',
    '1080-mov',
    '720-mp4',
    '1080-mkv',
    'sd-mp4',
    'cam-mp4'
  ]);
});

test('default source ranking prefers H.264 + AAC over HEVC/AV1/E-AC-3 at the same resolution', () => {
  const mk = (id, info, quality, sizeBytes, extra = {}) => ({
    id, info, quality, sizeBytes, langRank: 2, cached: true,
    qualityScore: lang.qualityScore(info, quality, sizeBytes),
    ...extra
  });
  const av1Eac3 = mk('av1-eac3', '1080p WEB-DL MP4 AV1 E-AC-3 5.1', '1080p', 3.0 * 1024 ** 3);
  const hevcAtmos = mk('hevc-atmos', '1080p BluRay MP4 HEVC Atmos E-AC-3', '1080p', 4.5 * 1024 ** 3);
  const hevcAac = mk('hevc-aac', '1080p WEB-DL MP4 x265 AAC', '1080p', 2.4 * 1024 ** 3);
  const h264Eac3 = mk('h264-eac3', '1080p BluRay MP4 x264 E-AC-3', '1080p', 3.5 * 1024 ** 3);
  const h264Aac = mk('h264-aac', '1080p WEB-DL MP4 x264 AAC 2.0', '1080p', 2.2 * 1024 ** 3);

  const ordered = [av1Eac3, hevcAtmos, hevcAac, h264Eac3, h264Aac].sort((a, b) => lang.compareSources(a, b, {}));
  assert.deepEqual(ordered.map(x => x.id), [
    'h264-aac',
    'hevc-aac',
    'h264-eac3',
    'hevc-atmos',
    'av1-eac3'
  ]);

  // Probed metadata overrides ambiguous labels
  assert.ok(
    lang.compatCodecRank({ info: '1080p MP4', inspected: { video: 'avc1', tracks: [{ codec: 'AAC' }] } }) >
    lang.compatCodecRank({ info: '1080p MP4', inspected: { video: 'av01', tracks: [{ codec: 'EAC3' }] } })
  );
  // Explicit HDR mode still prefers higher quality HDR/Atmos releases
  const hdrOrder = [av1Eac3, hevcAtmos, h264Aac].sort((a, b) => lang.compareSources(a, b, { streamMode: 'hdr' }));
  assert.equal(hdrOrder[0].id, 'hevc-atmos');
});
