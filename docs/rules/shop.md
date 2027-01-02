# @daejeon_daily 상품 링크 허브 (`/shop/`) — 2026-12-29

> 유튜브 `@daejeon_daily` 쇼츠·릴스는 설명란·고정댓글의 URL 이 클릭되지 않는다(2023-08-31 이후). 그래서 채널 프로필 첫 번째 링크 자리에 둘 **상품 링크 허브**를 독립 정적 페이지로 만든다. 진단·근거는 `2026-12-29_쿠팡파트너스_쇼핑커넥트_전환개선_c53a.md`(피투, 2026-12-29).
>
> **2026-12-29 3kpm 전면 리디자인**: 레이 님이 실화면을 "개 짜치는데? 겁나 ai로 만든거같고"라며 반려(사진 0장 · 빨간/회색 박스 줄글 · `링크 준비 중` 비활성 카드 도배 · 노란 경고 박스 · `1월 예정` 도배). 인스타그램/오늘의집 샵 감성의 조용한 그리드로 다시 만들었다.
>
> **2026-12-29 wmvm 동시 노출 확정**(포털 `Q-20261229-162901-wmvm`, 레이 님 "니 추천대로 싹다 진행해"): `/shop/` 에 **쿠팡 파트너스 제휴 상품**과 **묘한살림 직판 상품**을 함께 보여 준다. 원장은 `shop/product-contracts.json`(`myohan.product_link_contracts/v1`, 계약 스키마 `myohan.product_link_contract/v1` — `g2jb` 계약서)이고, 기존 `shop/shop-links.json`(`shop.links/v1`)은 그대로 둔다. 계약 파일을 못 읽으면 `shop-links.json` 으로 fallback 한다.
>
> **2027-01-01 경미 QA 3건**: 제목 1줄 말줄임을 2줄 `line-clamp` 로 넓히고, `.cta`·`.soon` 터치 높이를 44px 로 올리고, 쿠팡 제휴 카드가 0장이면 `.disc` 대가성 배너를 숨긴다.
>
> **2027-01-02 쿠팡 파트너스 링크 7개 발급**: 11·12탄 2개 + 1월 예정 5선 5개 모두 단축 링크(`https://link.coupang.com/a/…`)를 발급받아 `shop_hub`·`shop-links` 에 `live` 로 반영했다(파트너스 간편 링크 API 생성, 302 목적지 `vp/products/{productId}?itemId={itemId}`, `lptag=AF6983630`). 가격 변동 2건: COVERONE JGD-C01 7,500→7,800원, 레토 LLS-C10 11,390→10,320원. 한경희 HL-SM610 은 그레이 `HL-SM610GR` 기본 연결. 확인일 2027-01-01~02.

## 파일

| 파일 | 하는 일 |
|---|---|
| `shop/index.html` | 화면 한 장. 헤더 바로 아래 `.disc` 대가성 배너(`#disc`, 처음엔 `hidden` — 제휴 카드가 1장 이상 그려질 때만 JS 가 연다), `#catalog` 안 두 묶음(`#sec-affiliate` 쿠팡 제휴 · `#sec-myohan` 묘한살림), 빈 화면(`#empty`), 푸터 채널 링크. noindex. |
| `shop/shop.css` | 모바일 360/390 우선 2열 그리드 · 1024px+ 4열. 화이트 고정(`color-scheme: light`), 외부 폰트·이미지 없음. `.badge`(광고/제휴 배지) · `.soon`(곧 오픈 라벨) · `.card.is-target`(딥링크 강조). |
| `shop/shop.js` | `product-contracts.json` 을 먼저 읽어(`catalogFromContracts`) 제휴·묘한살림 카드를 나눠 그리고(`renderCatalog`), 실패하면 `shop-links.json` 으로 fallback(`catalogFromLinks` — 옛 `visibleItems` 와 같은 live 쿠팡 링크 필터). `/shop/#<slug>` 딥링크(`applyDeepLink`). `textContent` 로만 그린다(`innerHTML` 금지). |
| `shop/product-contracts.json` | **공개 계약 원장**(스키마 `myohan.product_link_contracts/v1`). `products[]` 각각 `myohan.product_link_contract/v1` — 쿠팡 제휴 7항목(`affiliate_coupang`) + 묘한살림 직판 5항목(`myohan_domestic`). 원가·마진·개인정보 0건. |
| `shop/shop-links.json` | 옛 정본(스키마 `shop.links/v1`) — 11·12탄 + 1월 예정 5선 **7항목 그대로 유지**, `url`(쿠팡 단축 링크 7개)·`status`(7개 모두 `live`, 발급 전에는 `pending_link`·`planned`). fallback 및 `cons`·`points`·`rating`·`reviews` 자료로 남긴다. |
| `tests/shop.test.js` | 이 화면·데이터 계약 시험. `tests/run-all.js` 가 뒤에 붙여 돌린다. |
| `tests/seo.test.js` | `NOINDEX_PAGES` 에 `/shop/` 을 넣어 noindex·sitemap 제외를 확인한다. |

