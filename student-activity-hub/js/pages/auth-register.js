/**
 * Register Page Controller — Student Activity Hub (SAH)
 */
(function (window, document) {
  'use strict';

  function showError(msg) {
    const box = document.getElementById('registerErrorAlert');
    const txt = document.getElementById('registerErrorText');
    if (!box || !txt) return;
    if (!msg) {
      box.classList.add('is-hidden');
      txt.textContent = '';
      return;
    }
    txt.textContent = msg;
    box.classList.remove('is-hidden');
  }

  document.addEventListener('DOMContentLoaded', () => {
    window.SAHShell.renderTopHeader('');
    window.SAHShell.renderFooter();

    const existingUser = window.SAHAPI.auth.getUser();
    if (existingUser && window.SAHAPI.auth.getToken()) {
      window.location.href = window.SAHAPI.getAppUrl(window.SAHAPI.getDashboardPathByRole(existingUser.role));
      return;
    }

    const form = document.getElementById('registerForm');
    const submitBtn = document.getElementById('btnRegSubmit');

    if (form) {
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        showError('');

        const name = document.getElementById('regName').value.trim();
        const nimNip = document.getElementById('regNim').value.trim();
        const prodi = document.getElementById('regProdi').value;
        const email = document.getElementById('regEmail').value.trim();
        const phone = document.getElementById('regPhone').value.trim();
        const password = document.getElementById('regPass').value;
        const confirmPassword = document.getElementById('regPassConfirm').value;

        if (!name || !nimNip || !email || !password) {
          showError('Nama lengkap, NIM, email kampus, dan kata sandi wajib diisi.');
          return;
        }

        if (password.length < 8) {
          showError('Kata sandi minimal 8 karakter.');
          return;
        }

        if (password !== confirmPassword) {
          showError('Konfirmasi kata sandi tidak cocok.');
          return;
        }

        window.SAHUtils.setButtonLoading(submitBtn, true, 'Mendaftarkan Akun...');

        try {
          await window.SAHAPI.auth.register({
            name,
            nim_nip: nimNip,
            prodi,
            email,
            phone,
            password,
          });
          window.SAHUtils.showToast('Akun mahasiswa berhasil dibuat! Mengalihkan ke Dashboard...', 'success');
          window.setTimeout(() => {
            window.location.href = window.SAHAPI.getAppUrl('pages/mahasiswa/dashboard.html');
          }, 600);
        } catch (err) {
          showError(err.message);
          window.SAHUtils.setButtonLoading(submitBtn, false);
        }
      });
    }
  });
})(window, document);
