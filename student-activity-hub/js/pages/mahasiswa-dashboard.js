/**
 * Dashboard Mahasiswa Controller — Student Activity Hub (SAH)
 */
(function (window, document) {
  'use strict';

  const { escapeHtml, formatDateId, formatTimeRange, copyText } = window.SAHUtils;

  function renderFeaturedTicket(tickets, user) {
    const area = document.getElementById('featuredTicketArea');
    if (!area) return;

    const active = tickets.filter((t) => t.ticket_status === 'active');
    const used = tickets.filter((t) => t.ticket_status === 'used');
    const target = active[0] || used[0] || null;

    if (!target) {
      area.innerHTML = window.SAHUI.renderEmptyState({
        title: 'Belum Ada Tiket Aktif',
        description: 'Anda belum mendaftar pada kegiatan apa pun. Jelajahi daftar event untuk memperoleh kode tiket unik.',
        actionHtml: `<a href="${window.SAHAPI.getAppUrl('pages/events/index.html')}" class="sah-btn sah-btn--primary sah-btn--sm">Cari Event Kampus</a>`,
      });
      return;
    }

    const isUsed = target.ticket_status === 'used';
    area.innerHTML = `
      <article class="sah-ticket">
        <div class="sah-ticket__accent ${isUsed ? 'sah-ticket__accent--used' : ''}"></div>
        <div class="sah-ticket__head">
          <div class="sah-row--between">
            ${window.SAHUI.renderStatusBadge(target.ticket_status)}
            <span class="sah-text-xs sah-text-muted">${escapeHtml(target.category_tier || 'Reguler Mahasiswa')}</span>
          </div>
          <div>
            <p class="sah-event-card__org">${escapeHtml(target.organizer)}</p>
            <h3 class="sah-h3" style="margin-top:4px;">${escapeHtml(target.event_title)}</h3>
          </div>
          <div class="sah-stack-xs sah-text-xs sah-text-muted">
            <span>Tanggal: <strong style="color:var(--color-text-primary);">${formatDateId(target.event_date, 'short')}</strong> &middot; ${formatTimeRange(target.start_time, target.end_time)}</span>
            <span>Lokasi: <strong style="color:var(--color-text-primary);">${escapeHtml(target.location)}</strong></span>
          </div>
        </div>

        <div class="sah-ticket__divider"></div>

        <div class="sah-ticket__stub">
          <div class="sah-row--between sah-text-xs">
            <span class="sah-kicker">Kode Unik Check-in</span>
            <span class="sah-text-muted">${escapeHtml(user.nim_nip)}</span>
          </div>
          <div class="sah-ticket__code-box">
            <span class="sah-ticket__code">${escapeHtml(target.ticket_code)}</span>
            <button type="button" id="btnCopyDashTicket" class="sah-btn sah-btn--secondary sah-btn--sm">Salin</button>
          </div>
          <a href="${window.SAHAPI.getAppUrl('pages/mahasiswa/tickets.html')}" class="sah-btn sah-btn--primary sah-btn--sm sah-btn--block">
            Buka Detail di Tiket Saya
          </a>
        </div>
      </article>
    `;

    const copyBtn = document.getElementById('btnCopyDashTicket');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => copyText(target.ticket_code, copyBtn));
    }
  }

  function renderHistory(tickets) {
    const area = document.getElementById('recentHistoryArea');
    if (!area) return;

    const recent = tickets.slice(0, 4);
    if (recent.length === 0) {
      area.innerHTML = window.SAHUI.renderEmptyState({
        title: 'Riwayat Masih Kosong',
        description: 'Riwayat pendaftaran event dan presensi Anda akan tercatat di sini.',
      });
      return;
    }

    area.innerHTML = `
      <div class="sah-stack-xs">
        ${recent
          .map(
            (t) => `
          <div class="sah-manifest-row">
            <div style="min-width:0;">
              <p style="font-weight:700;font-size:0.875rem;" class="sah-truncate">${escapeHtml(t.event_title)}</p>
              <p class="sah-text-xs sah-text-muted">
                <span class="sah-mono" style="font-weight:600;color:var(--color-navy);">${escapeHtml(t.ticket_code)}</span>
                &middot; ${formatDateId(t.event_date, 'short')}
              </p>
            </div>
            ${window.SAHUI.renderStatusBadge(t.ticket_status)}
          </div>
        `
          )
          .join('')}
      </div>
    `;
  }

  async function loadTicketsData(user) {
    const featuredArea = document.getElementById('featuredTicketArea');
    const historyArea = document.getElementById('recentHistoryArea');
    featuredArea.innerHTML = window.SAHUI.renderLoadingInline('Memuat tiket Anda...');
    historyArea.innerHTML = window.SAHUI.renderLoadingInline('Memuat riwayat...');

    try {
      const res = await window.SAHAPI.tickets.getMyTickets('all');
      const allTickets = res.data || [];
      const nonCancelled = allTickets.filter((t) => t.ticket_status !== 'cancelled');
      const activeCount = allTickets.filter((t) => t.ticket_status === 'active').length;
      const usedCount = allTickets.filter((t) => t.ticket_status === 'used').length;

      document.getElementById('statActiveCount').textContent = String(activeCount);
      document.getElementById('statTotalRegistered').textContent = String(nonCancelled.length);
      document.getElementById('statAttendedCount').textContent = String(usedCount);

      renderFeaturedTicket(allTickets, user);
      renderHistory(allTickets);
    } catch (err) {
      featuredArea.innerHTML = window.SAHUI.renderErrorState({
        title: 'Gagal Memuat Tiket',
        description: err.message,
        retryAttr: 'data-retry-dash-tickets',
      });
      historyArea.innerHTML = '';
      const retry = featuredArea.querySelector('[data-retry-dash-tickets]');
      if (retry) retry.addEventListener('click', () => loadTicketsData(user));
    }
  }

  async function loadRecommendedEvents() {
    const area = document.getElementById('recommendedEventsArea');
    if (!area) return;
    area.innerHTML = window.SAHUI.renderLoadingInline('Memuat agenda kampus terbuka...');

    try {
      const res = await window.SAHAPI.events.getAll({ openOnly: true });
      const events = (res.data || []).slice(0, 3);

      if (events.length === 0) {
        area.innerHTML = window.SAHUI.renderEmptyState({
          title: 'Belum Ada Event Terbuka',
          description: 'Semua event saat ini penuh atau belum ada jadwal baru yang diterbitkan.',
        });
        return;
      }

      area.innerHTML = `
        <div class="sah-stack-sm">
          ${events
            .map(
              (ev) => `
            <article class="sah-card sah-card--pad-sm sah-card--interactive sah-row--between sah-row--wrap">
              <div style="min-width:200px;flex:1;">
                <div class="sah-row" style="gap:8px;margin-bottom:4px;">
                  <span class="sah-badge sah-badge--navy">${escapeHtml(ev.category)}</span>
                  <span class="sah-text-xs sah-text-muted sah-tabular">Sisa ${Number(ev.remaining_seats)} kursi</span>
                </div>
                <h3 class="sah-h3 sah-truncate">${escapeHtml(ev.title)}</h3>
                <p class="sah-text-xs sah-text-muted">${formatDateId(ev.event_date, 'short')} &middot; ${formatTimeRange(ev.start_time, ev.end_time)} &middot; ${escapeHtml(ev.location)}</p>
              </div>
              <a href="${window.SAHAPI.getAppUrl(`pages/events/detail.html?id=${ev.id}`)}" class="sah-btn sah-btn--soft sah-btn--sm">Detail & Daftar</a>
            </article>
          `
            )
            .join('')}
        </div>
      `;
    } catch (err) {
      area.innerHTML = window.SAHUI.renderErrorState({
        title: 'Gagal Memuat Event Pilihan',
        description: err.message,
        retryAttr: 'data-retry-dash-events',
      });
      const retry = area.querySelector('[data-retry-dash-events]');
      if (retry) retry.addEventListener('click', loadRecommendedEvents);
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const user = window.SAHAPI.auth.requireRole('mahasiswa');
    if (!user) return;

    window.SAHShell.renderTopHeader('dashboard');
    window.SAHShell.renderStudentBottomNav('dashboard');
    window.SAHShell.renderFooter();

    document.getElementById('studentGreeting').textContent = `Halo, ${user.name}`;
    document.getElementById('studentSubtitle').textContent = `NIM ${user.nim_nip} · Program Studi ${user.prodi || 'Sistem Informasi'} · IBI Kosgoro 1957`;

    loadTicketsData(user);
    loadRecommendedEvents();
  });
})(window, document);
