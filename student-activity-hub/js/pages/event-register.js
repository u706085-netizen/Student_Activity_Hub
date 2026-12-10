/**
 * Registrasi Event Page Controller — Student Activity Hub (SAH)
 */
(function (window, document) {
  'use strict';

  const { escapeHtml, formatDateId, formatTimeRange, copyText, setButtonLoading } = window.SAHUtils;

  let selectedTier = 'Reguler Mahasiswa';
  let currentEvent = null;

  function getEventId() {
    const params = new URLSearchParams(window.location.search);
    const id = Number(params.get('id'));
    return Number.isInteger(id) && id > 0 ? id : null;
  }

  function renderSuccessIssuedTicket(ev, regResult, user) {
    const container = document.getElementById('registrationPageContent');
    const code = escapeHtml(regResult.ticket_code);
    const ticketsUrl = window.SAHAPI.getAppUrl('pages/mahasiswa/tickets.html');

    container.innerHTML = `
      <section class="sah-stack-lg">
        <div class="sah-alert sah-alert--success">
          <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>
          <div>
            <p style="font-weight:700;">Registrasi Berhasil Dikonfirmasi</p>
            <p class="sah-text-xs">E-Ticket resmi Anda telah diterbitkan dan disimpan di halaman Tiket Saya.</p>
          </div>
        </div>

        <article class="sah-ticket" style="max-width:560px;margin-inline:auto;width:100%;">
          <div class="sah-ticket__accent"></div>
          <div class="sah-ticket__head">
            <div class="sah-row--between">
              ${window.SAHUI.renderStatusBadge('active')}
              <span class="sah-text-xs sah-text-muted">${escapeHtml(selectedTier)}</span>
            </div>
            <div>
              <p class="sah-event-card__org">${escapeHtml(ev.organizer)}</p>
              <h2 class="sah-h2" style="margin-top:4px;">${escapeHtml(ev.title)}</h2>
            </div>
            <div class="sah-grid-2 sah-text-xs sah-text-muted">
              <span>Tanggal: <strong style="color:var(--color-text-primary);">${formatDateId(ev.event_date, 'short')}</strong></span>
              <span>Waktu: <strong class="sah-tabular" style="color:var(--color-text-primary);">${formatTimeRange(ev.start_time, ev.end_time)}</strong></span>
              <span style="grid-column:1 / -1;">Lokasi: <strong style="color:var(--color-text-primary);">${escapeHtml(ev.location)}</strong></span>
            </div>
          </div>

          <div class="sah-ticket__divider"></div>

          <div class="sah-ticket__stub">
            <div class="sah-row--between sah-text-xs">
              <span class="sah-kicker">Kode Tiket Unik</span>
              <span class="sah-text-muted">${escapeHtml(user.name)} (${escapeHtml(user.nim_nip)})</span>
            </div>

            <div class="sah-ticket__code-box">
              <span class="sah-ticket__code">${code}</span>
              <button type="button" id="btnCopyIssuedCode" class="sah-btn sah-btn--secondary sah-btn--sm">Salin Kode</button>
            </div>

            <div class="sah-row sah-row--wrap" style="margin-top:6px;">
              <a href="${ticketsUrl}" class="sah-btn sah-btn--primary" style="flex:1;">Buka Tiket Saya</a>
              <a href="${window.SAHAPI.getAppUrl('pages/events/index.html')}" class="sah-btn sah-btn--secondary" style="flex:1;">Cari Event Lain</a>
            </div>
          </div>
        </article>
      </section>
    `;

    const copyBtn = document.getElementById('btnCopyIssuedCode');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => copyText(regResult.ticket_code, copyBtn));
    }
  }

  function renderRegistrationForm(ev, user) {
    const container = document.getElementById('registrationPageContent');

    if (ev.my_registration) {
      container.innerHTML = `
        <div class="sah-card sah-card--pad-lg sah-stack-md">
          <div class="sah-alert sah-alert--info">
            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
            <div>
              <p style="font-weight:700;">Anda Sudah Terdaftar (BR-01)</p>
              <p class="sah-text-xs">Satu mahasiswa hanya diperbolehkan memiliki satu pendaftaran aktif pada event yang sama. Kode tiket Anda: <strong class="sah-mono">${escapeHtml(ev.my_registration.ticket_code)}</strong>.</p>
            </div>
          </div>
          <div class="sah-row sah-row--wrap">
            <a href="${window.SAHAPI.getAppUrl('pages/mahasiswa/tickets.html')}" class="sah-btn sah-btn--primary">Buka Tiket Saya</a>
            <a href="${window.SAHAPI.getAppUrl(`pages/events/detail.html?id=${ev.id}`)}" class="sah-btn sah-btn--secondary">Kembali ke Detail Event</a>
          </div>
        </div>
      `;
      return;
    }

    const blockedReason = ev.schedule_conflict
      ? `Jadwal bentrok dengan event "${ev.schedule_conflict.title}" (${ev.schedule_conflict.time_range}) pada tanggal yang sama (BR-02).`
      : ev.is_past
      ? 'Waktu pelaksanaan event ini sudah berlalu.'
      : Number(ev.remaining_seats) <= 0 || ev.status !== 'on'
      ? 'Kuota peserta sudah penuh atau pendaftaran sedang ditutup (BR-03).'
      : '';

    const tiers = [
      {
        name: 'Reguler Mahasiswa',
        desc: 'Pendaftaran peserta umum civitas akademika IBI Kosgoro 1957.',
      },
      {
        name: 'Delegasi HIMA / UKM',
        desc: 'Perwakilan organisasi kemahasiswaan atau unit kegiatan mahasiswa.',
      },
    ];

    container.innerHTML = `
      <div class="sah-split-7-5">
        <div class="sah-card sah-card--pad-lg sah-stack-lg">
          <div class="sah-stack-xs">
            <span class="sah-kicker">Data Peserta Terverifikasi</span>
            <h2 class="sah-h2">Identitas Mahasiswa</h2>
          </div>

          <div class="sah-grid-2 sah-card--subtle sah-card--pad-md sah-text-sm">
            <div>
              <p class="sah-kicker">Nama Lengkap</p>
              <p style="font-weight:700;">${escapeHtml(user.name)}</p>
            </div>
            <div>
              <p class="sah-kicker">NIM</p>
              <p class="sah-mono" style="font-weight:700;">${escapeHtml(user.nim_nip)}</p>
            </div>
            <div>
              <p class="sah-kicker">Program Studi</p>
              <p style="font-weight:600;">${escapeHtml(user.prodi || '-')}</p>
            </div>
            <div>
              <p class="sah-kicker">Status Akun</p>
              <p>${window.SAHUI.renderStatusBadge('mahasiswa', 'Mahasiswa Aktif')}</p>
            </div>
          </div>

          <div class="sah-stack-sm">
            <h2 class="sah-h3">Pilih Kategori Partisipasi</h2>
            <div class="sah-grid-2" id="tierSelectorGroup">
              ${tiers
                .map(
                  (tier, idx) => `
                  <button type="button" class="sah-tier-option ${idx === 0 ? 'is-selected' : ''}" data-tier="${escapeHtml(tier.name)}">
                    <span style="font-weight:700;font-size:0.9rem;color:var(--color-navy-dark);">${escapeHtml(tier.name)}</span>
                    <span class="sah-text-xs sah-text-muted">${escapeHtml(tier.desc)}</span>
                  </button>
                `
                )
                .join('')}
            </div>
          </div>

          <div id="registerInlineError" class="sah-alert sah-alert--danger ${blockedReason ? '' : 'is-hidden'}" role="alert">
            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
            <span id="registerInlineErrorText">${escapeHtml(blockedReason)}</span>
          </div>

          <div class="sah-row--between sah-row--wrap" style="padding-top:12px;border-top:1px solid var(--color-border);">
            <a href="${window.SAHAPI.getAppUrl(`pages/events/detail.html?id=${ev.id}`)}" class="sah-btn sah-btn--secondary">
              &larr; Kembali
            </a>
            <button type="button" id="btnConfirmRegister" class="sah-btn sah-btn--primary sah-btn--lg" ${blockedReason ? 'disabled' : ''}>
              Konfirmasi & Terbitkan Tiket
            </button>
          </div>
        </div>

        <aside class="sah-card sah-card--pad-md sah-stack-md">
          <div class="sah-stack-xs">
            <span class="sah-badge sah-badge--navy" style="align-self:flex-start;">${escapeHtml(ev.category)}</span>
            <h2 class="sah-h3">${escapeHtml(ev.title)}</h2>
            <p class="sah-text-xs sah-text-muted">${escapeHtml(ev.organizer)}</p>
          </div>

          <hr class="sah-divider">

          <div class="sah-stack-xs sah-text-xs">
            <div class="sah-row--between">
              <span class="sah-text-muted">Tanggal</span>
              <strong class="sah-tabular">${formatDateId(ev.event_date, 'short')}</strong>
            </div>
            <div class="sah-row--between">
              <span class="sah-text-muted">Waktu</span>
              <strong class="sah-tabular">${formatTimeRange(ev.start_time, ev.end_time)}</strong>
            </div>
            <div class="sah-row--between">
              <span class="sah-text-muted">Lokasi</span>
              <strong style="text-align:right;">${escapeHtml(ev.location)}</strong>
            </div>
            <div class="sah-row--between">
              <span class="sah-text-muted">Sisa Kuota</span>
              <strong class="sah-tabular" style="color:var(--color-navy);">${Number(ev.remaining_seats)} / ${Number(ev.quota)} kursi</strong>
            </div>
            <div class="sah-row--between">
              <span class="sah-text-muted">Kredit Akademik</span>
              <strong>${escapeHtml(ev.skk_points || '+2 Poin SKK')}</strong>
            </div>
          </div>

          <div class="sah-alert sah-alert--info" style="font-size:0.78rem;">
            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
            <span>Pendaftaran diproses secara atomik di server untuk memeriksa duplikasi, jadwal bentrok, dan sisa kuota.</span>
          </div>
        </aside>
      </div>
    `;

    document.querySelectorAll('#tierSelectorGroup [data-tier]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedTier = btn.dataset.tier || 'Reguler Mahasiswa';
        document.querySelectorAll('#tierSelectorGroup [data-tier]').forEach((item) => {
          item.classList.toggle('is-selected', item === btn);
        });
      });
    });

    const confirmBtn = document.getElementById('btnConfirmRegister');
    if (confirmBtn) {
      confirmBtn.addEventListener('click', async () => {
        const errBox = document.getElementById('registerInlineError');
        const errText = document.getElementById('registerInlineErrorText');
        errBox.classList.add('is-hidden');

        setButtonLoading(confirmBtn, true, 'Memvalidasi & Menerbitkan Tiket...');

        try {
          const res = await window.SAHAPI.tickets.register(ev.id, selectedTier);
          window.SAHUtils.showToast(`Tiket terbit! Kode unik Anda: ${res.data.ticket_code}`, 'success');
          renderSuccessIssuedTicket(ev, res.data, user);
        } catch (err) {
          errText.textContent = err.message;
          errBox.classList.remove('is-hidden');
          window.SAHUtils.showToast(err.message, 'error');
          setButtonLoading(confirmBtn, false);
        }
      });
    }
  }

  async function initPage() {
    const user = window.SAHAPI.auth.requireRole('mahasiswa');
    if (!user) return;

    const eventId = getEventId();
    const container = document.getElementById('registrationPageContent');
    const backLink = document.getElementById('backToDetailLink');

    if (!eventId) {
      container.innerHTML = window.SAHUI.renderErrorState({
        title: 'Event Belum Dipilih',
        description: 'Silakan pilih event dari Daftar Event terlebih dahulu sebelum melakukan registrasi.',
      });
      return;
    }

    if (backLink) {
      backLink.href = window.SAHAPI.getAppUrl(`pages/events/detail.html?id=${eventId}`);
    }

    container.innerHTML = window.SAHUI.renderLoadingInline('Memeriksa ketersediaan kuota & jadwal Anda...');

    try {
      const res = await window.SAHAPI.events.getById(eventId);
      currentEvent = res.data;
      renderRegistrationForm(currentEvent, user);
    } catch (err) {
      container.innerHTML = window.SAHUI.renderErrorState({
        title: 'Gagal Memuat Data Registrasi',
        description: err.message,
        retryAttr: 'data-retry-reg-init',
      });
      const retry = container.querySelector('[data-retry-reg-init]');
      if (retry) retry.addEventListener('click', initPage);
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    window.SAHShell.renderTopHeader('events');
    window.SAHShell.renderStudentBottomNav('events');
    window.SAHShell.renderFooter();
    initPage();
  });
})(window, document);
