const AUTH_CACHE_TTL_MS = 5000;
const authCache = new Map();

const getAuthCacheKey = (userId) => String(userId || "");

const getCachedAuth = (userId) => {
  const key = getAuthCacheKey(userId);
  const entry = authCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt >= AUTH_CACHE_TTL_MS) {
    authCache.delete(key);
    return null;
  }
  return entry.value;
};

const setCachedAuth = (userId, value) => {
  const key = getAuthCacheKey(userId);
  if (key) authCache.set(key, { cachedAt: Date.now(), value });
  return value;
};

const invalidateAuthCache = (userId) => {
  if (userId) {
    authCache.delete(getAuthCacheKey(userId));
    return;
  }
  authCache.clear();
};

module.exports = { getCachedAuth, setCachedAuth, invalidateAuthCache };
