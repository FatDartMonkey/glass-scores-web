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

