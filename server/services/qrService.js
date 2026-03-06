/**
 * Сервис для управления QR-кодами и активными ссылками
 */

let active = null;
let logs = [];

export function getActive() {
  return active;
}

export function setActive(url, timestamp) {
  const now = timestamp || Date.now();
  
  // Нормализуем URL для сравнения
  const normalizeForCompare = (u) => {
    try {
      const urlObj = new URL(u);
      return urlObj.toString();
    } catch {
      return u;
    }
  };
  
  const normalizedUrl = normalizeForCompare(url);
  
  if (active && normalizeForCompare(active.url) === normalizedUrl) {
    return false; // Уже активна
  }

  if (active) {
    // Обновляем существующий лог старой активной ссылки на 'expired'
    // НЕ меняем ts - сохраняем оригинальное время сканирования
    const activeUrl = active.url;
    const existingIndex = logs.findIndex(log => log.url === activeUrl && (log.type === 'scanned' || log.type === 'replaced'));
    if (existingIndex !== -1) {
      logs[existingIndex].type = 'expired';
      // НЕ меняем ts - оставляем оригинальное время сканирования
    } else {
      // Если не нашли, добавляем новый лог с временем активной ссылки
      pushLog({ url: activeUrl, ts: active.ts, type: 'expired' });
    }
  }

  pushLog({ url: url, ts: now, type: 'scanned' });
  active = { url, ts: now };
  
  return true;
}

export function clearActive() {
  if (active) {
    // Обновляем существующий лог вместо добавления нового
    // НЕ меняем ts - сохраняем оригинальное время сканирования
    const activeUrl = active.url;
    const existingIndex = logs.findIndex(log => log.url === activeUrl && log.type === 'scanned');
    if (existingIndex !== -1) {
      logs[existingIndex].type = 'expired';
      // НЕ меняем ts - оставляем оригинальное время сканирования
    } else {
      // Если не нашли, добавляем новый лог с временем активной ссылки
      pushLog({ url: activeUrl, ts: active.ts, type: 'expired' });
    }
    active = null;
  }
}

export function getLogs() {
  return logs;
}

export function pushLog(entry) {
  logs.push(entry);
  
  const MAX_LOGS = 10;
  if (logs.length > MAX_LOGS) {
    logs = logs.slice(logs.length - MAX_LOGS);
  }
}


export function checkExpiry(expiryMs) {
  if (!active) return false;
  
  const now = Date.now();
  if (now - active.ts >= expiryMs) {
    clearActive();
    return true;
  }
  
  return false;
}

export function clearLogs() {
  logs = [];
  return true;
}

