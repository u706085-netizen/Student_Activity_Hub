/**
 * Dashboard Panitia Controller — Student Activity Hub (SAH)
 */
(function (window, document) {
  'use strict';

  const { escapeHtml, formatDateId, formatTimeRange, formatDateTimeId, setButtonLoading } = window.SAHUtils;

  let currentUser = null;
  let assignedEvents = [];
  let currentManifest = [];
  let manifestFilter = 'ALL';
  let activeTab = 'gate';

  function switchTab(tabName) {
    activeTab = tabName;
    document.querySelectorAll('[data-panitia-tab]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.panitiaTab === tabName);
    });
    document.getElementById('tabPanelGate').classList.toggle('is-hidden', tabName !== 'gate');
    document.getElementById('tabPanelManifest').classList.toggle('is-hidden', tabName !== 'manifest');
    document.getElementById('tabPanelEvents').classList.toggle('is-hidden', tabName !== 'events');
  }

  function getSelectedEvent() {
    const sel = document.getElementById('gateEventSelect');
    const id = Number(sel ? sel.value : 0);
    return assignedEvents.find((ev) => Number(ev.id) === id) || null;
  }

  function renderSelectedEventHeader(ev) {
    const badgeBox = document.getElementById('selectedEventBadge');
    const titleEl = document.getElementById('selectedEventTitleHeading');
    const metaEl = document.getElementById('selectedEventMetaText');
    const noticeEl = document.getElementById('panitiaStatusNotice');
    const btnClose = document.getElementById('btnCloseActiveEvent');
    const btnApprove = document.getElementById('btnAdminActivateEvent');
    const codeInput = document.getElementById('gateCodeInput');
    const submitBtn = document.getElementById('btnGateSubmit');

    if (!ev) return;

    badgeBox.innerHTML = window.SAHUI.renderStatusBadge(ev.status);
    titleEl.textContent = ev.title;
    metaEl.textContent = `${ev.organizer} · ${formatDateId(ev.event_date, 'short')} (${formatTimeRange(ev.start_time, ev.end_time)}) · ${ev.location}`;

    const isOn = ev.status === 'on';
    const isPending = ev.status === 'pending';

    btnClose.classList.toggle('is-hidden', !isOn);
    btnApprove.classList.toggle('is-hidden', !(isPending && currentUser.role === 'admin'));

    codeInput.disabled = !isOn;
    submitBtn.disabled = !isOn;

    if (isPending) {
      noticeEl.className = 'sah-alert sah-alert--warning';
      noticeEl.innerHTML = `
        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
        <span class="sah-text-xs">Event ini berstatus <strong>PENDING</strong> dan menunggu persetujuan Admin Kemahasiswaan sebelum pendaftaran & validasi gerbang dibuka.</span>
      `;
    } else if (ev.status === 'off') {
      noticeEl.className = 'sah-alert sah-alert--info';
      noticeEl.innerHTML = `
        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>
        <span class="sah-text-xs">Acara ini berstatus <strong>OFF</strong> (selesai/ditutup). Validasi tiket masuk dikunci, namun manifest kehadiran tetap dapat diunduh.</span>
      `;
    } else {
      noticeEl.className = 'is-hidden';
      noticeEl.innerHTML = '';
    }
  }

  function renderQuickManifest() {
    const area = document.getElementById('gateQuickManifest');
    if (!area) return;

    const preview = currentManifest.slice(0, 5);
    if (preview.length === 0) {
      area.innerHTML = window.SAHUI.renderEmptyState({
        title: 'Belum Ada Pendaftar',
        description: 'Belum ada mahasiswa yang mendaftar pada event ini.',
      });
      return;
    }

    area.innerHTML = `
      <div class="sah-stack-xs">
        ${preview
          .map(
            (row) => `
          <div class="sah-manifest-row sah-manifest-row--clickable" data-pick-code="${escapeHtml(row.ticket_code)}" title="Klik untuk memasukkan kode ke form validasi">
            <div style="min-width:0;">
              <p style="font-weight:700;font-size:0.875rem;" class="sah-truncate">${escapeHtml(row.participant_name)}</p>
              <p class="sah-text-xs sah-text-muted">
                <span class="sah-mono" style="font-weight:700;color:var(--color-navy);">${escapeHtml(row.ticket_code)}</span>
                &middot; ${escapeHtml(row.participant_nim)}
              </p>
            </div>
            ${window.SAHUI.renderStatusBadge(row.ticket_status)}
          </div>
        `
          )
          .join('')}
      </div>
    `;

    area.querySelectorAll('[data-pick-code]').forEach((el) => {
      el.addEventListener('click', () => {
        const input = document.getElementById('gateCodeInput');
        if (!input.disabled) {
          input.value = el.dataset.pickCode;
          input.focus();
          window.SAHUtils.showToast(`Kode ${el.dataset.pickCode} siap divalidasi.`, 'info');
        }
      });
    });
  }

  function renderFullManifestTable() {
    const area = document.getElementById('manifestTableArea');
    if (!area) return;

    const search = (document.getElementById('manifestSearchInput').value || '').trim().toLowerCase();
    const filtered = currentManifest.filter((item) => {
      const matchFilter = manifestFilter === 'ALL' || item.ticket_status === manifestFilter;
      const matchSearch =
        !search ||
        String(item.participant_name).toLowerCase().includes(search) ||
        String(item.participant_nim).toLowerCase().includes(search) ||
        String(item.ticket_code).toLowerCase().includes(search);
      return matchFilter && matchSearch;
    });

    if (filtered.length === 0) {
      area.innerHTML = window.SAHUI.renderEmptyState({
        title: 'Tidak Ada Data Peserta',
        description:
          currentManifest.length === 0
            ? 'Belum ada mahasiswa yang terdaftar pada event ini.'
            : 'Tidak ada peserta yang cocok dengan pencarian atau filter status.',
      });
      return;
    }

    area.innerHTML = `
      <div class="sah-table-wrap">
        <table class="sah-table">
          <thead>
            <tr>
              <th>Kode Tiket</th>
              <th>Peserta</th>
              <th>Program Studi</th>
              <th>Kategori</th>
              <th>Status</th>
              <th>Waktu Check-in</th>
              <th>Petugas</th>
            </tr>
          </thead>
          <tbody>
            ${filtered
              .map(
                (t) => `
              <tr>
                <td>
                  <button type="button" class="sah-btn sah-btn--soft sah-btn--sm sah-mono" data-table-pick-code="${escapeHtml(t.ticket_code)}">
                    ${escapeHtml(t.ticket_code)}
                  </button>
                </td>
                <td>
                  <p style="font-weight:700;">${escapeHtml(t.participant_name)}</p>
                  <p class="sah-text-xs sah-text-muted sah-mono">${escapeHtml(t.participant_nim)}</p>
                </td>
                <td>${escapeHtml(t.prodi || '-')}</td>
                <td>${escapeHtml(t.category_tier || 'Reguler')}</td>
                <td>${window.SAHUI.renderStatusBadge(t.ticket_status)}</td>
                <td class="sah-text-xs sah-tabular">${t.checked_in_at ? formatDateTimeId(t.checked_in_at) : '-'}</td>
                <td class="sah-text-xs">${escapeHtml(t.officer_name || '-')}</td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;

    area.querySelectorAll('[data-table-pick-code]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const input = document.getElementById('gateCodeInput');
        switchTab('gate');
        if (!input.disabled) {
          input.value = btn.dataset.tablePickCode;
          input.focus();
          window.SAHUtils.showToast(`Kode ${btn.dataset.tablePickCode} dimasukkan ke validator.`, 'info');
        }
      });
    });
  }

  function renderAssignedEventsTab() {
    const area = document.getElementById('assignedEventsListArea');
    if (!area) return;

    if (assignedEvents.length === 0) {
      area.innerHTML = window.SAHUI.renderEmptyState({
        title: 'Belum Ada Event Penugasan',
        description: 'Ajukan proposal kegiatan baru atau minta Admin Kemahasiswaan menugaskan Anda pada sebuah event.',
      });
      return;
    }

    area.innerHTML = `
      <div class="sah-table-wrap">
        <table class="sah-table">
          <thead>
            <tr>
              <th>Kegiatan</th>
              <th>Jadwal & Lokasi</th>
              <th>Kuota</th>
              <th>Status</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            ${assignedEvents
              .map(
                (ev) => `
              <tr>
                <td>
                  <p style="font-weight:700;">${escapeHtml(ev.title)}</p>
                  <p class="sah-text-xs sah-text-muted">${escapeHtml(ev.organizer)} &middot; ${escapeHtml(ev.category)}</p>
                </td>
                <td class="sah-text-xs">
                  <p style="font-weight:600;">${formatDateId(ev.event_date, 'short')} (${formatTimeRange(ev.start_time, ev.end_time)})</p>
                  <p class="sah-text-muted">${escapeHtml(ev.location)}</p>
                </td>
                <td class="sah-tabular sah-text-xs" style="font-weight:700;">${Number(ev.registered_count || 0)} / ${Number(ev.quota)}</td>
                <td>${window.SAHUI.renderStatusBadge(ev.status)}</td>
                <td>
                  <div class="sah-row" style="gap:6px;">
                    <button type="button" class="sah-btn sah-btn--soft sah-btn--sm" data-select-ev="${Number(ev.id)}">Kelola</button>
                    ${
                      ev.status === 'pending' || currentUser.role === 'admin'
                        ? `<button type="button" class="sah-btn sah-btn--secondary sah-btn--sm" data-edit-ev="${Number(ev.id)}">Sunting</button>`
                        : ''
                    }
                  </div>
                </td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;

    area.querySelectorAll('[data-select-ev]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById('gateEventSelect').value = btn.dataset.selectEv;
        switchTab('gate');
        loadManifestForSelectedEvent();
      });
    });

    area.querySelectorAll('[data-edit-ev]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = assignedEvents.find((e) => Number(e.id) === Number(btn.dataset.editEv));
        if (target) openEventModal(target);
      });
    });
  }

  async function loadManifestForSelectedEvent() {
    const ev = getSelectedEvent();
    if (!ev) return;

    renderSelectedEventHeader(ev);
    document.getElementById('gateQuickManifest').innerHTML = window.SAHUI.renderLoadingInline('Memuat manifest...');
    document.getElementById('manifestTableArea').innerHTML = window.SAHUI.renderLoadingInline('Memuat daftar peserta...');

    try {
      const res = await window.SAHAPI.gate.getAttendances(ev.id);
      const { summary, manifest } = res.data;
      currentManifest = manifest || [];

      document.getElementById('kpiCheckedIn').textContent = String(summary.checked_in);
      document.getElementById('kpiCheckedInSub').textContent = `${summary.attendance_rate}% dari pendaftar`;
      document.getElementById('kpiNotCheckedIn').textContent = String(summary.not_checked_in);
      document.getElementById('kpiOccupancy').textContent = `${summary.total_registered}/${summary.quota}`;
      document.getElementById('kpiRemainingSeats').textContent = `Sisa ${summary.remaining_seats} kursi`;
      document.getElementById('attendanceRateBadge').textContent = `${summary.attendance_rate}% Hadir`;
      document.getElementById('attendanceProgressBar').style.width = `${summary.attendance_rate}%`;

      renderQuickManifest();
      renderFullManifestTable();
    } catch (err) {
      document.getElementById('gateQuickManifest').innerHTML = window.SAHUI.renderErrorState({
        title: 'Gagal Memuat Manifest',
        description: err.message,
      });
      document.getElementById('manifestTableArea').innerHTML = document.getElementById('gateQuickManifest').innerHTML;
    }
  }

  async function loadAssignedEvents() {
    const sel = document.getElementById('gateEventSelect');
    const emptyBox = document.getElementById('panitiaEmptyContainer');
    const selectorCard = document.getElementById('panitiaSelectorCard');

    try {
      const res = await window.SAHAPI.gate.getAssignedEvents();
      assignedEvents = res.data || [];

      if (assignedEvents.length === 0) {
        selectorCard.classList.add('is-hidden');
        document.getElementById('tabPanelGate').classList.add('is-hidden');
        document.getElementById('tabPanelManifest').classList.add('is-hidden');
        emptyBox.classList.remove('is-hidden');
        emptyBox.innerHTML = window.SAHUI.renderEmptyState({
          title: 'Belum Ada Event Penugasan',
          description: 'Anda belum ditugaskan pada event mana pun (BR-06). Anda dapat mengajukan proposal event baru untuk ditinjau Admin.',
          actionHtml: '<button type="button" id="btnProposeFromEmpty" class="sah-btn sah-btn--primary sah-btn--sm">+ Ajukan Event Baru</button>',
        });
        const btn = document.getElementById('btnProposeFromEmpty');
        if (btn) btn.addEventListener('click', () => openEventModal(null));
        renderAssignedEventsTab();
        return;
      }

      emptyBox.classList.add('is-hidden');
      selectorCard.classList.remove('is-hidden');
      switchTab(activeTab);

      const previousId = sel.value;
      sel.innerHTML = assignedEvents
        .map((ev) => `<option value="${Number(ev.id)}">${escapeHtml(ev.title)} [${escapeHtml(ev.status.toUpperCase())}]</option>`)
        .join('');

      if (previousId && assignedEvents.some((e) => String(e.id) === String(previousId))) {
        sel.value = previousId;
      }

      renderAssignedEventsTab();
      await loadManifestForSelectedEvent();
    } catch (err) {
      window.SAHUtils.showToast(err.message, 'error');
    }
  }

  function openEventModal(existingEvent = null) {
    const modal = document.getElementById('panitiaEventModal');
    const titleEl = document.getElementById('panitiaEventModalTitle');
    const noteEl = document.getElementById('panEvSubmitNote');

    document.getElementById('panEvEditId').value = existingEvent ? String(existingEvent.id) : '';
    document.getElementById('panEvTitle').value = existingEvent ? existingEvent.title : '';
    document.getElementById('panEvCategory').value = existingEvent ? existingEvent.category : 'Akademik & Teknologi';
    document.getElementById('panEvOrganizer').value = existingEvent ? existingEvent.organizer : currentUser.name;
    document.getElementById('panEvDate').value = existingEvent ? existingEvent.event_date : '';
    document.getElementById('panEvStart').value = existingEvent ? existingEvent.start_time : '09:00';
    document.getElementById('panEvEnd').value = existingEvent ? existingEvent.end_time : '12:00';
    document.getElementById('panEvLocation').value = existingEvent ? existingEvent.location : '';
    document.getElementById('panEvQuota').value = existingEvent ? String(existingEvent.quota) : '150';
    document.getElementById('panEvSkk').value = existingEvent ? existingEvent.skk_points || '+2 Poin SKK' : '+2 Poin SKK';
    document.getElementById('panEvBanner').value = existingEvent ? existingEvent.banner_url || '' : '';
    document.getElementById('panEvDesc').value = existingEvent ? existingEvent.description || '' : '';

    titleEl.textContent = existingEvent ? 'Sunting Detail Event' : 'Ajukan Event Baru';
    noteEl.textContent =
      currentUser.role === 'admin'
        ? 'Event yang dibuat oleh Admin akan langsung dipublikasikan (Status: ON).'
        : 'Event yang diajukan oleh Panitia akan berstatus PENDING sampai disetujui oleh Admin Kemahasiswaan.';

    modal.classList.remove('is-hidden');
  }

  function closeEventModal() {
    document.getElementById('panitiaEventModal').classList.add('is-hidden');
  }

  function exportManifestCsv() {
    const ev = getSelectedEvent();
    if (!ev || currentManifest.length === 0) {
      window.SAHUtils.showToast('Belum ada data peserta untuk diekspor.', 'warning');
      return;
    }

    const csvEscape = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    let csv = 'Kode_Tiket,Nama_Peserta,NIM,Program_Studi,Kategori_Tier,Status,Waktu_CheckIn,Gate,Petugas\n';
    currentManifest.forEach((row) => {
      csv += [
        csvEscape(row.ticket_code),
        csvEscape(row.participant_name),
        csvEscape(row.participant_nim),
        csvEscape(row.prodi || '-'),
        csvEscape(row.category_tier || '-'),
        csvEscape(row.ticket_status),
        csvEscape(row.checked_in_at || '-'),
        csvEscape(row.gate_name || '-'),
        csvEscape(row.officer_name || '-'),
      ].join(',') + '\n';
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `sah-manifest-event-${ev.id}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    window.SAHUtils.showToast('Manifest peserta CSV berhasil diunduh.', 'success');
  }

  document.addEventListener('DOMContentLoaded', () => {
    currentUser = window.SAHAPI.auth.requireRole(['panitia', 'admin']);
    if (!currentUser) return;

    window.SAHUI.initSidebarDrawer();
    window.SAHShell.bindLogoutButtons(document);

    document.getElementById('sidebarRoleLabel').textContent = currentUser.role === 'admin' ? 'Admin — Mode Gerbang' : 'Portal Panitia';
    document.getElementById('sidebarUserName').textContent = currentUser.name;
    document.getElementById('sidebarUserSub').textContent = `${currentUser.nim_nip} · ${currentUser.prodi || 'IBI-K57'}`;
    if (currentUser.role === 'admin') {
      document.getElementById('navAdminBackLink').classList.remove('is-hidden');
    }

    document.querySelectorAll('[data-panitia-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.panitiaTab));
    });

    document.getElementById('btnJumpManifestTab').addEventListener('click', () => switchTab('manifest'));
    document.getElementById('btnRefreshPanitia').addEventListener('click', loadAssignedEvents);
    document.getElementById('gateEventSelect').addEventListener('change', loadManifestForSelectedEvent);

    document.getElementById('btnOpenProposeModal').addEventListener('click', () => openEventModal(null));
    document.getElementById('btnOpenProposeFromTab').addEventListener('click', () => openEventModal(null));
    document.getElementById('btnClosePanitiaEventModal').addEventListener('click', closeEventModal);
    document.getElementById('btnCancelPanitiaEvent').addEventListener('click', closeEventModal);

    // Propose / Edit Event Form Submit
    document.getElementById('panitiaEventForm').addEventListener('submit', async (event) => {
      event.preventDefault();
      const btn = document.getElementById('btnSavePanitiaEvent');
      const editId = document.getElementById('panEvEditId').value;

      const payload = {
        title: document.getElementById('panEvTitle').value.trim(),
        category: document.getElementById('panEvCategory').value,
        organizer: document.getElementById('panEvOrganizer').value.trim(),
        event_date: document.getElementById('panEvDate').value,
        start_time: document.getElementById('panEvStart').value,
        end_time: document.getElementById('panEvEnd').value,
        location: document.getElementById('panEvLocation').value.trim(),
        quota: Number(document.getElementById('panEvQuota').value),
        skk_points: document.getElementById('panEvSkk').value.trim(),
        banner_url: document.getElementById('panEvBanner').value.trim(),
        description: document.getElementById('panEvDesc').value.trim(),
      };

      setButtonLoading(btn, true, 'Menyimpan...');
      try {
        if (editId) {
          await window.SAHAPI.events.update(editId, payload);
          window.SAHUtils.showToast('Data event berhasil diperbarui.', 'success');
        } else {
          await window.SAHAPI.events.create(payload);
          window.SAHUtils.showToast('Event berhasil diajukan.', 'success');
        }
        closeEventModal();
        loadAssignedEvents();
      } catch (err) {
        window.SAHUtils.showToast(err.message, 'error');
      } finally {
        setButtonLoading(btn, false);
      }
    });

    // Gate Check-in Submit
    document.getElementById('gateCheckinForm').addEventListener('submit', async (event) => {
      event.preventDefault();
      const ev = getSelectedEvent();
      if (!ev) return;

      const codeInput = document.getElementById('gateCodeInput');
      const gateInput = document.getElementById('gateNameInput');
      const resultBox = document.getElementById('gateResultBox');
      const submitBtn = document.getElementById('btnGateSubmit');

      const code = codeInput.value.trim().toUpperCase();
      const gateName = gateInput.value.trim() || 'Gate Utama';
      if (!code) {
        window.SAHUtils.showToast('Masukkan kode tiket peserta terlebih dahulu.', 'warning');
        return;
      }

      setButtonLoading(submitBtn, true, 'Memvalidasi...');
      try {
        const res = await window.SAHAPI.gate.checkin(code, ev.id, gateName);
        resultBox.className = 'sah-alert sah-alert--success';
        resultBox.innerHTML = `
          <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>
          <div>
            <p style="font-weight:700;">Valid / Masuk Terverifikasi</p>
            <p class="sah-text-xs">${escapeHtml(res.data.participant_name)} (${escapeHtml(res.data.participant_nim)}) tercatat hadir di ${escapeHtml(res.data.event_title)}.</p>
          </div>
        `;
        codeInput.value = '';
        window.SAHUtils.showToast('Check-in peserta berhasil.', 'success');
        loadManifestForSelectedEvent();
      } catch (err) {
        const targetId = err.data && err.data.errors ? err.data.errors.target_event_id : null;
        const matchedEvent = targetId ? assignedEvents.find((item) => Number(item.id) === Number(targetId)) : null;

        let switchBtnHtml = '';
        if (matchedEvent && Number(matchedEvent.id) !== Number(ev.id)) {
          switchBtnHtml = `
            <div style="margin-top:8px;">
              <button type="button" id="btnSwitchEventForCode" class="sah-btn sah-btn--secondary sah-btn--sm">
                Pindah ke "${escapeHtml(matchedEvent.title)}" & Validasi
              </button>
            </div>
          `;
        }

        resultBox.className = 'sah-alert sah-alert--danger';
        resultBox.innerHTML = `
          <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
          <div>
            <p style="font-weight:700;">Validasi Ditolak</p>
            <p class="sah-text-xs">${escapeHtml(err.message)}</p>
            ${switchBtnHtml}
          </div>
        `;

        const swBtn = document.getElementById('btnSwitchEventForCode');
        if (swBtn && matchedEvent) {
          swBtn.addEventListener('click', async () => {
            document.getElementById('gateEventSelect').value = String(matchedEvent.id);
            await loadManifestForSelectedEvent();
            document.getElementById('gateCodeInput').value = code;
            document.getElementById('gateCheckinForm').dispatchEvent(new Event('submit', { cancelable: true }));
          });
        }
        window.SAHUtils.showToast(err.message, 'error');
      } finally {
        setButtonLoading(submitBtn, false);
      }
    });

    // Admin quick approve inside Panitia view
    document.getElementById('btnAdminActivateEvent').addEventListener('click', async () => {
      const ev = getSelectedEvent();
      if (!ev) return;
      try {
        await window.SAHAPI.events.updateStatus(ev.id, 'on');
        window.SAHUtils.showToast('Event disetujui menjadi ON.', 'success');
        loadAssignedEvents();
      } catch (err) {
        window.SAHUtils.showToast(err.message, 'error');
      }
    });

    // Close Event Modal
    document.getElementById('btnCloseActiveEvent').addEventListener('click', () => {
      const ev = getSelectedEvent();
      if (!ev) return;
      document.getElementById('endModalTargetName').textContent = ev.title;
      document.getElementById('closeEventModal').classList.remove('is-hidden');
    });
    document.getElementById('btnCloseEndModal').addEventListener('click', () => document.getElementById('closeEventModal').classList.add('is-hidden'));
    document.getElementById('btnCancelEndEvent').addEventListener('click', () => document.getElementById('closeEventModal').classList.add('is-hidden'));
    document.getElementById('btnConfirmEndEvent').addEventListener('click', async () => {
      const ev = getSelectedEvent();
      if (!ev) return;
      try {
        await window.SAHAPI.events.updateStatus(ev.id, 'off');
        document.getElementById('closeEventModal').classList.add('is-hidden');
        window.SAHUtils.showToast('Event telah diakhiri (Status: OFF).', 'info');
        loadAssignedEvents();
      } catch (err) {
        window.SAHUtils.showToast(err.message, 'error');
      }
    });

    // Manifest Search, Filter & Export
    document.getElementById('manifestSearchInput').addEventListener('input', renderFullManifestTable);
    document.querySelectorAll('#manifestStatusFilter [data-mfilter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        manifestFilter = btn.dataset.mfilter || 'ALL';
        document.querySelectorAll('#manifestStatusFilter [data-mfilter]').forEach((b) => {
          b.classList.toggle('is-active', b === btn);
        });
        renderFullManifestTable();
      });
    });
    document.getElementById('btnExportManifestCsv').addEventListener('click', exportManifestCsv);
    document.getElementById('btnPrintManifest').addEventListener('click', () => window.print());

    loadAssignedEvents();
  });
})(window, document);
