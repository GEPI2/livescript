# Button

할 일을 실행하는 버튼으로, 한 화면에 주요 버튼(`ml-btn--primary`)은 하나만 둡니다.

| 클래스 | 쓰임 | 예 |
| --- | --- | --- |
| `ml-btn ml-btn--primary` | 화면의 핵심 행동 하나 | 연습 시작, 새 발표 만들기 |
| `ml-btn` | 보조 행동 | 들어보기, 버전 기록, 대본 편집 |
| `ml-btn ml-btn--ghost` | 가벼운 행동, 링크처럼 | 원래 대본 보기, 해당 없음 |
| `ml-btn ml-btn--icon` | 아이콘만 (`aria-label` 필수) | 홈으로, 파일 빼기 |
| `ml-btn--lg` | 폼 맨 아래 확정 버튼 (52px) | 대본 만들기 |
| `ml-btn ml-btn--stage` | 발표 화면 이전·다음 (56px) | 앞 문장, 다음 문장 |

- 높이는 최소 44px(`control-min`)입니다.
- 글씨는 동사로 씁니다: "연습 시작", "다시 연습", "바꾸기".
- 아이콘은 글씨 왼쪽, 16px, 선 굵기 1.8px.
- 발표 모드(`data-theme="dark"`)에서 주요 버튼은 자동으로 밝은 바탕(`ink`)에 어두운 글씨(`bg`)가 됩니다.
- 화면을 옮기는 버튼은 `<a class="ml-btn">`, 그 자리에서 동작하는 버튼은 `<button type="button" class="ml-btn">`으로 씁니다.
