// ═══════════════════════════════════════════════════════════════
// GisAuth — 구글 원클릭 로그인(GIS) 신원 확인 · 3일 무료체험 · 서명 세션 (순수 로직)
//
//  이 파일은 **바깥 세계를 건드리지 않는다** — 네트워크·드라이브·속성·시계를 직접 읽지 않고,
//  필요한 것은 전부 `create({...})` 로 받는다(hmac·now·clientId·adminEmails·sessionSecret).
//  그래서 ① GAS(Code.gs)에서 그대로 쓰고 ② Node 테스트에서 같은 코드를 그대로 시험할 수 있다.
//  실측 근거: 설계는 docs/GOOGLE_GIS_AUTH_SPEC.md.
//
//  책임 범위
//   1) GIS ID 토큰 검증 결과 판정 — email_verified · aud · iss · exp · sub (tokeninfo 응답을 판정만 한다)
//   2) 사용자·체험 판정 — admin 무제한 / 첫 로그인 3일 체험 / 만료 / 정지
//   3) 관리자 승인 — 정식(active, 기간 한정 또는 무제한) · 체험 연장 · 정지
//   4) 세션 토큰 — HMAC-SHA256 서명(v1.<payload>.<sig>), 12시간 만료, 위조·만료 판정
//
//  하지 않는 일 (일부러)
//   · 토큰을 어디에도 저장하지 않는다(무상태) — 비밀키를 바꾸면 모든 세션이 한 번에 무효가 된다.
//   · 구글 ID 토큰(JWT)을 직접 서명 검증하지 않는다 — v1은 tokeninfo(HTTPS, 구글 서버)를 쓴다.
//     서명 검증을 직접 하려면 JWKS 캐시가 필요하다(스펙 §9 '다음 단계').
//   · 이메일을 로그·캐시에 남기지 않는다. 세션 토큰에는 이메일이 들어가므로 **토큰도 로그에 남기지 않는다**.
// ═══════════════════════════════════════════════════════════════
var GisAuth = (function () {
  'use strict';

  var TRIAL_DAYS = 3;              // 첫 로그인 무료체험 (일)
  var SESSION_TTL_SEC = 12 * 3600; // 세션 토큰 수명 (초) — 하루 한 번 다시 로그인
  var CLOCK_SKEW_SEC = 120;        // exp 판정 여유 (서버·구글 시계 오차)
  var DAY_MS = 86400000;
  var MAX_NAME = 80;
  var MAX_NOTE = 200;
  var MAX_PICTURE = 300;
  var MAX_EMAIL = 160;
  var PLANS = { trial: 1, active: 1, blocked: 1 };
  // tokeninfo 의 iss 는 두 모양으로 온다(역사적으로 둘 다 유효).
  var ISS_OK = ['accounts.google.com', 'https://accounts.google.com'];
  // 구글 계정 이메일은 ASCII 만 쓴다. 이상한 문자(따옴표·꺾쇠·공백)는 신원으로 쓰지 않는다.
  var EMAIL_RE = /^[A-Za-z0-9._%+\-]+@[A-Za-z0-9\-]+(\.[A-Za-z0-9\-]+)+$/;

  // ── 작은 도구 ────────────────────────────────────────
  function str(v) { return String(v == null ? '' : v); }
  function clip(v, n) { return str(v).slice(0, n); }
  function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
  function iso(ms) { return new Date(ms).toISOString(); }
  function msOf(v) { var t = Date.parse(str(v)); return isFinite(t) ? t : 0; }
  function dateOnly(v) { var m = /^(\d{4}-\d{2}-\d{2})/.exec(str(v)); return m ? m[1] : ''; }
  function sec(ms) { return Math.floor(ms / 1000); }

  /** 이메일 정규화 — 대소문자·앞뒤 공백을 없앤다(구글은 대소문자를 구분하지 않는다). */
  function normEmail(v) { return str(v).trim().toLowerCase(); }

  // ── base64url (UTF-8) — GAS·Node 공통, 라이브러리 없이 ─────────
  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  function utf8Bytes(s) {
    var out = [], i, c, c2, cp;
    s = str(s);
    for (i = 0; i < s.length; i++) {
      c = s.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xC0 | (c >> 6), 0x80 | (c & 63));
      else if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length &&
               s.charCodeAt(i + 1) >= 0xDC00 && s.charCodeAt(i + 1) <= 0xDFFF) {
        c2 = s.charCodeAt(++i);
        cp = 0x10000 + ((c - 0xD800) << 10) + (c2 - 0xDC00);
        out.push(0xF0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
      } else out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
  }
  function utf8String(bytes) {
    var s = '', i = 0, b, cp;
    while (i < bytes.length) {
      b = bytes[i++];
      if (b < 0x80) cp = b;
      else if (b >= 0xC0 && b < 0xE0) cp = ((b & 31) << 6) | (bytes[i++] & 63);
      else if (b >= 0xE0 && b < 0xF0) cp = ((b & 15) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
      else if (b >= 0xF0) cp = ((b & 7) << 18) | ((bytes[i++] & 63) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
      else throw new Error('bad utf8');
      if (cp > 0xFFFF) { cp -= 0x10000; s += String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 1023)); }
      else s += String.fromCharCode(cp);
    }
    return s;
  }
  function b64uEncode(s) {
    var b = utf8Bytes(s), out = '', i, n, a, c, d;
    for (i = 0; i < b.length; i += 3) {
      n = b.length - i;
      a = b[i]; c = n > 1 ? b[i + 1] : 0; d = n > 2 ? b[i + 2] : 0;
      out += B64.charAt(a >> 2) + B64.charAt(((a & 3) << 4) | (c >> 4));
      if (n > 1) out += B64.charAt(((c & 15) << 2) | (d >> 6));
      if (n > 2) out += B64.charAt(d & 63);
    }
    return out;                                  // padding 없음(base64url 규격)
  }
  function b64uDecode(s) {
    var t = str(s), out = [], i, buf = 0, bits = 0, idx;
    if (!/^[A-Za-z0-9_-]*$/.test(t)) throw new Error('bad base64url');
    if (t.length % 4 === 1) throw new Error('bad base64url');
    for (i = 0; i < t.length; i++) {
      idx = B64.indexOf(t.charAt(i));
      if (idx < 0) throw new Error('bad base64url');
      buf = (buf << 6) | idx; bits += 6;
      if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 255); }
    }
    return utf8String(out);
  }
  /** 같은 자리까지 비교(시간 차로 서명을 추측하지 못하게). */
  function sameText(a, b) {
    a = str(a); b = str(b);
    if (a.length !== b.length) return false;
    var r = 0;
    for (var i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return r === 0;
  }

  // ── 인스턴스 ────────────────────────────────────────
  function create(opt) {
    var o = isObj(opt) ? opt : {};
    var clientId = str(o.clientId).trim();
    var sessionSecret = str(o.sessionSecret);
    var adminEmails = [];
    (Array.isArray(o.adminEmails) ? o.adminEmails : []).forEach(function (e) {
      var n = normEmail(e);
      if (n && adminEmails.indexOf(n) < 0) adminEmails.push(n);
    });
    var noTrial = o.noTrial === true;               // 개인 포털 — 관리자 말고는 체험 없이 막는다
    var trialDays = isFinite(Number(o.trialDays)) && Number(o.trialDays) > 0 ? Math.floor(Number(o.trialDays)) : TRIAL_DAYS;
    var ttlSec = isFinite(Number(o.sessionTtlSec)) && Number(o.sessionTtlSec) > 0 ? Math.floor(Number(o.sessionTtlSec)) : SESSION_TTL_SEC;
    var skewSec = isFinite(Number(o.clockSkewSec)) ? Math.max(0, Math.floor(Number(o.clockSkewSec))) : CLOCK_SKEW_SEC;
    var hmac = typeof o.hmac === 'function' ? o.hmac : null;
    var nowFn = typeof o.now === 'function' ? o.now : function () { return Date.now(); };

    function nowMs(v) { return isFinite(v) && v > 0 ? v : nowFn(); }
    function isAdmin(email) { return adminEmails.indexOf(normEmail(email)) >= 0; }

    /** 준비 상태 — 클라이언트 ID 가 없으면 GIS 로그인은 열지 않는다(기존 비밀 키 로그인만 동작). */
    function ready() {
      if (!clientId) {
        return { ok: false, code: 'setup_required', reason: 'client_id_missing',
          message: '구글 로그인이 아직 설정되지 않았어요 — 관리자가 GOOGLE_OAUTH_CLIENT_ID 를 넣어야 해요.' };
      }
      if (!hmac) {
        return { ok: false, code: 'setup_required', reason: 'hmac_missing',
          message: '서버 서명 도구가 없어 세션을 만들 수 없어요.' };
      }
      return { ok: true };
    }
    /** 세션 준비 상태 — 세션은 클라이언트 ID 없이도 확인할 수 있어야 한다(설정을 잠깐 빼도 로그인 상태 유지). */
    function sessionReady() {
      if (!hmac) return { ok: false, code: 'setup_required', reason: 'hmac_missing', message: '서버 서명 도구가 없어 세션을 만들 수 없어요.' };
      if (sessionSecret.length < 32) {
        return { ok: false, code: 'setup_required', reason: 'session_secret_missing',
          message: '세션 서명 키가 없어요 - 관리자가 한 번 만들면 자동으로 생겨요.' };
      }
      return { ok: true };
    }

    // ── 1) ID 토큰 검증 결과 판정 ────────────────────
    /**
     * tokeninfo(또는 같은 모양의 검증 결과)를 판정한다. 네트워크는 부르지 않는다.
     * 돌려줌: {ok:true, identity:{email,sub,name,picture,aud,exp,iat}} | {ok:false, code, message}
     *  code: setup_required · bad_token · email_missing · email_invalid · email_unverified ·
     *        aud_mismatch · issuer_mismatch · token_expired · sub_missing
     */
    function checkTokenInfo(info, t) {
      var r = ready();
      if (!r.ok) return r;
      if (!isObj(info)) return { ok: false, code: 'bad_token', message: '구글 로그인 응답을 읽지 못했어요.' };
      var email = normEmail(info.email);
      if (!email) return { ok: false, code: 'email_missing', message: '구글 계정 이메일이 없어요.' };
      if (email.length > MAX_EMAIL || !EMAIL_RE.test(email)) {
        return { ok: false, code: 'email_invalid', message: '구글 계정 이메일 형식이 올바르지 않아요.' };
      }
      var verified = info.email_verified === true || info.email_verified === 'true';
      if (!verified) {
        return { ok: false, code: 'email_unverified', message: '이메일이 확인되지 않은 구글 계정이에요 — 확인 후 다시 시도해 주세요.' };
      }
      var aud = info.aud;
      var audOk = Array.isArray(aud) ? aud.indexOf(clientId) >= 0 : str(aud) === clientId;
      if (!audOk) return { ok: false, code: 'aud_mismatch', message: '이 앱(클라이언트 ID)에 발급된 토큰이 아니에요.' };
      if (ISS_OK.indexOf(str(info.iss)) < 0) return { ok: false, code: 'issuer_mismatch', message: '구글이 발급한 토큰이 아니에요.' };
      var expMs = Math.floor(Number(info.exp) * 1000);
      if (!isFinite(expMs) || expMs <= 0) return { ok: false, code: 'bad_token', message: '토큰 만료 시각이 없어요.' };
      if (expMs + skewSec * 1000 < nowMs(t)) return { ok: false, code: 'token_expired', message: '구글 로그인이 만료됐어요 — 다시 로그인해 주세요.' };
      var sub = clip(str(info.sub).trim(), 100);
      if (!sub) return { ok: false, code: 'sub_missing', message: '구글 계정 식별자가 없어요.' };
      return {
        ok: true,
        identity: {
          email: email, sub: sub,
          name: clip(str(info.name).trim(), MAX_NAME),
          picture: clip(str(info.picture).trim(), MAX_PICTURE),
          aud: clientId, exp: iso(expMs), iat: isFinite(Number(info.iat)) ? iso(Math.floor(Number(info.iat) * 1000)) : ''
        }
      };
    }

    // ── 2) 사용자·체험 판정 ─────────────────────────
    /** 저장된 사용자 → 지금의 권한. 저장값을 고치지 않는다(시간이 지나면 저절로 만료로 읽힌다). */
    function judge(user, t) {
      var now = nowMs(t);
      var u = isObj(user) ? user : null;
      var base = {
        email: u ? normEmail(u.email) : '', isAdmin: false, status: 'none', plan: 'trial',
        allowed: false, unlimited: false, expired: false, daysLeft: 0, trialEndsAt: '', activeUntil: ''
      };
      if (!u) return base;
      var admin = isAdmin(u.email);
      base.email = normEmail(u.email);
      base.isAdmin = admin;
      base.trialEndsAt = dateOnly(u.trial_ends_at);
      base.activeUntil = dateOnly(u.active_until);
      base.plan = admin ? 'active' : (u.status === 'active' ? 'active' : (u.status === 'blocked' ? 'blocked' : 'trial'));
      if (admin) {                                   // 관리자는 설정·기간과 무관하게 항상 정식·무제한
        base.status = 'active'; base.allowed = true; base.unlimited = true; base.plan = 'active';
        return base;
      }
      if (u.status === 'blocked') { base.status = 'blocked'; base.plan = 'blocked'; return base; }
      if (u.status === 'active') {
        var until = msOf(u.active_until);
        if (u.unlimited === true || !until) { base.status = 'active'; base.allowed = true; base.unlimited = true; return base; }
        if (now >= until) { base.status = 'expired'; base.expired = true; return base; }
        base.status = 'active'; base.allowed = true;
        base.daysLeft = Math.ceil((until - now) / DAY_MS);
        return base;
      }
      // 체험(trial) — 만료일이 없거나 깨졌으면 만료로 본다(무기한 체험 방지).
      var end = msOf(u.trial_ends_at);
      if (!end || now >= end) { base.status = 'expired'; base.expired = true; return base; }
      base.status = 'trial'; base.allowed = true;
      base.daysLeft = Math.ceil((end - now) / DAY_MS);
      return base;
    }

    /** 처음 보는 계정의 사용자 레코드 — 일반은 3일 체험, 관리자는 정식·무제한. */
    function newUser(identity, t) {
      var now = nowMs(t);
      var email = normEmail(identity && identity.email);
      var admin = isAdmin(email);
      return {
        email: email,
        sub: clip(str(identity && identity.sub), 100),
        name: clip(str(identity && identity.name), MAX_NAME),
        picture: clip(str(identity && identity.picture), MAX_PICTURE),
        role: admin ? 'admin' : 'user',
        status: admin ? 'active' : (noTrial ? 'blocked' : 'trial'),
        created_at: iso(now),
        trial_ends_at: (admin || noTrial) ? '' : iso(now + trialDays * DAY_MS),
        active_until: '',
        unlimited: admin,
        note: '',
        last_login_at: iso(now),
        login_count: 1
      };
    }

    /** 다시 온 계정 — 신원 정보·마지막 로그인만 갱신하고 권한은 건드리지 않는다. */
    function touchLogin(user, identity, t) {
      var now = nowMs(t);
      var next = {};
      Object.keys(user || {}).forEach(function (k) { next[k] = user[k]; });
      next.email = normEmail(user && user.email);
      if (identity && str(identity.sub)) next.sub = clip(str(identity.sub), 100);
      if (identity && str(identity.name)) next.name = clip(str(identity.name), MAX_NAME);
      if (identity && str(identity.picture)) next.picture = clip(str(identity.picture), MAX_PICTURE);
      next.last_login_at = iso(now);
      next.login_count = (Number(user && user.login_count) || 0) + 1;
      return next;
    }

    /** 로그인 한 번의 결과 — 신규/기존·레코드·권한을 한꺼번에. */
    function resolveLogin(user, identity, t) {
      if (!identity || !normEmail(identity.email)) return { ok: false, code: 'bad_identity', message: '신원 정보가 없어요.' };
      var isNew = !isObj(user);
      var next = isNew ? newUser(identity, t) : touchLogin(user, identity, t);
      return { ok: true, isNew: isNew, user: next, access: judge(next, t) };
    }

    // ── 3) 관리자 승인 ──────────────────────────────
    /**
     * change: {plan:'active'|'trial'|'blocked', until?: ISO, days?: n, note?, by?}
     *  · active + until 없음 → 무제한 / until 있음 → 그날까지
     *  · trial + days(기본 3) → 지금부터 다시 체험
     *  · blocked → 정지(기간·체험 기록은 남긴다)
     */
    function setPlan(user, change, t) {
      var now = nowMs(t);
      if (!isObj(user)) return { ok: false, code: 'not_found', message: '그 이메일로 등록된 사용자가 없어요.' };
      if (isAdmin(user.email)) {
        return { ok: false, code: 'admin_immutable', message: '관리자 계정은 바꿀 수 없어요 — 항상 정식·무제한이에요.' };
      }
      var c = isObj(change) ? change : {};
      var plan = str(c.plan).trim().toLowerCase();
      if (!PLANS[plan]) return { ok: false, code: 'bad_plan', message: 'plan 은 active · trial · blocked 중 하나예요.' };
      var next = {};
      Object.keys(user).forEach(function (k) { next[k] = user[k]; });
      next.note = clip(str(c.note), MAX_NOTE);
      next.updated_at = iso(now);
      next.updated_by = clip(normEmail(c.by), MAX_EMAIL);
      if (plan === 'active') {
        var until = str(c.until).trim();
        if (until) {
          //  날짜만 주면 그날 23:59:59(한국)까지 — 날짜만 골랐다고 하루가 통째로 사라지지 않게.
          var isDate = /^\d{4}-\d{2}-\d{2}$/.test(until);
          var ms = isDate ? Date.parse(until + 'T23:59:59+09:00') : msOf(until);
          if (!ms || !isFinite(ms)) return { ok: false, code: 'bad_until', message: 'until 은 날짜(YYYY-MM-DD) 또는 ISO 시각이에요.' };
          if (ms <= now) return { ok: false, code: 'until_past', message: '이미 지난 날짜로는 승인할 수 없어요 — 오늘 뒤로 골라 주세요.' };
          next.status = 'active'; next.active_until = isDate ? until + 'T23:59:59+09:00' : iso(ms); next.unlimited = false;
        } else {
          next.status = 'active'; next.active_until = ''; next.unlimited = true;
        }
      } else if (plan === 'trial') {
        var days = isFinite(Number(c.days)) && Number(c.days) > 0 ? Math.floor(Number(c.days)) : trialDays;
        if (days > 365) return { ok: false, code: 'bad_days', message: '체험 기간은 365일까지만 줄 수 있어요.' };
        next.status = 'trial'; next.trial_ends_at = iso(now + days * DAY_MS); next.active_until = ''; next.unlimited = false;
      } else {
        next.status = 'blocked'; next.unlimited = false;
      }
      return { ok: true, user: next, access: judge(next, now) };
    }
    // ── 4) 세션 토큰 ────────────────────────────────
    /** 세션 발급 — 권한이 없으면(만료·정지) 만들지 않는다. */
    function issueSession(user, t) {
      var r = sessionReady();
      if (!r.ok) return r;
      var now = nowMs(t);
      var access = judge(user, now);
      if (access.status === 'blocked') return { ok: false, code: 'blocked', access: access, message: describe(access).message };
      if (!access.allowed) return { ok: false, code: 'expired', access: access, message: describe(access).message };
      var expSec = sec(now) + ttlSec;
      var payload = { v: 1, e: normEmail(user.email), s: access.status, a: access.isAdmin ? 1 : 0,
        i: sec(now), x: expSec };
      var body = 'v1.' + b64uEncode(JSON.stringify(payload));
      return { ok: true, token: body + '.' + str(hmac(body, sessionSecret)),
        exp: iso(expSec * 1000), ttl_sec: ttlSec, access: access };
    }

    /** 세션 확인 — 형식·서명·만료를 모두 본다. 이메일만 믿고 권한을 주지 않는다(Code.gs 가 명단을 다시 본다). */
    function readSession(token, t) {
      var r = sessionReady();
      if (!r.ok) return r;
      var parts = str(token).trim().split('.');
      if (parts.length !== 3 || parts[0] !== 'v1' || !parts[1] || !parts[2]) {
        return { ok: false, code: 'bad_token', message: '세션 토큰 형식이 올바르지 않아요.' };
      }
      var body = parts[0] + '.' + parts[1];
      if (!sameText(hmac(body, sessionSecret), parts[2])) {
        return { ok: false, code: 'bad_signature', message: '세션 토큰 서명이 맞지 않아요 — 다시 로그인해 주세요.' };
      }
      var p;
      try { p = JSON.parse(b64uDecode(parts[1])); } catch (e) { return { ok: false, code: 'bad_token', message: '세션 토큰을 읽지 못했어요.' }; }
      if (!isObj(p) || p.v !== 1 || !normEmail(p.e) || !isFinite(Number(p.x)) || Number(p.x) <= 0) {
        return { ok: false, code: 'bad_token', message: '세션 토큰 내용이 올바르지 않아요.' };
      }
      var now = nowMs(t);
      if (sec(now) >= Number(p.x)) return { ok: false, code: 'expired', message: '로그인이 만료됐어요 — 다시 로그인해 주세요.' };
      return { ok: true, email: normEmail(p.e), isAdmin: Number(p.a) === 1, status: clip(p.s, 20),
        exp: iso(Number(p.x) * 1000), issued: isFinite(Number(p.i)) ? iso(Number(p.i) * 1000) : '' };
    }

    // ── 화면·보고용 ─────────────────────────────────
    function describe(access) {
      var a = isObj(access) ? access : judge(null);
      var st = a.status;
      if (st === 'active') {
        if (a.unlimited) return { tone: 'ok', label: '정식 사용', message: '정식 사용 중이에요 — 기간 제한이 없어요.' };
        return { tone: 'ok', label: '정식 사용 (' + (a.daysLeft || 0) + '일 남음)',
          message: '정식 사용 중이에요 — ' + (a.activeUntil || '') + '까지예요.' };
      }
      if (st === 'trial') {
        return { tone: 'trial', label: '무료체험 ' + a.daysLeft + '일 남음',
          message: '무료체험 중이에요 — ' + a.trialEndsAt + '까지 ' + a.daysLeft + '일 남았어요.' };
      }
      if (st === 'expired') {
        return a.plan === 'active'
          ? { tone: 'expired', label: '이용 기간 종료', message: '이용 기간이 끝났어요 — 연장을 요청해 주세요.' }
          : { tone: 'expired', label: '무료체험 종료', message: '무료체험이 끝났어요 — 계속 쓰려면 관리자 승인이 필요해요.' };
      }
      if (st === 'blocked') return { tone: 'blocked', label: '이용 정지', message: '이용이 정지됐어요 — 관리자에게 문의해 주세요.' };
      return { tone: 'none', label: '미등록', message: '등록되지 않은 계정이에요 — 구글 로그인으로 시작해 주세요.' };
    }

    /** 밖으로 내보내는 사용자 정보 — sub(구글 계정 식별자)는 내보내지 않는다. */
    function publicUser(user, t) {
      if (!isObj(user)) return null;
      var a = judge(user, t);
      var d = describe(a);
      return {
        email: normEmail(user.email),
        name: clip(user.name, MAX_NAME),
        picture: clip(user.picture, MAX_PICTURE),
        role: a.isAdmin ? 'admin' : 'user',
        status: a.status,
        plan: a.plan,
        allowed: a.allowed,
        is_admin: a.isAdmin,
        unlimited: a.unlimited,
        trial_ends_at: a.trialEndsAt,
        active_until: a.activeUntil,
        days_left: a.daysLeft,
        created_at: clip(user.created_at, 40),
        last_login_at: clip(user.last_login_at, 40),
        login_count: Number(user.login_count) || 0,
        note: clip(user.note, MAX_NOTE),
        label: d.label,
        message: d.message
      };
    }

    return {
      ready: ready, sessionReady: sessionReady, isAdmin: isAdmin, adminEmails: adminEmails.slice(),
      checkTokenInfo: checkTokenInfo, judge: judge, newUser: newUser, touchLogin: touchLogin,
      resolveLogin: resolveLogin, setPlan: setPlan, issueSession: issueSession, readSession: readSession,
      describe: describe, publicUser: publicUser, trialDays: trialDays, sessionTtlSec: ttlSec
    };
  }

  return {
    create: create, normEmail: normEmail, TRIAL_DAYS: TRIAL_DAYS, SESSION_TTL_SEC: SESSION_TTL_SEC
  };
})();