## 왜 `data/shop-links.json` 이 아니라 `shop/shop-links.json` 인가

- 초안 파일명은 `data/shop-links.json` 이었는데, `tools/privacy-guard.js` 의 `BAD_FILES` 규칙 `/(^|\/)(gaegyebu-data|data)\//i`("실제 데이터 폴더")에 걸려 CI(`privacy-guard`)가 실패한다.
- 그래서 `skills/ai-skills.json` 과 같은 방식으로 데이터 파일을 페이지와 같은 `shop/` 폴더에 두고 `./product-contracts.json` · `./shop-links.json` 으로 읽는다. 파일이 없거나 형식이 깨지면 `#error` 안내를 보여 준다.

## 화면 계약 (깨면 안 되는 것)

- **두 묶음 동시 노출**: `#sec-affiliate`(쿠팡 제휴 추천)와 `#sec-myohan`(묘한살림 직접 고른 살림)을 나눠 그린다. 한 묶음에 카드가 0장이면 그 묶음 제목·설명까지 숨기고(`hidden`), 둘 다 0장이면 `#catalog` 대신 `#empty` 의 **"곧 만나볼 수 있어요"** 만 보여 준다.
- **제휴 카드 = `[광고/제휴]` 배지 + 대가성 고지**: `affiliate_*` 상품은 `channels.shop_hub.partnerUrl` 이 실제 유효한 제휴 링크(쿠팡은 `https://link.coupang.com/…` · `www.coupang.com` · `m.coupang.com`, 네이버 쇼핑커넥트는 `https://naver.me/…`)이고 `status === "live"` 일 때만 카드를 그린다(`buildAffiliateCard`). 카드 썸네일 왼쪽 위에 `[광고/제휴]` 배지(`.badge`)를 붙이고, 링크는 `<a href target="_blank" rel="sponsored noopener noreferrer">`. `disclosureRequired: true` 인 상품의 상단 공정위 대가성 문구는 헤더 바로 아래 `.disc` 배너에 접지 않고 그대로 보여 준다(공정위 심사지침·예규 499호 — 첫 화면에서 클릭 전에 알아볼 수 있어야 하고 '더보기'·댓글 뒤에 숨기지 않는다). 다만 쿠팡 제휴 카드가 0장이면 `.disc`(`#disc`)는 `hidden` 으로 숨긴다(제휴 링크가 하나도 없는데 제휴 고지만 남으면 오해를 준다). `renderCatalog` 가 그린 제휴 카드 수(`affiliate`)로 연동한다.
- **대가성 문구 범위 명확화**: `.disc` 는 쿠팡 파트너스 문장 뒤에 `[광고/제휴] 표시가 붙은 카드에만 해당하며, 묘한살림 상품은 묘한살림이 직접 파는 상품입니다.` 를 덧붙여 제휴 카드와 묘한살림 직판 카드가 섞여 보이지 않게 한다. 묘한살림 카드에는 `[광고/제휴]` 배지를 붙이지 않는다(`disclosureRequired: false`).
- **묘한살림 직판 카드 = `곧 오픈 (1월 중순)` 비활성 카드**: `myohan_*` 상품은 개업(`2027-01-02`)·통신판매업 신고(`2027-01-04`) 전이라 모든 채널이 `status: "draft"`, `url: ""` 이다. 화면은 **구매 링크(`<a>`)를 만들지 않고**, `displayLabel`(계약의 `"곧 오픈 (1월 중순)"`)을 `.soon` 라벨로 단다. 가격 숫자도 내보이지 않는다(오픈 전 검토가라 오해를 막는다). `status === "live"` 이고 `https://` 판매 주소가 생기면 그때만 `보러가기 →` 링크(`rel="noopener noreferrer"`, `sponsored` 아님)로 바뀐다.
- **가짜 링크 금지**: 파트너스 단축 링크가 없는 상품은 계약의 `channels.shop_hub.partnerUrl` 을 빈 글자(`""`)로 두고 `status: "draft"` · `partnerStatus: "pending_link" | "planned"` 로 두며 화면은 `href` 를 만들지 않는다. 2027-01-02 7개 상품 모두 발급돼 `partnerUrl`·`shop-links.json` `url` 이 `https://link.coupang.com/a/…` 단축 링크이고 `status`·`partnerStatus` 는 `live` 다.
- **딥링크 `/shop/#<slug>`**: 해시의 `<slug>` 는 계약 `tracking.slug`(예 `ep11-lkouy-ym06` · `myohan-32293617`)다. 카드마다 `id="card-<slug>"` · `data-slug` 를 붙이고, 페이지가 그려진 뒤 `applyDeepLink()` 가 그 카드로 스크롤해 `.is-target`(포인트 컬러 outline)으로 강조한다. 해시가 바뀌면(`hashchange`) 다시 강조한다. 없는 slug 면 아무 일도 하지 않는다.
- **그리드 (인스타/오늘의집 샵 감성)**: 폰 360~390px 에서 **2열** `repeat(2,minmax(0,1fr))`, 720px+ 3열, 1024px+ **4열**, 본문 최대 너비 **1000px 중앙 정렬**. 카드 한 장 = ① 정사각 썸네일(`aspect-ratio:1/1`, `object-fit:cover`, 1px `#ECECEC` 보더, 라운드 12px) ② 2줄 말줄임 제목(14px, `display:-webkit-box`·`-webkit-line-clamp:2`·`-webkit-box-orient:vertical`·`overflow:hidden`·`white-space:normal`, `max-height:2.8em` fallback, 전체 제목은 `title` 속성) ③ 가격(있을 때만, 볼드 800, `tabular-nums`) ④ 단일 버튼 `.cta` **`보러가기 →`**(포인트 컬러 `#FF5A36`, 라운드 8px, `min-height:44px`) 또는 묘한살림 `.soon` 라벨(라운드 8px). 그림자·그라데이션·이모지 없음. 배경 `#FFFFFF`·텍스트 `#111111`·포인트 컬러 1개.
- **한글 줄바꿈·모션·숫자(2027-01-01 unslop)**: `body` 에 `word-break:keep-all; overflow-wrap:anywhere`(어절 중간 줄바꿈 방지 + 긴 URL 넘침 방지), `.thumb img` 모션은 단일 곡선 `transition:transform .3s cubic-bezier(0.22,1,0.36,1)`, 푸터 확인일 `#checked-on` 과 `.price` 에 `font-variant-numeric:tabular-nums`. 글자 크기·여백은 4px 그리드(글자는 12/14/16/20/24px 2px 스케일), 버튼 `.cta`·`.soon`·`.ch` 라운드 8px, 카드/썸네일 라운드 12px. **웹폰트는 여전히 로딩하지 않는다** — 이 페이지의 `외부 요청은 같은 origin JSON 뿐` 계약(`tests/shop.test.js` 의 외부 stylesheet·`@import`·`url()` 금지)을 지키려고 시스템 폰트 스택을 그대로 쓴다(Pretendard CDN 을 넣으려면 이 계약부터 바꿔야 함).
- **썸네일 사진**: `image` 에 `https://…` 또는 `/…`·`./…` 상대 경로가 있으면 `<img src alt loading="lazy">` 로 그린다(`isSafeImage` — `javascript:`·`//`·`http:` 거절). 사진이 없으면 톤 다운 단색(`#F4F4F2`)에 쇼핑백 라인 SVG 플레이스홀더(`.thumb-ph`)만 둔다. 지금 12항목에는 `image` 가 없다(실사진 없음).
- **브랜드 톤**: 페이지 제목은 그대로 **단점 먼저 말하는 살림** — 직접 써 본 살림템을 단점부터 말한다는 톤은 유지하되, 카드에서는 빨간 단점 박스·회색 체크포인트 박스를 뺀다. 에피소드/분류 칩·평점/리뷰 줄·`1월 예정` 표식·`링크 준비 중` 비활성 버튼도 카드에서 뺀다. 데이터의 `cons`·`points`·`rating`·`reviews` 는 지우지 않고 나중에 상세 페이지·발행 자료용으로 남긴다.
- **터치 44px 이상**: 버튼 `.cta`·`.soon` 44px, 채널 링크 `.ch` 44px. 360px·390px 에서 가로 넘침 0px(`min-width:0`, `overflow-wrap:anywhere`).
- **외부 스크립트·트래커 0**: 외부 요청은 같은 origin JSON(`product-contracts.json` → 실패 시 `shop-links.json`)뿐. 외부 주소는 인스타그램·유튜브 채널 링크와(링크가 열리면) 제휴·판매 링크뿐이다. 서비스워커 등록 없음.
- **noindex**: 검색 색인은 막는다(`robots noindex, nofollow`) — 유입은 채널 프로필 링크 하나로만 받는다. `sitemap.xml` 에 넣지 않는다.
- **숫자는 확인일과 함께**: 가격·평점·리뷰 수는 확인일과 함께 보여 주고, `최저가·판매 1위·100%·할인율` 같은 단정은 쓰지 않는다. 값이 없으면 지어내지 않고 칸을 뺀다. 푸터 확인일(`#checked-on`)은 쿠팡 제휴 항목 `priceCheckedOn`(2027-01-01~02)과 맞춘다.

