/**
 * Tiket Saya Page Controller — Student Activity Hub (SAH)
 */
(function (window, document) {
  'use strict';

  const { escapeHtml, formatDateId, formatTimeRange, formatDateTimeId, copyText, setButtonLoading } = window.SAHUtils;

  let currentStatusFilter = 'all';
  let pendingCancelTicketId = null;

  function openCancelModal(ticketId, code, title) {
    pendingCancelTicketId = ticketId;
    document.getElementById('cancelTargetCode').textContent = code;
    document.getElementById('cancelTargetTitle').textContent = title;
    document.getElementById('cancelTicketModal').classList.remove('is-hidden');
  }

  function closeCancelModal() {
    pendingCancelTicketId = null;
    document.getElementById('cancelTicketModal').classList.add('is-hidden');
  }

  function buildTicketCard(t, user) {
    const status = t.ticket_status;
    const isUsed = status === 'used';
    const isCancelled = status === 'cancelled';
    const accentCls = isUsed ? 'sah-ticket__accent--used' : isCancelled ? 'sah-ticket__accent--cancelled' : '';

    let footerStatusHtml = '';
    if (isUsed) {
      footerStatusHtml = `
        <div class="sah-alert sah-alert--success" style="font-size:0.78rem;">
          <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>
          <span>Check-in tercatat pada <strong>${formatDateTimeId(t.checked_in_at)}</strong> (${escapeHtml(t.gate_name || 'Gate Utama')} &middot; Petugas: ${escapeHtml(t.checked_in_by || '-')}).</span>
        </div>
      `;
    } else if (isCancelled) {
      footerStatusHtml = `
        <div class="sah-alert sah-alert--danger" style="font-size:0.78rem;">
          <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
          <span>Tiket dibatalkan pada ${formatDateTimeId(t.cancelled_at)}. Anda dapat mendaftar ulang bila kuota masih tersedia.</span>
        </div>
      `;
    } else {
      footerStatusHtml = `
        <div class="sah-row--between sah-row--wrap sah-no-print">
          <span class="sah-text-xs sah-text-muted">Tunjukkan kode ini saat verifikasi gerbang</span>
          <button type="button" class="sah-btn sah-btn--danger-outline sah-btn--sm" data-cancel-ticket="${Number(t.ticket_id)}" data-ticket-code="${escapeHtml(t.ticket_code)}" data-event-title="${escapeHtml(t.event_title)}">
            Batalkan Pendaftaran
          </button>
        </div>
      `;
    }

    return `
      <article class="sah-ticket">
        <div class="sah-ticket__accent ${accentCls}"></div>
        <div class="sah-ticket__head">
          <div class="sah-row--between">
            ${window.SAHUI.renderStatusBadge(status)}
            <span class="sah-text-xs sah-text-muted">${escapeHtml(t.category_tier || 'Reguler Mahasiswa')} &middot; ${escapeHtml(t.skk_points || '+2 Poin SKK')}</span>
          </div>

          <div>
            <p class="sah-event-card__org">${escapeHtml(t.organizer)}</p>
            <h2 class="sah-h2" style="margin-top:4px;">${escapeHtml(t.event_title)}</h2>
          </div>

          <div class="sah-grid-2 sah-text-xs sah-text-muted">
            <span>Tanggal: <strong style="color:var(--color-text-primary);">${formatDateId(t.event_date, 'short')}</strong></span>
            <span>Waktu: <strong class="sah-tabular" style="color:var(--color-text-primary);">${formatTimeRange(t.start_time, t.end_time)}</strong></span>
            <span style="grid-column:1 / -1;">Lokasi: <strong style="color:var(--color-text-primary);">${escapeHtml(t.location)}</strong></span>
          </div>
        </div>

        <div class="sah-ticket__divider"></div>

        <div class="sah-ticket__stub">
          <div class="sah-row--between sah-text-xs">
            <span class="sah-kicker">Kode Unik E-Ticket</span>
            <span class="sah-text-muted">${escapeHtml(user.name)} (${escapeHtml(user.nim_nip)})</span>
          </div>

          <div class="sah-ticket__code-box">
            <span class="sah-ticket__code">${escapeHtml(t.ticket_code)}</span>
            <button type="button" class="sah-btn sah-btn--secondary sah-btn--sm sah-no-print" data-copy-code="${escapeHtml(t.ticket_code)}" ${isCancelled ? 'disabled' : ''}>
              Salin
            </button>
          </div>

          ${footerStatusHtml}
        </div>
      </article>
    `;
  }

  async function loadTickets(user) {
    const container = document.getElementById('ticketsContainer');
    const summaryEl = document.getElementById('ticketsSummaryCount');
    container.innerHTML = window.SAHUI.renderLoadingSkeletons(2, 'sah-grid-2');

    try {
      const res = await window.SAHAPI.tickets.getMyTickets(currentStatusFilter);
      const tickets = res.data || [];

      if (summaryEl) summaryEl.textContent = `${tickets.length} tiket ditampilkan`;

      if (tickets.length === 0) {
        container.innerHTML = window.SAHUI.renderEmptyState({
          title: 'Belum Ada Tiket di Kategori Ini',
          description:
            currentStatusFilter === 'all'
              ? 'Anda belum memiliki e-ticket event. Daftar event kampus untuk mendapatkan kode tiket unik Anda.'
              : 'Tidak ditemukan tiket dengan status yang dipilih.',
          actionHtml: `<a href="${window.SAHAPI.getAppUrl('pages/events/index.html')}" class="sah-btn sah-btn--primary sah-btn--sm">Jelajahi Daftar Event</a>`,
        });
        return;
      }

      container.innerHTML = `<div class="sah-grid-2">${tickets.map((t) => buildTicketCard(t, user)).join('')}</div>`;

      container.querySelectorAll('[data-copy-code]').forEach((btn) => {
        btn.addEventListener('click', () => copyText(btn.dataset.copyCode, btn));
      });

      container.querySelectorAll('[data-cancel-ticket]').forEach((btn) => {
        btn.addEventListener('click', () => {
          openCancelModal(Number(btn.dataset.cancelTicket), btn.dataset.ticketCode, btn.dataset.eventTitle);
        });
      });
    } catch (err) {
      container.innerHTML = window.SAHUI.renderErrorState({
        title: 'Gagal Memuat Tiket Saya',
        description: err.message,
        retryAttr: 'data-retry-tickets',
      });
      const retry = container.querySelector('[data-retry-tickets]');
      if (retry) retry.addEventListener('click', () => loadTickets(user));
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const user = window.SAHAPI.auth.requireRole('mahasiswa');
    if (!user) return;

    window.SAHShell.renderTopHeader('tickets');
    window.SAHShell.renderStudentBottomNav('tickets');
    window.SAHShell.renderFooter();

    document.querySelectorAll('#ticketStatusTabs [data-status]').forEach((tab) => {
      tab.addEventListener('click', () => {
        currentStatusFilter = tab.dataset.status || 'all';
        document.querySelectorAll('#ticketStatusTabs [data-status]').forEach((el) => {
          el.classList.toggle('is-active', el === tab);
        });
        loadTickets(user);
      });
    });

    const printBtn = document.getElementById('btnPrintTickets');
    if (printBtn) printBtn.addEventListener('click', () => window.print());

    document.getElementById('btnCloseCancelModal').addEventListener('click', closeCancelModal);
    document.getElementById('btnCancelModalBack').addEventListener('click', closeCancelModal);

    const confirmCancelBtn = document.getElementById('btnConfirmCancelTicket');
    confirmCancelBtn.addEventListener('click', async () => {
      if (!pendingCancelTicketId) return;
      setButtonLoading(confirmCancelBtn, true, 'Membatalkan...');
      try {
        await window.SAHAPI.tickets.cancel(pendingCancelTicketId);
        window.SAHUtils.showToast('Tiket berhasil dibatalkan dan kuota dikembalikan.', 'info');
        closeCancelModal();
        loadTickets(user);
      } catch (err) {
        window.SAHUtils.showToast(err.message, 'error');
      } finally {
        setButtonLoading(confirmCancelBtn, false);
      }
    });

    loadTickets(user);
  });
})(window, document);
