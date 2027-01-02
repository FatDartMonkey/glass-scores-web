'use strict';
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.GlassProfileUtils = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const AVATAR_PRESETS = [
    { id: 'sky', label: 'Sky', emoji: '🎬', bg: '#2563eb' },
    { id: 'ember', label: 'Ember', emoji: '🏀', bg: '#dc2626' },
    { id: 'emerald', label: 'Emerald', emoji: '⚽', bg: '#059669' },
    { id: 'violet', label: 'Violet', emoji: '🍿', bg: '#7c3aed' },
    { id: 'amber', label: 'Amber', emoji: '🏈', bg: '#d97706' },
    { id: 'slate', label: 'Guest', emoji: '👤', bg: '#475569' }
  ];

  function createDefaultStore() {
    return {
      activeProfileId: 'guest',
      privateMode: false,
      profiles: [
        {
          id: 'guest',
          name: 'Guest',
          avatar: 'slate',
          isGuest: true,
          createdAt: Date.now()
        }
      ],
      dataByProfile: {}
    };
  }

  function normalizeStore(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const profiles = Array.isArray(src.profiles) && src.profiles.length
      ? src.profiles.filter((p) => p && typeof p.id === 'string' && p.id.trim())
      : createDefaultStore().profiles;
    if (!profiles.some((p) => p.id === 'guest')) {
      profiles.unshift(createDefaultStore().profiles[0]);
    }
    const activeExists = profiles.some((p) => p.id === src.activeProfileId);
    return {
      activeProfileId: activeExists ? src.activeProfileId : profiles[0].id,
      privateMode: Boolean(src.privateMode),
      profiles,
      dataByProfile: src.dataByProfile && typeof src.dataByProfile === 'object' ? src.dataByProfile : {}
    };
  }

  function createProfile(store, { name, avatar }) {
    const clean = normalizeStore(store);
    const trimmed = String(name || '').trim().slice(0, 28);
    if (!trimmed) throw new Error('Profile name is required.');
    const id = 'p_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    const preset = AVATAR_PRESETS.some((a) => a.id === avatar) ? avatar : 'sky';
    const profile = { id, name: trimmed, avatar: preset, isGuest: false, createdAt: Date.now() };
    return {
      profile,
      store: {
        ...clean,
        profiles: [...clean.profiles, profile]
      }
    };
  }

  function removeProfile(store, profileId) {
    const clean = normalizeStore(store);
    if (profileId === 'guest') throw new Error('The Guest profile cannot be deleted.');
    const nextProfiles = clean.profiles.filter((p) => p.id !== profileId);
    const nextData = { ...clean.dataByProfile };
    delete nextData[profileId];
    return {
      ...clean,
      profiles: nextProfiles,
      activeProfileId: clean.activeProfileId === profileId ? 'guest' : clean.activeProfileId,
      dataByProfile: nextData
    };
  }

  function getAvatarPreset(avatarId) {
    return AVATAR_PRESETS.find((a) => a.id === avatarId) || AVATAR_PRESETS[AVATAR_PRESETS.length - 1];
  }

  function isLikelyTvUserAgent(ua) {
    return /\b(SmartTV|SMART-TV|Tizen|Web0S|WebOS|AppleTV|Roku|HbbTV|NetCast|BRAVIA|AFT|Android TV|GoogleTV|PlayStation|Xbox|CrKey)\b/i.test(String(ua || ''));
  }

  return {
    AVATAR_PRESETS,
    createDefaultStore,
    normalizeStore,
    createProfile,
    removeProfile,
    getAvatarPreset,
    isLikelyTvUserAgent
  };
});
