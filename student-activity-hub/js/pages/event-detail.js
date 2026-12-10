/**
 * Detail Event Page Controller — Student Activity Hub (SAH)
 */
(function (window, document) {
  'use strict';

  const { escapeHtml, formatDateId, formatTimeRange } = window.SAHUtils;

  function getEventId() {
    const params = new URLSearchParams(window.location.search);
    const id = Number(params.get('id'));
    return Number.isInteger(id) && id > 0 ? id : null;
  }

  function renderActionSection(ev) {
    const user = window.SAHAPI.auth.getUser();
    const registerUrl = window.SAHAPI.getAppUrl(`pages/events/register.html?id=${ev.id}`);
    const loginUrl = `${window.SAHAPI.getAppUrl('login.html')}?redirect=${encodeURIComponent(registerUrl)}`;
    const ticketsUrl = window.SAHAPI.getAppUrl('pages/mahasiswa/tickets.html');

    if (ev.my_registration) {
      return `
        <div class="sah-alert sah-alert--success">
          <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>
          <div style="flex:1;" class="sah-row--between sah-row--wrap">
            <div>
              <p style="font-weight:700;">Anda Sudah Terdaftar pada Event Ini</p>
              <p class="sah-text-xs">Kode Tiket Anda: <strong class="sah-mono">${escapeHtml(ev.my_registration.ticket_code)}</strong> (${escapeHtml(ev.my_registration.category_tier)})</p>
            </div>
            <a href="${ticketsUrl}" class="sah-btn sah-btn--primary sah-btn--sm">Lihat di Tiket Saya</a>
          </div>
        </div>
      `;
    }

    if (ev.schedule_conflict) {
      return `
        <div class="sah-alert sah-alert--danger">
          <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
          <div>
            <p style="font-weight:700;">Jadwal Bertabrakan (BR-02)</p>
            <p class="sah-text-xs">Anda sudah terdaftar pada event <strong>${escapeHtml(ev.schedule_conflict.title)}</strong> (${escapeHtml(ev.schedule_conflict.time_range)}) di tanggal yang sama.</p>
          </div>
        </div>
      `;
    }

    if (ev.is_past) {
      return `
        <div class="sah-alert sah-alert--warning">
          <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
          <div>
            <p style="font-weight:700;">Waktu Pelaksanaan Telah Berakhir</p>
            <p class="sah-text-xs">Pendaftaran event ini sudah ditutup karena waktu kegiatan telah lewat.</p>
          </div>
        </div>
      `;
    }

    if (Number(ev.remaining_seats) <= 0 || ev.status !== 'on') {
      return `
        <div class="sah-alert sah-alert--danger">
          <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636"/></svg>
          <div>
            <p style="font-weight:700;">Pendaftaran Tidak Tersedia</p>
            <p class="sah-text-xs">Kuota kursi event ini sudah terpenuhi atau pendaftaran telah ditutup.</p>
          </div>
        </div>
      `;
    }

    if (!user) {
      return `
        <div class="sah-row--between sah-row--wrap" style="padding-top:16px;border-top:1px solid var(--color-border);">
          <div>
            <p class="sah-kicker">Pendaftaran Mahasiswa</p>
            <p class="sah-text-sm sah-text-muted">Masuk dengan akun mahasiswa IBI Kosgoro 1957 untuk mengklaim tiket unik.</p>
          </div>
          <a href="${loginUrl}" class="sah-btn sah-btn--primary sah-btn--lg">Masuk & Daftar Event &rarr;</a>
        </div>
      `;
    }

    if (user.role !== 'mahasiswa') {
      return `
        <div class="sah-alert sah-alert--info">
          <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
          <div>
            <p style="font-weight:700;">Mode Pratinjau (${escapeHtml(user.role.toUpperCase())})</p>
            <p class="sah-text-xs">Pendaftaran peserta hanya tersedia untuk akun dengan role Mahasiswa (Peserta).</p>
          </div>
        </div>
      `;
    }

    return `
      <div class="sah-row--between sah-row--wrap" style="padding-top:16px;border-top:1px solid var(--color-border);">
        <div>
          <p class="sah-kicker">Gratis &middot; Terintegrasi SKK</p>
          <p style="font-size:1.1rem;font-weight:800;color:var(--color-navy-dark);">Tersisa ${Number(ev.remaining_seats)} dari ${Number(ev.quota)} Kursi</p>
        </div>
        <a href="${registerUrl}" class="sah-btn sah-btn--primary sah-btn--lg">Lanjut ke Registrasi Event &rarr;</a>
      </div>
    `;
  }

  async function loadDetail() {
    const container = document.getElementById('eventDetailContainer');
    const breadcrumbTitle = document.getElementById('breadcrumbTitle');
    const eventId = getEventId();

    if (!eventId) {
      container.innerHTML = window.SAHUI.renderErrorState({
        title: 'Parameter Event Tidak Valid',
        description: 'Pilih kegiatan dari Daftar Event untuk melihat detail lengkap.',
      });
      return;
    }

    container.innerHTML = window.SAHUI.renderLoadingInline('Memuat detail kegiatan...');

    try {
      const res = await window.SAHAPI.events.getById(eventId);
      const ev = res.data;
      document.title = `${ev.title} — Student Activity Hub (SAH)`;
      if (breadcrumbTitle) breadcrumbTitle.textContent = ev.title;

      const quota = Number(ev.quota || 0);
      const registered = Number(ev.registered_count || 0);
      const remaining = Math.max(0, quota - registered);
      const pct = quota > 0 ? Math.min(100, Math.round((registered / quota) * 100)) : 0;

      const committeeText =
        ev.committee && ev.committee.length > 0
          ? ev.committee.map((c) => escapeHtml(c.name)).join(', ')
          : escapeHtml(ev.organizer);

      const bannerHtml = ev.banner_url
        ? `<div class="sah-detail-banner"><img src="${escapeHtml(ev.banner_url)}" alt="${escapeHtml(ev.title)}" onerror="this.parentElement.style.display='none'"></div>`
        : '';

      container.innerHTML = `
        <article class="sah-stack-lg">
          ${bannerHtml}

          <div class="sah-card sah-card--pad-lg sah-stack-lg">
            <div class="sah-stack-sm">
              <div class="sah-row sah-row--wrap" style="gap:8px;">
                <span class="sah-badge sah-badge--navy">${escapeHtml(ev.category)}</span>
                <span class="sah-badge sah-badge--neutral">${escapeHtml(ev.skk_points || '+2 Poin SKK')}</span>
                ${ev.is_past ? window.SAHUI.renderStatusBadge('off', 'Selesai') : window.SAHUI.renderStatusBadge(ev.status)}
              </div>
              <h1 class="sah-h1">${escapeHtml(ev.title)}</h1>
              <p class="sah-text-sm sah-text-muted">Diselenggarakan oleh <strong style="color:var(--color-text-primary);">${escapeHtml(ev.organizer)}</strong></p>
            </div>

            <div class="sah-grid-3">
              <div class="sah-meta-tile">
                <div class="sah-meta-tile__icon">
                  <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
                </div>
                <div>
                  <p class="sah-kicker">Tanggal</p>
                  <p style="font-weight:700;font-size:0.875rem;">${formatDateId(ev.event_date)}</p>
                </div>
              </div>

              <div class="sah-meta-tile">
                <div class="sah-meta-tile__icon">
                  <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                </div>
                <div>
                  <p class="sah-kicker">Waktu Pelaksanaan</p>
                  <p class="sah-tabular" style="font-weight:700;font-size:0.875rem;">${formatTimeRange(ev.start_time, ev.end_time)}</p>
                </div>
              </div>

              <div class="sah-meta-tile">
                <div class="sah-meta-tile__icon">
                  <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
                </div>
                <div style="min-width:0;">
                  <p class="sah-kicker">Lokasi</p>
                  <p style="font-weight:700;font-size:0.875rem;">${escapeHtml(ev.location)}</p>
                </div>
              </div>
            </div>

            <div class="sah-card--subtle sah-card--pad-md sah-stack-xs">
              <div class="sah-row--between sah-text-xs" style="font-weight:700;">
                <span>Ketersediaan Kuota Peserta</span>
                <span class="sah-tabular" style="color:var(--color-navy);">${registered} / ${quota} Terdaftar (Sisa ${remaining})</span>
              </div>
              <div class="sah-progress">
                <div class="sah-progress__bar ${remaining === 0 ? 'sah-progress__bar--danger' : ''}" style="width:${pct}%;"></div>
              </div>
            </div>

            <div class="sah-stack-xs">
              <h2 class="sah-h3">Deskripsi Kegiatan</h2>
              <p class="sah-text-sm sah-text-muted" style="white-space:pre-line;line-height:1.7;">${escapeHtml(ev.description || 'Belum ada deskripsi rinci untuk kegiatan ini.')}</p>
            </div>

            <div class="sah-grid-2">
              <div class="sah-card--subtle sah-card--pad-sm sah-stack-xs">
                <p class="sah-kicker">Panitia Pelaksana Terdaftar</p>
                <p class="sah-text-sm" style="font-weight:600;">${committeeText}</p>
              </div>
              <div class="sah-card--subtle sah-card--pad-sm sah-stack-xs">
                <p class="sah-kicker">Sistem E-Ticket SAH</p>
                <p class="sah-text-sm sah-text-muted">Kode unik teks <span class="sah-mono">SAH-XXXXXX</span> diterbitkan otomatis setelah registrasi lolos validasi jadwal & kuota.</p>
              </div>
            </div>

            ${renderActionSection(ev)}
          </div>
        </article>
      `;
    } catch (err) {
      container.innerHTML = window.SAHUI.renderErrorState({
        title: 'Event Tidak Dapat Dimuat',
        description: err.message,
        retryAttr: 'data-retry-detail',
      });
      const retryBtn = container.querySelector('[data-retry-detail]');
      if (retryBtn) retryBtn.addEventListener('click', loadDetail);
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    window.SAHShell.renderTopHeader('events');
    window.SAHShell.renderStudentBottomNav('events');
    window.SAHShell.renderFooter();
    loadDetail();
  });
})(window, document);
