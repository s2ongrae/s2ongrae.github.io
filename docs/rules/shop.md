# @daejeon_daily 상품 링크 허브 (`/shop/`) — 2026-12-29

> 유튜브 `@daejeon_daily` 쇼츠·릴스는 설명란·고정댓글의 URL 이 클릭되지 않는다(2023-08-31 이후). 그래서 채널 프로필 첫 번째 링크 자리에 둘 **상품 링크 허브**를 독립 정적 페이지로 만든다. 진단·근거는 `2026-12-29_쿠팡파트너스_쇼핑커넥트_전환개선_c53a.md`(피투, 2026-12-29).
>
> **2026-12-29 3kpm 전면 리디자인**: 레이 님이 실화면을 "개 짜치는데? 겁나 ai로 만든거같고"라며 반려(사진 0장 · 빨간/회색 박스 줄글 · `링크 준비 중` 비활성 카드 도배 · 노란 경고 박스 · `1월 예정` 도배). 인스타그램/오늘의집 샵 감성의 조용한 그리드로 다시 만들었다.

## 파일

| 파일 | 하는 일 |
|---|---|
| `shop/index.html` | 화면 한 장. 헤더 바로 아래 `.disc` 대가성 배너, 빈 화면(`#empty`)과 `#cards` 그리드, 푸터 채널 링크. noindex. |
| `shop/shop.css` | 모바일 360/390 우선 2열 그리드 · 1024px+ 4열. 화이트 고정(`color-scheme: light`), 외부 폰트·이미지 없음. |
| `shop/shop.js` | `shop-links.json` 을 읽어 **유효 링크(live + 쿠팡 주소)가 있는 상품만** 그린다(`visibleItems`). `textContent` 로만 그린다(`innerHTML` 금지). |
| `shop/shop-links.json` | 정본 데이터(스키마 `shop.links/v1`) — 11·12탄 + 1월 예정 5선 **7항목 그대로 유지**, `url`(빈 글자)·`status`. |
| `tests/shop.test.js` | 이 화면·데이터 계약 시험. `tests/run-all.js` 가 뒤에 붙여 돌린다. |
| `tests/seo.test.js` | `NOINDEX_PAGES` 에 `/shop/` 을 넣어 noindex·sitemap 제외를 확인한다. |

## 왜 `data/shop-links.json` 이 아니라 `shop/shop-links.json` 인가

- 초안 파일명은 `data/shop-links.json` 이었는데, `tools/privacy-guard.js` 의 `BAD_FILES` 규칙 `/(^|\/)(gaegyebu-data|data)\//i`("실제 데이터 폴더")에 걸려 CI(`privacy-guard`)가 실패한다.
- 그래서 `skills/ai-skills.json` 과 같은 방식으로 데이터 파일을 페이지와 같은 `shop/` 폴더에 두고 `./shop-links.json` 으로 읽는다. 파일이 없거나 형식이 깨지면 `#error` 안내를 보여 준다.

## 화면 계약 (깨면 안 되는 것)

- **노출 필터 — 데이터는 유지, 화면은 숨김**: `shop-links.json` 의 상품 7항목은 지우지 않는다. 화면에는 `linkState(item) === 'live'` 인 상품(실제 쿠팡 파트너스 링크가 있는 상품)만 그린다. `pending_link`(링크 준비 중)·`planned`(1월 예정)는 `visibleItems()` 가 걸러 **카드를 만들지 않는다**(`buildCard()` 가 `null`). `status: "live"` 여도 주소가 쿠팡이 아니면 `linkState()` 가 `pending` 으로 내려 숨긴다.
- **빈 화면**: 보여 줄 상품이 0개면 `#cards` 를 `hidden` 으로 두고 `#empty` 의 **"곧 만나볼 수 있어요"** 한 줄 + 짧은 설명 + 푸터의 인스타그램·유튜브 채널 링크(`.ch`)만 깔끔하게 보여 준다. `링크 준비 중` 카드·`1월 예정` 도배 금지.
- **대가성 문구**: 헤더 바로 아래 `.disc` 단일 텍스트 배너에 `이 페이지의 링크는 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.` 를 접지 않고 그대로 보여 준다(공정위 심사지침·예규 499호 — 첫 화면에서 클릭 전에 알아볼 수 있어야 하고 '더보기'·댓글 뒤에 숨기지 않는다). 배경 `#F5F5F5`·상하 1px `#ECECEC` 헤어라인·11.5px 차분한 회색 글자. 노란 경고 상자 금지. `shop-links.json` 의 `disclosure` 도 같은 문장이다.
- **그리드 (인스타/오늘의집 샵 감성)**: 폰 360~390px 에서 **2열** `repeat(2,minmax(0,1fr))`, 720px+ 3열, 1024px+ **4열**, 본문 최대 너비 **1000px 중앙 정렬**. 카드 한 장 = ① 정사각 썸네일(`aspect-ratio:1/1`, `object-fit:cover`, 1px `#ECECEC` 보더, 라운드 10px) ② 1줄 제목(13.5px, `white-space:nowrap`·`overflow:hidden`·`text-overflow:ellipsis`, 전체 제목은 `title` 속성) ③ 가격(있을 때만, 볼드 800) ④ 단일 버튼 `.cta` **`보러가기 →`**(포인트 컬러 `#FF5A36` pill, `min-height:40px`). 그림자·그라데이션·이모지 없음. 배경 `#FFFFFF`·텍스트 `#111111`·포인트 컬러 1개.
- **썸네일 사진**: `items[].image` 에 `https://…` 또는 `/…`·`./…` 상대 경로가 있으면 `<img src alt loading="lazy">` 로 그린다(`isSafeImage` — `javascript:`·`//`·`http:` 거절). 사진이 없으면 톤 다운 단색(`#F4F4F2`)에 쇼핑백 라인 SVG 플레이스홀더(`.thumb-ph`)만 둔다. 지금 7항목에는 `image` 가 없다(실사진 없음).
- **브랜드 톤**: 페이지 제목은 그대로 **단점 먼저 말하는 살림** — 직접 써 본 살림템을 단점부터 말한다는 톤은 유지하되, 카드에서는 빨간 단점 박스·회색 체크포인트 박스를 뺀다. 에피소드/분류 칩·평점/리뷰 줄·`1월 예정` 표식·`링크 준비 중` 비활성 버튼도 카드에서 뺀다. 데이터의 `cons`·`points`·`rating`·`reviews` 는 지우지 않고 나중에 상세 페이지·발행 자료용으로 남긴다.
- **가짜 제휴 링크 금지**: 파트너스 단축 링크가 발급되기 전에는 `url` 을 빈 글자(`""`)로 두고 `status` 를 `pending_link`(최근 편)·`planned`(1월 예정)로 둔다. 화면은 `href` 를 만들지 않는다.
  - `shop.js` 의 `isCoupangLink()` 는 `https://link.coupang.com/…` · `https://www.coupang.com/…` · `https://m.coupang.com/…` 만 통과시킨다.
  - 링크를 열 때만 `<a href target="_blank" rel="sponsored noopener noreferrer">` 를 만든다.