## 계약 원장 `shop/product-contracts.json` (공개 안전 필드만)

- 봉투: `{ "schema": "myohan.product_link_contracts/v1", "updatedAt": "2027-01-02", "products": [ <myohan.product_link_contract/v1> … ] }` — 12개 상품(쿠팡 제휴 7 · 묘한살림 5).
- 상품 공통: `schema` · `productId`(유일) · `sourceType`(`affiliate_coupang` | `myohan_domestic` …) · `title` · `updatedAt` · `channels` · `contentRefs[]` · `tracking{slug, shopAnchor, utmCampaign, coupangSubId, naverCampaignTag}`.
- `affiliate_coupang`: `productId` = `aff-coupang-<에피소드>-<모델>`(예 `aff-coupang-11-ym06`), `channels.shop_hub = { url: "https://s2ongrae.github.io/shop/#<slug>", priceKrw, status: "live", disclosureRequired: true, partnerUrl: "https://link.coupang.com/a/…", partnerStatus: "live", checkedAt, note }`(링크 미발급 상태는 `status: "draft"` · `partnerUrl: ""` · `partnerStatus: "pending_link" | "planned"`), `compliance.disclosure` = 쿠팡 파트너스 문장. `tracking.coupangSubId` 는 미검증이라 `null` 유지.
- `myohan_domestic`: `productId` = `myohan-<도매꾹 번호>`(예 `myohan-32293617`), `displayLabel: "곧 오픈 (1월 중순)"`, `copy{tone, sub}`, `channels.smartstore = { url: "", priceKrw(검토가), status: "draft", disclosureRequired: false, productNo: null, checkedAt, note }`. 다른 마켓 채널(에이블리·지그재그·쿠팡윙·오늘의집·G마켓·11번가)은 `smartstore-hub` 채널 설정이 확정된 뒤 추가한다.
- **공개 금지**: 원가(`cost`·`supply_price`)·마진·개인정보(집 주소·전화번호)·키. `privacy-guard` 와 `tests/shop.test.js` 가 막는다.

