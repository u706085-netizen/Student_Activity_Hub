/**
 * Student Activity Hub (SAH) — Reusable UI States, Badges, & Navigation Controllers
 */
(function (window) {
  'use strict';

  const { escapeHtml } = window.SAHUtils;

  const STATUS_BADGE_MAP = {
    on: { label: 'Aktif', cls: 'sah-badge--success' },
    pending: { label: 'Menunggu Persetujuan', cls: 'sah-badge--warning' },
    off: { label: 'Ditutup', cls: 'sah-badge--neutral' },
    active: { label: 'Tiket Aktif', cls: 'sah-badge--navy' },
    used: { label: 'Sudah Check-in', cls: 'sah-badge--success' },
    cancelled: { label: 'Dibatalkan', cls: 'sah-badge--danger' },
    confirmed: { label: 'Terdaftar', cls: 'sah-badge--navy' },
    mahasiswa: { label: 'Mahasiswa', cls: 'sah-badge--navy' },
    panitia: { label: 'Panitia', cls: 'sah-badge--warning' },
    admin: { label: 'Admin', cls: 'sah-badge--navy-solid' },
  };

  function renderStatusBadge(statusKey, customLabel = null) {
    const key = String(statusKey || '').toLowerCase();
    const spec = STATUS_BADGE_MAP[key] || { label: key || '-', cls: 'sah-badge--neutral' };
    const text = customLabel || spec.label;
    return `<span class="sah-badge ${spec.cls}"><span class="sah-badge__dot" aria-hidden="true"></span>${escapeHtml(text)}</span>`;
  }

  function renderLoadingSkeletons(count = 3, columnsClass = 'sah-grid-3') {
    const cards = Array.from({ length: count })
      .map(
        () => `
        <div class="sah-card sah-card--pad-md sah-stack-sm" aria-hidden="true">
          <div class="sah-skeleton" style="height:140px;width:100%;"></div>
          <div class="sah-skeleton" style="height:14px;width:38%;"></div>
          <div class="sah-skeleton" style="height:20px;width:85%;"></div>
          <div class="sah-skeleton" style="height:14px;width:65%;"></div>
        </div>
      `
      )
      .join('');
    return `<div class="${columnsClass}" role="status" aria-label="Memuat data">${cards}</div>`;
  }

  function renderLoadingInline(label = 'Memuat data...') {
    return `
      <div class="sah-state-box" role="status">
        <span class="sah-spinner" aria-hidden="true"></span>
        <p class="sah-text-sm sah-text-muted">${escapeHtml(label)}</p>
      </div>
    `;
  }

  function renderEmptyState({ title, description, actionHtml = '' }) {
    return `
      <div class="sah-state-box">
        <div class="sah-state-box__icon" aria-hidden="true">
          <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
          </svg>
        </div>
        <h3 class="sah-state-box__title">${escapeHtml(title)}</h3>
        <p class="sah-state-box__desc">${escapeHtml(description)}</p>
        ${actionHtml ? `<div style="margin-top:4px;">${actionHtml}</div>` : ''}
      </div>
    `;
  }

  function renderErrorState({ title = 'Gagal Memuat Data', description, retryAttr = '' }) {
    const retryBtn = retryAttr
      ? `<button type="button" ${retryAttr} class="sah-btn sah-btn--secondary sah-btn--sm">Coba Muat Ulang</button>`
      : '';
    return `
      <div class="sah-state-box sah-state-box--error" role="alert">
        <div class="sah-state-box__icon" aria-hidden="true">
          <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
        </div>
        <h3 class="sah-state-box__title">${escapeHtml(title)}</h3>
        <p class="sah-state-box__desc">${escapeHtml(description)}</p>
        ${retryBtn ? `<div style="margin-top:4px;">${retryBtn}</div>` : ''}
      </div>
    `;
  }

  /**
   * Wire up mobile hamburger navigation panel on public & student topbars.
   */
  function initTopbarMenu(toggleSelector = '[data-sah-menu-toggle]', panelSelector = '[data-sah-mobile-panel]') {
    const toggleBtn = document.querySelector(toggleSelector);
    const panel = document.querySelector(panelSelector);
    if (!toggleBtn || !panel) return;

    toggleBtn.addEventListener('click', () => {
      const isOpen = panel.classList.toggle('is-open');
      toggleBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    });
  }

  /**
   * Wire up responsive off-canvas sidebar drawer for Admin & Panitia shells.
   */
  function initSidebarDrawer() {
    const sidebar = document.querySelector('[data-sah-sidebar]');
    const backdrop = document.querySelector('[data-sah-sidebar-backdrop]');
    const openBtn = document.querySelector('[data-sah-sidebar-open]');
    const closeBtn = document.querySelector('[data-sah-sidebar-close]');
    if (!sidebar) return;

    const setOpen = (open) => {
      sidebar.classList.toggle('is-open', open);
      if (backdrop) backdrop.classList.toggle('is-open', open);
      if (openBtn) openBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    };

    if (openBtn) openBtn.addEventListener('click', () => setOpen(true));
    if (closeBtn) closeBtn.addEventListener('click', () => setOpen(false));
    if (backdrop) backdrop.addEventListener('click', () => setOpen(false));

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && sidebar.classList.contains('is-open')) {
        setOpen(false);
      }
    });
  }

  window.SAHUI = {
    renderStatusBadge,
    renderLoadingSkeletons,
    renderLoadingInline,
    renderEmptyState,
    renderErrorState,
    initTopbarMenu,
    initSidebarDrawer,
  };
})(window);
