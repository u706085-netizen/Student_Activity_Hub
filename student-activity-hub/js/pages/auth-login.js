/**
 * Login Page Controller (Mahasiswa, Panitia, Admin) — Student Activity Hub (SAH)
 */
(function (window, document) {
  'use strict';

  const ROLE_UI_CONFIG = {
    mahasiswa: {
      heading: 'Login Mahasiswa',
      sub: 'Masuk menggunakan akun mahasiswa untuk menjelajahi event dan mengelola e-ticket Anda.',
      aside: 'Masuk dengan akun Mahasiswa untuk menemukan kegiatan kampus, mendaftar event, dan mengakses e-ticket resmi Anda.',
      label: 'Email Mahasiswa',
      placeholder: 'demo@studentactivityhub.com',
      button: 'Masuk Sebagai Mahasiswa',
      showDemo: true,
      showRegister: true,
      staffNotice: '',
    },
    panitia: {
      heading: 'Login Panitia Event',
      sub: 'Masuk dengan akun panitia resmi untuk validasi tiket dan pengelolaan event penugasan.',
      aside: 'Portal khusus Panitia Pelaksana untuk memvalidasi kode unik peserta dan memantau kehadiran pada event yang ditugaskan.',
      label: 'Email Panitia',
      placeholder: 'panitia@ibikosgoro1957.ac.id',
      button: 'Masuk ke Dashboard Panitia',
      showDemo: false,
      showRegister: false,
      staffNotice: 'Akun Panitia dibuat dan ditugaskan ke event oleh Administrator Kemahasiswaan (tidak tersedia pendaftaran publik).',
    },
    admin: {
      heading: 'Login Administrator',
      sub: 'Masuk dengan akun Administrator Kemahasiswaan untuk mengelola sistem, event, dan pengguna.',
      aside: 'Konsol Administrator Kemahasiswaan IBI Kosgoro 1957 untuk otorisasi event, manajemen pengguna, dan penugasan panitia.',
      label: 'Email Administrator',
      placeholder: 'admin@ibikosgoro1957.ac.id',
      button: 'Masuk ke Dashboard Admin',
      showDemo: false,
      showRegister: false,
      staffNotice: 'Akses Administrator hanya tersedia bagi akun resmi Direktorat Kemahasiswaan yang telah diprovisioning.',
    },
  };

  let activePortalRole = 'mahasiswa';

  function redirectIfAuthenticated() {
    const user = window.SAHAPI.auth.getUser();
    const token = window.SAHAPI.auth.getToken();
    if (!user || !token) return false;

    const params = new URLSearchParams(window.location.search);
    const redirect = params.get('redirect');
    if (redirect && redirect.startsWith(window.location.origin)) {
      window.location.href = redirect;
      return true;
    }

    window.location.href = window.SAHAPI.getAppUrl(window.SAHAPI.getDashboardPathByRole(user.role));
    return true;
  }

  function showFormError(message) {
    const alert = document.getElementById('loginErrorAlert');
    const text = document.getElementById('loginErrorText');
    if (!alert || !text) return;
    if (!message) {
      alert.classList.add('is-hidden');
      text.textContent = '';
      return;
    }
    text.textContent = message;
    alert.classList.remove('is-hidden');
  }

  function selectLoginRole(role) {
    if (!ROLE_UI_CONFIG[role]) return;
    activePortalRole = role;
    const cfg = ROLE_UI_CONFIG[role];

    document.querySelectorAll('#loginRoleTabs [data-login-role]').forEach((tab) => {
      const isSelected = tab.dataset.loginRole === role;
      tab.classList.toggle('is-active', isSelected);
      tab.setAttribute('aria-selected', isSelected ? 'true' : 'false');
    });

    document.getElementById('loginPortalHeading').textContent = cfg.heading;
    document.getElementById('loginPortalSub').textContent = cfg.sub;
    document.getElementById('asideRoleDescription').textContent = cfg.aside;
    document.getElementById('loginIdentifierLabel').textContent = cfg.label;
    document.getElementById('loginIdentifier').placeholder = cfg.placeholder;
    document.getElementById('btnLoginSubmit').textContent = cfg.button;

    document.getElementById('demoAccountBox').classList.toggle('is-hidden', !cfg.showDemo);
    document.getElementById('studentRegisterHint').classList.toggle('is-hidden', !cfg.showRegister);

    const staffNoticeBox = document.getElementById('staffProvisionNotice');
    if (cfg.staffNotice) {
      document.getElementById('staffProvisionText').textContent = cfg.staffNotice;
      staffNoticeBox.classList.remove('is-hidden');
    } else {
      staffNoticeBox.classList.add('is-hidden');
    }

    showFormError('');
  }

  document.addEventListener('DOMContentLoaded', () => {
    window.SAHShell.renderTopHeader('');
    window.SAHShell.renderFooter();

    if (redirectIfAuthenticated()) return;

    const params = new URLSearchParams(window.location.search);
    const roleParam = params.get('role');
    if (roleParam && ROLE_UI_CONFIG[roleParam]) {
      selectLoginRole(roleParam);
    } else {
      selectLoginRole('mahasiswa');
    }

    document.querySelectorAll('#loginRoleTabs [data-login-role]').forEach((tab) => {
      tab.addEventListener('click', () => selectLoginRole(tab.dataset.loginRole));
    });

    const form = document.getElementById('loginForm');
    const identifierInput = document.getElementById('loginIdentifier');
    const passwordInput = document.getElementById('loginPassword');
    const toggleBtn = document.getElementById('toggleLoginPassword');
    const submitBtn = document.getElementById('btnLoginSubmit');
    const useDemoBtn = document.getElementById('btnUseDemoAccount');

    if (useDemoBtn) {
      useDemoBtn.addEventListener('click', () => {
        selectLoginRole('mahasiswa');
        identifierInput.value = 'demo@studentactivityhub.com';
        passwordInput.value = 'SAHdemo2026!';
        window.SAHUtils.showToast('Kredensial akun demo Mahasiswa telah diisikan. Klik tombol Masuk untuk autentikasi.', 'info');
        submitBtn.focus();
      });
    }

    if (toggleBtn && passwordInput) {
      toggleBtn.addEventListener('click', () => {
        const isPw = passwordInput.type === 'password';
        passwordInput.type = isPw ? 'text' : 'password';
        toggleBtn.textContent = isPw ? 'Sembunyikan' : 'Lihat';
      });
    }

    if (form) {
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        showFormError('');

        const identifier = identifierInput.value.trim();
        const password = passwordInput.value;

        if (!identifier || !password.trim()) {
          showFormError('Email dan kata sandi wajib diisi.');
          return;
        }

        window.SAHUtils.setButtonLoading(submitBtn, true, 'Mengautentikasi...');

        try {
          const res = await window.SAHAPI.auth.login(identifier, password, activePortalRole);
          window.SAHUtils.showToast('Login berhasil! Mengalihkan ke dashboard Anda...', 'success');

          const redirect = params.get('redirect');
          const roleTarget = window.SAHAPI.getAppUrl(window.SAHAPI.getDashboardPathByRole(res.data.user.role));

          window.setTimeout(() => {
            if (redirect && redirect.startsWith(window.location.origin)) {
              window.location.href = redirect;
            } else {
              window.location.href = roleTarget;
            }
          }, 450);
        } catch (err) {
          showFormError(err.message);
          window.SAHUtils.setButtonLoading(submitBtn, false);
        }
      });
    }
  });
})(window, document);
