# 배포 메모 (GitHub Pages)

이 폴더는 저장소 루트에 그대로 올리면 됩니다. 모든 경로가 상대 경로라 `https://<계정>.github.io/dutch-pay/` 하위 경로에서도 동작합니다.

## 최초 배포

```bash
cd dutch-pay
git init
git add -A
git commit -m "모임 정산표 앱 v1.0"
git branch -M main
git remote add origin https://github.com/mega808-del/dutch-pay.git
git push -u origin main
```

GitHub → 저장소 **Settings → Pages** → Source: `Deploy from a branch`, Branch: `main` / `/ (root)` → Save.
1~2분 뒤 `https://mega808-del.github.io/dutch-pay/` 에서 열립니다.

## 수정 후 재배포

```bash
git add -A && git commit -m "수정 내용" && git push
```

- `sw.js`의 `CACHE` 값을 `dutch-pay-v2`처럼 올리면 설치된 앱이 새 파일을 즉시 받습니다.
- `index.html`은 서비스 워커가 네트워크 우선으로 받아오므로, 새로고침 한 번이면 반영됩니다.

## 폰에 설치

- **안드로이드 크롬**: 주소창 오른쪽 ⋮ → `앱 설치` / `홈 화면에 추가`
- **아이폰 사파리**: 공유 → `홈 화면에 추가`
