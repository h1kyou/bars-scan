import express from 'express';
import { getActive, getLogs, clearLogs } from '../services/qrService.js';

const router = express.Router();

/**
 * Получение времени сервера для синхронизации
 * Клиент использует это для вычисления смещения между серверным и локальным временем
 */
router.get('/time', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  
  res.json({ serverTime: Date.now() });
});

/**
 * Получение текущего состояния (активная ссылка и логи)
 */
router.get('/state', (_req, res) => {
  res.json({
    active: getActive(),
    logs: getLogs()
  });
});

/**
 * Очистка истории сканирований
 */
router.post('/clear-history', (req, res) => {
  try {
    clearLogs();
    
    // Уведомляем всех клиентов об обновлении состояния
    const io = req.app.get('io');
    if (io) {
      const onlineCount = io.sockets.sockets.size;
      const nextCleanupAt = Date.now() + (3600000); // 1 hour default
      io.emit('state', {
        active: getActive(),
        logs: getLogs(),
        serverTime: Date.now(),
        online: onlineCount,
        nextCleanupAt
      });
    }
    
    res.json({ success: true, message: 'История очищена' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Ошибка при очистке истории' });
  }
});

export default router;



