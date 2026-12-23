# AGENTS.md — s2ongrae.github.io (Antigravity · 코드 에이전트 공통)

전체 상세 규격은 [`CLAUDE.md`](CLAUDE.md)에 있으며, 충돌 시 `CLAUDE.md`와 실제 코드가 우선한다.

## 공통 작업 규칙
1. 작업 시작 전 항상 `git pull --ff-only`로 최신을 확인한다.
2. 작업 전 `CLAUDE.md`와 이 `AGENTS.md`를 먼저 읽고 규격(`npm test`, `npm run sync-agents`, 공개 저장소 보안, 한국어 라벨)을 따른다.
3. 작업이 끝나면 `npm test` 통과를 확인하고 작업 브랜치를 `git push` 해 PR 을 올리는 데까지 진행한다. `main` 에 직접 푸시하지 않고, 병합은 사용자가 정한다. (회사 PC·집 노트북 둘 다 개발·push, 충돌 시 임의로 덮지 않고 보고)
4. API 키, 토큰, 비밀번호, 시트 ID, 개인정보는 코드·문서·테스트·커밋에 절대 넣지 않는다(공개 저장소).
5. 보고는 한국어 반말/구어체, 간결하게 결과 중심으로 한다.

## 프로젝트 맥락 (요약)
- **작업공간 분리**: 포털·회의실(`s2ongrae.github.io`) 작업은 보험 프로젝트 세션(`C:\dev`)과 분리해 별도 세션(cwd `C:\dev\s2ongrae.github.io`)에서 진행한다.
- **포털 GAS 재배포**: 회사 PC 기본 clasp는 회사 계정이므로 개인 계정 프로필(`--user personal`)을 사용한다.
  - 순서: `SERVER_VERSION` 올림 → (필요 시 `apps-script` 밖 임시 폴더에서 `clasp pull --user personal`로 원격 일치 확인) → `clasp push --user personal --force` → `clasp create-version --user personal "설명"` → `clasp list-deployments --user personal`에서 `@HEAD`가 아닌 기존 배포 id로 `clasp update-deployment <id> -V <n> -d "설명" --user personal` (URL 유지).

## 스킬 및 참고 문서
- 프로젝트 스킬: `.agents/skills/` (`accessibility-review`, `ecc-make-interfaces-feel-better`, `ecc-security-review`, `web-design-guidelines`)
- ECC 스킬 선정·갱신 안내: `.claude/skills/ECC.md`
