import dotenv from 'dotenv';

dotenv.config();

export default {
  PORT: Number(process.env.PORT || 3000),
  EXPIRY_MS: Number(process.env.EXPIRY_MS), // 8 часов
  MAX_LOGS: Number(process.env.MAX_LOGS),
  TICK_MS: Number(process.env.TICK_MS),
  SCAN_THROTTLE_MS: Number(process.env.SCAN_THROTTLE_MS),
  ALLOWED_PREFIXES: process.env.ALLOWED_PREFIXES 
    ? JSON.parse(process.env.ALLOWED_PREFIXES) 
    : ['https://bars.mpei.ru']
};

