# Chip

여러 보기 중 하나를 고르는 칩으로, 고른 칩은 보라 테두리와 연보라 바탕이 됩니다.

- `ml-chip`: 동그란 칩. 듣는 사람(투자자·심사위원·학생)처럼 말로 된 보기.
- `ml-chip ml-chip--square`: 모서리 10px. 발표 시간(3분·5분·10분)처럼 숫자 보기.
- `ml-chip ml-chip--suggest`: 대체 단어 추천. 누르면 바로 바뀌는 제안이라 처음부터 연보라입니다.

선택 상태는 `aria-pressed="true"`로 표시하고, 칩 묶음에는 `role="group"`과 `aria-label`을 붙입니다. 높이는 44px, 대체 단어 칩만 40px입니다. 보기가 2~3개이고 서로 반대되는 값(격식 있게/편하게)이면 Chip 대신 SegmentedControl을 씁니다.
