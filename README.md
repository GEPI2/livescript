# 라이브스크립트 (말랑)

발표 대본을 따라 읽어 주고, 연습을 점검하고, 질의응답 때 답 카드를 띄워 주는 웹앱이에요.

- **기능·사용 가이드:** [docs/말랑-시연-슬라이드.pdf](docs/말랑-시연-슬라이드.pdf)
- **바로 써 보기:** https://gepi2.github.io/livescript/ (PC Chrome, 마이크 허용, 홈에서 '예시')

## 실행

빌드 없는 정적 웹앱이에요. Python 3와 Chrome만 있으면 돼요. AI 키도 필요 없어요.

```bash
git clone https://github.com/GEPI2/livescript.git
cd livescript
python3 -m http.server 8765
```

Chrome에서 http://localhost:8765 를 여세요. 포트는 8765로 두세요(AI 중계가 이 주소만 받아요).

## 시험 (Node.js 18 이상)

```bash
./test.sh
```

구조는 [ARCHITECTURE.md](ARCHITECTURE.md)에 있어요.