## 파트너스 링크를 받으면 (활성화 방법)

1. 쿠팡 파트너스에서 그 상품의 단축 링크(`https://link.coupang.com/a/…`)를 발급받는다(`lptag=AF6983630` 확인).
2. `shop/product-contracts.json` 의 해당 상품 `channels.shop_hub.partnerUrl` 에 링크를 넣고 `status` 를 `"live"` 로 바꾼다(`partnerStatus` 도 `"live"`). `shop/shop-links.json` 의 `items[].url` · `status` 도 같은 값으로 맞춘다(두 파일 정합 시험 있음). 사진이 있으면 상품에 `"image": "https://…"` 를 넣는다(없으면 플레이스홀더).
3. 묘한살림 상품이 오픈하면(2027-01-04 신고 뒤) `channels.smartstore.url` 에 실제 판매 주소를 넣고 `status` 를 `"live"` · `productNo` 를 채운다.
4. `npm test` → `node tools/privacy-guard.js --all` → PR. 병합·배포는 레이 님 승인 뒤.
5. `live` 가 1개라도 생기면 그 상품의 카드가 해당 묶음에 보인다.

- 11·12탄·1월 예정 5선 7개 단축 링크는 **2027-01-02 모두 발급돼 `live`** 다. 링크가 없는 상품은 어떤 URL 도 넣지 않는다.
- 가격·평점·리뷰는 가격 추적 사이트의 2027-01-01~02 값이다(쿠팡 직접 접속 403). 가격 변동 2건(COVERONE 7,800원 · 레토 10,320원) 반영. 발행 직전 쿠팡 앱·PC 에서 재확인이 필요하고, 바뀌었으면 `price`·`priceCheckedOn`·`priceNote` 를 바꾼다.
- 1월 예정 5선은 2027-01-02 링크 발급과 함께 `status: "live"` 로 전환했다(발급 전에는 `status: "planned"` 로 숨김).
- 묘한살림 5종 가격은 2026-12-29 검토가다. 오픈 전 바뀔 수 있고, 그물포켓 2개입·골프우산은 가격 재검토가 필요하다(내부 대조 문서 `2026-12-29_묘한살림_5종_단점먼저_비교표_및_실판매가대조_osig_t1kw.md`).

## 쓰지 않는 말

`최저가`·`판매 1위`·`100% 해결`·`할인율 ○%`·`무료배송` 처럼 근거 없는 단정. 대신 `확인가 2027-01-01~02`·`변동 가능`·`최근 최저 ○원까지 내려간 적 있음` 처럼 사실과 날짜로 쓴다.
