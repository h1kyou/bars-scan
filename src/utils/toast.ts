interface ToastOptions {
  title: string;
  description?: string;
  variant?: 'success' | 'warning' | 'error';
  timeout?: number;
}

let activeToasts: Array<{ remove: (immediate?: boolean) => void; el?: HTMLElement }> = [];

export function showToast({ title, description, variant = 'success', timeout = 5000 }: ToastOptions) {
  let host = document.getElementById('toaster');
  if (!host) {
    host = document.createElement('div');
    host.id = 'toaster';
    host.className = 'toaster';
    document.body.appendChild(host);
  }

  while (activeToasts.length >= 1) {
    const oldest = activeToasts.shift();
    if (oldest?.el) {
      oldest.el.classList.add('exit-right');
      setTimeout(() => {
        if (oldest.el && oldest.el.parentNode) oldest.el.parentNode.removeChild(oldest.el);
      }, 560);
    } else if (oldest?.remove) {
      oldest.remove(true);
    }
  }

  const el = document.createElement('div');
  el.className = `toast ${variant}`;
  el.setAttribute('role', 'status');

  const icon = document.createElement('div');
  icon.className = 'icon';
  if (variant === 'success') {
    icon.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M9 12l2 2 4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2" fill="none"/></svg>';
  } else if (variant === 'warning') {
    icon.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M12 9v4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M12 17h.01" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" stroke="currentColor" stroke-width="2" fill="none"/></svg>';
  } else {
    icon.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M12 9v4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M12 17h.01" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" stroke="currentColor" stroke-width="2" fill="none"/></svg>';
  }

  const content = document.createElement('div');
  content.className = 'content';
  const h = document.createElement('div');
  h.className = 'title';
  h.textContent = title || '';
  const p = document.createElement('div');
  p.className = 'desc';
  p.textContent = description || '';
  content.appendChild(h);
  if (description) content.appendChild(p);

  const progress = document.createElement('div');
  progress.className = 'progress';
  const progressInner = document.createElement('span');
  progressInner.style.animationDuration = `${timeout}ms`;
  progress.appendChild(progressInner);

  el.appendChild(icon);
  el.appendChild(content);
  el.appendChild(progress);
  if (host.firstChild) {
    host.insertBefore(el, host.firstChild);
  } else {
    host.appendChild(el);
  }

  el.classList.add('attention');
  el.addEventListener('animationend', () => { el.classList.remove('attention'); }, { once: true });

  requestAnimationFrame(() => { el.classList.add('show'); });

  let hideTimer: NodeJS.Timeout | null = null;
  const remove = (immediate?: boolean) => {
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
    el.classList.add('hide');
    el.classList.remove('show');
    const doRemove = () => {
      if (el.parentNode) el.parentNode.removeChild(el);
      const idx = activeToasts.findIndex(t => t.el === el);
      if (idx >= 0) activeToasts.splice(idx, 1);
    };
    if (immediate) {
      doRemove();
    } else {
      setTimeout(doRemove, 360);
    }
  };

  const api = { remove, el };
  activeToasts.push(api);

  if (timeout > 0) {
    hideTimer = setTimeout(() => remove(false), timeout);
  }
}

