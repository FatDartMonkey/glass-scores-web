'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const subs = require('../public/subtitles.js');

test('subtitlesURL validates IMDb IDs and builds movie & series OpenSubtitles v3 URLs', () => {
  assert.equal(subs.subtitlesURL('tt1160419', 'movie'), 'https://opensubtitles-v3.strem.io/subtitles/movie/tt1160419.json');
  assert.equal(subs.subtitlesURL('tt0903747', 'series', 1, 3), 'https://opensubtitles-v3.strem.io/subtitles/series/tt0903747:1:3.json');
  assert.equal(subs.subtitlesURL('tt0903747', 'series', 0, 1), 'https://opensubtitles-v3.strem.io/subtitles/series/tt0903747:0:1.json');
  assert.equal(subs.subtitlesURL('not-an-id', 'movie'), '');
  assert.equal(subs.subtitlesURL('tt0903747', 'series', -1, 1), '');
  assert.equal(subs.subtitlesURL('tt0903747', 'series', 1, 0), '');
});

test('safeSubtitleURL allows only HTTPS strem.io and opensubtitles.org hosts', () => {
  assert.equal(
    subs.safeSubtitleURL('https://subs5.strem.io/en/download/subencoding-stremio-utf8/src-api/file/12345'),
    'https://subs5.strem.io/en/download/subencoding-stremio-utf8/src-api/file/12345'
  );
  assert.equal(
    subs.safeSubtitleURL('https://dl.opensubtitles.org/en/download/file/123'),
    'https://dl.opensubtitles.org/en/download/file/123'
  );
  assert.equal(subs.safeSubtitleURL('http://subs5.strem.io/file.srt'), '');
  assert.equal(subs.safeSubtitleURL('https://evil.example/sub.srt'), '');
  assert.equal(subs.safeSubtitleURL('https://localhost/sub.srt'), '');
  assert.equal(subs.safeSubtitleURL('https://127.0.0.1/sub.srt'), '');
  assert.equal(subs.safeSubtitleURL('https://user:pass@subs5.strem.io/sub.srt'), '');
});

test('rankSubtitles puts English non-forced tracks first and boosts release hint matches', () => {
  const input = [
    { id: '1', lang: 'spa', url: 'https://subs5.strem.io/es.srt', subtitleFileName: 'Dune.2021.1080p.WEB-DL.SPA.srt', SubEncoding: 'UTF-8' },
    { id: '2', lang: 'eng', url: 'https://subs5.strem.io/en-forced.srt', subtitleFileName: 'Dune.2021.Forced.eng.srt', SubEncoding: 'UTF-8' },
    { id: '3', lang: 'eng', url: 'https://subs5.strem.io/en-bluray.srt', subtitleFileName: 'Dune.2021.1080p.BluRay.srt', releaseGroup: 'SPARKS', SubEncoding: 'UTF-8' },
    { id: '4', lang: 'eng', url: 'https://subs5.strem.io/en-webdl.srt', subtitleFileName: 'Dune.2021.2160p.WEB-DL.NTb.srt', releaseGroup: 'NTb', SubEncoding: 'UTF-8' },
    { id: '5', lang: 'eng', url: 'https://evil.example/bad.srt', subtitleFileName: 'Bad.srt' },
    { id: '6', lang: 'eng', url: 'https://subs5.strem.io/en-webdl.srt', subtitleFileName: 'Duplicate.srt' }
  ];

  const all = subs.rankSubtitles(input, 'Dune.2021.2160p.WEB-DL.NTb', false);
  assert.equal(all.length, 4);
  assert.equal(all[0].id, '4');
  assert.equal(all[1].id, '3');
  assert.equal(all[2].id, '2');
  assert.equal(all[3].id, '1');
  assert.ok(all[0].label.startsWith('English'));

  const engOnly = subs.rankSubtitles(input, 'Dune.2021.2160p.WEB-DL.NTb', true);
  assert.equal(engOnly.length, 3);
  assert.ok(engOnly.every(s => subs.isEnglishSub(s)));
});

test('toWebVTT converts SRT timestamps and applies positive/negative offsets with clamping', () => {
  const srt = '\uFEFF1\r\n00:00:00,400 --> 00:00:02,000\r\nHello world\r\n\r\n2\r\n00:00:05,000 --> 00:00:07,500\r\nSecond line\r\n';
  const base = subs.toWebVTT(srt, 0);
  assert.ok(base.startsWith('WEBVTT\n'));
  assert.ok(base.includes('00:00:00.400 --> 00:00:02.000'));
  assert.ok(base.includes('00:00:05.000 --> 00:00:07.500'));

  const plus = subs.toWebVTT(srt, 1.5);
  assert.ok(plus.includes('00:00:01.900 --> 00:00:03.500'));
  assert.ok(plus.includes('00:00:06.500 --> 00:00:09.000'));

  const minus = subs.toWebVTT(srt, -1.0);
  assert.ok(minus.includes('00:00:00.000 --> 00:00:01.000'));
  assert.ok(minus.includes('00:00:04.000 --> 00:00:06.500'));

  assert.throws(() => subs.toWebVTT('not a subtitle file'));
});