- **터치 44px 이상**: 버튼 `.cta` 40px(카드 안, 40~44px), 채널 링크 `.ch` 44px. 360px·390px 에서 가로 넘침 0px(`min-width:0`, `overflow-wrap:anywhere`).
- **외부 스크립트·트래커 0**: 외부 요청은 `shop-links.json`(같은 origin) 하나뿐. 외부 주소는 인스타그램·유튜브 채널 링크와(링크가 열리면) 쿠팡 링크뿐이다. 서비스워커 등록 없음.
- **noindex**: 검색 색인은 막는다(`robots noindex, nofollow`) — 유입은 채널 프로필 링크 하나로만 받는다. `sitemap.xml` 에 넣지 않는다.
- **숫자는 확인일과 함께**: 가격·평점·리뷰 수는 `priceCheckedOn`(확인일)을 붙여 보여 주고, `최저가·판매 1위·100%·할인율` 같은 단정은 쓰지 않는다. 값이 없으면 지어내지 않고 칸을 뺀다(`rating: null` → 점수 없이 리뷰 수만). 푸터 '상품 정보 확인일'(`#checked-on`)도 데이터의 `priceCheckedOn` 과 같은 날짜로 맞춘다(2026-12-28).

## 파트너스 링크를 받으면 (활성화 방법)

1. 쿠팡 파트너스에서 그 상품의 단축 링크(`https://link.coupang.com/a/…`)를 발급받는다(`lptag=AF6983630` 확인).
2. `shop/shop-links.json` 의 해당 `items[].url` 에 링크를 넣고 `status` 를 `"live"` 로 바꾼다. `linkLabel` 은 기본 `쿠팡에서 보기`. 사진이 있으면 `items[].image` 에 `https://…` 주소를 넣는다(없으면 플레이스홀더).
3. `npm test` → `node tools/privacy-guard.js --all` → PR. 병합·배포는 레이 님 승인 뒤.
4. `live` 가 1개라도 생기면 빈 화면이 사라지고 그 상품부터 2열 그리드에 보인다. `planned` 는 `status` 를 `"live"` 로 바꾸기 전까지 계속 숨는다.

- 11·12탄 단축 링크는 **아직 미발급**(2026-12-29 기준)이다. 발급 전에는 어떤 URL 도 넣지 않는다.
- 가격·평점·리뷰는 가격 추적 사이트의 2026-12-28 값이다(쿠팡 직접 접속 403). 발행 직전 쿠팡 앱·PC 에서 재확인이 필요하고, 바뀌었으면 `price`·`priceCheckedOn`·`priceNote` 를 고친다.
- 1월 예정 5선은 **후보**다. 확정 전에는 `status: "planned"` 를 유지한다.

## 쓰지 않는 말

`최저가`·`판매 1위`·`100% 해결`·`할인율 ○%`·`무료배송` 처럼 근거 없는 단정. 대신 `확인가 2026-12-28`·`변동 가능`·`최근 최저 ○원까지 내려간 적 있음` 처럼 사실과 날짜로 쓴다.
