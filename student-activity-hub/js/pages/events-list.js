/**
 * Daftar Event Page Controller — Student Activity Hub (SAH)
 */
(function (window, document) {
  'use strict';

  const { escapeHtml, formatDateId, formatTimeRange, debounce } = window.SAHUtils;

  let activeCategory = 'ALL';
  let knownCategories = new Set();

  function renderCategoryChips(events) {
    const wrap = document.getElementById('categoryChips');
    if (!wrap) return;

    events.forEach((ev) => {
      if (ev.category) knownCategories.add(ev.category);
    });

    const categories = ['ALL', ...Array.from(knownCategories).sort()];
    wrap.innerHTML = categories
      .map((cat) => {
        const label = cat === 'ALL' ? 'Semua Kategori' : cat;
        const activeCls = activeCategory === cat ? 'is-active' : '';
        return `<button type="button" class="sah-chip ${activeCls}" data-category="${escapeHtml(cat)}">${escapeHtml(label)}</button>`;
      })
      .join('');

    wrap.querySelectorAll('[data-category]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeCategory = btn.dataset.category || 'ALL';
        loadEvents();
      });
    });
  }

  function buildEventCard(ev) {
    const quota = Number(ev.quota || 0);
    const registered = Number(ev.registered_count || 0);
    const remaining = Math.max(0, quota - registered);
    const pct = quota > 0 ? Math.min(100, Math.round((registered / quota) * 100)) : 0;
    const isPast = Boolean(ev.is_past);
    const isFull = remaining === 0;

    let badgeHtml = window.SAHUI.renderStatusBadge('on', `Tersisa ${remaining} Kursi`);
    let barCls = '';
    if (isPast) {
      badgeHtml = window.SAHUI.renderStatusBadge('off', 'Acara Selesai');
      barCls = 'sah-progress__bar--success';
    } else if (isFull) {
      badgeHtml = window.SAHUI.renderStatusBadge('cancelled', 'Kuota Penuh');
      barCls = 'sah-progress__bar--danger';
    } else if (pct >= 85) {
      barCls = 'sah-progress__bar--warning';
    }

    const bannerImg = ev.banner_url
      ? `<img src="${escapeHtml(ev.banner_url)}" alt="${escapeHtml(ev.title)}" class="sah-event-card__img" onerror="this.style.display='none'">`
      : '';

    return `
      <article class="sah-event-card">
        <div>
          <div class="sah-event-card__media">
            ${bannerImg}
            <div class="sah-event-card__top-tags">
              <span class="sah-badge sah-badge--navy">${escapeHtml(ev.category)}</span>
              ${badgeHtml}
            </div>
          </div>

          <div class="sah-event-card__body">
            <span class="sah-event-card__org">${escapeHtml(ev.organizer)}</span>
            <h2 class="sah-event-card__title sah-line-clamp-2">${escapeHtml(ev.title)}</h2>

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

            <div class="sah-stack-xs" style="margin-top:auto;padding-top:6px;">
              <div class="sah-row--between sah-text-xs sah-text-muted">
                <span>Kapasitas Terisi (${pct}%)</span>
                <span class="sah-tabular" style="font-weight:700;">${registered}/${quota}</span>
              </div>
              <div class="sah-progress">
                <div class="sah-progress__bar ${barCls}" style="width:${pct}%;"></div>
              </div>
            </div>
          </div>
        </div>

        <div class="sah-event-card__foot">
          <span class="sah-text-xs" style="font-weight:700;color:var(--color-navy);">${escapeHtml(ev.skk_points || '+2 Poin SKK')}</span>
          <a href="${window.SAHAPI.getAppUrl(`pages/events/detail.html?id=${ev.id}`)}" class="sah-btn sah-btn--primary sah-btn--sm">
            Detail Event &rarr;
          </a>
        </div>
      </article>
    `;
  }

  async function loadEvents() {
    const container = document.getElementById('eventsGridContainer');
    const countBadge = document.getElementById('eventsCountBadge');
    const searchEl = document.getElementById('eventSearchInput');
    const openOnlyEl = document.getElementById('onlyOpenCheckbox');

    if (!container) return;
    container.innerHTML = window.SAHUI.renderLoadingSkeletons(6, 'sah-grid-3');

    try {
      const res = await window.SAHAPI.events.getAll({
        category: activeCategory,
        q: searchEl ? searchEl.value.trim() : '',
        openOnly: openOnlyEl ? openOnlyEl.checked : false,
      });

      const events = res.data || [];
      renderCategoryChips(events);

      if (countBadge) {
        countBadge.textContent = `${events.length} Kegiatan Ditemukan`;
      }

      if (events.length === 0) {
        container.innerHTML = window.SAHUI.renderEmptyState({
          title: 'Tidak Ada Event yang Sesuai',
          description: 'Tidak ditemukan kegiatan untuk kata kunci atau filter kategori yang dipilih.',
          actionHtml:
            activeCategory !== 'ALL' || (searchEl && searchEl.value.trim()) || (openOnlyEl && openOnlyEl.checked)
              ? '<button type="button" id="btnResetFilters" class="sah-btn sah-btn--secondary sah-btn--sm">Reset Filter</button>'
              : '',
        });

        const resetBtn = document.getElementById('btnResetFilters');
        if (resetBtn) {
          resetBtn.addEventListener('click', () => {
            activeCategory = 'ALL';
            if (searchEl) searchEl.value = '';
            if (openOnlyEl) openOnlyEl.checked = false;
            loadEvents();
          });
        }
        return;
      }

      container.innerHTML = `<div class="sah-grid-3">${events.map(buildEventCard).join('')}</div>`;
    } catch (err) {
      if (countBadge) countBadge.textContent = 'Terjadi Gangguan';
      container.innerHTML = window.SAHUI.renderErrorState({
        title: 'Gagal Memuat Daftar Event',
        description: err.message,
        retryAttr: 'data-retry-events-list',
      });
      const retryBtn = container.querySelector('[data-retry-events-list]');
      if (retryBtn) retryBtn.addEventListener('click', loadEvents);
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    window.SAHShell.renderTopHeader('events');
    window.SAHShell.renderStudentBottomNav('events');
    window.SAHShell.renderFooter();

    const searchInput = document.getElementById('eventSearchInput');
    const openOnlyCheckbox = document.getElementById('onlyOpenCheckbox');

    if (searchInput) {
      searchInput.addEventListener('input', debounce(loadEvents, 300));
    }
    if (openOnlyCheckbox) {
      openOnlyCheckbox.addEventListener('change', loadEvents);
    }

    loadEvents();
  });
})(window, document);
