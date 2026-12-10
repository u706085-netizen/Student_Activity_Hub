/**
 * Student Activity Hub (SAH) — Core Utility Helpers
 * Pure Vanilla JS helpers for XSS-safe rendering, formatting, toast alerts, and clipboard.
 */
(function (window) {
  'use strict';

  const HTML_ESCAPE_MAP = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };

  /**
   * Escape untrusted strings before inserting into HTML templates.
   */
  function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch]);
  }

  /**
   * Format YYYY-MM-DD date string to readable Indonesian format.
   */
  function formatDateId(dateStr, style = 'long') {
    if (!dateStr) return '-';
    const parts = String(dateStr).split('-');
    if (parts.length !== 3) return escapeHtml(dateStr);
    const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    if (Number.isNaN(date.getTime())) return escapeHtml(dateStr);
    return date.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: style === 'short' ? 'short' : 'long',
      year: 'numeric',
    });
  }

  /**
   * Format HH:MM start and end times with WIB timezone label.
   */
  function formatTimeRange(startTime, endTime) {
    const start = String(startTime || '').slice(0, 5);
    const end = String(endTime || '').slice(0, 5);
    if (!start && !end) return '-';
    if (!end) return `${start} WIB`;
    return `${start} – ${end} WIB`;
  }

  /**
   * Format ISO timestamp to Indonesian date & time (WIB).
   */
  function formatDateTimeId(isoStr) {
    if (!isoStr) return '-';
    const date = new Date(isoStr);
    if (Number.isNaN(date.getTime())) return escapeHtml(isoStr);
    const d = date.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
    const t = date.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    return `${d}, ${t} WIB`;
  }

  /**
   * Debounce helper for search inputs.
   */
  function debounce(fn, delayMs = 300) {
    let timer = null;
    return function (...args) {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => fn.apply(this, args), delayMs);
    };
  }

  /**
   * Ensure toast stack container exists and display a notification toast.
   */
  function showToast(message, type = 'info', durationMs = 4000) {
    let stack = document.getElementById('sahToastStack');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'sahToastStack';
      stack.className = 'sah-toast-stack';
      stack.setAttribute('aria-live', 'polite');
      document.body.appendChild(stack);
    }

    const toast = document.createElement('div');
    const variant = ['success', 'error', 'warning', 'info'].includes(type) ? type : 'info';
    toast.className = `sah-toast sah-toast--${variant}`;
    toast.setAttribute('role', 'status');

    const textSpan = document.createElement('span');
    textSpan.textContent = String(message || '');
    toast.appendChild(textSpan);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Tutup notifikasi');
    closeBtn.style.cssText = 'background:transparent;border:none;color:inherit;font-weight:700;padding:0 2px;opacity:0.8;';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => toast.remove());
    toast.appendChild(closeBtn);

    stack.appendChild(toast);

    window.setTimeout(() => {
      if (toast.parentNode) toast.remove();
    }, durationMs);
  }

  /**
   * Copy text to clipboard with graceful fallback and temporary button label feedback.
   */
  async function copyText(text, triggerBtn = null) {
    const value = String(text || '');
    if (!value) return false;

    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(value);
      } else {
        const helper = document.createElement('textarea');
        helper.value = value;
        helper.style.position = 'fixed';
        helper.style.opacity = '0';
        document.body.appendChild(helper);
        helper.focus();
        helper.select();
        document.execCommand('copy');
        helper.remove();
      }
      showToast(`Kode ${value} berhasil disalin ke clipboard.`, 'success');
      if (triggerBtn) {
        const originalText = triggerBtn.dataset.originalLabel || triggerBtn.textContent;
        triggerBtn.dataset.originalLabel = originalText;
        triggerBtn.textContent = 'Tersalin';
        window.setTimeout(() => {
          triggerBtn.textContent = originalText;
        }, 1800);
      }
      return true;
    } catch {
      showToast('Gagal menyalin otomatis. Silakan salin kode secara manual.', 'warning');
      return false;
    }
  }

  /**
   * Toggle consistent loading state on a submit/action button.
   */
  function setButtonLoading(button, isLoading, loadingLabel = 'Memproses...') {
    if (!button) return;
    if (isLoading) {
      if (!button.dataset.originalHtml) {
        button.dataset.originalHtml = button.innerHTML;
      }
      button.disabled = true;
      button.innerHTML = `<span class="sah-spinner sah-spinner--light" aria-hidden="true"></span><span>${escapeHtml(loadingLabel)}</span>`;
    } else {
      button.disabled = false;
      if (button.dataset.originalHtml) {
        button.innerHTML = button.dataset.originalHtml;
      }
    }
  }

  window.SAHUtils = {
    escapeHtml,
    formatDateId,
    formatTimeRange,
    formatDateTimeId,
    debounce,
    showToast,
    copyText,
    setButtonLoading,
  };
})(window);
