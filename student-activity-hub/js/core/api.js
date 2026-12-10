/**
 * Student Activity Hub (SAH) — Unified REST API Client & Supabase Auth Session Manager
 * Tanpa hardcoded credentials atau service_role key di frontend.
 */
(function (window) {
  'use strict';

  function resolveAppBaseUrl() {
    if (window.location.protocol === 'file:') {
      return 'http://localhost:8000';
    }
    const scriptTag = document.querySelector('script[src*="js/core/api.js"]');
    if (scriptTag) {
      const resolved = new URL(scriptTag.getAttribute('src'), window.location.href).href;
      return resolved.replace(/\/js\/core\/api\.js(\?.*)?$/, '');
    }
    return window.location.origin;
  }

  const APP_BASE = resolveAppBaseUrl();
  const API_BASE = `${APP_BASE}/api`;

  const TOKEN_KEY = 'sah_supabase_token_v1';
  const REFRESH_KEY = 'sah_supabase_refresh_v1';
  const USER_KEY = 'sah_user_v1';

  let refreshPromise = null;

  function getAppUrl(relPath = '') {
    const clean = String(relPath || '').replace(/^\/+/, '');
    if (window.location.protocol === 'file:') {
      const rootPrefix = (document.body && document.body.dataset.root) || '.';
      return clean ? `${rootPrefix}/${clean}` : `${rootPrefix}/index.html`;
    }
    return clean ? `${APP_BASE}/${clean}` : `${APP_BASE}/index.html`;
  }

  function getDashboardPathByRole(role) {
    if (role === 'admin') return 'pages/admin/dashboard.html';
    if (role === 'panitia') return 'pages/panitia/dashboard.html';
    return 'pages/mahasiswa/dashboard.html';
  }

  async function tryRefreshSession() {
    const refreshToken = localStorage.getItem(REFRESH_KEY);
    if (!refreshToken) return false;
    if (refreshPromise) return refreshPromise;

    refreshPromise = (async () => {
      try {
        const res = await fetch(`${API_BASE}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ refresh_token: refreshToken }),
        });
        const payload = await res.json().catch(() => null);
        if (!res.ok || !payload || !payload.success || !payload.data || !payload.data.token) {
          return false;
        }
        SAHAPI.auth.setSession(payload.data.token, payload.data.user, payload.data.refresh_token);
        return true;
      } catch {
        return false;
      } finally {
        refreshPromise = null;
      }
    })();

    return refreshPromise;
  }

  async function request(endpoint, options = {}, _retried = false) {
    const url = `${API_BASE}${endpoint}`;
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(options.headers || {}),
    };

    const token = localStorage.getItem(TOKEN_KEY);
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    try {
      const response = await fetch(url, {
        ...options,
        headers,
      });

      const rawText = await response.text();
      let payload = null;
      let parseFailed = false;

      if (rawText && rawText.trim() !== '') {
        try {
          payload = JSON.parse(rawText);
        } catch {
          parseFailed = true;
        }
      }

      if (!response.ok) {
        if (response.status === 401 && !endpoint.startsWith('/auth/') && !_retried) {
          const refreshed = await tryRefreshSession();
          if (refreshed) {
            return await request(endpoint, options, true);
          }
        }

        if (response.status === 401 && !endpoint.startsWith('/auth/')) {
          SAHAPI.auth.clearSession();
          if (window.SAHUtils) {
            window.SAHUtils.showToast('Sesi Anda telah berakhir. Silakan masuk kembali.', 'error');
          }
          const currentUrl = encodeURIComponent(window.location.href);
          window.setTimeout(() => {
            window.location.href = `${getAppUrl('login.html')}?redirect=${currentUrl}`;
          }, 800);
        }

        const fallbackMsg = parseFailed
          ? `Respons server tidak valid (bukan JSON) [HTTP ${response.status}].`
          : `Terjadi kesalahan server (HTTP ${response.status}).`;
        const message = (payload && typeof payload === 'object' && payload.message) || fallbackMsg;
        const error = new Error(message);
        error.status = response.status;
        error.data = payload;
        throw error;
      }

      if (parseFailed || !payload || typeof payload !== 'object') {
        const invalidErr = new Error(
          rawText && rawText.trim() !== ''
            ? `Respons backend tidak berformat JSON yang valid (HTTP ${response.status}).`
            : `Backend mengembalikan respons kosong (HTTP ${response.status}).`
        );
        invalidErr.status = 502;
        invalidErr.rawBody = rawText;
        throw invalidErr;
      }

      if (payload.success === false) {
        const bizErr = new Error(payload.message || 'Permintaan ditolak oleh server.');
        bizErr.status = response.status;
        bizErr.data = payload;
        throw bizErr;
      }

      return payload;
    } catch (err) {
      if (err && (err.name === 'TypeError' || err instanceof TypeError)) {
        const netErr = new Error('Gagal terhubung ke server API Student Activity Hub. Periksa koneksi atau status server.');
        netErr.status = 503;
        throw netErr;
      }
      throw err;
    }
  }

  const SAHAPI = {
    appBase: APP_BASE,
    apiBase: API_BASE,
    getAppUrl,
    getDashboardPathByRole,

    auth: {
      getToken() {
        return localStorage.getItem(TOKEN_KEY);
      },
      getRefreshToken() {
        return localStorage.getItem(REFRESH_KEY);
      },
      getUser() {
        try {
          return JSON.parse(localStorage.getItem(USER_KEY)) || null;
        } catch {
          return null;
        }
      },
      isAuthenticated() {
        return Boolean(localStorage.getItem(TOKEN_KEY) && this.getUser());
      },
      setSession(token, user, refreshToken = null) {
        if (token) localStorage.setItem(TOKEN_KEY, token);
        if (refreshToken) localStorage.setItem(REFRESH_KEY, refreshToken);
        if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
      },
      clearSession() {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(REFRESH_KEY);
        localStorage.removeItem(USER_KEY);
      },
      async logout(redirectPath = 'index.html') {
        const token = this.getToken();
        if (token) {
          try {
            await fetch(`${API_BASE}/auth/logout`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
                Authorization: `Bearer ${token}`,
              },
            });
          } catch {
            // Tetap bersihkan session lokal meskipun network logout gagal
          }
        }
        this.clearSession();
        if (window.SAHUtils) {
          window.SAHUtils.showToast('Anda telah keluar dari sesi Student Activity Hub.', 'info');
        }
        window.setTimeout(() => {
          window.location.href = getAppUrl(redirectPath);
        }, 400);
      },
      /**
       * Verifikasi session dan role langsung ke database backend (/api/auth/me),
       * bukan hanya mempercayai nilai role di localStorage.
       */
      async verifySessionAndRole(allowedRoles = []) {
        const token = this.getToken();
        if (!token) {
          this.clearSession();
          const target = encodeURIComponent(window.location.href);
          window.location.href = `${getAppUrl('login.html')}?redirect=${target}`;
          return null;
        }

        try {
          const res = await request('/auth/me');
          const liveUser = res && res.data ? res.data.user : null;
          if (!liveUser) throw new Error('Sesi tidak valid.');

          this.setSession(this.getToken(), liveUser, this.getRefreshToken());
          const roles = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];
          if (roles.length > 0 && !roles.includes(liveUser.role)) {
            if (window.SAHUtils) {
              window.SAHUtils.showToast(
                `Akses ditolak. Peran Anda (${liveUser.role}) tidak diizinkan mengakses halaman ini.`,
                'error'
              );
            }
            window.setTimeout(() => {
              window.location.href = getAppUrl(getDashboardPathByRole(liveUser.role));
            }, 650);
            return null;
          }
          return liveUser;
        } catch (err) {
          if (err.status === 401 || err.status === 403) {
            this.clearSession();
            const target = encodeURIComponent(window.location.href);
            window.location.href = `${getAppUrl('login.html')}?redirect=${target}`;
          }
          return null;
        }
      },
      requireAuth(redirectToLogin = true) {
        const user = this.getUser();
        const token = this.getToken();
        if (!token || !user) {
          if (redirectToLogin) {
            const target = encodeURIComponent(window.location.href);
            window.location.href = `${getAppUrl('login.html')}?redirect=${target}`;
          }
          return null;
        }
        // Sinkronisasi asinkron role & status live dari database
        this.verifySessionAndRole([]);
        return user;
      },
      requireRole(allowedRoles = []) {
        const user = this.getUser();
        const token = this.getToken();
        if (!token || !user) {
          const target = encodeURIComponent(window.location.href);
          window.location.href = `${getAppUrl('login.html')}?redirect=${target}`;
          return null;
        }

        const roles = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];
        if (roles.length > 0 && !roles.includes(user.role)) {
          if (window.SAHUtils) {
            window.SAHUtils.showToast(
              `Akses ditolak. Anda dialihkan ke dashboard sesuai peran (${user.role}).`,
              'error'
            );
          }
          window.setTimeout(() => {
            window.location.href = getAppUrl(getDashboardPathByRole(user.role));
          }, 650);
          return null;
        }

        // Pastikan role tetap diverifikasi terhadap server/database (anti-tamper localStorage)
        this.verifySessionAndRole(roles);
        return user;
      },
      async login(emailOrNim, password, portalRole = '') {
        const body = { email_or_nim: emailOrNim, password };
        if (portalRole) body.portal_role = portalRole;
        const res = await request('/auth/login', {
          method: 'POST',
          body: JSON.stringify(body),
        });
        if (!res || res.success !== true || !res.data || !res.data.token || !res.data.user) {
          const msg = res && res.success === false && res.message
            ? res.message
            : 'Login gagal: data sesi atau profil pengguna tidak lengkap dari server.';
          throw new Error(msg);
        }
        this.setSession(res.data.token, res.data.user, res.data.refresh_token);
        return res;
      },
      async register(payload) {
        const res = await request('/auth/register', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        if (!res || res.success !== true || !res.data || !res.data.token || !res.data.user) {
          const msg = res && res.success === false && res.message
            ? res.message
            : 'Registrasi gagal: data sesi atau profil tidak diterima lengkap dari server.';
          throw new Error(msg);
        }
        this.setSession(res.data.token, res.data.user, res.data.refresh_token);
        return res;
      },
    },

    profile: {
      async get() {
        return await request('/user/profile');
      },
      async update(payload) {
        const res = await request('/user/profile', {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        if (res.success && res.data && res.data.user) {
          SAHAPI.auth.setSession(SAHAPI.auth.getToken(), res.data.user, SAHAPI.auth.getRefreshToken());
        }
        return res;
      },
    },

    events: {
      async getAll({ category = '', q = '', openOnly = false } = {}) {
        const params = new URLSearchParams();
        if (category && category !== 'ALL') params.append('category', category);
        if (q) params.append('q', q);
        if (openOnly) params.append('open_only', '1');
        const qs = params.toString() ? `?${params.toString()}` : '';
        return await request(`/events${qs}`);
      },
      async getById(id) {
        return await request(`/events/${Number(id)}`);
      },
      async create(payload) {
        return await request('/events', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      },
      async update(id, payload) {
        return await request(`/events/${Number(id)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      },
      async updateStatus(id, status) {
        return await request(`/events/${Number(id)}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        });
      },
      async remove(id) {
        return await request(`/events/${Number(id)}`, {
          method: 'DELETE',
        });
      },
    },

    tickets: {
      async register(eventId, categoryTier = 'Reguler Mahasiswa') {
        return await request(`/events/${Number(eventId)}/register`, {
          method: 'POST',
          body: JSON.stringify({ category_tier: categoryTier }),
        });
      },
      async getMyTickets(status = 'all') {
        const qs = status && status !== 'all' ? `?status=${encodeURIComponent(status)}` : '';
        return await request(`/user/tickets${qs}`);
      },
      async cancel(ticketId) {
        return await request(`/tickets/${Number(ticketId)}/cancel`, {
          method: 'POST',
        });
      },
    },

    gate: {
      async getAssignedEvents() {
        return await request('/gate/events');
      },
      async getAttendances(eventId) {
        return await request(`/gate/events/${Number(eventId)}/attendances`);
      },
      async checkin(ticketCode, eventId, gateName = 'Gate Utama') {
        return await request('/gate/checkin', {
          method: 'POST',
          body: JSON.stringify({
            ticket_code: ticketCode,
            event_id: Number(eventId),
            gate_name: gateName,
          }),
        });
      },
    },

    admin: {
      async getOverview() {
        return await request('/admin/overview');
      },
      async getUsers({ role = '', q = '' } = {}) {
        const params = new URLSearchParams();
        if (role) params.append('role', role);
        if (q) params.append('q', q);
        const qs = params.toString() ? `?${params.toString()}` : '';
        return await request(`/admin/users${qs}`);
      },
      async createUser(payload) {
        return await request('/admin/users', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      },
      async updateUser(id, payload) {
        return await request(`/admin/users/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      },
      async getEventCommittee(eventId) {
        return await request(`/admin/events/${Number(eventId)}/committee`);
      },
      async assignCommittee(eventId, userId) {
        return await request(`/admin/events/${Number(eventId)}/committee`, {
          method: 'POST',
          body: JSON.stringify({ user_id: userId }),
        });
      },
      async removeCommittee(eventId, userId) {
        return await request(`/admin/events/${Number(eventId)}/committee/${encodeURIComponent(userId)}`, {
          method: 'DELETE',
        });
      },
      async getEventRegistrations(eventId) {
        return await request(`/admin/events/${Number(eventId)}/registrations`);
      },
    },
  };

  window.SAHAPI = SAHAPI;
})(window);
