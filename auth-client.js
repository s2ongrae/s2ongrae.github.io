/* ══════════════════════════════════════════════════════════════════════
   🔐 구글 원클릭 로그인(GIS) — 포털(index.html)과 회의실(room/)이 함께 쓰는 브라우저 도우미
   2026-12-01 · 설계: docs/GOOGLE_GIS_AUTH_SPEC.md §6 · §7 · §13

   이 파일이 하는 일
    1) 서버에 **열쇠 없이** 묻는 세 문을 감싼다 — auth_config · gis_login · gis_session
    2) 12시간 세션 토큰을 이 기기에만 둔다(localStorage 'portal_session') — 서버가 만료를 판정한다
    3) 서버가 준 access(역할·상태·남은 날)를 **화면이 그릴 모양**으로 바꾼다(state) — 판정은 서버 것
    4) GIS 버튼을 띄운다(render) — 클라이언트 ID 는 auth_config 가 준다. **코드에 값이 없다.**

   이 파일이 하지 않는 일 (일부러)
    · 권한을 스스로 정하지 않는다 — '쓸 수 있다/없다'의 최종 판정은 서버(SESSION_SCOPE·GisAuth.judge)다.
      여기 state() 는 **그 답을 화면 말로 옮기기만** 한다.
    · 메모·일정 같은 데이터를 만지지 않는다 — 화면(index.html · room/app.js)이 한다.
    · 이메일·이름·사진을 저장하지 않는다 — 이 기기에 남기는 것은 배지 문구·상태뿐이다.

   ※ 공개 저장소다: 클라이언트 ID·이메일·서버 주소를 여기에 쓰지 않는다(tools/privacy-guard.js).
   ══════════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';

  var URL_KEY = 'portal_server_url';       // 포털·회의실이 같이 쓰는 서버 주소(예전 그대로)
  var SESSION_KEY = 'portal_session';      // 구글 로그인 세션 토큰(12시간)
  var ACCESS_KEY = 'portal_access';        // 마지막으로 서버가 준 권한 → 배지·잠금 화면(오프라인에서도 남게)
  var GIS_SRC = 'https://accounts.google.com/gsi/client';
  var GIS_WAIT_MS = 8000;

  function e(code, message) {
    var x = new Error(message || code);
    x.code = code;
    return x;
  }
  function get(k) {
    try { var s = root.localStorage; return (s && s.getItem(k)) || ''; } catch (err) { return ''; }
  }
  function set(k, v) {
    try {
      var s = root.localStorage;
      if (!s) return;
      if (v) s.setItem(k, v); else s.removeItem(k);
    } catch (err) { /* 저장소가 막혀도 로그인은 계속 */ }
  }
  function num(v) { return isFinite(Number(v)) ? Number(v) : 0; }

  var GisClient = {
    URL_KEY: URL_KEY, SESSION_KEY: SESSION_KEY, ACCESS_KEY: ACCESS_KEY, GIS_SRC: GIS_SRC,

    // ── 이 기기에 남는 것 ─────────────────────────────
    url: function () { return String(get(URL_KEY)).trim(); },
    setUrl: function (u) { set(URL_KEY, String(u == null ? '' : u).trim()); },
    session: function () { return String(get(SESSION_KEY)).trim(); },
    clearSession: function () { set(SESSION_KEY, ''); set(ACCESS_KEY, ''); },

    /** 서버 access 를 이 기기에 남긴다 — 저장하는 것은 화면용 최소값(이메일·이름·사진 없음). */
    save: function (access) {
      var v = GisClient.state(access);
      set(ACCESS_KEY, JSON.stringify({
        tone: v.tone, label: v.label, message: v.message, badge: v.badge, status: v.status,
        is_admin: v.isAdmin, days_left: v.daysLeft, data_scope: v.dataScope, at: new Date().toISOString()
      }));
      return v;
    },
    /** 로그인 성공 한 번에 — 세션 토큰과 그때의 권한을 함께 남긴다. */
    saveSession: function (token, access) {
      set(SESSION_KEY, String(token || ''));
      return GisClient.save(access);
    },
    /** 마지막으로 받은 권한(화면을 열 때 서버를 부르기 전에 먼저 그린다). */
    cached: function () {
      var c = null;
      try { c = JSON.parse(get(ACCESS_KEY) || 'null'); } catch (err) { c = null; }
      if (!c || typeof c !== 'object') return null;
      return {
        tone: String(c.tone || 'none'), label: String(c.label || ''), message: String(c.message || ''),
        badge: String(c.badge || ''), status: String(c.status || 'none'), isAdmin: c.is_admin === true,
        allowed: c.data_scope === 'all', daysLeft: num(c.days_left), trialEndsAt: '', activeUntil: '',
        dataScope: String(c.data_scope || 'locked'), canApprove: c.data_scope === 'all'
      };
    },

    // ── 열쇠 없이 여는 세 문 ──────────────────────────
    /** GAS 와 같은 방식(text/plain + JSON)으로 보낸다 — 사전 요청(OPTIONS)이 없고 본문이 그대로 닿는다. */
    post: function (url, body) {
      var u = String(url || '').trim();
      if (!u) return Promise.reject(e('noconfig', '서버 주소가 없어요'));
      if (typeof root.fetch !== 'function') return Promise.reject(e('noconfig', '이 브라우저에서는 연결할 수 없어요'));
      return root.fetch(u, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify(body || {})
      }).then(function (r) {
        return r.json().catch(function () { throw e('bad_response', '서버 응답을 읽을 수 없어요'); });
      }).then(function (d) {
        if (!d || typeof d !== 'object') throw e('bad_response', '서버 응답을 읽을 수 없어요');
        return d;
      });
    },
    /** 로그인 화면이 클라이언트 ID·체험 일수를 먼저 읽는다(공개 값). */
    config: function (url) { return GisClient.post(url, { action: 'auth_config' }); },
    /** 구글이 서명한 ID 토큰 → 서버가 검증 → 세션. 토큰은 이 함수 밖으로 나가지 않는다. */
    login: function (url, credential) { return GisClient.post(url, { action: 'gis_login', credential: String(credential || '') }); },
    /** 화면을 열 때마다 권한을 다시 묻는다 — 정지·만료가 세션 수명보다 먼저 반영되게. */
    check: function (url, token) { return GisClient.post(url, { action: 'gis_session', token: String(token || '') }); },

    /** auth_config 응답 → 준비 상태. 클라이언트 ID 가 없으면 GIS 만 닫고 예전 키 로그인은 그대로. */
    gis: function (cfg) {
      var g = (cfg && cfg.gis) || {};
      return {
        ready: g.ready === true && !!String(g.client_id || ''),
        clientId: String(g.client_id || ''),
        reason: String(g.reason || ''),
        message: String(g.message || (g.ready === true ? '' : '구글 로그인을 쓸 수 없어요 — 관리자 키로 들어와 주세요.')),
        trialDays: num(cfg && cfg.trial_days) || 3,
        sessionHours: num(cfg && cfg.session_hours) || 12
      };
    },

    /**
     * 서버가 준 access → 화면이 그릴 판정.
     *  tone       : admin | trial | active | expired | blocked | none
     *  dataScope  : all(전부) | none(로그인은 됐지만 이 화면은 아직 안 열림) | locked(정지·만료)
     *  canApprove : 관리자 회원 승인 패널을 그릴 수 있는가
     *  ⚠️ 서버 SESSION_SCOPE 와 **같은 정책**이다: 포털 데이터(메모·일정·오더)는 관리자 역할만.
     */
    state: function (access) {
      var a = (access && typeof access === 'object') ? access : null;
      if (!a) {
        return { tone: 'none', label: '로그인 전', message: '구글 계정으로 로그인해 주세요.', badge: '',
          status: 'none', isAdmin: false, allowed: false, daysLeft: 0, trialEndsAt: '', activeUntil: '',
          dataScope: 'locked', canApprove: false };
      }
      var status = String(a.status || 'none');
      var admin = a.is_admin === true;
      var days = Math.max(0, Math.floor(num(a.days_left)));
      var v = {
        tone: admin ? 'admin' : status,
        label: String(a.label || ''),
        message: String(a.message || ''),
        badge: '',
        status: admin ? 'active' : status,
        isAdmin: admin,
        allowed: a.allowed === true || admin,
        daysLeft: days,
        trialEndsAt: String(a.trial_ends_at || ''),
        activeUntil: String(a.active_until || ''),
        dataScope: 'locked',
        canApprove: false
      };
      if (admin) {
        v.dataScope = 'all'; v.canApprove = true;
        v.badge = '관리자'; if (!v.label) v.label = '정식 사용';
      } else if (v.allowed && (status === 'trial' || status === 'active')) {
        v.dataScope = 'none';                 // 이 포털의 데이터는 전부 관리자(레이 님) 것 — 사용자별 분리 전까지
        v.badge = v.label || (status === 'trial' ? '무료체험 중' : '정식 사용');
      } else {
        v.badge = v.label || (status === 'blocked' ? '이용 정지' : '이용 종료');
      }
      return v;
    },

    /** 화면에 한 줄로 띄울 안내 — 서버 문구가 있으면 그것을 먼저 쓴다. */
    notice: function (v) {
      if (!v) return '';
      if (v.dataScope === 'locked') return v.message || '지금은 이 화면을 쓸 수 없어요.';
      if (v.dataScope === 'none') return v.message || '로그인은 됐어요 — 이 화면은 관리자 승인 뒤에 열려요.';
      return '';
    },

    // ── GIS 버튼 ─────────────────────────────────────
    /** gsi/client 스크립트를 확실히 올린다(이미 있으면 즉시). 실패해도 화면은 살아 있어야 한다. */
    ensure: function () {
      var g = root.google && root.google.accounts && root.google.accounts.id;
      if (g) return Promise.resolve(true);
      if (typeof root.document === 'undefined' || !root.document) return Promise.resolve(false);
      var done = false;
      return new Promise(function (resolve) {
        var wait = function (left) {
          if (done) return;
          var gg = root.google && root.google.accounts && root.google.accounts.id;
          if (gg) { done = true; resolve(true); return; }
          if (left <= 0) { done = true; resolve(false); return; }
          root.setTimeout(function () { wait(left - 1); }, 250);
        };
        try {
          var d = root.document;
          var has = d.querySelector ? d.querySelector('script[data-gis]') : null;
          if (!has && d.createElement && d.head && d.head.appendChild) {
            var s = d.createElement('script');
            s.src = GIS_SRC; s.async = true; s.defer = true;
            if (s.setAttribute) s.setAttribute('data-gis', '1');
            d.head.appendChild(s);
          }
        } catch (err) { /* 이미 있거나 막혀도 아래 대기로 확인한다 */ }
        wait(Math.round(GIS_WAIT_MS / 250));
      });
    },
    /**
     * 구글 버튼을 그린다. callback(credential, code) — code 는 'cancelled' | 'gis_unavailable' | ''.
     *  돌려줌: {ok:true} | {ok:false, code, message} — 화면은 실패해도 관리자 키 길을 계속 보여 준다.
     */
    render: function (el, cfg, callback) {
      var cb = typeof callback === 'function' ? callback : function () {};
      if (!el) return { ok: false, code: 'no_element', message: '구글 버튼을 놓을 자리가 없어요.' };
      var c = GisClient.gis(cfg);
      if (!c.ready) return { ok: false, code: 'setup_required', message: c.message };
      var g = root.google && root.google.accounts && root.google.accounts.id;
      if (!g) return { ok: false, code: 'gis_unavailable', message: '구글 로그인을 아직 불러오지 못했어요 — 잠시 뒤 다시 시도해 주세요.' };
      try {
        g.initialize({
          client_id: c.clientId,
          callback: function (res) {
            var cred = res && res.credential ? String(res.credential) : '';
            if (!cred) { cb('', 'cancelled'); return; }
            cb(cred, '');
          }
        });
        g.renderButton(el, { theme: 'outline', size: 'large', text: 'signin_with', locale: 'ko', shape: 'pill' });
        return { ok: true };
      } catch (err) {
        return { ok: false, code: 'gis_error', message: '구글 로그인을 띄우지 못했어요 — 관리자 키로 들어와 주세요.' };
      }
    }
  };

  root.GisClient = GisClient;
})(typeof window !== 'undefined' ? window : this);
