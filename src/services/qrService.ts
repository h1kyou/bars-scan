/**
 * Сервис для работы с QR-кодами через Socket.io
 */

import { Socket } from 'socket.io-client';

export interface QRState {
  active: {
    url: string;
    ts: number;
  } | null;
  logs: Array<{
    url: string;
    ts: number;
    type: 'scanned' | 'expired' | 'replaced';
  }>;
  serverTime?: number; // Время сервера для синхронизации (опционально)
  online?: number; // Количество онлайн пользователей (опционально)
}

/**
 * Отправка отсканированного QR-кода на сервер
 */
export const sendQRScan = (socket: Socket | null, url: string): void => {
  if (!socket || !socket.connected) {
    return;
  }

  socket.emit('scan', { url });
};

/**
 * Подписка на обновления состояния
 */
export const subscribeToState = (
  socket: Socket | null,
  callback: (state: QRState) => void
): (() => void) => {
  if (!socket) {
    return () => {};
  }

  socket.on('state', callback);

  return () => {
    socket.off('state', callback);
  };
};

