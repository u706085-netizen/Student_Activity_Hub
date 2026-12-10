/**
 * Profil Pengguna Controller — Student Activity Hub (SAH)
 */
(function (window, document) {
  'use strict';

  const { escapeHtml, formatDateTimeId, setButtonLoading } = window.SAHUtils;

  function renderProfileSummary(summary, role) {
    if (role === 'mahasiswa') {
      return `
        <div class="sah-grid-3">
          <div class="sah-kpi-card">
            <span class="sah-kpi-card__label">Tiket Aktif</span>
            <span class="sah-kpi-card__value">${Number(summary.active_tickets || 0)}</span>
          </div>
          <div class="sah-kpi-card">
            <span class="sah-kpi-card__label">Total Registrasi</span>
            <span class="sah-kpi-card__value">${Number(summary.total_registrations || 0)}</span>
          </div>
          <div class="sah-kpi-card">
            <span class="sah-kpi-card__label">Presensi Hadir</span>
            <span class="sah-kpi-card__value">${Number(summary.attended_events || 0)}</span>
          </div>
        </div>
      `;
    }
    if (role === 'panitia') {
      return `
        <div class="sah-grid-2">
          <div class="sah-kpi-card">
            <span class="sah-kpi-card__label">Event Penugasan</span>
            <span class="sah-kpi-card__value">${Number(summary.assigned_events || 0)}</span>
          </div>
          <div class="sah-kpi-card">
            <span class="sah-kpi-card__label">Total Check-in Divalidasi</span>
            <span class="sah-kpi-card__value">${Number(summary.total_checkins_handled || 0)}</span>
          </div>
        </div>
      `;
    }
    return `
      <div class="sah-grid-2">
        <div class="sah-kpi-card">
          <span class="sah-kpi-card__label">Event Aktif (ON)</span>
          <span class="sah-kpi-card__value">${Number(summary.active_events || 0)}</span>
        </div>
        <div class="sah-kpi-card">
          <span class="sah-kpi-card__label">Menunggu Verifikasi</span>
          <span class="sah-kpi-card__value">${Number(summary.pending_events || 0)}</span>
        </div>
      </div>
    `;
  }

  function renderProfileForm(profileData) {
    const area = document.getElementById('profileContentArea');
    const u = profileData.user;
    const summary = profileData.summary || {};
    const initials = window.SAHShell.getInitials(u.name);

    area.innerHTML = `
      <div class="sah-stack-lg">
        <!-- Identity Overview Card -->
        <section class="sah-card sah-card--pad-lg sah-row--between sah-row--wrap">
          <div class="sah-row" style="gap:16px;">
            <span class="sah-avatar sah-avatar--lg">${escapeHtml(initials)}</span>
            <div class="sah-stack-xs">
              <div class="sah-row sah-row--wrap" style="gap:8px;">
                <h2 class="sah-h2">${escapeHtml(u.name)}</h2>
                ${window.SAHUI.renderStatusBadge(u.role)}
              </div>
              <p class="sah-text-sm sah-text-muted">
                <span class="sah-mono">${escapeHtml(u.nim_nip)}</span> &middot; ${escapeHtml(u.email)}
              </p>
              <p class="sah-text-xs sah-text-muted">Terdaftar sejak: ${formatDateTimeId(u.created_at)}</p>
            </div>
          </div>
        </section>

        ${renderProfileSummary(summary, u.role)}

        <!-- Edit Form -->
        <form id="profileUpdateForm" class="sah-card sah-card--pad-lg sah-stack-lg" novalidate>
          <div class="sah-stack-xs">
            <span class="sah-kicker">Informasi Dasar</span>
            <h2 class="sah-h2">Perbarui Profil</h2>
          </div>

          <div id="profileAlertBox" class="sah-alert sah-alert--danger is-hidden" role="alert">
            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
            <span id="profileAlertText"></span>
          </div>

          <div class="sah-grid-2">
            <div class="sah-field">
              <label for="profName" class="sah-label">Nama Lengkap *</label>
              <input type="text" id="profName" class="sah-input" required value="${escapeHtml(u.name)}">
            </div>

            <div class="sah-field">
              <label for="profNim" class="sah-label">NIM / NIP <span class="sah-label__hint">Tetap</span></label>
              <input type="text" id="profNim" class="sah-input sah-mono" disabled value="${escapeHtml(u.nim_nip)}">
            </div>

            <div class="sah-field">
              <label for="profEmail" class="sah-label">Email Kampus <span class="sah-label__hint">Tetap</span></label>
              <input type="email" id="profEmail" class="sah-input" disabled value="${escapeHtml(u.email)}">
            </div>

            <div class="sah-field">
              <label for="profProdi" class="sah-label">Program Studi / Unit</label>
              <input type="text" id="profProdi" class="sah-input" value="${escapeHtml(u.prodi || '')}">
            </div>

            <div class="sah-field">
              <label for="profPhone" class="sah-label">No. Telepon / WhatsApp</label>
              <input type="tel" id="profPhone" class="sah-input" placeholder="08xxxxxxxxxx" value="${escapeHtml(u.phone || '')}">
            </div>
          </div>

          <hr class="sah-divider">

          <div class="sah-stack-xs">
            <span class="sah-kicker">Keamanan (Opsional)</span>
            <h3 class="sah-h3">Ubah Kata Sandi</h3>
            <p class="sah-text-xs sah-text-muted">Biarkan kosong apabila Anda tidak ingin mengganti kata sandi saat ini.</p>
          </div>

          <div class="sah-grid-3">
            <div class="sah-field">
              <label for="profCurPw" class="sah-label">Kata Sandi Saat Ini</label>
              <input type="password" id="profCurPw" class="sah-input" autocomplete="current-password" placeholder="••••••••">
            </div>
            <div class="sah-field">
              <label for="profNewPw" class="sah-label">Kata Sandi Baru</label>
              <input type="password" id="profNewPw" class="sah-input" autocomplete="new-password" placeholder="Min. 8 karakter">
            </div>
            <div class="sah-field">
              <label for="profConfirmPw" class="sah-label">Konfirmasi Sandi Baru</label>
              <input type="password" id="profConfirmPw" class="sah-input" autocomplete="new-password" placeholder="Ulangi sandi baru">
            </div>
          </div>

          <div class="sah-row--between sah-row--wrap" style="padding-top:8px;">
            <button type="button" data-sah-logout class="sah-btn sah-btn--danger-outline sah-btn--sm">Keluar Sesi</button>
            <button type="submit" id="btnSaveProfile" class="sah-btn sah-btn--primary">Simpan Perubahan</button>
          </div>
        </form>
      </div>
    `;

    window.SAHShell.bindLogoutButtons(area);

    const form = document.getElementById('profileUpdateForm');
    const saveBtn = document.getElementById('btnSaveProfile');
    const alertBox = document.getElementById('profileAlertBox');
    const alertText = document.getElementById('profileAlertText');

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      alertBox.classList.add('is-hidden');

      const name = document.getElementById('profName').value.trim();
      const prodi = document.getElementById('profProdi').value.trim();
      const phone = document.getElementById('profPhone').value.trim();
      const currentPassword = document.getElementById('profCurPw').value;
      const newPassword = document.getElementById('profNewPw').value;
      const confirmPassword = document.getElementById('profConfirmPw').value;

      if (!name) {
        alertText.textContent = 'Nama lengkap wajib diisi.';
        alertBox.classList.remove('is-hidden');
        return;
      }

      if (newPassword !== '') {
        if (!currentPassword) {
          alertText.textContent = 'Masukkan kata sandi saat ini untuk mengubah kata sandi.';
          alertBox.classList.remove('is-hidden');
          return;
        }
        if (newPassword.length < 8) {
          alertText.textContent = 'Kata sandi baru minimal 8 karakter.';
          alertBox.classList.remove('is-hidden');
          return;
        }
        if (newPassword !== confirmPassword) {
          alertText.textContent = 'Konfirmasi kata sandi baru tidak cocok.';
          alertBox.classList.remove('is-hidden');
          return;
        }
      }

      setButtonLoading(saveBtn, true, 'Menyimpan...');
      try {
        await window.SAHAPI.profile.update({
          name,
          prodi,
          phone,
          current_password: currentPassword,
          new_password: newPassword,
        });
        window.SAHUtils.showToast('Profil berhasil diperbarui.', 'success');
        window.SAHShell.renderTopHeader('profile');
        loadProfile();
      } catch (err) {
        alertText.textContent = err.message;
        alertBox.classList.remove('is-hidden');
        setButtonLoading(saveBtn, false);
      }
    });
  }

  async function loadProfile() {
    const area = document.getElementById('profileContentArea');
    area.innerHTML = window.SAHUI.renderLoadingInline('Memuat profil pengguna...');

    try {
      const res = await window.SAHAPI.profile.get();
      renderProfileForm(res.data);
    } catch (err) {
      area.innerHTML = window.SAHUI.renderErrorState({
        title: 'Gagal Memuat Profil',
        description: err.message,
        retryAttr: 'data-retry-profile',
      });
      const retry = area.querySelector('[data-retry-profile]');
      if (retry) retry.addEventListener('click', loadProfile);
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const user = window.SAHAPI.auth.requireAuth(true);
    if (!user) return;

    window.SAHShell.renderTopHeader('profile');
    window.SAHShell.renderStudentBottomNav('profile');
    window.SAHShell.renderFooter();

    const backBtn = document.getElementById('profileBackDashBtn');
    if (backBtn) {
      backBtn.href = window.SAHAPI.getAppUrl(window.SAHAPI.getDashboardPathByRole(user.role));
    }

    loadProfile();
  });
})(window, document);
