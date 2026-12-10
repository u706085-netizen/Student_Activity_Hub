/**
 * Dashboard Admin Controller — Student Activity Hub (SAH)
 */
(function (window, document) {
  'use strict';

  const { escapeHtml, formatDateId, formatTimeRange, formatDateTimeId, debounce, setButtonLoading } = window.SAHUtils;

  let currentAdmin = null;
  let allEvents = [];
  let recentLogs = [];
  let allUsers = [];
  let eventStatusFilter = 'ALL';
  let userRoleFilter = '';

  function switchAdminTab(tabName) {
    document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.adminTab === tabName);
    });
    document.getElementById('adminTabOverview').classList.toggle('is-hidden', tabName !== 'overview');
    document.getElementById('adminTabEvents').classList.toggle('is-hidden', tabName !== 'events');
    document.getElementById('adminTabCommittee').classList.toggle('is-hidden', tabName !== 'committee');
    document.getElementById('adminTabUsers').classList.toggle('is-hidden', tabName !== 'users');
    document.getElementById('adminTabLogs').classList.toggle('is-hidden', tabName !== 'logs');

    if (tabName === 'users' && allUsers.length === 0) {
      loadUsers();
    }
    if (tabName === 'committee') {
      loadCommitteeForSelectedEvent();
    }
  }

  function renderOverview() {
    const evArea = document.getElementById('adminOverviewEvents');
    const logsArea = document.getElementById('adminOverviewLogs');

    if (allEvents.length === 0) {
      evArea.innerHTML = window.SAHUI.renderEmptyState({
        title: 'Belum Ada Event',
        description: 'Buat event baru untuk memulai agenda kegiatan kampus.',
      });
    } else {
      evArea.innerHTML = `
        <div class="sah-stack-xs">
          ${allEvents
            .slice(0, 6)
            .map(
              (ev) => `
            <div class="sah-manifest-row">
              <div style="min-width:0;flex:1;">
                <div class="sah-row" style="gap:8px;margin-bottom:2px;">
                  ${window.SAHUI.renderStatusBadge(ev.status)}
                  <span class="sah-text-xs sah-text-muted">${escapeHtml(ev.organizer)}</span>
                </div>
                <p style="font-weight:700;font-size:0.875rem;" class="sah-truncate">${escapeHtml(ev.title)}</p>
                <p class="sah-text-xs sah-text-muted">
                  ${formatDateId(ev.event_date, 'short')} &middot; Terdaftar ${Number(ev.registered_count)}/${Number(ev.quota)} &middot; Panitia: ${escapeHtml(ev.committee_names || 'Belum ditugaskan')}
                </p>
              </div>
              <div class="sah-row" style="gap:6px;flex-shrink:0;">
                ${
                  ev.status === 'pending'
                    ? `<button type="button" class="sah-btn sah-btn--primary sah-btn--sm" data-quick-status="on" data-ev-id="${Number(ev.id)}">Setujui (ON)</button>`
                    : `<button type="button" class="sah-btn sah-btn--secondary sah-btn--sm" data-open-committee="${Number(ev.id)}">Panitia</button>`
                }
              </div>
            </div>
          `
            )
            .join('')}
        </div>
      `;
    }

    if (recentLogs.length === 0) {
      logsArea.innerHTML = window.SAHUI.renderEmptyState({
        title: 'Belum Ada Log Presensi',
        description: 'Riwayat check-in peserta di gerbang acara akan muncul di sini.',
      });
    } else {
      logsArea.innerHTML = `
        <div class="sah-stack-xs">
          ${recentLogs
            .slice(0, 8)
            .map(
              (log) => `
            <div class="sah-manifest-row">
              <div style="min-width:0;">
                <p style="font-weight:700;font-size:0.84rem;">${escapeHtml(log.participant_name)} <span class="sah-mono sah-text-xs" style="color:var(--color-navy);">(${escapeHtml(log.ticket_code)})</span></p>
                <p class="sah-text-xs sah-text-muted sah-truncate">${escapeHtml(log.event_title)} &middot; ${escapeHtml(log.gate_name)}</p>
              </div>
              <span class="sah-text-xs sah-text-muted sah-tabular" style="flex-shrink:0;">${formatDateTimeId(log.checked_in_at)}</span>
            </div>
          `
            )
            .join('')}
        </div>
      `;
    }

    bindEventRowActions(evArea);
  }

  function renderEventsTable() {
    const area = document.getElementById('adminEventsTableArea');
    const filtered = allEvents.filter((ev) => eventStatusFilter === 'ALL' || ev.status === eventStatusFilter);

    if (filtered.length === 0) {
      area.innerHTML = window.SAHUI.renderEmptyState({
        title: 'Tidak Ada Event',
        description: 'Tidak ditemukan event untuk filter status yang dipilih.',
      });
      return;
    }

    area.innerHTML = `
      <div class="sah-table-wrap">
        <table class="sah-table">
          <thead>
            <tr>
              <th>Event</th>
              <th>Jadwal</th>
              <th>Kuota</th>
              <th>Panitia (BR-06)</th>
              <th>Status</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            ${filtered
              .map(
                (ev) => `
              <tr>
                <td>
                  <p style="font-weight:700;">${escapeHtml(ev.title)}</p>
                  <p class="sah-text-xs sah-text-muted">${escapeHtml(ev.category)} &middot; ${escapeHtml(ev.organizer)}</p>
                </td>
                <td class="sah-text-xs">
                  <p style="font-weight:600;">${formatDateId(ev.event_date, 'short')}</p>
                  <p class="sah-text-muted sah-tabular">${formatTimeRange(ev.start_time, ev.end_time)}</p>
                </td>
                <td class="sah-tabular sah-text-xs" style="font-weight:700;">${Number(ev.registered_count)} / ${Number(ev.quota)}</td>
                <td class="sah-text-xs">${escapeHtml(ev.committee_names || '-')}</td>
                <td>${window.SAHUI.renderStatusBadge(ev.status)}</td>
                <td>
                  <div class="sah-row sah-row--wrap" style="gap:6px;">
                    ${
                      ev.status === 'pending'
                        ? `<button type="button" class="sah-btn sah-btn--primary sah-btn--sm" data-quick-status="on" data-ev-id="${Number(ev.id)}">Setujui</button>`
                        : ev.status === 'on'
                        ? `<button type="button" class="sah-btn sah-btn--secondary sah-btn--sm" data-quick-status="off" data-ev-id="${Number(ev.id)}">Tutup</button>`
                        : `<button type="button" class="sah-btn sah-btn--soft sah-btn--sm" data-quick-status="on" data-ev-id="${Number(ev.id)}">Aktifkan</button>`
                    }
                    <button type="button" class="sah-btn sah-btn--secondary sah-btn--sm" data-edit-event="${Number(ev.id)}">Sunting</button>
                    <button type="button" class="sah-btn sah-btn--soft sah-btn--sm" data-open-committee="${Number(ev.id)}">Panitia</button>
                    <button type="button" class="sah-btn sah-btn--ghost sah-btn--sm" data-view-regs="${Number(ev.id)}">Peserta</button>
                    ${
                      Number(ev.registered_count) === 0
                        ? `<button type="button" class="sah-btn sah-btn--danger-outline sah-btn--sm" data-delete-event="${Number(ev.id)}">Hapus</button>`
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

    bindEventRowActions(area);
  }

  function renderAllLogsTable() {
    const area = document.getElementById('adminAllLogsArea');
    if (recentLogs.length === 0) {
      area.innerHTML = window.SAHUI.renderEmptyState({
        title: 'Belum Ada Aktivitas Check-in',
        description: 'Belum ada peserta yang melakukan check-in di seluruh event.',
      });
      return;
    }

    area.innerHTML = `
      <div class="sah-table-wrap">
        <table class="sah-table">
          <thead>
            <tr>
              <th>Waktu Check-in</th>
              <th>Kode Tiket</th>
              <th>Peserta</th>
              <th>Event</th>
              <th>Gerbang</th>
              <th>Petugas</th>
            </tr>
          </thead>
          <tbody>
            ${recentLogs
              .map(
                (l) => `
              <tr>
                <td class="sah-text-xs sah-tabular">${formatDateTimeId(l.checked_in_at)}</td>
                <td class="sah-mono" style="font-weight:700;color:var(--color-navy);">${escapeHtml(l.ticket_code)}</td>
                <td>
                  <p style="font-weight:700;">${escapeHtml(l.participant_name)}</p>
                  <p class="sah-text-xs sah-text-muted sah-mono">${escapeHtml(l.participant_nim)}</p>
                </td>
                <td class="sah-text-xs">${escapeHtml(l.event_title)}</td>
                <td class="sah-text-xs">${escapeHtml(l.gate_name)}</td>
                <td class="sah-text-xs">${escapeHtml(l.officer_name)}</td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function bindEventRowActions(scope) {
    scope.querySelectorAll('[data-quick-status]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.evId);
        const st = btn.dataset.quickStatus;
        try {
          await window.SAHAPI.events.updateStatus(id, st);
          window.SAHUtils.showToast(`Status event diubah menjadi ${st.toUpperCase()}.`, 'success');
          loadOverview();
        } catch (err) {
          window.SAHUtils.showToast(err.message, 'error');
        }
      });
    });

    scope.querySelectorAll('[data-edit-event]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = allEvents.find((e) => Number(e.id) === Number(btn.dataset.editEvent));
        if (target) openEventModal(target);
      });
    });

    scope.querySelectorAll('[data-open-committee]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sel = document.getElementById('committeeEventSelect');
        sel.value = btn.dataset.openCommittee;
        switchAdminTab('committee');
      });
    });

    scope.querySelectorAll('[data-view-regs]').forEach((btn) => {
      btn.addEventListener('click', () => openRegistrationsModal(Number(btn.dataset.viewRegs)));
    });

    scope.querySelectorAll('[data-delete-event]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const ev = allEvents.find((e) => Number(e.id) === Number(btn.dataset.deleteEvent));
        if (!ev) return;
        try {
          await window.SAHAPI.events.remove(ev.id);
          window.SAHUtils.showToast(`Event "${ev.title}" berhasil dihapus.`, 'info');
          loadOverview();
        } catch (err) {
          window.SAHUtils.showToast(err.message, 'error');
        }
      });
    });
  }

  async function loadOverview() {
    document.getElementById('adminOverviewEvents').innerHTML = window.SAHUI.renderLoadingInline('Memuat ringkasan...');
    try {
      const res = await window.SAHAPI.admin.getOverview();
      const { kpi, events, recent_logs } = res.data;
      allEvents = events || [];
      recentLogs = recent_logs || [];

      document.getElementById('admKpiActive').textContent = String(kpi.active_events);
      document.getElementById('admKpiPending').textContent = String(kpi.pending_events);
      document.getElementById('admKpiUsers').textContent = String(kpi.total_users);
      document.getElementById('admKpiRegCheckin').textContent = `${kpi.total_registrations} / ${kpi.checked_in_total}`;

      const commSelect = document.getElementById('committeeEventSelect');
      const prevVal = commSelect.value;
      commSelect.innerHTML = allEvents.map((ev) => `<option value="${Number(ev.id)}">${escapeHtml(ev.title)}</option>`).join('');
      if (prevVal && allEvents.some((e) => String(e.id) === String(prevVal))) {
        commSelect.value = prevVal;
      }

      renderOverview();
      renderEventsTable();
      renderAllLogsTable();
    } catch (err) {
      document.getElementById('adminOverviewEvents').innerHTML = window.SAHUI.renderErrorState({
        title: 'Gagal Memuat Overview',
        description: err.message,
        retryAttr: 'data-retry-adm-ov',
      });
      const retry = document.querySelector('[data-retry-adm-ov]');
      if (retry) retry.addEventListener('click', loadOverview);
    }
  }

  async function loadCommitteeForSelectedEvent() {
    const evId = Number(document.getElementById('committeeEventSelect').value || 0);
    const listArea = document.getElementById('assignedCommitteeList');
    const candSel = document.getElementById('committeeCandidateSelect');

    if (!evId) {
      listArea.innerHTML = window.SAHUI.renderEmptyState({
        title: 'Belum Ada Event',
        description: 'Buat event terlebih dahulu untuk menugaskan panitia.',
      });
      return;
    }

    listArea.innerHTML = window.SAHUI.renderLoadingInline('Memuat penugasan panitia...');
    try {
      const res = await window.SAHAPI.admin.getEventCommittee(evId);
      const { assigned, available_panitia } = res.data;

      if (!available_panitia || available_panitia.length === 0) {
        candSel.innerHTML = '<option value="">Belum ada akun panitia aktif</option>';
      } else {
        candSel.innerHTML = available_panitia
          .map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)} (${escapeHtml(p.nim_nip)})</option>`)
          .join('');
      }

      if (!assigned || assigned.length === 0) {
        listArea.innerHTML = window.SAHUI.renderEmptyState({
          title: 'Belum Ada Panitia Ditugaskan',
          description: 'Pilih akun panitia dari formulir di samping untuk memberikan izin akses validasi event ini.',
        });
        return;
      }

      listArea.innerHTML = `
        <div class="sah-stack-xs">
          ${assigned
            .map(
              (c) => `
            <div class="sah-manifest-row">
              <div>
                <p style="font-weight:700;font-size:0.875rem;">${escapeHtml(c.name)}</p>
                <p class="sah-text-xs sah-text-muted sah-mono">${escapeHtml(c.nim_nip)} &middot; ${escapeHtml(c.prodi || '-')}</p>
              </div>
              <button type="button" class="sah-btn sah-btn--danger-outline sah-btn--sm" data-remove-comm="${escapeHtml(c.user_id)}">Cabut</button>
            </div>
          `
            )
            .join('')}
        </div>
      `;

      listArea.querySelectorAll('[data-remove-comm]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            await window.SAHAPI.admin.removeCommittee(evId, btn.dataset.removeComm);
            window.SAHUtils.showToast('Penugasan panitia dicabut.', 'info');
            loadCommitteeForSelectedEvent();
            loadOverview();
          } catch (err) {
            window.SAHUtils.showToast(err.message, 'error');
          }
        });
      });
    } catch (err) {
      listArea.innerHTML = window.SAHUI.renderErrorState({
        title: 'Gagal Memuat Panitia',
        description: err.message,
      });
    }
  }

  async function loadUsers() {
    const area = document.getElementById('adminUsersTableArea');
    const q = (document.getElementById('adminUserSearchInput').value || '').trim();
    area.innerHTML = window.SAHUI.renderLoadingInline('Memuat data pengguna...');

    try {
      const res = await window.SAHAPI.admin.getUsers({ role: userRoleFilter, q });
      allUsers = res.data || [];

      if (allUsers.length === 0) {
        area.innerHTML = window.SAHUI.renderEmptyState({
          title: 'Pengguna Tidak Ditemukan',
          description: 'Tidak ada akun pengguna yang sesuai dengan pencarian atau filter role.',
        });
        return;
      }

      area.innerHTML = `
        <div class="sah-table-wrap">
          <table class="sah-table">
            <thead>
              <tr>
                <th>Pengguna</th>
                <th>NIM / NIP</th>
                <th>Program Studi / Unit</th>
                <th>Role</th>
                <th>Status</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              ${allUsers
                .map(
                  (u) => `
                <tr>
                  <td>
                    <p style="font-weight:700;">${escapeHtml(u.name)}</p>
                    <p class="sah-text-xs sah-text-muted">${escapeHtml(u.email)}</p>
                  </td>
                  <td class="sah-mono sah-text-xs">${escapeHtml(u.nim_nip)}</td>
                  <td class="sah-text-xs">${escapeHtml(u.prodi || '-')}</td>
                  <td>${window.SAHUI.renderStatusBadge(u.role)}</td>
                  <td>${u.is_active ? window.SAHUI.renderStatusBadge('on', 'Aktif') : window.SAHUI.renderStatusBadge('cancelled', 'Nonaktif')}</td>
                  <td>
                    <button type="button" class="sah-btn sah-btn--secondary sah-btn--sm" data-edit-user="${escapeHtml(u.id)}">Kelola</button>
                  </td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;

      area.querySelectorAll('[data-edit-user]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const target = allUsers.find((u) => u.id === btn.dataset.editUser);
          if (target) openUserModal(target);
        });
      });
    } catch (err) {
      area.innerHTML = window.SAHUI.renderErrorState({
        title: 'Gagal Memuat Pengguna',
        description: err.message,
      });
    }
  }

  function openEventModal(ev = null) {
    document.getElementById('admEvId').value = ev ? String(ev.id) : '';
    document.getElementById('adminEventModalTitle').textContent = ev ? 'Sunting Event' : 'Buat Event Baru (Langsung ON)';
    document.getElementById('admEvTitle').value = ev ? ev.title : '';
    document.getElementById('admEvCategory').value = ev ? ev.category : 'Akademik & Teknologi';
    document.getElementById('admEvOrganizer').value = ev ? ev.organizer : 'Direktorat Kemahasiswaan IBI-K57';
    document.getElementById('admEvDate').value = ev ? ev.event_date : '';
    document.getElementById('admEvStart').value = ev ? ev.start_time : '09:00';
    document.getElementById('admEvEnd').value = ev ? ev.end_time : '12:00';
    document.getElementById('admEvLocation').value = ev ? ev.location : '';
    document.getElementById('admEvQuota').value = ev ? String(ev.quota) : '200';
    document.getElementById('admEvSkk').value = ev ? ev.skk_points || '+2 Poin SKK' : '+2 Poin SKK';
    document.getElementById('admEvBanner').value = ev ? ev.banner_url || '' : '';
    document.getElementById('admEvDesc').value = ev ? ev.description || '' : '';
    document.getElementById('adminEventModal').classList.remove('is-hidden');
  }

  function openUserModal(user = null) {
    const isEdit = Boolean(user);
    document.getElementById('admUserEditId').value = isEdit ? user.id : '';
    document.getElementById('adminUserModalTitle').textContent = isEdit ? 'Kelola Akun Pengguna' : 'Tambah Pengguna Baru';
    document.getElementById('admUserName').value = isEdit ? user.name : '';
    document.getElementById('admUserNim').value = isEdit ? user.nim_nip : '';
    document.getElementById('admUserEmail').value = isEdit ? user.email : '';
    document.getElementById('admUserNim').disabled = isEdit;
    document.getElementById('admUserEmail').disabled = isEdit;
    document.getElementById('admUserRole').value = isEdit ? user.role : 'panitia';
    document.getElementById('admUserProdi').value = isEdit ? user.prodi || '' : 'Sistem Informasi';
    document.getElementById('admUserPhone').value = isEdit ? user.phone || '' : '';
    document.getElementById('admUserActive').value = isEdit && !user.is_active ? 'false' : 'true';

    document.getElementById('admUserActiveField').classList.toggle('is-hidden', !isEdit);
    document.getElementById('admUserPasswordField').classList.toggle('is-hidden', isEdit);
    document.getElementById('admUserPassword').value = '';

    document.getElementById('adminUserModal').classList.remove('is-hidden');
  }

  async function openRegistrationsModal(eventId) {
    const modal = document.getElementById('adminRegModal');
    const body = document.getElementById('adminRegModalBody');
    const title = document.getElementById('adminRegModalTitle');
    modal.classList.remove('is-hidden');
    body.innerHTML = window.SAHUI.renderLoadingInline('Memuat daftar peserta...');

    try {
      const res = await window.SAHAPI.admin.getEventRegistrations(eventId);
      const { event, registrations } = res.data;
      title.textContent = `Peserta: ${event.title}`;

      if (!registrations || registrations.length === 0) {
        body.innerHTML = window.SAHUI.renderEmptyState({
          title: 'Belum Ada Pendaftar',
          description: 'Belum ada mahasiswa yang mendaftar pada event ini.',
        });
        return;
      }

      body.innerHTML = `
        <div class="sah-table-wrap">
          <table class="sah-table">
            <thead>
              <tr>
                <th>Kode Tiket</th>
                <th>Mahasiswa</th>
                <th>Kategori</th>
                <th>Status Tiket</th>
                <th>Waktu Check-in</th>
              </tr>
            </thead>
            <tbody>
              ${registrations
                .map(
                  (r) => `
                <tr>
                  <td class="sah-mono" style="font-weight:700;">${escapeHtml(r.ticket_code || '-')}</td>
                  <td>
                    <p style="font-weight:700;">${escapeHtml(r.participant_name)}</p>
                    <p class="sah-text-xs sah-text-muted">${escapeHtml(r.participant_nim)} &middot; ${escapeHtml(r.prodi)}</p>
                  </td>
                  <td class="sah-text-xs">${escapeHtml(r.category_tier)}</td>
                  <td>${window.SAHUI.renderStatusBadge(r.ticket_status || r.registration_status)}</td>
                  <td class="sah-text-xs sah-tabular">${r.checked_in_at ? formatDateTimeId(r.checked_in_at) : '-'}</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    } catch (err) {
      body.innerHTML = window.SAHUI.renderErrorState({
        title: 'Gagal Memuat Peserta',
        description: err.message,
      });
    }
  }

  function exportLogsCsv() {
    if (recentLogs.length === 0) {
      window.SAHUtils.showToast('Belum ada log presensi untuk diekspor.', 'warning');
      return;
    }
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    let csv = 'Waktu_CheckIn,Kode_Tiket,Nama_Peserta,NIM,Event,Gate,Petugas\n';
    recentLogs.forEach((l) => {
      csv += [
        esc(l.checked_in_at),
        esc(l.ticket_code),
        esc(l.participant_name),
        esc(l.participant_nim),
        esc(l.event_title),
        esc(l.gate_name),
        esc(l.officer_name),
      ].join(',') + '\n';
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'sah-attendance-logs.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  document.addEventListener('DOMContentLoaded', () => {
    currentAdmin = window.SAHAPI.auth.requireRole('admin');
    if (!currentAdmin) return;

    window.SAHUI.initSidebarDrawer();
    window.SAHShell.bindLogoutButtons(document);

    document.getElementById('adminSidebarName').textContent = currentAdmin.name;
    document.getElementById('adminSidebarSub').textContent = `${currentAdmin.nim_nip} · Administrator`;

    document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchAdminTab(btn.dataset.adminTab));
    });
    document.querySelectorAll('[data-admin-jump]').forEach((btn) => {
      btn.addEventListener('click', () => switchAdminTab(btn.dataset.adminJump));
    });

    document.getElementById('btnRefreshAdmin').addEventListener('click', loadOverview);
    document.getElementById('btnAdminNewEvent').addEventListener('click', () => openEventModal(null));
    document.getElementById('btnAdminNewEventTab').addEventListener('click', () => openEventModal(null));
    document.getElementById('btnCloseAdminEventModal').addEventListener('click', () => document.getElementById('adminEventModal').classList.add('is-hidden'));
    document.getElementById('btnCancelAdminEvent').addEventListener('click', () => document.getElementById('adminEventModal').classList.add('is-hidden'));

    document.querySelectorAll('#adminEventStatusTabs [data-evfilter]').forEach((tab) => {
      tab.addEventListener('click', () => {
        eventStatusFilter = tab.dataset.evfilter || 'ALL';
        document.querySelectorAll('#adminEventStatusTabs [data-evfilter]').forEach((el) => el.classList.toggle('is-active', el === tab));
        renderEventsTable();
      });
    });

    document.getElementById('adminEventForm').addEventListener('submit', async (event) => {
      event.preventDefault();
      const btn = document.getElementById('btnSaveAdminEvent');
      const editId = document.getElementById('admEvId').value;
      const payload = {
        title: document.getElementById('admEvTitle').value.trim(),
        category: document.getElementById('admEvCategory').value,
        organizer: document.getElementById('admEvOrganizer').value.trim(),
        event_date: document.getElementById('admEvDate').value,
        start_time: document.getElementById('admEvStart').value,
        end_time: document.getElementById('admEvEnd').value,
        location: document.getElementById('admEvLocation').value.trim(),
        quota: Number(document.getElementById('admEvQuota').value),
        skk_points: document.getElementById('admEvSkk').value.trim(),
        banner_url: document.getElementById('admEvBanner').value.trim(),
        description: document.getElementById('admEvDesc').value.trim(),
      };

      setButtonLoading(btn, true, 'Menyimpan...');
      try {
        if (editId) {
          await window.SAHAPI.events.update(editId, payload);
          window.SAHUtils.showToast('Data event berhasil diperbarui.', 'success');
        } else {
          await window.SAHAPI.events.create(payload);
          window.SAHUtils.showToast('Event baru berhasil dibuat dan dipublikasikan (ON).', 'success');
        }
        document.getElementById('adminEventModal').classList.add('is-hidden');
        loadOverview();
      } catch (err) {
        window.SAHUtils.showToast(err.message, 'error');
      } finally {
        setButtonLoading(btn, false);
      }
    });

    // Committee assignment events
    document.getElementById('committeeEventSelect').addEventListener('change', loadCommitteeForSelectedEvent);
    document.getElementById('assignCommitteeForm').addEventListener('submit', async (event) => {
      event.preventDefault();
      const evId = Number(document.getElementById('committeeEventSelect').value || 0);
      const userId = document.getElementById('committeeCandidateSelect').value;
      if (!evId || !userId) {
        window.SAHUtils.showToast('Pilih event dan akun panitia terlebih dahulu.', 'warning');
        return;
      }
      const btn = document.getElementById('btnAssignCommittee');
      setButtonLoading(btn, true, 'Menugaskan...');
      try {
        await window.SAHAPI.admin.assignCommittee(evId, userId);
        window.SAHUtils.showToast('Panitia berhasil ditugaskan ke event.', 'success');
        loadCommitteeForSelectedEvent();
        loadOverview();
      } catch (err) {
        window.SAHUtils.showToast(err.message, 'error');
      } finally {
        setButtonLoading(btn, false);
      }
    });

    // Users management
    document.getElementById('adminUserSearchInput').addEventListener('input', debounce(loadUsers, 300));
    document.querySelectorAll('#adminUserRoleTabs [data-rolefilter]').forEach((tab) => {
      tab.addEventListener('click', () => {
        userRoleFilter = tab.dataset.rolefilter || '';
        document.querySelectorAll('#adminUserRoleTabs [data-rolefilter]').forEach((el) => el.classList.toggle('is-active', el === tab));
        loadUsers();
      });
    });

    document.getElementById('btnOpenNewUserModal').addEventListener('click', () => openUserModal(null));
    document.getElementById('btnCloseAdminUserModal').addEventListener('click', () => document.getElementById('adminUserModal').classList.add('is-hidden'));
    document.getElementById('btnCancelAdminUser').addEventListener('click', () => document.getElementById('adminUserModal').classList.add('is-hidden'));

    document.getElementById('adminUserForm').addEventListener('submit', async (event) => {
      event.preventDefault();
      const btn = document.getElementById('btnSaveAdminUser');
      const editId = document.getElementById('admUserEditId').value;

      setButtonLoading(btn, true, 'Menyimpan...');
      try {
        if (editId) {
          await window.SAHAPI.admin.updateUser(editId, {
            name: document.getElementById('admUserName').value.trim(),
            role: document.getElementById('admUserRole').value,
            prodi: document.getElementById('admUserProdi').value.trim(),
            phone: document.getElementById('admUserPhone').value.trim(),
            is_active: document.getElementById('admUserActive').value === 'true',
          });
          window.SAHUtils.showToast('Akun pengguna berhasil diperbarui.', 'success');
        } else {
          await window.SAHAPI.admin.createUser({
            name: document.getElementById('admUserName').value.trim(),
            nim_nip: document.getElementById('admUserNim').value.trim(),
            email: document.getElementById('admUserEmail').value.trim(),
            role: document.getElementById('admUserRole').value,
            prodi: document.getElementById('admUserProdi').value.trim(),
            phone: document.getElementById('admUserPhone').value.trim(),
            password: document.getElementById('admUserPassword').value,
          });
          window.SAHUtils.showToast('Pengguna baru berhasil ditambahkan.', 'success');
        }
        document.getElementById('adminUserModal').classList.add('is-hidden');
        loadUsers();
        loadOverview();
      } catch (err) {
        window.SAHUtils.showToast(err.message, 'error');
      } finally {
        setButtonLoading(btn, false);
      }
    });

    // Registrations viewer modal
    document.getElementById('btnCloseAdminRegModal').addEventListener('click', () => document.getElementById('adminRegModal').classList.add('is-hidden'));
    document.getElementById('btnOkAdminRegModal').addEventListener('click', () => document.getElementById('adminRegModal').classList.add('is-hidden'));

    // Export logs
    document.getElementById('btnExportAdminLogs').addEventListener('click', exportLogsCsv);

    loadOverview();
  });
})(window, document);
