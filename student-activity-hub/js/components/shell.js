/**
 * Student Activity Hub (SAH) — Unified Navigation Shell & Footer Renderer
 * Memastikan header, bottom nav mahasiswa, sidebar operasional, dan footer konsisten di semua 11 halaman.
 */
(function (window) {
  'use strict';

  const { escapeHtml } = window.SAHUtils;

  function getInitials(name) {
    const parts = String(name || 'SAH').trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
  }

  function renderTopHeader(activeKey = '') {
    const header = document.getElementById('sahHeader');
    if (!header) return;

    const user = window.SAHAPI.auth.getUser();
    const url = window.SAHAPI.getAppUrl;
    const logoUrl = url('assets/img/logo-ibi-k57.png');

    let navLinks = [];
    if (!user) {
      navLinks = [
        { key: 'landing', label: 'Beranda', href: url('index.html') },
        { key: 'events', label: 'Daftar Event', href: url('pages/events/index.html') },
      ];
    } else if (user.role === 'mahasiswa') {
      navLinks = [
        { key: 'dashboard', label: 'Beranda', href: url('pages/mahasiswa/dashboard.html') },
        { key: 'events', label: 'Daftar Event', href: url('pages/events/index.html') },
        { key: 'tickets', label: 'Tiket Saya', href: url('pages/mahasiswa/tickets.html') },
        { key: 'profile', label: 'Profil', href: url('pages/profile.html') },
      ];
    } else if (user.role === 'panitia') {
      navLinks = [
        { key: 'panitia', label: 'Dashboard Panitia', href: url('pages/panitia/dashboard.html') },
        { key: 'events', label: 'Daftar Event', href: url('pages/events/index.html') },
        { key: 'profile', label: 'Profil', href: url('pages/profile.html') },
      ];
    } else {
      navLinks = [
        { key: 'admin', label: 'Dashboard Admin', href: url('pages/admin/dashboard.html') },
        { key: 'panitia', label: 'Validasi Gerbang', href: url('pages/panitia/dashboard.html') },
        { key: 'events', label: 'Daftar Event', href: url('pages/events/index.html') },
        { key: 'profile', label: 'Profil', href: url('pages/profile.html') },
      ];
    }

    const desktopLinksHtml = navLinks
      .map(
        (item) =>
          `<a href="${item.href}" class="sah-nav__link ${activeKey === item.key ? 'is-active' : ''}">${escapeHtml(item.label)}</a>`
      )
      .join('');

    const mobileLinksHtml = navLinks
      .map(
        (item) =>
          `<a href="${item.href}" class="sah-mobile-panel__link ${activeKey === item.key ? 'is-active' : ''}">${escapeHtml(item.label)}</a>`
      )
      .join('');

    let rightActionsHtml = '';
    let mobileActionsHtml = '';

    if (!user) {
      rightActionsHtml = `
        <a href="${url('login.html')}" class="sah-btn sah-btn--ghost sah-btn--sm">Masuk</a>
        <a href="${url('register.html')}" class="sah-btn sah-btn--primary sah-btn--sm">Daftar</a>
      `;
      mobileActionsHtml = `
        <div class="sah-row" style="margin-top:10px;padding-top:10px;border-top:1px solid var(--color-border);">
          <a href="${url('login.html')}" class="sah-btn sah-btn--secondary sah-btn--sm" style="flex:1;">Masuk</a>
          <a href="${url('register.html')}" class="sah-btn sah-btn--primary sah-btn--sm" style="flex:1;">Daftar</a>
        </div>
      `;
    } else {
      const dashHref = url(window.SAHAPI.getDashboardPathByRole(user.role));
      rightActionsHtml = `
        <a href="${url('pages/profile.html')}" class="sah-user-chip" title="Buka Profil Pengguna">
          <span class="sah-avatar sah-avatar--sm">${escapeHtml(getInitials(user.name))}</span>
          <span class="sah-user-chip__meta">
            <span class="sah-user-chip__name">${escapeHtml(user.name)}</span>
            <span class="sah-user-chip__sub">${escapeHtml(user.nim_nip || user.role)}</span>
          </span>
        </a>
        <button type="button" data-sah-logout class="sah-btn sah-btn--ghost sah-btn--sm">Keluar</button>
      `;
      mobileActionsHtml = `
        <div class="sah-stack-xs" style="margin-top:10px;padding-top:10px;border-top:1px solid var(--color-border);">
          <a href="${dashHref}" class="sah-mobile-panel__link">Dashboard (${escapeHtml(user.name)})</a>
          <button type="button" data-sah-logout class="sah-btn sah-btn--danger-outline sah-btn--sm sah-btn--block">Keluar Sesi</button>
        </div>
      `;
    }

    const brandTarget = user ? url(window.SAHAPI.getDashboardPathByRole(user.role)) : url('index.html');

    header.className = 'sah-header';
    header.innerHTML = `
      <div class="sah-container sah-header__inner">
        <a href="${brandTarget}" class="sah-brand">
          <img src="${logoUrl}" alt="Logo IBI Kosgoro 1957" class="sah-brand__logo">
          <span class="sah-brand__text">
            <span class="sah-brand__name">Student Activity Hub</span>
            <span class="sah-brand__sub">IBI Kosgoro 1957</span>
          </span>
        </a>

        <nav class="sah-nav" aria-label="Navigasi utama">
          ${desktopLinksHtml}
        </nav>

        <div class="sah-header__actions">
          <div class="sah-header-desktop-auth sah-row" style="gap:8px;">
            ${rightActionsHtml}
          </div>
          <button type="button" class="sah-menu-toggle" data-sah-menu-toggle aria-expanded="false" aria-label="Buka menu navigasi">
            <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
        </div>
      </div>

      <div class="sah-mobile-panel" data-sah-mobile-panel>
        <nav class="sah-mobile-panel__nav" aria-label="Navigasi mobile">
          ${mobileLinksHtml}
        </nav>
        ${mobileActionsHtml}
      </div>
    `;

    window.SAHUI.initTopbarMenu();
    bindLogoutButtons(header);
  }

  function renderStudentBottomNav(activeKey = '') {
    const user = window.SAHAPI.auth.getUser();
    if (!user || user.role !== 'mahasiswa') return;

    const existing = document.getElementById('sahStudentBottomNav');
    if (existing) existing.remove();

    document.body.classList.add('sah-page--has-bottom-nav');
    const url = window.SAHAPI.getAppUrl;

    const nav = document.createElement('nav');
    nav.id = 'sahStudentBottomNav';
    nav.className = 'sah-bottom-nav';
    nav.setAttribute('aria-label', 'Navigasi cepat mahasiswa');
    nav.innerHTML = `
      <a href="${url('pages/mahasiswa/dashboard.html')}" class="sah-bottom-nav__item ${activeKey === 'dashboard' ? 'is-active' : ''}">
        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"/></svg>
        <span>Beranda</span>
      </a>
      <a href="${url('pages/events/index.html')}" class="sah-bottom-nav__item ${activeKey === 'events' ? 'is-active' : ''}">
        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
        <span>Event</span>
      </a>
      <a href="${url('pages/mahasiswa/tickets.html')}" class="sah-bottom-nav__item ${activeKey === 'tickets' ? 'is-active' : ''}">
        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 5v2m0 4v2m0 4v2M5 5a2 2 0 00-2 2v3a2 2 0 110 4v3a2 2 0 002 2h14a2 2 0 002-2v-3a2 2 0 110-4V7a2 2 0 00-2-2H5z"/></svg>
        <span>Tiket Saya</span>
      </a>
      <a href="${url('pages/profile.html')}" class="sah-bottom-nav__item ${activeKey === 'profile' ? 'is-active' : ''}">
        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/></svg>
        <span>Profil</span>
      </a>
    `;
    document.body.appendChild(nav);
  }

  function renderFooter() {
    const footer = document.getElementById('sahFooter');
    if (!footer) return;
    const url = window.SAHAPI.getAppUrl;

    footer.className = 'sah-footer';
    footer.innerHTML = `
      <div class="sah-container sah-footer__inner">
        <div>
          <strong style="color:var(--color-navy-dark);">Student Activity Hub (SAH)</strong>
          <span> — IBI Kosgoro 1957 &middot; <em>Discover. Participate. Grow.</em></span>
        </div>
        <div class="sah-footer__links">
          <a href="${url('index.html')}">Beranda</a>
          <a href="${url('pages/events/index.html')}">Daftar Event</a>
          <a href="${url('login.html')}">Masuk</a>
        </div>
      </div>
    `;
  }

  function bindLogoutButtons(scope = document) {
    scope.querySelectorAll('[data-sah-logout]').forEach((btn) => {
      if (btn.dataset.boundLogout) return;
      btn.dataset.boundLogout = '1';
      btn.addEventListener('click', () => {
        window.SAHAPI.auth.logout('index.html');
      });
    });
  }

  window.SAHShell = {
    getInitials,
    renderTopHeader,
    renderStudentBottomNav,
    renderFooter,
    bindLogoutButtons,
  };
})(window);
