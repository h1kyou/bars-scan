/**
 * Утилиты для форматирования данных
 */

/**
 * Форматирование времени в формат MM:SS
 */
export const formatTime = (seconds: number): string => {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

/**
 * Форматирование времени очистки
 */
export const formatClearTime = (seconds: number): string => {
  const hours = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  
  if (hours > 0) {
    return `${hours}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

/**
 * Форматирование баланса (округление больших сумм)
 */
export const formatBalance = (amount: number): string => {
  if (amount < 1000) {
    return amount.toString();
  }
  
  if (amount < 1000000) {
    const thousands = amount / 1000;
    if (thousands % 1 === 0) {
      return `${thousands}k`;
    }
    return `${thousands.toFixed(1)}k`;
  }
  
  const millions = amount / 1000000;
  if (millions % 1 === 0) {
    return `${millions}M`;
  }
  return `${millions.toFixed(1)}M`;
};










