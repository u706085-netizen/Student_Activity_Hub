/**
 * Landing Page Controller — Student Activity Hub (SAH)
 */
(function (window, document) {
  'use strict';

  const { escapeHtml, formatDateId, formatTimeRange } = window.SAHUtils;

  function initHeroActions() {
    const area = document.getElementById('heroActionArea');
    const user = window.SAHAPI.auth.getUser();
    if (!area || !user) return;

    const dashUrl = window.SAHAPI.getAppUrl(window.SAHAPI.getDashboardPathByRole(user.role));
    area.innerHTML = `
      <a href="${dashUrl}" class="sah-btn sah-btn--primary sah-btn--lg">Buka Dashboard Saya</a>
      <a href="${window.SAHAPI.getAppUrl('pages/events/index.html')}" class="sah-btn sah-btn--secondary sah-btn--lg">Jelajahi Daftar Event</a>
    `;
  }

  function renderEventPreviewCard(ev) {
    const quota = Number(ev.quota || 0);
    const registered = Number(ev.registered_count || 0);
    const remaining = Math.max(0, quota - registered);
    const isPast = Boolean(ev.is_past);
    const isFull = remaining === 0;

    let statusBadge = window.SAHUI.renderStatusBadge('on', `Sisa ${remaining} Kursi`);
    if (isPast) statusBadge = window.SAHUI.renderStatusBadge('off', 'Selesai');
    else if (isFull) statusBadge = window.SAHUI.renderStatusBadge('cancelled', 'Kuota Penuh');

    const bannerHtml = ev.banner_url
      ? `<img src="${escapeHtml(ev.banner_url)}" alt="${escapeHtml(ev.title)}" class="sah-event-card__img" onerror="this.style.display='none'">`
      : '';

    return `
      <article class="sah-event-card">
        <div>
          <div class="sah-event-card__media">
            ${bannerHtml}
            <div class="sah-event-card__top-tags">
              <span class="sah-badge sah-badge--navy">${escapeHtml(ev.category)}</span>
              ${statusBadge}
            </div>
          </div>

          <div class="sah-event-card__body">
            <span class="sah-event-card__org">${escapeHtml(ev.organizer)}</span>
            <h3 class="sah-event-card__title sah-line-clamp-2">${escapeHtml(ev.title)}</h3>
            <div class="sah-event-card__meta">
              <div class="sah-event-card__meta-item">
                <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
                <span>${formatDateId(ev.event_date, 'short')} &middot; ${formatTimeRange(ev.start_time, ev.end_time)}</span>
              </div>
              <div class="sah-event-card__meta-item">
                <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
                <span class="sah-truncate">${escapeHtml(ev.location)}</span>
              </div>
            </div>
          </div>
        </div>

        <div class="sah-event-card__foot">
          <span class="sah-text-xs" style="font-weight:700;color:var(--color-navy);">${escapeHtml(ev.skk_points || '+2 Poin SKK')}</span>
          <a href="${window.SAHAPI.getAppUrl(`pages/events/detail.html?id=${ev.id}`)}" class="sah-btn sah-btn--soft sah-btn--sm">
            Lihat Detail &rarr;
          </a>
        </div>
      </article>
    `;
  }

  async function loadUpcomingEvents() {
    const container = document.getElementById('landingEventsContainer');
    if (!container) return;

    container.innerHTML = window.SAHUI.renderLoadingSkeletons(3, 'sah-grid-3');

    try {
      const res = await window.SAHAPI.events.getAll();
      const events = (res.data || []).slice(0, 3);

      if (events.length === 0) {
        container.innerHTML = window.SAHUI.renderEmptyState({
          title: 'Belum Ada Agenda Event Aktif',
          description: 'Saat ini belum ada kegiatan kampus yang dibuka. Silakan periksa kembali secara berkala atau masuk sebagai panitia/admin.',
          actionHtml: `<a href="${window.SAHAPI.getAppUrl('pages/events/index.html')}" class="sah-btn sah-btn--secondary sah-btn--sm">Buka Direktori Event</a>`,
        });
        return;
      }

      container.innerHTML = `<div class="sah-grid-3">${events.map(renderEventPreviewCard).join('')}</div>`;
    } catch (err) {
      container.innerHTML = window.SAHUI.renderErrorState({
        title: 'Tidak Dapat Memuat Daftar Event',
        description: err.message,
        retryAttr: 'data-retry-landing-events',
      });
      const retryBtn = container.querySelector('[data-retry-landing-events]');
      if (retryBtn) retryBtn.addEventListener('click', loadUpcomingEvents);
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    window.SAHShell.renderTopHeader('landing');
    window.SAHShell.renderFooter();
    initHeroActions();
    loadUpcomingEvents();
  });
})(window, document);
