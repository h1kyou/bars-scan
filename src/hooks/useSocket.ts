import { useEffect, useState } from 'react';
import { io, Socket } from 'socket.io-client';

/**
 * Хук для работы с Socket.io
 */
export const useSocket = (url?: string) => {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    // Если URL не указан, используем относительный путь (текущий домен).
    // В development можно пробрасывать адрес через VITE_SOCKET_URL.
    const envUrl = (import.meta as any).env?.VITE_SOCKET_URL as string | undefined;
    const socketUrl = url || envUrl || window.location.origin;
    
    const newSocket = io(socketUrl, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionAttempts: 5,
      // Автоматическое определение пути для Socket.io
      path: '/socket.io/'
    });

    // Инициализируем состояние подключения сразу
    setIsConnected(newSocket.connected);

    newSocket.on('connect', () => {
      setIsConnected(true);
    });

    newSocket.on('disconnect', () => {
      setIsConnected(false);
    });

    newSocket.on('connect_error', () => {
      setIsConnected(false);
    });

    setSocket(newSocket);

    return () => {
      if (newSocket.connected) {
        newSocket.disconnect();
      }
      newSocket.close();
    };
  }, [url]);

  return { socket, isConnected };
};

