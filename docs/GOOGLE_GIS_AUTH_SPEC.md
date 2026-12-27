# 구글 원클릭 로그인 · 3일 무료체험 · 관리자 승인 — 설계 스펙 (GOOGLE_GIS_AUTH)

2026-12-01 v2 · 대상 저장소 `s2ongrae/s2ongrae.github.io` · 구현 브랜치 `feat/google-gis-auth`(1차) → `feat/google-gis-ui`(2차: 화면·세션 권한)

> 이 저장소는 **공개**다. 여기에 클라이언트 ID·서명 키·이메일 명단 같은 **값**을 쓰지 않는다.
> 값은 전부 GAS 스크립트 속성에만 둔다(아래 §3). 이 문서는 "어디에 무엇을 넣는가"까지다.

### v2 에서 바뀐 것 (2026-12-01 · 화면·세션 권한 PR)

| | v1 (PR #18) | v2 (이 PR) |
|---|---|---|
| 화면 | 없음(액션만) | 포털·`/room/` 에 **구글 원클릭 버튼 + 관리자 키 접힌 폴백** · 체험 D-day 배지 · 정지·만료 잠금 화면 · 관리자 회원 승인 패널 |
| 데이터 | 세션은 **신원까지** — 데이터는 64자 키 | **세션으로도 연다**: `SESSION_SCOPE` 표에 있는 액션만, 범위(`me`/`owner`/`admin`) 안에서만 (§8-1) |
| 관리자 액션 | "절대 세션으로 열지 않는다" | **관리자 역할 세션은 연다**(`auth_users_list`·`auth_user_set`). 단 `auth_session_reset`·비서 키 발급·짝짓기·웹훅은 **여전히 64자 키 전용** |
| 일반 사용자 | — | 체험·정식(비관리자) 세션은 `ping` 만 — 포털 개인 데이터는 **사용자별 분리 전까지 안 연다**(§8-1) |

## 0. 한 줄 요약

브라우저가 구글에서 받은 **ID 토큰(credential)** 을 GAS 서버가 `tokeninfo` 로 검증하고, 검증된 이메일로
**첫 로그인 3일 체험**을 자동으로 주고, **관리자(레이 님)** 가 결제를 확인해 `active`(기간 한정/무제한)로 열어 주는 문.
기존 **64자 비밀 키 로그인은 그대로** 남겨 비서·자동화·노트북이 깨지지 않게 한다.

이번 PR이 하는 일 / 하지 않는 일:

| 구분 | 내용 |
|---|---|
| ✅ 1차 PR #18 | 설계 스펙(이 문서) · 순수 인증 모듈 `apps-script/GisAuth.gs` · GAS 액션 6개 · 단위·연동 시험 239건 |
| ✅ 2차 PR (이 문서 v2) | 화면 연결(`auth-client.js` · 포털 · `/room/`) · **세션으로 데이터 문 열기**(`SESSION_SCOPE`) · 권한 화면·관리자 승인 패널 · 시험 110건 추가 |
| ⛔ 아직 아님 | 사용자별 데이터 분리(3단계 · 옛 구상 `insurance-pro`, 미적용) · 세션 개별 폐기 |
| 🔁 그대로 | 64자 키 로그인, 비서 발신 키(`kr-`), 큐·메모·일정·승인함 동작, 공개 저장소에 값 없음 |

---

## 1. 왜 이 구조인가 (지금 무엇이 문제인가)

지금 포털은 **사람과 비서가 같은 64자 비밀 키**를 나눠 쓴다.

- 사람이 쓰는 화면(포털·`/room/`·앞으로의 보험관리툴)에 "키를 붙여 넣는" 첫 화면이 있다. 폰을 바꾸면 다시 넣어야 하고, 키가 새면 전부 바꿔야 한다.
- 사람마다 다른 권한(체험·정식·정지)을 줄 자리가 없다. 키 하나 = 전부 아니면 전무.
- 유료 기능(보험관리툴)을 열려면 "누가 로그인했고, 언제까지 쓸 수 있는가"가 서버에 있어야 한다.

그래서 **신원은 구글에, 자격은 우리 서버에** 둔다. 비밀 키는 비서·자동화 전용으로 남긴다.

---

## 2. 전체 구조

```
[브라우저]                         [구글]                        [GAS 서버 (Code.gs + GisAuth.gs)]
  │  GIS 버튼 (accounts.google.com/gsi/client)
  │ ────────────────▶ ID 토큰(credential, JWT) 발급
  │
  │  POST { action:'gis_login', credential }        (열쇠 없음 — 토큰이 증표)
  │ ───────────────────────────────────────────────────────────────▶ ① 형식 검사
  │                                                                    ② tokeninfo 조회 (HTTPS, 서버→구글)
  │                                                                       ↳ 6시간 캐시(토큰 해시 키)
  │                                                                    ③ 판정: email_verified·aud·iss·exp·sub
  │                                                                    ④ 명단(포털_인증.json) 읽기 → 신규면 3일 체험
  │                                                                    ⑤ 세션 토큰(HMAC) 발급
  │ ◀─────────────── { ok, token, exp, access:{status, days_left, …} }
  │
  │  이후 화면: POST { action:'gis_session', token }  → 지금 권한(만료·정지 즉시 반영)
```

- **검증은 서버에서만.** 브라우저가 보낸 이메일을 믿지 않는다. 브라우저는 구글이 서명한 토큰만 들고 온다.
- **클라이언트 시크릿은 쓰지 않는다.** GIS ID 토큰 흐름은 공개 클라이언트라 시크릿이 없다(그래서 저장소에 둘 것도 없다).
- **세션은 무상태(stateless).** 서버에 세션 표를 두지 않고 HMAC 서명만 본다 → 서버 저장·만료 청소가 필요 없다. 대신 **즉시 개별 폐기는 안 된다**(§10-3).

### 2-1. 구성 요소

| 파일 | 역할 |
|---|---|
| `apps-script/GisAuth.gs` | **순수 판정 모듈.** 네트워크·드라이브·시계를 직접 읽지 않고 주입받는다. 토큰 판정 · 체험 판정 · 관리자 승인 · 세션 발급/확인 |
| `apps-script/Code.gs` (§ 끝 `🔐 구글 원클릭 로그인` 블록) | GAS 연결 — 속성·Drive 저장·tokeninfo 호출·액션 6개·시도 제한 · **`SESSION_SCOPE`(세션으로 여는 액션 표)** · `sessionCall_` · `portalAction_`(키·세션이 함께 타는 하나의 몸통) |
| `auth-client.js` | **공용 브라우저 도우미** — 열쇠 없는 세 문(`auth_config`·`gis_login`·`gis_session`)·세션 저장·화면 판정(`state`)·GIS 버튼. 포털·`/room/` 이 같은 파일을 쓴다 |
| `index.html` · `room/index.html`+`room/app.js` | 로그인 문(구글 버튼 + 관리자 키 접힌 폴백) · 권한 배지 · 잠금 화면 · 관리자 회원 승인 패널 |
| `docs/GOOGLE_GIS_AUTH_SPEC.md` | 이 문서 |
| `tests/gis_auth.test.js` · `tests/gis_server.test.js` | 모듈 141건 · GAS 연동 99건 |
| `tests/gis_session.test.js` · `tests/gis_ui.test.js` | 세션 권한 범위 42건 · 화면 도우미·배선 68건 |

`GisAuth.gs` 를 따로 둔 이유: 판정 규칙(체험 3일·만료·정지)은 **화면·서버·앞으로의 보험관리툴이 모두 같은 답**을 내야 한다.
GAS 서비스에 묶어 두면 Node 에서 시험할 수 없고, 시험 없이 권한 규칙을 고치게 된다. 지금은 같은 파일을 GAS 와 시험이 **그대로** 올려 쓴다(§11).

---

## 3. 레이 님이 하실 일 — 3단계 (약 10분, 한 번만)

### 1단계 · 구글 클라우드 콘솔에서 OAuth 클라이언트 ID 만들기

1. <https://console.cloud.google.com/> → 오른쪽 위 프로젝트 선택 → **새 프로젝트**(예: `s2ongrae-portal`) 또는 기존 프로젝트.
2. 왼쪽 메뉴 **API 및 서비스 → OAuth 동의 화면**
   - User Type **외부(External)** → 앱 이름(예: `김성래 포털`), 사용자 지원 이메일(본인), 개발자 연락처(본인).
   - 범위(Scopes)는 **`openid`, `email`, `profile`** 세 개만 추가. (민감 범위가 아니라 구글 검증 없이 게시 가능)
   - 게시 상태: **테스트** 동안은 등록한 테스트 사용자만 로그인된다. 본인 계정을 테스트 사용자에 넣고, 실제 사용자에게 열 때 **앱 게시**로 바꾼다.
3. 왼쪽 **API 및 서비스 → 사용자 인증 정보 → + 만들기 → OAuth 클라이언트 ID**
   - 애플리케이션 유형 **웹 애플리케이션**, 이름(예: `portal-web`).
   - **승인된 JavaScript 원본**에 다음을 넣는다(경로 없이 원본만):
     - `https://s2ongrae.github.io`  ← 포털·`/room/`·`prediag` 모두 이 원본 하나로 커버
     - `http://localhost:8000` (선택 — PC에서 `python -m http.server` 로 미리 볼 때)
   - **승인된 리디렉션 URI 는 비워 둔다**(GIS ID 토큰 방식은 리디렉션이 없다).
   - 만들기 → 나오는 **클라이언트 ID**(`…apps.googleusercontent.com`)를 복사. **클라이언트 시크릿은 쓰지 않는다.**

### 2단계 · GAS 스크립트 속성에 넣기

GAS 편집기 → 왼쪽 **프로젝트 설정(⚙️) → 스크립트 속성 → 속성 추가**:

| 속성 이름 | 값 | 필수 |
|---|---|---|
| `GOOGLE_OAUTH_CLIENT_ID` | 1단계에서 복사한 클라이언트 ID | **필수** |
| `AUTH_ADMIN_EMAILS` | **레이 님 구글 계정 이메일**(관리자). 여러 명이면 쉼표로 구분 | **필수** |
| `AUTH_SESSION_SECRET` | **비워 둔다** — 첫 로그인 때 서버가 64자를 자동 생성 | 자동 |
| `SECRET_KEY` | 기존 64자 비밀 키 — **그대로 둔다** | 기존 |

### 3단계 · 배포하고 확인

1. **배포 → 배포 관리 → 편집(연필) → 버전: 새 버전 → 배포.** (파일을 올리기만 하고 재배포를 안 하면 예전 코드가 계속 돈다)
2. 웹 앱 액세스가 **"모든 사용자(익명)"** 인지 확인 — `appsscript.json` 의 `"access": "ANYONE_ANONYMOUS"` 그대로. (구글 로그인 자체는 우리 코드가 검증하므로 GAS 쪽 구글 인증을 요구하면 안 된다)
3. 확인 — 포털 설정 화면 없이도 아래 한 줄로 볼 수 있다(주소는 본인 것):
   ```js
   fetch('https://script.google.com/macros/s/…/exec', {
     method:'POST', headers:{'Content-Type':'text/plain'},      // 기존 포털과 같은 방식(사전 요청 없음)
     body: JSON.stringify({ action:'auth_config' })
   }).then(r=>r.json()).then(console.log);
   // 기대: { ok:true, gis:{ ready:true, client_id:'…apps.googleusercontent.com' }, trial_days:3, session_hours:12 }
   ```
   `ready:false, reason:'client_id_missing'` 이면 2단계 속성 이름이 틀렸거나 재배포가 안 된 것이다. **이 상태에서도 포털은 예전처럼 비밀 키로 잘 돈다**(GIS만 닫혀 있다).

---

## 4. 계정·권한 모델

### 4-1. 상태

| 상태 | 뜻 | 만들어지는 곳 | 세션 발급 | 데이터 접근(2단계 이후) |
|---|---|---|---|---|
| `active` (무제한) | 정식 — 기간 제한 없음 | 관리자 이메일은 항상 / 관리자 승인(`until` 없음) | ✅ | ✅ |
| `active` (기간 한정) | 정식 — `active_until` 까지 | 관리자 승인(`until` 있음) | ✅ | ✅ |
| `trial` | 무료체험 — `trial_ends_at` 까지 | 첫 로그인 자동(3일) / 관리자 체험 연장 | ✅ | ✅ |
| `expired` | 체험 또는 정식 기간이 끝남 | **시간이 지나면 자동**(저장값은 그대로) | ❌ | ❌ |
| `blocked` | 정지 | 관리자 | ❌ | ❌ |
| `none` | 명단에 없음 | — | ❌ | ❌ |

**판정은 저장값이 아니라 시간이 한다.** `status:'trial'` 인 레코드도 `now > trial_ends_at` 이면 `expired` 로 읽는다.
그래서 만료 청소 작업(스케줄러)이 필요 없고, 스케줄러가 멈춰도 권한이 늘어나지 않는다.

### 4-2. 규칙 (구현 그대로 — `GisAuth.judge`)

1. **관리자 이메일은 설정이 이긴다.** `AUTH_ADMIN_EMAILS` 에 넣은 레이 님 구글 계정은 레코드가 `blocked` 여도 항상 `active`·무제한.
   (공개 저장소라 **코드·문서·시험에 실제 이메일을 쓰지 않는다** — `tools/privacy-guard.js` 가 막는다. 값은 스크립트 속성에만.)
   → 레이 님이 스스로를 잠그는 사고를 구조적으로 막는다.
2. `status:'blocked'` → `blocked`. (관리자 제외)
3. `status:'active'` + `unlimited:true` 또는 `active_until` 없음 → 무제한 `active`.
4. `status:'active'` + `active_until` 있음 → 그 시각 전이면 `active`(+남은 날), 지나면 `expired`.
5. `status:'trial'` → `trial_ends_at` 전이면 `trial`(+남은 날), 없거나 지났으면 `expired`.
   **만료일이 비었거나 깨졌으면 `expired`** — 무기한 체험이 생기지 않게.
6. 남은 날 = `ceil((끝 - 지금) / 24시간)` — 마지막 날 오전에도 "1일 남음"으로 보이게(내림이면 0일이 된다).

### 4-3. 전이

```
(첫 로그인) ──일반──▶ trial ──3일──▶ expired ──관리자 승인──▶ active
     └────관리자───▶ active(무제한)
active ──기간 만료──▶ expired ──연장 승인──▶ active
어떤 상태든 ──관리자 정지──▶ blocked ──관리자 해제──▶ active / trial
```

- **체험은 계정(이메일)당 한 번.** 관리자가 `trial` 로 되돌리면 그때부터 다시 센다(관리자만 할 수 있다).
- 관리자 이메일이 **비어 있으면 관리자가 없다** — `auth_config.admin_configured:false` 로 드러나고, 그때는 레이 님이 64자 키로 `auth_user_set` 을 불러 직접 승인해야 한다(2단계 속성 넣기를 빠뜨리지 않게).
- 명단에서 레코드를 지우면 그 계정은 다시 `trial` 3일을 받는다 — **관리자만 할 수 있는 일**이고, 실제로는 지우지 말고 `blocked` 를 쓴다(§10-5).

---

## 5. 저장 스키마

### 5-1. 포털 (이번 구현) — 드라이브 `김성래포털/포털_인증.json`

메모(`포털_메모.json`)와 같은 폴더·같은 방식(잠금 + `rev`). 파일 ACL 은 스크립트 소유자만(공유 링크 발급 없음).

```json
{
  "version": 1,
  "rev": 7,
  "updated_at": "2026-12-01T04:12:03.000Z",
  "users": {
    "<email 소문자>": {
      "email": "guest@example.com",
      "sub": "구글 계정 식별자(불변, 100자)",         // 밖으로 내보내지 않는다
      "name": "구글 프로필 이름(80자)", "picture": "프로필 주소(300자)",
      "role": "user | admin",
      "status": "trial | active | blocked",
      "created_at": "ISO", "trial_ends_at": "ISO | ''",
      "active_until": "ISO | ''", "unlimited": false,
      "note": "관리자 메모(200자)",
      "last_login_at": "ISO", "login_count": 3,
      "updated_at": "ISO", "updated_by": "portal"
    }
  }
}
```

| 필드 | 왜 |
|---|---|
| `sub` | 구글 계정의 불변 식별자. **같은 이메일·다른 구글 계정**을 잡아낸다(`account_conflict`). 밖으로는 내보내지 않는다. |
| `status` + `trial_ends_at` + `active_until` + `unlimited` | 시간 판정의 재료. `status` 는 "마지막으로 사람이 정한 값"이고 실제 권한은 §4-2 가 계산한다. |
| `rev` | 동시 쓰기 감지·복구 확인용(드라이브 파일 버전 기록과 함께 본다). |
| `login_count` · `last_login_at` | 관리자 화면에서 "들어온 적 있는가"를 본다(체험 남용·문의 대응). |

- 쓰기는 `LockService`(20초) 안에서 읽기→고치기→쓰기. 로그인 한 번에 파일 쓰기 1회(마지막 로그인 갱신).
- 상한: 사용자 500명 · 파일 4MB. 넘으면 `too_many_users` / `too_large` 로 **조용히 거절하지 않고 알린다**.
- 파일이 깨졌으면(JSON 아님) **덮어쓰지 않고 멈춘다**(`store_error`). 빈 명단으로 갈아치우면 승인·체험 기록이 사라진다.

### 5-2. 보험관리툴(`insurance-pro`, 옛 구상·미적용) — 같은 모듈, 시트 저장

*(옛 구상·미적용)* `insurance-pro` 는 시트를 이미 쓴다. 드라이브 JSON 대신 **시트 `AuthUsers`** 에 같은 필드를 둔다(모듈은 그대로 재사용).

| 열 | 이름 | 예 | 비고 |
|---|---|---|---|
| A | `email` | `guest@example.com` | 소문자 정규화, 기본키 |
| B | `sub` | `1103…` | 구글 계정 식별자 |
| C | `name` | `홍길동` | 프로필 이름 |
| D | `role` | `user` / `admin` | |
| E | `status` | `trial` / `active` / `blocked` | |
| F | `created_at` | `2026-12-01T04:00:00Z` | |
| G | `trial_ends_at` | `2026-12-04T04:00:00Z` | |
| H | `active_until` | `2026-12-31T14:59:59Z` | 비면 무제한 |
| I | `unlimited` | `TRUE` / `FALSE` | |
| J | `note` | `12월 결제 확인` | |
| K | `last_login_at` | ISO | |
| L | `login_count` | `3` | |
| M | `updated_at` / `N` `updated_by` | ISO / `portal` | |

- 시트를 쓰더라도 **판정은 `GisAuth`** — 시트에는 원재료만 두고 계산은 모듈이 한다(포털과 답이 갈리지 않게).
- *(옛 구상·미적용)* `insurance-pro` 는 저장 어댑터(`readUsers/writeUser`)만 바꿔 끼운다. `GisAuth.gs` 파일을 그 프로젝트에도 복사한다(같은 파일, 같은 시험).

---

## 6. API 계약

모든 요청은 기존 방식 그대로 **POST · `Content-Type: text/plain` · JSON 본문**(GAS 사전 요청 회피).

### 6-1. 열쇠 없이 열리는 문 3개

| action | 요청 | 성공 응답 | 실패 code |
|---|---|---|---|
| `auth_config` | `{}` | `{ok, gis:{ready, client_id, reason, message}, trial_days:3, session_hours:12, admin_configured, admin_hint}` | (없음) |
| `gis_login` | `{credential}` (`id_token`/`token` 도 허용) | `{ok, token, exp, is_new, access:{…}}` | `setup_required` · `bad_request` · `invalid_token` · `email_unverified` · `aud_mismatch` · `issuer_mismatch` · `token_expired` · `sub_missing` · `email_invalid` · `account_conflict` · `blocked` · `expired` · `too_many` · `too_many_users` · `verify_failed` · `busy` · `store_error` |
| `gis_session` | `{token}` | `{ok, email, exp, access:{…}}` | `bad_request` · `bad_token` · `bad_signature` · `expired` · `not_registered` · `setup_required` · `store_error` |

`access`(공개 사용자 정보 — 화면이 그대로 그린다):

```json
{ "email":"guest@example.com", "name":"게스트", "picture":"",
  "role":"user", "status":"trial", "plan":"trial", "allowed":true,
  "is_admin":false, "unlimited":false,
  "trial_ends_at":"2026-12-04", "active_until":"", "days_left":3,
  "created_at":"…", "last_login_at":"…", "login_count":1, "note":"",
  "label":"무료체험 3일 남음", "message":"무료체험 중이에요 — 2026-12-04까지 3일 남았어요." }
```

- `sub`(구글 식별자)·세션 토큰·서명 키는 `access` 에 없다.
- `blocked`·`expired` 는 **토큰을 주지 않고** `access`(상태·문구)만 준다 — 화면이 안내를 그린다.

### 6-2. 사람만 여는 문 3개 (64자 비밀 키 필요 · 비서 발신 키로는 `scope` 거절)

| action | 요청 | 응답 | 세션으로 |
|---|---|---|---|
| `auth_users_list` | `{limit?}` (기본 100 · 최대 200) | `{ok, at, rev, count, users:[access…]}` — 관리자 먼저, 최근 가입 순 | ✅ **관리자 역할 세션만** |
| `auth_user_set` | `{email, plan:'active'\|'trial'\|'blocked', until?, days?, note?}` | `{ok, at, rev, user:access}` | ✅ **관리자 역할 세션만** (`updated_by` 에 그 구글 계정을 남긴다) |
| `auth_session_reset` | `{}` | `{ok, at, note}` — 세션 서명 키 교체(모든 기기 다시 로그인, 명단·권한 그대로) | ❌ **64자 키 전용**(되돌리기 힘든 전체 무효화) |

`auth_user_set` 규칙:

| plan | until / days | 결과 |
|---|---|---|
| `active` | `until:'2026-12-31'` | 그날 **23:59:59(한국)** 까지 (날짜만 주면 하루가 통째로 사라지지 않게) |
| `active` | `until:'2026-12-31T18:00:00+09:00'` | 그 시각까지 |
| `active` | 없음 | **무제한** |
| `trial` | `days:7` (기본 3) | 지금부터 7일 체험 |
| `blocked` | — | 정지(승인 기간 기록은 남긴다) |

거절: `admin_immutable`(관리자 계정) · `not_found` · `bad_plan` · `bad_until` · `until_past` · `bad_days`(365 초과) · `bad_request`.

> 명단에 **없는** 이메일은 승인할 수 없다(`not_found`) — 먼저 한 번 구글 로그인해야 레코드가 생긴다.
> "결제했으니 미리 열어 두기"가 필요해지면 `auth_user_set` 에 `create:true` 를 더한다(다음 단계).

### 6-3. 세션으로 오는 요청의 계약 (2026-12-01 추가)

같은 본문에 `key` 대신 **`session`** 을 넣는다(포털·회의실이 자동으로 바꿔 보낸다).

```json
{ "action": "loadMemos", "session": "v1.<payload>.<sig>" }
```

| 규칙 | 내용 |
|---|---|
| 우선순위 | **`key` 가 오면 키 길** — 세션은 무시된다(남의 세션 + 틀린 키 → `unauthorized`, 세션으로 승격되지 않는다) |
| 허용 목록 | `SESSION_SCOPE` 표(§8-1)에 없는 액션 → `session_scope` |
| 검증 | 세션 형식·서명·12시간 만료 → `bad_token` · `bad_signature` · `expired` |
| 재판정 | 서명이 맞아도 `포털_인증.json` 을 **다시 읽어** 지금 권한으로 판정한다 |
| 거절 | 정지·만료 → 세션이 살아 있어도 `blocked` / `expired` (+ `access` 를 동봉해 화면이 안내를 그린다) |
| 범위 | 관리자 전용 범위인데 관리자가 아니면 → `trial_limited` (+ `access`) |
| 응답 | 새 세션 토큰을 다시 주지 않는다(수명 12시간 고정 · 무상태) |

### 6-4. 바뀌지 않은 것

- `loadMemos`·`saveMemos`·`cal_*`·`queue_*`·`approval_*` 등을 **64자 키로 부르는 길은 그대로**다(시험이 지킨다).
- 비서 발신 키(`kr-`)의 허용 목록(`AGENT_ALLOWED`)도 그대로 — 인증 관리 액션은 애초에 목록에 없어 `scope` 로 거절된다.
- **열쇠 없는 세 문**(`auth_config`·`gis_login`·`gis_session`)은 세션이 함께 와도 제 길로 간다(사전 분기가 먼저다).
- `SERVER_VERSION` = `2026-12-01.gisui`(배포 확인용).

---

## 7. 체험 만료·권한 UX (2026-12-01 구현)

### 7-1. 화면이 그리는 5가지

| 상태 | 화면 | 문구(`access.label` / `message`) |
|---|---|---|
| `admin` (관리자 역할) | 상단 **🛡️ 관리자** 배지 · 포털 전체 · ⚙️ 설정 안 `🔐 사용자` 패널 | `정식 사용` / `정식 사용 중이에요 — 기간 제한이 없어요.` |
| `trial` | 상단 **⏳ 무료체험 N일 남음** 배지 + 안내 화면(포털 데이터는 아직 안 열림) | `무료체험 3일 남음` / `무료체험 중이에요 — 2026-12-04까지 3일 남았어요.` |
| `active` (비관리자) | 배지 `정식 사용` + 같은 안내 화면 | `정식 사용 중이에요 — …까지예요.` |
| `expired` | **잠금 화면** — 다시 확인 · 관리자 키 · 로그아웃 | `무료체험 종료` / `무료체험이 끝났어요 — 계속 쓰려면 관리자 승인이 필요해요.` |
| `blocked` | 잠금 화면 | `이용 정지` / `이용이 정지됐어요 — 관리자에게 문의해 주세요.` |

- 정식 기간 만료는 문구가 다르다: `이용 기간이 끝났어요 — 연장을 요청해 주세요.`
- **비관리자 체험·정식은 "로그인은 됐다"를 보여 주고 데이터 화면은 잠근다** — 포털의 메모·일정·오더는 전부 레이 님 개인 것이라, 사용자별 분리(§8 3단계) 전에 열면 남의 개인정보가 보인다. 서버도 같은 답을 준다(`trial_limited`).
- **만료돼도 데이터는 지우지 않는다.** 잠금 화면은 "읽기 불가"이지 "삭제"가 아니다.
- 남은 날은 **로그인·세션 확인 때마다 서버가 계산**해 준다(브라우저 시계를 믿지 않는다).
- 앱을 다시 열 때는 `localStorage` 의 마지막 권한(`portal_access` — 이메일·이름 없이 화면 값만)으로 배지를 먼저 그리고, 서버에 다시 물어 정지·만료를 즉시 반영한다.

### 7-2. 로그인 문 — 구글 버튼이 먼저, 관리자 키는 **접힌 토글**

포털(`index.html`)·`/room/` 모두 같은 모양이다(auth-client.js 공용).

1. 서버 주소가 없으면 주소 칸을 먼저 보여 준다(한 번 넣으면 이 기기에 저장).
2. `auth_config` 를 읽어 **클라이언트 ID 가 준비됐을 때만** 구글 버튼을 그린다(`google.accounts.id.initialize` + `renderButton`, 한국어).
3. 준비가 안 됐거나(`setup_required`) 구글 스크립트가 막혔으면(`gis_unavailable`) **친절한 안내 + 관리자 키 토글 자동 펼침**. 기존 32/64자 키 로그인은 그대로 동작한다.
4. `<details>` **관리자 키로 로그인** 안에 URL·키 칸이 있다 — 키가 있으면 그 길이 이긴다(세션보다 우선, 예전 그대로).
5. 로그인 성공 → 세션을 `localStorage('portal_session')` 에만 두고(12시간) 화면을 연다. 실패 코드(`invalid_token`·`aud_mismatch`·`account_conflict` …)는 서버 문구를 그대로 보여 준다.

### 7-3. 관리자 승인 패널 (구현됨 · 포털 ⚙️ 설정 안 `🔐 사용자`)

1. `auth_users_list` 로 표 — 이메일 · 상태 배지 · 남은 날 · 마지막 로그인 · 메모.
2. 줄마다 버튼: **승인(기간/무제한)** · **체험(3일)** · **정지** → 확인 한 번 → `auth_user_set`.
3. 결제 확인은 사람이 한다(자동 결제 연동 없음). 버튼을 누르면 `note` 에 결제 근거를 남긴다.
4. 패널은 **관리자 역할(또는 64자 키)** 에게만 보인다 — 체험·정식 사용자에게는 감춘다.

---

## 8. 단계별 적용

| 단계 | 내용 | 상태 |
|---|---|---|
| **1단계 — 신원·자격** | GIS 로그인 → 3일 체험 → 관리자 승인 → 세션 발급/확인 | ✅ PR #18 |
| **2단계 — 세션으로 데이터 열기** | `SESSION_SCOPE` 표로 액션을 골라 연다 · 화면 연결 · 권한 화면 | ✅ 이 PR |
| **3단계 — 보험관리툴 · 사용자별 분리** | 같은 `GisAuth.gs` + `AuthUsers` 시트. 고객별 데이터 분리(행 소유자 = 이메일)와 PII 규칙은 그 프로젝트 문서에서 | ⛔ |

### 8-1. `SESSION_SCOPE` — 세션으로 열리는 액션 (Code.gs 표 그대로)

| 범위 | 누가 | 액션 |
|---|---|---|
| `me` | 로그인한 사람이면 누구나(관리자·정식·체험) | `ping` — 개인정보가 없는 것만 |
| `owner` | **관리자 역할만** | 메모(`loadMemos`·`saveMemos`) · 일정(`getCalendarEvents`·`cal_*`·`createEvent`·`deleteEvent`) · 할 일(`getTask*`·`addTask`·`completeTask`·`deleteTask`) · 오더함·승인함(`queue_*`·`approval_*`·`webhook_last`·`auth_link`) · 사용량·명부(`usage_*`·`agents_get`·`agent_save`·`agent_beat`) · 파일(`file_upload`·`file_get`) · 수익 기록(`reward_summary`·`reward_list`·`reward_add`·`reward_remove` — 2026-12-07) |
| `admin` | **관리자 역할만** | `auth_users_list` · `auth_user_set` |
| (표에 없음) | — | `pair_code` · `agent_key_mint/list/revoke` · `webhook_set` · `auth_session_reset` → `session_scope` · (`auth_config`·`gis_login`·`gis_session` 은 제 문으로) |

**왜 `owner` 를 관리자에게만 열었나**: 이 포털의 메모·일정·오더·승인함은 **전부 레이 님 한 사람 것**(공유 데이터 하나)이다.
체험·정식(비관리자) 세션에 열면 **구글 로그인한 아무 계정이나 레이 님 개인정보를 읽는다** — 시험이 아니라 실제 노출이다.
3단계에서 행 소유자 = 이메일로 나뉘면, 이 표의 `owner` 를 사용자 범위로 내려 열면 된다(표 한 줄 + 시험).

> 표를 고칠 때: 여기(문서) · `Code.gs` 의 `SESSION_SCOPE` · `auth-client.js` 의 `state()`(`dataScope`) 세 곳이 **같은 답**을 내야 한다.
> `tests/gis_session.test.js`·`tests/gis_ui.test.js` 가 어긋나면 잠근다.

세션 요청에 지키는 것:

- 표에 없는 액션은 세션으로 안 열린다(64자 키 그대로).
- 요청마다 `포털_인증.json` 을 다시 읽어 판정하고, `blocked`·`expired` 는 즉시 거절한다.
- `key` 가 함께 오면 키가 이긴다(남의 세션 + 틀린 키로 승격되지 않는다).
- 세션 응답은 새 세션을 발급하지 않는다(수명 12시간 고정).

---

## 9. 보안 체크리스트

| # | 항목 | 상태 | 근거(어디서) |
|---|---|---|---|
| 1 | `email_verified === true` (문자열 `'true'` 포함) 만 통과 | ✅ | `GisAuth.checkTokenInfo` · 시험 2절 |
| 2 | `aud` = 우리 클라이언트 ID (배열이면 포함 여부) | ✅ | 같은 곳 · 시험 2절 |
| 3 | `iss` = `accounts.google.com` / `https://accounts.google.com` | ✅ | 같은 곳 |
| 4 | `exp` 검사 + 시계 오차 120초 | ✅ | 같은 곳 |
| 5 | `sub` 필수(불변 식별자) + 같은 이메일·다른 sub 는 `account_conflict` | ✅ | `gisLogin_` · 시험 5절 |
| 6 | 이메일 형식·길이 제한(160자, ASCII) | ✅ | `EMAIL_RE` |
| 7 | 토큰 원문을 저장·로그·캐시 값으로 남기지 않음(캐시 키는 SHA-256) | ✅ | `gisTokenInfo_` |
| 8 | 세션 HMAC-SHA256 · 32자 이상 비밀 · 12시간 만료 · `v1` 버전 | ✅ | `issueSession/readSession` · 시험 6절 |
| 9 | 서명 비교는 같은 자리까지(시간 차이 노출 없음) | ✅ | `sameText` |
| 10 | 세션 토큰에 서명 키·구글 토큰을 넣지 않음 | ✅ | payload 는 이메일·상태·만료뿐 |
| 11 | 세션 확인 시 **명단 재판정**(정지·만료가 세션보다 먼저) | ✅ | `gisSession_` · 시험 10절 |
| 12 | 관리자 이메일은 변경·정지 불가(자기 잠금 방지) | ✅ | `setPlan` · 시험 5절 |
| 13 | 관리 액션은 비서 키로 못 엶(`AGENT_ALLOWED` 밖) | ✅ | `doPost` 분기 · 시험 9절 |
| 14 | 로그인 시도 제한(10분 60회) · 토큰 길이 상한(4096) | ✅ | `gisRateLimit_` · 시험 15절 |
| 15 | 클라이언트 ID 미설정 시 GIS 만 닫힘(기존 키는 그대로) | ✅ | `ready()` · 시험 2절 |
| 16 | 공개 응답에 서명 키·관리자 이메일·`sub` 없음 | ✅ | `gisAuthConfig_`·`publicUser` · 시험 1·9절 |
| 17 | 명단 손상 시 덮어쓰지 않음 | ✅ | `authRead_` · 시험 13절 |
| 18 | 저장은 드라이브 비공개 파일(공유 링크 없음) + 잠금 + rev | ✅ | `authStore_`/`authLock_` |
| 19 | 클라이언트 시크릿 없음(공개 클라이언트) — 저장소에 값 없음 | ✅ | `npm run check` 하드코딩 검사 |
| 20 | 세션 개별 즉시 폐기 | ⚠️ 없음(전체 폐기만) | §10-3 |
| 21 | 세션으로 열리는 액션은 **표(`SESSION_SCOPE`)에 있는 것만** · 정지·만료는 매 요청 즉시 거절 | ✅ | `sessionCall_` · `tests/gis_session.test.js` |
| 22 | 개인 데이터(`owner`)는 **관리자 역할만** — 체험·정식 세션에 레이 님 개인정보가 새지 않음 | ✅ | `SESSION_SCOPE` · 시험 2절 |
| 23 | `key` 와 `session` 이 같이 오면 **키가 이긴다**(틀린 키 + 남의 세션으로 승격 불가) | ✅ | `doPost` 분기 · 시험 6절 |
| 24 | 비서 키 발급·짝짓기·웹훅 주소·세션 키 교체는 **세션으로 안 열림**(`session_scope`) | ✅ | 시험 4절 |
| 25 | 화면은 클라이언트 ID·이메일을 **코드에 두지 않는다**(`auth_config` 만 사용) · 이 기기에는 배지 값만 저장 | ✅ | `auth-client.js` · `tests/gis_ui.test.js` |
| 26 | 관리자 승인은 누가 했는지 **구글 계정을 `updated_by` 에 남기고 응답엔 싣지 않는다** | ✅ | `authUserSet` · 시험 3절 |

---

## 10. 남은 위험과 결정할 것

1. **tokeninfo 의존** — 로그인마다(캐시 6시간) 구글 서버에 묻는다. 구글이 느리거나 막으면 로그인이 `verify_failed` 로 실패한다(기존 키 로그인은 무사).
   → 대안: JWKS 공개키를 받아 **로컬에서 서명 검증**(네트워크 0회, 키 6시간 캐시). 다음 단계 후보. 지금은 코드가 짧고 검증 규칙이 구글 쪽에 있는 쪽을 택했다.
2. **토큰 캐시 6시간** — 같은 토큰은 6시간 다시 묻지 않는다. `exp` 는 캐시된 값으로도 계속 검사하므로 만료가 늦어지지 않는다. 대신 **구글 쪽에서 계정이 정지돼도** 캐시 수명 동안은 로그인이 통과한다(우리 `blocked` 는 즉시 반영).
3. **세션 개별 폐기 불가(무상태)** — 세션을 표로 두지 않아 서버 저장·청소가 없다. 대신 "이 기기만 로그아웃"은 브라우저에서 토큰을 지우는 것으로 끝나고, **분실·유출 시에는 `auth_session_reset`(전체 무효)** 이 답이다.
   → 개별 폐기가 필요해지면 `sub`+`iat` 를 담은 작은 폐기 목록(속성/캐시)을 둔다.
4. **체험 재사용** — 체험은 이메일 기준 1회. 새 구글 계정을 만들면 다시 받을 수 있다(무료 서비스에서 흔한 한계). 전화 인증·결제수단 지문은 이번 범위 밖.
5. **명단 삭제 = 체험 초기화** — 관리자만 가능하지만 위험하다. 운영 규칙: **지우지 말고 `blocked`**. 삭제가 필요하면 먼저 `auth_users_list` 로 남기고, 드라이브 파일 버전 기록으로 복구한다.
6. **로그인 시 파일 쓰기** — 로그인마다 `last_login_at` 을 갱신하므로 드라이브 쓰기가 1회 발생한다. 사용자가 수십 명 규모에서는 문제없지만, 수백 명이 매일 들어오면 `last_login_at` 을 캐시(6시간)로 미루는 최적화가 필요하다.
7. **시도 제한이 전역 카운터** — GAS 는 클라이언트 IP 를 주지 않는다. 지금은 배포 전체 10분 60회. 공격이 오면 정상 사용자도 잠깐 막힐 수 있다(그래도 tokeninfo 비용·남용은 막힌다).
8. **`auth_config` 공개** — 클라이언트 ID 는 원래 브라우저로 내려가는 공개 값이라 문제없다. 다만 "이 서버가 구글 로그인을 쓰는지"는 드러난다.

---

## 11. 시험·검증

```bash
npm test          # 정적 검사 + 13종 (2026-12-01: 2,653건 통과)
npm run test:only # 시험만
node tests/gis_auth.test.js     # 모듈 141건
node tests/gis_server.test.js   # GAS 연동 99건
node tests/gis_session.test.js  # 세션 권한 범위 42건
node tests/gis_ui.test.js       # 화면 도우미·배선 68건
```

| 시험 | 지키는 것 |
|---|---|
| `gis_auth.test.js` (141) | 준비 상태 · 토큰 판정 5종 · 3일 체험 계산 · 만료 경계(1ms) · 관리자 승인 규칙 · 세션 위조(서명 변조·다른 키·공격자 서명) · 원본 레코드 불변 |
| `gis_server.test.js` (99) | 열쇠 없는 문 3개 · 설정 없음 폴백 · tokeninfo 실패 처리 · 명단 파일 구조·rev · 재로그인 갱신 · 관리자 무제한 · 3일 만료(세션 살아 있어도) · 정지 즉시 반영 · 명단 권한(비서 키 거절) · 승인·연장·정지 · 세션 키 교체 · **기존 키 로그인 유지** · 깨진 명단 보존 · tokeninfo 캐시 · 시도 제한 |
| `gis_session.test.js` (42) | 세션 문 — 빈·위조 세션 · 체험 세션의 `trial_limited` · 관리자 세션의 포털 전체 + 명단·승인 · `session_scope`(비서 키·세션 관리) · 정지·만료 즉시 반영 · 키 우선 · 새 세션 미발급 · `kr-` 하위 호환 |
| `gis_ui.test.js` (68) | 화면 판정(admin/trial/expired/blocked/none) · 이 기기 저장에 이메일 없음 · 세 문 호출 모양(text/plain) · GIS 버튼(client_id 는 서버 값) · 포털·회의실 배선(로그인 문·세션 전송·잠금·승인 패널) |

- 가짜 서버(`tests/lib/portal_fake_server.js`)에 `tokeninfo` 응답 등록(`addTokeninfo`)·응답 코드(`setFetchCode`)·HMAC 을 추가했다. **실제 네트워크를 부르지 않는다.**
- 정적 검사(`tools/check.js`)가 이제 `apps-script/*.gs` **모든 파일**의 문법을 본다(파일이 늘어도 검사에서 빠지지 않게).

---

## 12. 운영·장애 대응

| 증상 | 확인 | 조치 |
|---|---|---|
| 화면에 "구글 로그인이 아직 설정되지 않았어요" | `auth_config` 의 `reason` | `GOOGLE_OAUTH_CLIENT_ID` 확인 → 재배포 |
| 레이 님 계정이 체험 3일로 시작 | `auth_config` 의 `admin_configured` | `AUTH_ADMIN_EMAILS` 에 레이 님 구글 계정을 넣고 재배포 (그 전에 만든 레코드는 `auth_user_set` 으로 열면 된다) |
| `invalid_token` 이 계속 | 콘솔의 **승인된 JavaScript 원본**에 `https://s2ongrae.github.io` 가 있는지 · 동의 화면 게시 상태(테스트면 테스트 사용자) | 원본 추가 또는 앱 게시 |
| `aud_mismatch` | 다른 프로젝트에서 만든 클라이언트 ID 를 넣었는지 | 속성 값 교체 |
| `token_expired` | 브라우저 시계가 많이 틀어졌는지(폰 시간 자동 설정) | 시간 설정 후 다시 로그인 |
| `store_error` | 드라이브 `김성래포털/포털_인증.json` 이 JSON 인지(드라이브에서 열어 보기) | 파일 버전 기록에서 직전 버전 복원. **빈 파일로 새로 만들지 않는다** |
| 세션이 갑자기 전부 끊김 | `auth_session_reset` 을 실행했는지 | 정상 동작 — 다시 로그인 |
| 누가 체험을 계속 받음 | `auth_users_list` 의 `login_count`·`created_at` | 해당 이메일 `blocked`, 필요하면 관리자 메모 |
| 로그인이 갑자기 `too_many` | 10분 60회 제한 | 몇 분 뒤 다시. 반복되면 tokeninfo 남용 시도로 본다 |

**값을 바꿨을 때**: 속성만 바꾸고 **재배포하지 않으면** 반영되지 않는다(버전 고정 배포). 배포 후 `ping` 의 `version` 이 `2026-12-01.gisui` 인지 확인.

---

## 13. 화면 연결 — 구현된 방식 (2026-12-01)

포털(`index.html`)·`/room/`·*(옛 구상·미적용)* `insurance-pro` 모두 **같은 4단계**다. 실제 코드는 `auth-client.js` 한 곳에 있다.

```html
<!-- 1) 스크립트 — GIS 클라이언트와 공용 도우미(auth-client.js). 값은 없다 -->
<script src="https://accounts.google.com/gsi/client" async defer></script>
<script src="auth-client.js?v=1"></script>
```

```js
// 2) 설정을 서버에서 먼저 읽는다(클라이언트 ID 를 코드에 넣지 않는다 — 저장소가 공개다)
const cfg = await GisClient.config(url);            // 열쇠 없이 POST(text/plain)
const g = GisClient.gis(cfg);                       // {ready, clientId, message, trialDays, sessionHours}
if (!g.ready) { /* "구글 로그인 준비 중" + 관리자 키 토글 펼침. 기존 키 로그인은 그대로 */ }

// 3) 버튼 — client_id 는 auth_config 가 준 값만 쓴다
await GisClient.ensure();                           // gsi/client 로드(실패해도 화면은 산다)
GisClient.render(document.getElementById('gsi-btn'), cfg, async (credential, code) => {
  if (!credential) return;                          // 취소·실패
  const r = await GisClient.login(url, credential); // {ok, token, exp, access}
  if (r.ok) {
    GisClient.saveSession(r.token, r.exp);          // localStorage 'portal_session' (12시간)
    const v = GisClient.state(r.access);            // 화면 판정(아래)
    if (v.dataScope === 'all') openPortal();        // 관리자
    else showLockOrTrialNotice(v);                  // 체험·정식(비관리자)·만료·정지
  } else showLoginError(r.error || r.code);         // expired·blocked 는 r.access 로 안내 화면
});

// 4) 화면을 열 때마다 권한을 서버에 다시 묻는다(정지·만료가 즉시 반영되게)
const s = GisClient.session();
if (s) {
  const r = await GisClient.check(url, s);          // gis_session
  if (r.ok) renderAccess(GisClient.state(r.access));
  else if (r.code === 'bad_signature' || r.code === 'expired') GisClient.clearSession();
}
```

데이터를 부를 때는 **`key` 가 있으면 `key`, 없으면 `session`** 하나만 싣는다.

```js
const body = Object.assign({}, payload, { action });
if (PORTAL_KEY) body.key = PORTAL_KEY; else body.session = GisClient.session();
```

`GisClient.state(access)` 가 돌려주는 화면 판정(서버 `SESSION_SCOPE` 와 같은 정책):

| 필드 | 뜻 |
|---|---|
| `tone` | `admin` · `trial` · `active` · `expired` · `blocked` · `none` — 배지 색·아이콘 |
| `label` / `message` | 서버가 준 문구 그대로(`access.label`·`access.message`) |
| `badge` | 상단 칩 글자(관리자 · 무료체험 3일 남음 …) |
| `dataScope` | `all`(포털 전체) · `none`(로그인은 됐지만 데이터는 아직) · `locked`(정지·만료) |
| `canApprove` | 관리자 회원 승인 패널을 그릴 수 있는가 |

- 화면에 그릴 때는 반드시 `esc()` — 구글 프로필 이름은 **다른 사람이 정할 수 있는 값**이다.
- 토큰은 `localStorage`(12시간). 공용 PC 라면 `sessionStorage` 로 바꾸는 것을 권한다(§10-3).
- **화면은 판정을 새로 만들지 않는다** — 서버가 준 `access` 를 옮기기만 한다(두 곳이 갈라지지 않게).

---

## 14. 파일·변경 요약

| 파일 | 변화 |
|---|---|
| `apps-script/GisAuth.gs` | **신규** — 순수 인증 모듈(토큰 판정·체험·승인·세션), 418줄 |
| `apps-script/Code.gs` | 🔐 블록 추가 — 속성·저장소·tokeninfo·액션 6개 · `doPost` 분기 · `SERVER_VERSION` · **`SESSION_SCOPE`·`sessionCall_`·`portalAction_`**(2차 PR) |
| `auth-client.js` | **신규** — 공용 브라우저 도우미(세 문·세션 저장·화면 판정·GIS 버튼) |
| `index.html` | 로그인 문(구글 버튼 + 관리자 키 접힌 폴백) · 권한 배지 · 잠금 화면 · 회원 승인 패널 · 서버 호출이 `key`/`session` 을 골라 실음 |
| `room/index.html` · `room/app.js` · `room/app.css` · `room/sw.js` | 같은 로그인 문·권한 화면 · 세션으로 보내기 · 권한 없으면 데이터 호출 금지 · 캐시 v8 |
| `docs/GOOGLE_GIS_AUTH_SPEC.md` | **신규 → v2** — 이 문서(§6-3·§7·§8-1·§9·§13·§14) |
| `tests/gis_auth.test.js` | **신규** — 141건 |
| `tests/gis_server.test.js` | **신규** — 99건 |
| `tests/gis_session.test.js` | **신규** — 세션 권한 42건 |
| `tests/gis_ui.test.js` | **신규** — 화면·배선 68건 |
| `tests/lib/load_gis.js` | **신규** — GisAuth.gs 를 Node 로 올리는 도우미 |
| `tests/lib/portal_fake_server.js` | tokeninfo 응답·HMAC 추가(기존 시험 영향 없음) |
| `tests/run-all.js` | `gis_auth`·`gis_server`·`gis_session`·`gis_ui` 추가, GisAuth.gs 복사 |
| `tools/check.js` | `apps-script/*.gs` 전부 문법 검사 |
