import { useState, useRef, useEffect, useCallback } from 'react';
import { Camera, X, User, History, ExternalLink, Settings, Trash2, Lock, UserCog, Shield, ZoomIn, ZoomOut } from 'lucide-react';
import { Html5Qrcode } from 'html5-qrcode';
import { formatClearTime } from '../utils/formatters';
import { useSocket } from '../hooks/useSocket';
import { sendQRScan, subscribeToState } from '../services/qrService';
import { normalizeUrl, extractStreamHash, extractQrId } from '../utils/urlNormalizer';
import { showToast } from '../utils/toast';
import type { ScanHistoryEntry } from '../types';
import '../styles/components.css';

export default function QRAttendanceSystem() {
  const [isDark, setIsDark] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [activeLink, setActiveLink] = useState<string | null>(null);
  const [linkTimestamp, setLinkTimestamp] = useState<number | null>(null);
  const [scanHistory, setScanHistory] = useState<ScanHistoryEntry[]>([]);
  const [showProfile, setShowProfile] = useState(false);
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState(0);
  const [registeredUsers] = useState(0);
  const [timeUntilExpiry, setTimeUntilExpiry] = useState<number | null>(null);
  const [scanningBlocked, setScanningBlocked] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(1);

  // Подключение к Socket.io
  // В production используем относительный путь (текущий домен)
  // В development можно использовать VITE_SOCKET_URL для указания другого сервера
  const { socket } = useSocket((import.meta as any).env?.VITE_SOCKET_URL);
  
  const html5QrCodeRef = useRef<Html5Qrcode | null>(null);
  const lastHandledScanAtRef = useRef<number>(0);
  const recentlyScannedRef = useRef<Map<string, number>>(new Map());
  const timeOffsetRef = useRef<number>(0);
  const lastSyncTimeRef = useRef<number>(0);
  const lastActiveTsMsRef = useRef<number | null>(null);
  const clientExpiredRef = useRef<boolean>(false);
  const expiryTimerIdRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const videoStreamRef = useRef<MediaStream | null>(null);
  
  const CONFIG = (window as any).BarsScanConfig || {};
  const SCAN_THROTTLE_MS = CONFIG.SCAN_THROTTLE_MS;
  const EXPIRY_MS = CONFIG.EXPIRY_MS;
  const ALLOWED_PREFIXES = CONFIG.ALLOWED_PREFIXES;

  // Определение системной темы
  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    setIsDark(mediaQuery.matches);
    
    const handleChange = (e: MediaQueryListEvent) => setIsDark(e.matches);
    mediaQuery.addEventListener('change', handleChange);
    
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  // Сброс таймера истечения при изменении активной ссылки

  // Таймер обратного отсчета до истечения
  useEffect(() => {
    if (linkTimestamp && EXPIRY_MS) {
      const updateTime = () => {
        const now = Date.now() + (timeOffsetRef.current || 0);
        const elapsed = now - linkTimestamp;
        const left = EXPIRY_MS - elapsed;
        const secondsLeft = Math.max(0, Math.floor(left / 1000));
        setTimeUntilExpiry(secondsLeft);
        // Не скрываем ссылку здесь - это делает updateExpiryUi для синхронизации с expiryLine
      };
      updateTime();
      const interval = setInterval(updateTime, 1000);
      return () => clearInterval(interval);
    } else {
      setTimeUntilExpiry(null);
    }
  }, [linkTimestamp, EXPIRY_MS]);


  const onScanSuccess = useCallback((decodedText: string) => {
    if (!socket || !socket.connected) {
      showToast({ title: 'Ошибка подключения', description: 'Сервер не подключен', variant: 'error' });
      return;
    }
    
    const now = Date.now();
    const timeSinceLastScan = now - lastHandledScanAtRef.current;
    if (timeSinceLastScan < SCAN_THROTTLE_MS) {
      return;
    }
    lastHandledScanAtRef.current = now;
    
    let normalized = decodedText;
    try { 
      normalized = normalizeUrl(decodedText);
    } catch(e) {
      showToast({ title: 'Ошибка обработки QR-кода', description: 'Не удалось обработать отсканированный QR-код', variant: 'error' });
      return;
    }
    
    const matchesPrefix = ALLOWED_PREFIXES?.some((prefix: string) => String(normalized).startsWith(prefix)) ?? false;
    if (!matchesPrefix) {
      showToast({ title: 'Неподдерживаемая ссылка', description: 'Сканируй корректный QR-код', variant: 'warning' });
      return;
    }

    sendQRScan(socket, normalized);
    recentlyScannedRef.current.set(String(normalized), Date.now());
    
    const reader = document.getElementById('reader');
    if (reader) {
      reader.classList.add('scan-success');
      setTimeout(() => reader.classList.remove('scan-success'), 1000);
    }
  }, [socket, activeLink, SCAN_THROTTLE_MS, ALLOWED_PREFIXES]);

  const onScanFailure = useCallback((error: string) => {
    const msg = String(error || '');
    if (/parse error|No MultiFormat Readers/i.test(msg)) return;
  }, []);

  const openCamera = async () => {
    if (scanningBlocked) {
      showToast({ title: 'Сканирование заблокировано', description: 'Сканирование QR-кодов временно заблокировано администратором', variant: 'warning' });
      return;
    }

    try {
      setIsCameraOpen(true);
      await new Promise(resolve => setTimeout(resolve, 100));
      
      const readerEl = document.getElementById('reader');
      if (!readerEl) {
        setIsCameraOpen(false);
        throw new Error('Reader element not found');
      }

      html5QrCodeRef.current = new Html5Qrcode("reader");
      const container = readerEl;
      const cw = container ? container.clientWidth : 300;
      const isWide = cw >= 500;
      const box = Math.max(isWide ? 260 : 210, Math.min(Math.floor(cw * (isWide ? 0.92 : 0.88)), isWide ? 420 : 360));
      const supportedFormats = (window as any).Html5QrcodeSupportedFormats;
      const cfg = {
        fps: 30,
        qrbox: box,
        aspectRatio: isWide ? 1.0 : 1.2,
        disableFlip: true,
        formatsToSupport: supportedFormats?.QR_CODE ? [supportedFormats.QR_CODE] : undefined,
        experimentalFeatures: { useBarCodeDetectorIfSupported: true }
      };

      try {
        await html5QrCodeRef.current.start({ facingMode: "environment" }, cfg, onScanSuccess, onScanFailure);
      } catch (e1) {
        const cameras = await Html5Qrcode.getCameras();
        if (!cameras || cameras.length === 0) throw new Error("NO_CAMERA");
        const backCams = cameras.filter((c: any) => /back|rear|environment/i.test(c.label));
        const preferred = backCams.length ? backCams[backCams.length - 1] : cameras[0];
        await html5QrCodeRef.current.start({ deviceId: preferred.id }, cfg, onScanSuccess, onScanFailure);
      }
      
      // Получаем video stream после запуска камеры
      setTimeout(() => {
        const video = readerEl.querySelector("video") as HTMLVideoElement;
        if (video && video.srcObject) {
          videoStreamRef.current = video.srcObject as MediaStream;
        }
      }, 500);
    } catch (err: any) {
      const errorMessage = String(err?.message || '');
      if (errorMessage === 'NO_CAMERA') {
        showToast({ title: 'Камера не найдена', description: 'Подключите камеру и попробуйте снова.', variant: 'error' });
      } else if (location.protocol !== 'https:' && location.hostname !== 'localhost') {
        showToast({ title: 'Требуется HTTPS', description: 'Для доступа к камере нужен HTTPS или localhost.', variant: 'error' });
      } else {
        showToast({ title: 'Нет доступа к камере', description: 'Проверьте разрешения в браузере.', variant: 'error' });
      }
    }
  };

  const closeCamera = async () => {
    if (html5QrCodeRef.current) {
      try {
        await html5QrCodeRef.current.stop();
        await html5QrCodeRef.current.clear();
      } catch (_) {}
      html5QrCodeRef.current = null;
    }

    if (videoStreamRef.current) {
      videoStreamRef.current.getTracks().forEach(track => track.stop());
      videoStreamRef.current = null;
    }
    const reader = document.getElementById("reader");
    if (reader) reader.innerHTML = "";
    setIsCameraOpen(false);
    setZoomLevel(1);
  };

  const handleZoomIn = () => {
    setZoomLevel(prev => Math.min(prev + 0.25, 3));
  };

  const handleZoomOut = () => {
    setZoomLevel(prev => Math.max(prev - 0.25, 1));
  };

  // Применяем нативный зум камеры через MediaStream API
  const applyZoom = useCallback(async () => {
    if (!isCameraOpen) return;
    
    const reader = document.getElementById("reader");
    if (!reader) return;
    
    const video = reader.querySelector("video") as HTMLVideoElement;
    if (!video) return;
  
    if (video.srcObject && !videoStreamRef.current) {
      videoStreamRef.current = video.srcObject as MediaStream;
    }
    
    video.style.transform = '';
    video.style.transformOrigin = '';
    
    if (!videoStreamRef.current) {
      video.style.transform = `scale(${zoomLevel})`;
      video.style.transformOrigin = 'center center';
      return;
    }
    
    const videoTrack = videoStreamRef.current.getVideoTracks()[0];
    if (!videoTrack) {
      video.style.transform = `scale(${zoomLevel})`;
      video.style.transformOrigin = 'center center';
      return;
    }
    
    const capabilities = videoTrack.getCapabilities() as any;
    
    if (capabilities && capabilities.zoom) {
      const minZoom = capabilities.zoom.min || 1;
      const maxZoom = capabilities.zoom.max || 1;
      const targetZoom = Math.max(minZoom, Math.min(maxZoom, zoomLevel));
      
      try {
        await videoTrack.applyConstraints({
          zoom: targetZoom
        } as any);
        return;
      } catch (error) {
        console.warn('Не удалось применить нативный зум камеры:', error);
        video.style.transform = `scale(${zoomLevel})`;
        video.style.transformOrigin = 'center center';
      }
    } else {
      video.style.transform = `scale(${zoomLevel})`;
      video.style.transformOrigin = 'center center';
    }
  }, [zoomLevel, isCameraOpen]);

  useEffect(() => {
    if (isCameraOpen) {
      applyZoom();
    }
  }, [zoomLevel, isCameraOpen, applyZoom]);

  useEffect(() => {
    if (!isCameraOpen) return;
    
    const reader = document.getElementById("reader");
    if (!reader) return;
    
    const getVideoStream = () => {
      const video = reader.querySelector("video") as HTMLVideoElement;
      if (video && video.srcObject) {
        videoStreamRef.current = video.srcObject as MediaStream;
        setTimeout(() => applyZoom(), 100);
      }
    };
    
    getVideoStream();
    
    const observer = new MutationObserver(() => {
      getVideoStream();
    });
    
    observer.observe(reader, {
      childList: true,
      subtree: true
    });
    
    const interval = setInterval(() => {
      getVideoStream();
    }, 500);
    
    return () => {
      observer.disconnect();
      clearInterval(interval);
    };
  }, [isCameraOpen, applyZoom]);

  const openLink = () => {
    if (activeLink) {
      window.open(activeLink, '_blank');
      
      setScanHistory(prev => 
        prev.map(entry => 
          entry.url === activeLink 
            ? { ...entry, attended: true }
            : entry
        )
      );
    }
  };

  const clearHistory = async () => {
    if (confirm('Вы уверены, что хотите очистить историю сканирований для всех пользователей?')) {
      try {
        const response = await fetch('/api/clear-history', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
        });
        
        if (response.ok) {
          const data = await response.json();
          if (data.success) {
            setScanHistory([]);
            showToast({ title: 'История очищена', description: 'Все записи удалены', variant: 'success' });
            if (socket && socket.connected) {
            }
          } else {
            showToast({ title: 'Ошибка', description: data.message || 'Не удалось очистить историю', variant: 'error' });
          }
        } else {
          showToast({ title: 'Ошибка', description: 'Не удалось очистить историю', variant: 'error' });
        }
      } catch (error) {
        showToast({ title: 'Ошибка', description: 'Ошибка при очистке истории', variant: 'error' });
      }
    }
  };

  const toggleScanning = () => {
    setScanningBlocked(!scanningBlocked);
    if (!scanningBlocked) {
      closeCamera();
    }
  };

  const requestNotificationPermission = () => {
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  };

  useEffect(() => {
    requestNotificationPermission();
  }, []);

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDark]);

  // Синхронизация времени с сервером каждые 30 секунд
  useEffect(() => {
    const syncTime = async () => {
      try {
        // Добавляем таймаут для запроса (5 секунд)
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);
        
        const response = await fetch('/api/time', {
          signal: controller.signal,
          cache: 'no-cache',
          headers: {
            'Cache-Control': 'no-cache'
          }
        });
        
        clearTimeout(timeoutId);
        
        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const data = await response.json();
        
        if (typeof data.serverTime !== 'number') {
          throw new Error('Invalid server response: serverTime is not a number');
        }
        
        // Вычисляем смещение: разница между серверным и локальным временем
        const serverTime = data.serverTime;
        const clientTime = Date.now();
        timeOffsetRef.current = serverTime - clientTime;
      } catch (error: any) {
        if (error.name === 'AbortError') {
          console.warn('Синхронизация времени: таймаут запроса');
        } else if (error instanceof TypeError && error.message.includes('fetch')) {
          console.warn('Синхронизация времени: ошибка сети', error.message);
        } else {
          console.warn('Синхронизация времени: ошибка', error.message || error);
        }
      }
    };
    syncTime();
    // Периодическая синхронизация каждые 30 секунд
    const interval = setInterval(syncTime, 30000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now();
      for (const [u, ts] of recentlyScannedRef.current) {
        if (now - ts > 10000) recentlyScannedRef.current.delete(u);
      }
    }, 4000);
    return () => clearInterval(interval);
  }, []);

  const updateExpiryUi = useCallback(() => {
    const line = document.getElementById('expiryLine');
    const fill = line?.querySelector('.fill') as HTMLElement;
    if (!line || !fill) return;
    line.classList.remove('warn', 'danger');
    if (lastActiveTsMsRef.current == null || !Number.isFinite(EXPIRY_MS)) {
      fill.style.transform = 'scaleX(0)';
      return;
    }
    const now = Date.now() + (timeOffsetRef.current || 0);
    const elapsed = now - lastActiveTsMsRef.current;
    const left = EXPIRY_MS - elapsed;
    const ratio = Math.max(0, Math.min(1, left / EXPIRY_MS));
    fill.style.transform = `scaleX(${ratio})`;
    const twoThirds = EXPIRY_MS * (2/3);
    const oneThird = EXPIRY_MS * (1/3);
    if (left <= twoThirds && left > oneThird) line.classList.add('warn');
    if (left <= oneThird) {
      line.classList.remove('warn');
      line.classList.add('danger');
    }
    if (ratio <= 0 && !clientExpiredRef.current) {
      clientExpiredRef.current = true;
      setTimeUntilExpiry(null);
      setActiveLink(null);
      setLinkTimestamp(null);
      lastActiveTsMsRef.current = null;
      line.style.display = 'none';
      fill.style.transform = 'scaleX(0)';
      line.classList.remove('warn', 'danger');
      if (expiryTimerIdRef.current) {
        clearInterval(expiryTimerIdRef.current);
        expiryTimerIdRef.current = null;
      }
    }
  }, [EXPIRY_MS]);

  const ensureExpiryTimerRunning = useCallback(() => {
    if (expiryTimerIdRef.current != null) return;
    expiryTimerIdRef.current = setInterval(updateExpiryUi, 90);
  }, [updateExpiryUi]);

  useEffect(() => {
    if (!socket) return;
    
    socket.on('scan_duplicate', () => {
      showToast({ title: 'QR уже отсканирован', description: 'Этот QR-код уже является активным', variant: 'warning' });
      const reader = document.getElementById('reader');
      if (reader) {
        reader.classList.remove('scan-success');
      }
    });
    
    socket.on('scan_success', () => {
      showToast({ title: 'QR-код отсканирован', description: 'Ссылка отправлена на сервер', variant: 'success' });
    });
    
    const unsubscribe = subscribeToState(socket, (state) => {
      const { active, logs, online } = state || {};
      
      if (typeof online === 'number') {
        setOnlineUsers(online);
      }
      if (active && typeof active.url === 'string') {
        const isNewActive = active.url !== activeLink;
        setActiveLink(active.url);
        setLinkTimestamp(active.ts);
        const activeTs = Number(active.ts) || Date.now();
        lastActiveTsMsRef.current = activeTs;
        clientExpiredRef.current = false;
        const expiryLine = document.getElementById('expiryLine');
        if (expiryLine) {
          expiryLine.style.display = '';
          if (isNewActive) {
            const fill = expiryLine.querySelector('.fill') as HTMLElement;
            if (fill) {
              const prev = fill.style.transition;
              fill.style.transition = 'none';
              fill.style.transform = 'scaleX(1)';
              expiryLine.classList.remove('warn', 'danger');
              void fill.offsetWidth;
              fill.style.transition = prev || '';
            }
          }
        }
        ensureExpiryTimerRunning();
        setTimeout(() => updateExpiryUi(), 100);
        if (isNewActive) {
          try {
            const normalizedActive = normalizeUrl(active.url);
            if (recentlyScannedRef.current.has(String(normalizedActive))) {
              showToast({ title: 'QR активирован', description: 'Ссылка стала активной.', variant: 'success' });
              recentlyScannedRef.current.delete(String(normalizedActive));
            }
          } catch(_) {}
        }
      } else {
        setActiveLink(null);
        setLinkTimestamp(null);
        lastActiveTsMsRef.current = null;
        clientExpiredRef.current = false;
        const expiryLine = document.getElementById('expiryLine');
        if (expiryLine) {
          expiryLine.style.display = 'none';
          const fill = expiryLine.querySelector('.fill') as HTMLElement;
          if (fill) fill.style.transform = 'scaleX(0)';
          expiryLine.classList.remove('warn', 'danger');
        }
        if (expiryTimerIdRef.current) {
          clearInterval(expiryTimerIdRef.current);
          expiryTimerIdRef.current = null;
        }
      }
      if (logs && Array.isArray(logs)) {
        const now = Date.now() + (timeOffsetRef.current || 0);
        const activeUrl = activeLink ? (() => {
          try {
            return normalizeUrl(activeLink);
          } catch {
            return activeLink;
          }
        })() : null;
        
        const allEntries: ScanHistoryEntry[] = [];
        
        logs.forEach((entry: any) => {
          const url = entry.url || '';
          const uid = extractStreamHash(url) || extractQrId(url) || '';
          const entryTs = entry.ts || Date.now();
          
          let normalizedUrl = url;
          try {
            normalizedUrl = normalizeUrl(url);
          } catch(_) {}
          
          const isCurrentlyActive = normalizedUrl === activeUrl;
          const isExpired = !isCurrentlyActive && (entry.type === 'expired' || entry.type === 'replaced' || (now - entryTs >= (EXPIRY_MS || 0)));
          
          allEntries.push({
            id: entryTs,
            time: new Date(entryTs).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            date: new Date(entryTs).toLocaleDateString('ru-RU'),
            uid: uid,
            userName: '',
            subject: '',
            url: url,
            attended: false,
            type: isCurrentlyActive ? 'scanned' : (isExpired ? 'expired' : 'scanned')
          });
        });
        
        allEntries.sort((a, b) => b.id - a.id);
        const maxLogs = CONFIG.MAX_LOGS || 10;
        setScanHistory(allEntries.slice(0, maxLogs));
      }
      // Синхронизация времени через Socket.io (fallback, если /api/time не работает)
      if (typeof (state as any).serverTime === 'number') {
        const serverTime = (state as any).serverTime;
        const clientTime = Date.now();
        // Вычисляем смещение только если оно значительно отличается или еще не установлено
        // Это помогает избежать постоянных пересчетов из-за сетевой задержки
        const newOffset = serverTime - clientTime;
        const currentOffset = timeOffsetRef.current || 0;
        // Обновляем смещение, если разница больше 100мс или если смещение еще не было установлено
        if (Math.abs(newOffset - currentOffset) > 100 || currentOffset === 0) {
          timeOffsetRef.current = newOffset;
          lastSyncTimeRef.current = clientTime;
        }
      }
    });
    return () => {
      socket.off('scan_duplicate');
      socket.off('scan_success');
      unsubscribe();
    };
  }, [socket, activeLink, ensureExpiryTimerRunning, updateExpiryUi]);

  useEffect(() => {
    if (showProfile) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [showProfile]);

  return (
    <div className={`min-h-screen w-full overflow-x-hidden ${isDark ? 'bg-neutral-950 text-neutral-50' : 'bg-neutral-50 text-neutral-950'} transition-colors duration-200`}>
      {/* Header */}
      <header className={`${isDark ? 'bg-neutral-900 border-neutral-800' : 'bg-white border-neutral-200'} border-b sticky top-0 z-50`}>
        <div className="max-w-7xl mx-auto px-3 sm:px-4 md:px-6 lg:px-8 py-3 sm:py-4">
          <div className="flex flex-row justify-between items-center gap-3">
            <div className="flex-1 min-w-0">
              <h1 className="text-lg sm:text-xl md:text-2xl font-semibold tracking-tight">Система посещаемости БАРС</h1>
              <div className="flex flex-row items-center gap-2 sm:gap-4 mt-1 flex-wrap">
                <p className={`text-[11px] sm:text-xs md:text-sm ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
                  Стриминговый сервис для студентов
                </p>
                <div className="flex items-center gap-1.5">
                  <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
                  <span className={`text-[11px] sm:text-xs ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
                    {onlineUsers} онлайн
                  </span>
                </div>
              </div>
            </div>
            
            <button
              type="button"
              disabled
              aria-disabled="true"
              title="Не разработан"
              className={`flex items-center gap-2 sm:gap-3 px-3 sm:px-4 py-2 rounded-lg transition-colors flex-shrink-0 cursor-not-allowed opacity-60 ${
                isDark ? 'bg-neutral-800' : 'bg-neutral-100'
              }`}
            >
              <div className="text-right block hidden sm:block">
                <p className="text-sm font-medium whitespace-nowrap">Профиль студента</p>
                <p className={`text-xs whitespace-nowrap ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
                  отключён
                </p>
              </div>
              <div className={`p-2 rounded-full ${isDark ? 'bg-neutral-700' : 'bg-neutral-200'}`}>
                <User className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
            </button>
          </div>
        </div>
      </header>

      {/* Profile Modal (заглушка с формой) */}
      {showProfile && (
        <div 
          className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-0 sm:p-4 backdrop-blur-sm overflow-y-auto" 
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setShowProfile(false);
            }
          }}
        >
          <div 
            className={`w-full h-full sm:h-auto sm:max-h-[90vh] sm:max-w-2xl ${isDark ? 'bg-neutral-900' : 'bg-white'} shadow-2xl overflow-y-auto profile-scroll-container`}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className={`p-4 sm:p-6 sticky top-0 ${isDark ? 'bg-neutral-800' : 'bg-neutral-200'} z-10 shadow-md`}>
              <div className="flex justify-between items-start">
                <div className="flex-1">
                  <h2 className={`text-lg sm:text-xl md:text-2xl font-semibold ${isDark ? 'text-neutral-50' : 'text-neutral-950'} break-words`}>
                    Анкета студента
                  </h2>
                  <p className={`text-xs sm:text-sm mt-2 ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
                    Здесь позже появится настоящий профиль. Сейчас это просто форма-заглушка, чтобы не путать тебя незавершённым функционалом.
                  </p>
                </div>
                <button 
                  type="button"
                  onClick={() => setShowProfile(false)}
                  className={`p-1.5 sm:p-2 rounded-lg transition-colors flex-shrink-0 ${isDark ? 'hover:bg-neutral-700 text-neutral-50' : 'hover:bg-neutral-300 text-neutral-950'}`}
                >
                  <X className="w-5 h-5 sm:w-6 sm:h-6" />
                </button>
              </div>
            </div>

            <div className="p-4 sm:p-6">
              <form className="space-y-4 sm:space-y-5">
                <div>
                  <label className={`block text-xs sm:text-sm font-medium mb-1.5 ${isDark ? 'text-neutral-300' : 'text-neutral-800'}`}>
                    ФИО
                  </label>
                  <input
                    type="text"
                    placeholder="Иванов Иван Иванович"
                    className={`w-full px-3 sm:px-4 py-2.5 sm:py-3 rounded-lg text-sm sm:text-base border outline-none ${
                      isDark
                        ? 'bg-neutral-800 border-neutral-700 focus:border-neutral-400 text-neutral-50'
                        : 'bg-neutral-50 border-neutral-200 focus:border-neutral-600 text-neutral-950'
                    }`}
                    disabled
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
                  <div>
                    <label className={`block text-xs sm:text-sm font-medium mb-1.5 ${isDark ? 'text-neutral-300' : 'text-neutral-800'}`}>
                      Группа
                    </label>
                    <input
                      type="text"
                      placeholder="БАРС-00-00"
                      className={`w-full px-3 sm:px-4 py-2.5 sm:py-3 rounded-lg text-sm sm:text-base border outline-none ${
                        isDark
                          ? 'bg-neutral-800 border-neutral-700 focus:border-neutral-400 text-neutral-50'
                          : 'bg-neutral-50 border-neutral-200 focus:border-neutral-600 text-neutral-950'
                      }`}
                      disabled
                    />
                  </div>
                  <div>
                    <label className={`block text-xs sm:text-sm font-medium mb-1.5 ${isDark ? 'text-neutral-300' : 'text-neutral-800'}`}>
                      Номер зачётки / UID
                    </label>
                    <input
                      type="text"
                      placeholder="000000"
                      className={`w-full px-3 sm:px-4 py-2.5 sm:py-3 rounded-lg text-sm sm:text-base border outline-none ${
                        isDark
                          ? 'bg-neutral-800 border-neutral-700 focus:border-neutral-400 text-neutral-50'
                          : 'bg-neutral-50 border-neutral-200 focus:border-neutral-600 text-neutral-950'
                      }`}
                      disabled
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
                  <div>
                    <label className={`block text-xs sm:text-sm font-medium mb-1.5 ${isDark ? 'text-neutral-300' : 'text-neutral-800'}`}>
                      Почта
                    </label>
                    <input
                      type="email"
                      placeholder="student@example.com"
                      className={`w-full px-3 sm:px-4 py-2.5 sm:py-3 rounded-lg text-sm sm:text-base border outline-none ${
                        isDark
                          ? 'bg-neutral-800 border-neutral-700 focus:border-neutral-400 text-neutral-50'
                          : 'bg-neutral-50 border-neutral-200 focus:border-neutral-600 text-neutral-950'
                      }`}
                      disabled
                    />
                  </div>
                  <div>
                    <label className={`block text-xs sm:text-sm font-medium mb-1.5 ${isDark ? 'text-neutral-300' : 'text-neutral-800'}`}>
                      Telegram / VK
                    </label>
                    <input
                      type="text"
                      placeholder="@student"
                      className={`w-full px-3 sm:px-4 py-2.5 sm:py-3 rounded-lg text-sm sm:text-base border outline-none ${
                        isDark
                          ? 'bg-neutral-800 border-neutral-700 focus:border-neutral-400 text-neutral-50'
                          : 'bg-neutral-50 border-neutral-200 focus:border-neutral-600 text-neutral-950'
                      }`}
                      disabled
                    />
                  </div>
                </div>

                <button
                  type="button"
                  disabled
                  className="w-full py-2.5 sm:py-3 rounded-lg text-sm sm:text-base font-medium bg-neutral-700 text-neutral-400 cursor-not-allowed"
                >
                  Сохранить (позже)
                </button>
              </form>

              <div className={`mt-6 pt-4 sm:pt-5 border-t ${isDark ? 'border-neutral-800' : 'border-neutral-200'}`}>
                <p className={`text-xs sm:text-sm mb-2 ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
                  Админская часть системы почти работает. Если ты админ, можешь открыть панель управления.
                </p>
                <button
                  type="button"
                  onClick={() => setShowAdminPanel(true)}
                  className={`inline-flex items-center gap-2 px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium ${
                    isDark ? 'bg-blue-600 hover:bg-blue-700 text-white' : 'bg-blue-600 hover:bg-blue-700 text-white'
                  }`}
                >
                  <Settings className="w-4 h-4" />
                  <span>Открыть панель управления</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Модальное окно панели управления */}
      {showAdminPanel && (
        <div 
          className="fixed inset-0 bg-black/50 z-[60] flex items-center justify-center p-0 sm:p-4 backdrop-blur-sm animate-in fade-in duration-200 overflow-y-auto" 
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setShowAdminPanel(false);
            }
          }}
        >
          <div 
            className={`w-full h-full sm:h-auto sm:max-h-[90vh] sm:max-w-6xl ${isDark ? 'bg-neutral-900' : 'bg-white'} sm:rounded-xl shadow-2xl animate-in slide-in-from-bottom-4 duration-300 overflow-y-auto`}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className={`p-4 sm:p-6 rounded-t-xl sm:rounded-t-xl sticky top-0 ${isDark ? 'bg-neutral-800' : 'bg-neutral-200'} z-10`}>
              <div className="flex justify-between items-start gap-2">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                  <div className={`p-1.5 sm:p-2 rounded-lg flex-shrink-0 ${isDark ? 'bg-blue-600' : 'bg-blue-600'}`}>
                    <Shield className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base sm:text-lg md:text-xl font-semibold truncate">Панель управления</h3>
                    <p className={`text-xs sm:text-sm mt-0.5 sm:mt-1 ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
                      Управление системой и пользователями
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => setShowAdminPanel(false)}
                  className={`p-1.5 sm:p-2 rounded-lg transition-all duration-200 flex-shrink-0 ${
                    isDark ? 'hover:bg-neutral-700 text-neutral-50' : 'hover:bg-neutral-300 text-neutral-950'
                  } transform hover:scale-105 active:scale-95`}
                >
                  <X className="w-5 h-5 sm:w-6 sm:h-6" />
                </button>
              </div>
            </div>

            {/* Content */}
            <div className="p-4 sm:p-6">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
                {/* Управление пользователями */}
                <div 
                  className={`p-4 sm:p-5 md:p-6 rounded-xl border transition-all duration-300 cursor-pointer group ${
                    isDark 
                      ? 'bg-neutral-800 border-neutral-700 hover:border-blue-500 hover:shadow-md hover:shadow-blue-500/10' 
                      : 'bg-neutral-50 border-neutral-200 hover:border-blue-500 hover:shadow-md hover:shadow-blue-500/10'
                  } transform hover:scale-[1.01] active:scale-[0.99]`}
                >
                  <div className="flex items-start gap-3 sm:gap-4">
                    <div className={`p-2 sm:p-3 rounded-lg transition-all duration-300 flex-shrink-0 ${
                      isDark 
                        ? 'bg-neutral-700 group-hover:bg-blue-600 group-hover:scale-105' 
                        : 'bg-neutral-200 group-hover:bg-blue-600 group-hover:scale-105'
                    }`}>
                      <UserCog className={`w-5 h-5 sm:w-6 sm:h-6 transition-colors duration-300 ${
                        isDark 
                          ? 'group-hover:text-white' 
                          : 'group-hover:text-white'
                      }`} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="font-semibold mb-1 text-sm sm:text-base">Управление пользователями</h4>
                      <p className={`text-xs sm:text-sm mb-2 sm:mb-3 ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
                        Просмотр, редактирование и удаление пользователей
                      </p>
                      <div className="mt-2 sm:mt-3">
                        <span className={`text-[10px] sm:text-xs px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-md font-medium break-words ${
                          isDark ? 'bg-neutral-900 text-neutral-300' : 'bg-white text-neutral-700'
                        }`}>
                          {onlineUsers} активных • Всего: {registeredUsers}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Очистка истории */}
                <div 
                  onClick={clearHistory}
                  className={`p-4 sm:p-5 md:p-6 rounded-xl border transition-all duration-300 cursor-pointer group ${
                    isDark 
                      ? 'bg-neutral-800 border-neutral-700 hover:border-red-500 hover:shadow-md hover:shadow-red-500/10' 
                      : 'bg-neutral-50 border-neutral-200 hover:border-red-500 hover:shadow-md hover:shadow-red-500/10'
                  } transform hover:scale-[1.01] active:scale-[0.99]`}
                >
                  <div className="flex items-start gap-3 sm:gap-4">
                    <div className={`p-2 sm:p-3 rounded-lg transition-all duration-300 flex-shrink-0 ${
                      isDark 
                        ? 'bg-neutral-700 group-hover:bg-red-600 group-hover:scale-105' 
                        : 'bg-neutral-200 group-hover:bg-red-600 group-hover:scale-105'
                    }`}>
                      <Trash2 className={`w-5 h-5 sm:w-6 sm:h-6 transition-colors duration-300 ${
                        isDark 
                          ? 'group-hover:text-white' 
                          : 'group-hover:text-white'
                      }`} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="font-semibold mb-1 text-sm sm:text-base">Очистить историю</h4>
                      <p className={`text-xs sm:text-sm mb-2 sm:mb-3 ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
                        Удалить все записи сканирований из системы
                      </p>
                      <div className="mt-2 sm:mt-3">
                        <span className={`text-[10px] sm:text-xs px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-md font-medium ${
                          isDark ? 'bg-neutral-900 text-neutral-300' : 'bg-white text-neutral-700'
                        }`}>
                          {scanHistory.length} записей
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Блокировка сканирования */}
                <div 
                  onClick={toggleScanning}
                  className={`p-4 sm:p-5 md:p-6 rounded-xl border transition-all duration-300 cursor-pointer group ${
                    scanningBlocked 
                      ? isDark 
                        ? 'bg-red-900/20 border-red-600 hover:border-red-500 hover:shadow-md hover:shadow-red-500/10' 
                        : 'bg-red-50 border-red-600 hover:border-red-500 hover:shadow-md hover:shadow-red-500/10'
                      : isDark 
                        ? 'bg-neutral-800 border-neutral-700 hover:border-green-500 hover:shadow-md hover:shadow-green-500/10' 
                        : 'bg-neutral-50 border-neutral-200 hover:border-green-500 hover:shadow-md hover:shadow-green-500/10'
                  } transform hover:scale-[1.01] active:scale-[0.99]`}
                >
                  <div className="flex items-start gap-3 sm:gap-4">
                    <div className={`p-2 sm:p-3 rounded-lg transition-all duration-300 flex-shrink-0 ${
                      scanningBlocked 
                        ? isDark 
                          ? 'bg-red-600 group-hover:scale-105' 
                          : 'bg-red-600 group-hover:scale-105'
                        : isDark 
                          ? 'bg-neutral-700 group-hover:bg-green-600 group-hover:scale-105' 
                          : 'bg-neutral-200 group-hover:bg-green-600 group-hover:scale-105'
                    }`}>
                      <Lock className={`w-5 h-5 sm:w-6 sm:h-6 transition-colors duration-300 ${
                        scanningBlocked ? 'text-white' : ''
                      } ${isDark ? 'group-hover:text-white' : 'group-hover:text-white'}`} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="font-semibold mb-1 text-sm sm:text-base">
                        {scanningBlocked ? 'Разблокировать сканирование' : 'Заблокировать сканирование'}
                      </h4>
                      <p className={`text-xs sm:text-sm mb-2 sm:mb-3 ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
                        {scanningBlocked ? 'Включить возможность сканирования QR-кодов' : 'Временно отключить сканирование для всех'}
                      </p>
                      <div className="mt-2 sm:mt-3">
                        <span className={`text-[10px] sm:text-xs px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-md font-medium ${
                          scanningBlocked 
                            ? 'bg-red-600 text-white'
                            : isDark ? 'bg-green-900 text-green-300' : 'bg-green-100 text-green-700'
                        }`}>
                          {scanningBlocked ? 'Заблокировано' : 'Активно'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <main className="max-w-7xl mx-auto px-3 sm:px-4 md:px-6 lg:px-8 py-3 sm:py-4 md:py-6 lg:py-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4 md:gap-6">
          {/* Camera Section */}
          <div className={`${isDark ? 'bg-neutral-900 border-neutral-800' : 'bg-white border-neutral-200'} border rounded-xl shadow-lg p-3 sm:p-4 md:p-6 transform hover:shadow-xl transition-shadow`}>
            <h2 className="text-sm sm:text-base md:text-lg font-semibold mb-2 sm:mb-3 md:mb-4">QR-сканер</h2>
            
            {!isCameraOpen ? (
              <div className={`aspect-video ${isDark ? 'bg-neutral-800' : 'bg-neutral-100'} rounded-lg flex items-center justify-center`}>
                <button
                  onClick={openCamera}
                  disabled={scanningBlocked}
                  className={`flex items-center justify-center gap-2 px-4 sm:px-6 py-2.5 sm:py-3 rounded-lg text-sm sm:text-base font-medium transition-colors ${
                    scanningBlocked
                      ? 'bg-neutral-700 text-neutral-500 cursor-not-allowed'
                      : isDark 
                        ? 'bg-neutral-700 hover:bg-neutral-600 text-neutral-50' 
                        : 'bg-neutral-900 hover:bg-neutral-800 text-white'
                  }`}
                >
                  <Camera className="w-4 h-4 sm:w-5 sm:h-5" />
                  <span className="hidden sm:inline">{scanningBlocked ? 'Сканирование заблокировано' : 'Открыть камеру'}</span>
                  <span className="sm:hidden">{scanningBlocked ? 'Заблокировано' : 'Камера'}</span>
                </button>
              </div>
            ) : (
              <>
                <div className="relative">
                  <div id="readerContainer" className="reader-container">
                    <div id="reader" className="reader"></div>
                  </div>
                </div>
                {/* Кнопки управления камерой - под камерой для всех устройств */}
                <div className="flex items-center justify-between gap-2 mt-3">
                  <button
                    onClick={closeCamera}
                    className="flex-1 flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 md:py-3 bg-red-600 hover:bg-red-700 rounded-lg text-white transition-colors shadow-lg text-xs sm:text-sm md:text-base font-medium"
                  >
                    <X className="w-4 h-4 sm:w-5 sm:h-5" />
                    <span>Закрыть</span>
                  </button>
                  <div className="flex gap-1.5 sm:gap-2">
                    <button
                      onClick={handleZoomIn}
                      disabled={zoomLevel >= 3}
                      className={`p-2 sm:p-2.5 md:p-3 rounded-lg text-white transition-colors shadow-lg ${
                        zoomLevel >= 3
                          ? 'bg-neutral-600 cursor-not-allowed opacity-50'
                          : 'bg-blue-600 hover:bg-blue-700'
                      }`}
                      title="Увеличить"
                    >
                      <ZoomIn className="w-4 h-4 sm:w-5 sm:h-5" />
                    </button>
                    <button
                      onClick={handleZoomOut}
                      disabled={zoomLevel <= 1}
                      className={`p-2 sm:p-2.5 md:p-3 rounded-lg text-white transition-colors shadow-lg ${
                        zoomLevel <= 1
                          ? 'bg-neutral-600 cursor-not-allowed opacity-50'
                          : 'bg-blue-600 hover:bg-blue-700'
                      }`}
                      title="Уменьшить"
                    >
                      <ZoomOut className="w-4 h-4 sm:w-5 sm:h-5" />
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Active Link Section */}
          <div className={`${isDark ? 'bg-neutral-900 border-neutral-800' : 'bg-white border-neutral-200'} border rounded-xl shadow-lg p-3 sm:p-4 md:p-6 transform hover:shadow-xl transition-shadow`}>
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 mb-2">
              <h2 className="text-sm sm:text-base md:text-lg font-semibold">Стриминг активной ссылки</h2>
              {activeLink && timeUntilExpiry !== null && (
                <span className={`text-[10px] sm:text-xs px-1.5 sm:px-2 py-0.5 sm:py-1 rounded ${isDark ? 'bg-green-900 text-green-300' : 'bg-green-100 text-green-700'}`}>
                  {formatClearTime(timeUntilExpiry)}
                </span>
              )}
            </div>
            <p className={`text-xs sm:text-sm mb-3 sm:mb-4 ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
              Уникальный идентификатор QR-кода будет отображаться здесь. Нажмите на кнопку, чтобы перейти по ссылке.
            </p>
            
            {activeLink ? (
              <div>
                <div className="flex items-center gap-2 sm:gap-3 mb-2 sm:mb-3">
                  <div className="flex-1 min-w-0">
                    <div 
                      id="result"
                      className={`p-3 sm:p-4 rounded-lg border font-mono text-xs sm:text-sm break-all ${
                        isDark 
                          ? 'bg-neutral-800 border-neutral-700 text-neutral-300' 
                          : 'bg-neutral-50 border-neutral-200 text-neutral-700'
                      } active`}
                      title={activeLink}
                    >
                      {activeLink}
                    </div>
                    <div id="expiryLine" className="expiry-line mt-2 h-1 bg-neutral-200 dark:bg-neutral-700 rounded overflow-hidden" style={{ display: '' }}>
                      <span className="fill h-full bg-green-500 block origin-left transition-transform duration-90" style={{ transform: 'scaleX(1)' }}></span>
                    </div>
                  </div>
                  <div 
                    id="statusIndicator"
                    className={`status-indicator green w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full border-2 flex-shrink-0 ${
                      isDark ? 'border-green-500 bg-green-500/10' : 'border-green-500 bg-green-500/10'
                    }`}
                  >
                    <span className="status-dot w-full h-full rounded-full bg-green-500 block"></span>
                  </div>
                </div>
                <button
                  id="goBtn"
                  onClick={openLink}
                  className="w-full flex items-center justify-center gap-2 px-3 sm:px-4 py-2 sm:py-2.5 md:py-3 rounded-lg text-sm sm:text-base font-medium transition-all bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 text-white transform hover:scale-[1.02] active:scale-[0.98]"
                >
                  <ExternalLink className="w-4 h-4 sm:w-5 sm:h-5" />
                  Перейти
                </button>
              </div>
            ) : (
              <div>
                <div className="flex items-center gap-2 sm:gap-3 mb-2 sm:mb-3">
                  <div className="flex-1 min-w-0">
                    <div 
                      id="result"
                      className={`p-3 sm:p-4 rounded-lg border text-xs sm:text-sm ${
                        isDark 
                          ? 'bg-neutral-800 border-neutral-700 text-neutral-500' 
                          : 'bg-neutral-100 border-neutral-200 text-neutral-500'
                      } placeholder`}
                    >
                      Активных ссылок нет
                    </div>
                    <div id="expiryLine" className="expiry-line mt-2 h-1 bg-neutral-200 dark:bg-neutral-700 rounded overflow-hidden" style={{ display: 'none' }}>
                      <span className="fill h-full bg-green-500 block origin-left transition-transform duration-90" style={{ transform: 'scaleX(0)' }}></span>
                    </div>
                  </div>
                  <div 
                    id="statusIndicator"
                    className={`status-indicator red w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full border-2 flex-shrink-0 ${
                      isDark ? 'border-red-500 bg-red-500/10' : 'border-red-500 bg-red-500/10'
                    }`}
                  >
                    <span className="status-dot w-full h-full rounded-full bg-red-500 block"></span>
                  </div>
                </div>
                <button
                  id="goBtn"
                  disabled
                  className="w-full flex items-center justify-center gap-2 px-3 sm:px-4 py-2 sm:py-2.5 md:py-3 rounded-lg text-sm sm:text-base font-medium cursor-not-allowed bg-neutral-700 text-neutral-500"
                >
                  <ExternalLink className="w-4 h-4 sm:w-5 sm:h-5" />
                  Перейти
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Scan History */}
        <div className={`mt-3 sm:mt-4 md:mt-6 ${isDark ? 'bg-neutral-900 border-neutral-800' : 'bg-white border-neutral-200'} border rounded-xl shadow-lg p-3 sm:p-4 md:p-6 transform hover:shadow-xl transition-shadow`}>
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 sm:gap-3 mb-3 sm:mb-4">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <History className="w-4 h-4 sm:w-5 sm:h-5 flex-shrink-0" />
              <h2 className="text-sm sm:text-base md:text-lg font-semibold">История сканирований</h2>
            </div>
          </div>
          
          {scanHistory.length === 0 ? (
            <div className={`p-8 rounded-lg ${isDark ? 'bg-neutral-800' : 'bg-neutral-100'} text-center`}>
              <p className={`text-sm ${isDark ? 'text-neutral-500' : 'text-neutral-500'}`}>
                История сканирований пуста
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto history-scroll-container">
              <table className="w-full min-w-[640px]">
                <thead>
                  <tr className={`border-b ${isDark ? 'border-neutral-800' : 'border-neutral-200'}`}>
                    <th className={`text-left py-2 sm:py-3 px-2 sm:px-4 text-xs sm:text-sm font-medium ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
                      Дата и время
                    </th>
                    <th className={`text-left py-2 sm:py-3 px-2 sm:px-4 text-xs sm:text-sm font-medium ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
                      Студент
                    </th>
                    <th className={`text-left py-2 sm:py-3 px-2 sm:px-4 text-xs sm:text-sm font-medium ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
                      UID
                    </th>
                    <th className={`text-left py-2 sm:py-3 px-2 sm:px-4 text-xs sm:text-sm font-medium ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
                      Название пары
                    </th>
                    <th className={`text-left py-2 sm:py-3 px-2 sm:px-4 text-xs sm:text-sm font-medium ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
                      Статус
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {scanHistory.map((entry) => (
                    <tr
                      key={entry.id}
                      className={`border-b ${isDark ? 'border-neutral-800 hover:bg-neutral-800/50' : 'border-neutral-200 hover:bg-neutral-50'} transition-colors`}
                    >
                      <td className="py-2 sm:py-3 px-2 sm:px-4 text-xs sm:text-sm">
                        <div className="whitespace-nowrap">{entry.date}</div>
                        <div className={`text-xs whitespace-nowrap ${isDark ? 'text-neutral-500' : 'text-neutral-500'}`}>{entry.time}</div>
                      </td>
                      <td className="py-2 sm:py-3 px-2 sm:px-4 text-xs sm:text-sm whitespace-nowrap">
                        -
                      </td>
                      <td className={`py-2 sm:py-3 px-2 sm:px-4 text-xs sm:text-sm font-mono whitespace-nowrap ${isDark ? 'text-neutral-300' : 'text-neutral-700'}`}>
                        {entry.uid || extractQrId(entry.url) || extractStreamHash(entry.url) || '-'}
                      </td>
                      <td className={`py-2 sm:py-3 px-2 sm:px-4 text-xs sm:text-sm whitespace-nowrap ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
                        Не определено
                      </td>
                      <td className="py-2 sm:py-3 px-2 sm:px-4 text-xs sm:text-sm">
                        <span className={`inline-block px-2 py-1 rounded text-xs font-medium whitespace-nowrap ${
                          entry.type === 'expired'
                            ? isDark ? 'bg-red-900 text-red-300' : 'bg-red-100 text-red-700'
                            : isDark ? 'bg-green-900 text-green-300' : 'bg-green-100 text-green-700'
                        }`}>
                          {entry.type === 'expired' ? 'Истек' : 'Отсканировано'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

