export async function getCache(_key) {
  return null;
}

export async function setCache(_key, _value, _ttlSeconds) {
  return false;
}

export async function deleteCache(_key) {
  return false;
}

export async function invalidateUserCaches(_userId, _scopes = ['dashboard', 'attendance']) {
  return false;
}

export async function pingRedis() {
  return false;
}

export function buildDashboardKey(userId) {
  return `campusos:dash:${userId}`;
}

export function buildAttendanceKey(userId) {
  return `campusos:att:${userId}`;
}

export function buildAnswerKey({ userId, scopeHash, docVersion, normalizedQuestion, model, promptVersion }) {
  return `campusos:ans:${userId}:${scopeHash}:${docVersion}:${normalizedQuestion}:${model}:${promptVersion}`;
}
