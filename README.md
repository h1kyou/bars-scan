# BARS‑SCAN — сайт от студента для студентов

[![React](https://img.shields.io/badge/React-18.2-61DAFB?logo=react&logoColor=white)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-5.x-646CFF?logo=vite&logoColor=white)](https://vitejs.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.2-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-4.x-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![Socket.IO](https://img.shields.io/badge/Socket.IO-4.6-010101?logo=socket.io&logoColor=white)](https://socket.io/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-3.4-38B2AC?logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)
[![html5-qrcode](https://img.shields.io/badge/html5--qrcode-Scanner-EF4444?logo=qr-code&logoColor=white)](https://github.com/mebjas/html5-qrcode)
[![Caddy](https://img.shields.io/badge/Caddy-Reverse%20Proxy-004B00?logo=caddy&logoColor=white)](https://caddyserver.com/)
[![PM2](https://img.shields.io/badge/PM2-Process%20Manager-2B037A?logo=pm2&logoColor=white)](https://pm2.keymetrics.io/)
[![Stars](https://img.shields.io/github/stars/h1kyou/bars-scan?style=social)](https://github.com/h1kyou/bars-scan)

**Стек:** React 18 + TypeScript, Vite 5, Tailwind CSS, Express 4, Socket.IO 4, Node.js 18+, Caddy, PM2.

Проект придуман и разработан бывшим студентом **НИУ МЭИ** для **удалённого отмечания посещаемости на парах** с помощью сканирования QR‑кодов из БАРС. Рассчитан на студентов именно этого вуза; при необходимости код можно переписать под свой вуз и свою систему учёта.

**Рабочий сайт:** **[streamqr.ru](https://streamqr.ru)**

**Суть простая:** открываешь сайт, наводишь камеру на QR‑код и сканируешь, система фиксирует ссылку и остальные студенты смогут отмечаться на паре.

- **Для кого и зачем**: студентам НИУ МЭИ (и при доработке — другим вузам), которым нужно отмечать посещаемость дистанционно или без лишней возни.
- **Важно про секретность**: не распространяй ссылку на этот проект публично (соцсети, чаты). Пусть им пользуются только свои, чтобы не привлекать лишнее внимание и не ломать рабочую схему.

---

## Локальная установка

1. **Клонируй репозиторий**

   ```bash
   git clone https://github.com/h1kyou/bars-scan.git
   cd bars-scan
   ```

2. **Настрой `.env`**

   - Скопируй пример:

    ```bash
    cp .env.example .env
    ```

   - При необходимости поправь:
     - `PORT` — порт backend (по умолчанию `3000`).
     - `ALLOWED_PREFIXES` — разрешённые префиксы сайтов (По умолчанию: внутренняя система МЭИ - БАРС).
     - `CORS_ORIGIN` — домен фронта (на dev можно `*`).
3. **Установи зависимости**
   - Фронт (из корня проекта):

     ```bash
     npm install
     ```

   - Бэкенд (из папки `server`):

     ```bash
     cd server
     npm install
     cd ..
     ```

4. **Запусти в режиме разработки**
   - Бэкенд (из папки `server`):

     ```bash
     cd server
     npm run dev
     ```

   - Фронт (в соседнем терминале из корня проекта):

     ```bash
     npm run dev
     ```

   - Открой в браузере: `http://localhost:5173` (или тот порт, который покажет Vite).

---

### Продакшн‑сборка

1. **Собери фронт**

   ```bash
   npm install
   npm run build
   ```

   В итоге готовый фронт окажется в папке `dist`.

2. **Поставь зависимости для сервера**

   ```bash
   cd server
   npm install --production
   cd ..
   ```

3. **Проверь `.env` для продакшна**

   - `PORT` — чаще всего `3000`.
   - `FORCE_HTTPS=1`, если стоишь за Caddy и хочешь жёстко гнать всех на HTTPS.
   - `CORS_ORIGIN=https://твой-домен` — домен с Caddy.

---

### Деплой на VDS с Caddy + PM2

Ниже — один из рабочих вариантов. Домен условно `bars.example.ru`, путь к проекту `/var/www/bars-scan`.

#### 1. Подготовка сервера

На VDS (Ubuntu/Debian):

```bash
sudo apt update
sudo apt install -y curl git

# Node.js (LTS)
curl -fsSL https://deb.nodesource.com/setup_lts.x | sudo -E bash -
sudo apt install -y nodejs

# PM2
sudo npm install -g pm2
```

Установку Caddy смотри в официальной доке (`caddyserver.com`), проще всего через пакетный менеджер:

```bash
sudo apt install -y caddy
```

#### 2. Клонирование проекта и сборка

```bash
sudo mkdir -p /var/www
cd /var/www
sudo git clone https://github.com/h1kyou/bars-scan.git
cd bars-scan

sudo cp .env.example .env
sudo nano .env   # подправь значения под прод

npm install
npm run build

cd server
npm install --production
cd ..
```

#### 3. Запуск backend через PM2

В проекте уже есть `ecosystem.config.cjs`. Используем его:

```bash
cd /var/www/bars-scan
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup   # сгенерирует команду для автозапуска — выполни её один раз
```

Полезные команды PM2:

```bash
pm2 status            # список процессов и их состояние
pm2 logs bars-scan-server   # логи конкретного приложения
pm2 restart bars-scan-server # перезапуск сервера
pm2 stop bars-scan-server    # остановка
pm2 delete bars-scan-server  # удалить из PM2 (без удаления файлов)
```

PM2 поднимет `server/server.js` на порту `3000` и будет перезапускать его при падении.

#### 4. Настройка Caddy

Открой (или создай) Caddyfile, обычно `/etc/caddy/Caddyfile`:

```bash
sudo nano /etc/caddy/Caddyfile
```

Пример минимальной конфигурации:

```text
streamqr.ru {
    root * /home/bars_scan

    # отдаём robots.txt из файловой системы
    @robots path /robots.txt
    handle @robots {
        file_server
    }

    # затем всё остальное проксируем на Node.js
    handle {
        reverse_proxy localhost:3000
    }

    log {
        output file /var/log/caddy/streamqr.ru.log
        format json
    }
}
```

Caddy сам подтянет и обновит сертификаты Let’s Encrypt.

Перезапусти Caddy:

```bash
sudo systemctl reload caddy
```

Теперь:

- Фронт отдаётся либо самим Node (через `dist`), либо через Caddy-прокси — тебе не нужно трогать nginx.
- Socket.IO (`/socket.io`) и API (`/api`) проходят через тот же `reverse_proxy`.

---

### Что умеет сайт (кратко)

- **Сканирование QR‑кодов БАРС**: фронт на React + Vite, камера через `html5-qrcode`.
- **Реальное время**: WebSocket на Socket.IO — состояние активной ссылки и история синхронизуются между клиентами.
- **История сканирований**: таблица с датой/временем, UID и статусом.
- **Backend**: Express‑сервер, который хранит активную ссылку и логи сканов в памяти и шлёт их по WebSocket.

Профиль пользователя изначально планировался, но идея была заброшена — кнопка в интерфейсе отключена.

---

## 🗂 Структура

```text
bars-scan/
├── src/                    # Фронтенд (React + Vite)
│   ├── components/         # Компоненты (QRAttendanceSystem и др.)
│   ├── hooks/              # Хуки (useSocket)
│   ├── services/           # Сервисы (qrService)
│   ├── styles/             # Глобальные и компонентные стили
│   ├── types/              # TypeScript-типы
│   ├── utils/              # Хелперы (toast, formatters, urlNormalizer, transliterate)
│   ├── App.tsx
│   ├── main.tsx
│   └── index.css
├── server/                 # Бэкенд (Express + Socket.IO)
│   ├── config/             # Конфигурация
│   ├── routes/             # API-маршруты
│   ├── services/           # Бизнес-логика (qrService)
│   ├── server.js
│   └── package.json
├── dist/                   # Сборка фронта (после npm run build)
├── .env.example
├── ecosystem.config.cjs    # Конфиг PM2
├── package.json            # Фронт
└── vite.config.ts
```

---

© BARS-SCAN 2026
