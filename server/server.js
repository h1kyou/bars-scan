import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import config from './config/index.js';
import apiRoutes from './routes/api.js';
import { 
  getActive, 
  setActive, 
  getLogs, 
  checkExpiry 
} from './services/qrService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const server = createServer(app);
const io = new Server(server, { 
  cors: { 
    origin: process.env.CORS_ORIGIN || "*",
    methods: ["GET", "POST"]
  } 
});

const PORT = config.PORT;

// Middleware
app.set('trust proxy', true);
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Принудительное перенаправление на HTTPS (если включено)
if (process.env.FORCE_HTTPS === '1') {
  app.use((req, res, next) => {
    const isSecure = req.secure || req.headers['x-forwarded-proto'] === 'https';
    if (!isSecure && req.method === 'GET' && req.headers.host) {
      return res.redirect(301, `https://${req.headers.host}${req.originalUrl}`);
    }
    next();
  });
}

// Health check endpoints
app.get('/healthz', (_req, res) => res.status(200).send('ok'));
app.get('/readyz', (_req, res) => res.status(200).send('ready'));

// API routes
app.use('/api', apiRoutes);

// Раздача статических файлов из dist (для production без nginx)
if (process.env.NODE_ENV === 'production') {
  const distPath = join(__dirname, '../dist');
  app.use(express.static(distPath));
  
  // Для SPA - все остальные маршруты возвращают index.html
  app.get('*', (req, res, next) => {
    // Пропускаем API и Socket.io маршруты
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io') || req.path === '/config.js') {
      return next();
    }
    res.sendFile(join(distPath, 'index.html'));
  });
}

// Конфигурация для клиента
app.get('/config.js', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.type('js').send(`window.BarsScanConfig=${JSON.stringify({ 
    SCAN_THROTTLE_MS: config.SCAN_THROTTLE_MS,
    EXPIRY_MS: config.EXPIRY_MS,
    TICK_MS: config.TICK_MS,
    CLEANUP_INTERVAL_MS: config.CLEANUP_INTERVAL_MS,
    MAX_LOGS: config.MAX_LOGS,
    ALLOWED_PREFIXES: config.ALLOWED_PREFIXES
  })}`);
});

// Функция для рассылки состояния всем клиентам
function broadcastState() {
  const expired = checkExpiry(config.EXPIRY_MS);
  if (expired) {
    console.log('⏰ Ссылка истекла, отправляем обновление состояния');
  }
  
  // Получаем количество подключенных клиентов
  const onlineCount = io.sockets.sockets.size;
  const nextCleanupAt = Date.now() + (config.CLEANUP_INTERVAL_MS || 3600000);
  
  io.emit('state', { 
    active: getActive(), 
    logs: getLogs(), 
    serverTime: Date.now(),
    online: onlineCount,
    nextCleanupAt 
  });
}

// Socket.io подключения
io.on('connection', (socket) => {
  // Получаем количество подключенных клиентов (включая текущего)
  const onlineCount = io.sockets.sockets.size;
  const nextCleanupAt = Date.now() + (config.CLEANUP_INTERVAL_MS || 3600000);
  
  // Отправляем текущее состояние новому клиенту
  socket.emit('state', { 
    active: getActive(), 
    logs: getLogs(), 
    serverTime: Date.now(),
    online: onlineCount,
    nextCleanupAt 
  });
  
  broadcastState();

  // Обработка сканирования QR-кода
  socket.on('scan', (payload) => {
    if (!payload || typeof payload.url !== 'string') {
      console.warn('⚠️  Неверный формат данных сканирования');
      return;
    }

    const url = payload.url;
    
    // Проверка разрешенных префиксов
    if (config.ALLOWED_PREFIXES && !config.ALLOWED_PREFIXES.some(prefix => url.startsWith(prefix))) {
      console.warn(`⚠️  Неразрешенный префикс URL: ${url}`);
      socket.emit('error', { message: 'Неразрешенный префикс URL' });
      return;
    }

    const updated = setActive(url);
    if (updated) {
      console.log(`✅ Новый QR-код отсканирован: ${url}`);
      socket.emit('scan_success');
      broadcastState();
    } else {
      socket.emit('scan_duplicate', { message: 'QR-код уже активен' });
    }
  });

  socket.on('disconnect', () => {
    broadcastState();
  });
});

// Периодическая проверка истечения ссылок
setInterval(() => {
  broadcastState();
}, config.TICK_MS);

// Запуск сервера
server.listen(PORT, "0.0.0.0", () => {
  console.log(`🚀 Сервер запущен: http://localhost:${PORT}`);
});

