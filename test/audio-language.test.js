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
