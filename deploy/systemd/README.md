# 서버 사용자 유닛

## lab-fee-btc-note ('지금 비트코인 상황' LLM 해설)

컨테이너에는 claude CLI 가 없어서, 서버 호스트(measly@100.90.236.86)의 사용자 타이머가 6시간마다
`scripts/btc_status_note.py` 를 실행한다. 스크립트는 운영 API `/api/v1/market/btc-status` 의 판정값으로
`claude -p` 에게 해설을 쓰게 하고, 판정값에 없는 숫자나 매수·매도 권유가 있으면 버린 뒤
통과한 해설만 `/home/measly/lab/fee-btc-note/btc_note.json` 에 쓴다. 컨테이너는 이 폴더를 `/data/btc-note` 로
읽기 전용 마운트한다(`docker-compose.yml`). 해설이 24시간 넘게 갱신되지 않으면 화면은 템플릿 문장을 보여 준다.

설치(한 번만):

```bash
mkdir -p ~/lab/fee-btc-note ~/lab/logs      # 컨테이너가 먼저 만들면 root 소유가 되므로 배포 전에 만든다
cp ~/fee/deploy/systemd/lab-fee-btc-note.{service,timer} ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now lab-fee-btc-note.timer
systemctl --user start lab-fee-btc-note.service   # 바로 한 번 실행
tail -n 20 ~/lab/logs/fee-btc-note.log
```

해설이 안 바뀌면 로그에서 `Failed to authenticate` 를 찾는다. claude 로그인이 만료된 것이므로
`claude setup-token` 으로 받은 토큰을 `~/lab/config/claude-oauth.env`(`CLAUDE_CODE_OAUTH_TOKEN=...`)에 넣는다.

## lab-fee-btc-weather (비트코인 기상도)

서버 호스트의 사용자 타이머가 매시간 5분에 `scripts/btc_weather.py` 를 실행한다. 입력은 세 가지다.

- 가격: 운영 API `/api/v1/market/btc-24h`(24시간·1시간 변화율)와 `/btc-status`(50일 추세)
- 뉴스: my-news DB `~/lab/my-news/data/xfeed.db` 를 읽기 전용으로 열어 최근 24시간 비트코인 기사·트윗의 부정 비율
- 커뮤니티: Mac 의 my-cafe 가 4시간마다 ssh 로 보내는 `~/lab/fee-btc-note/cafe_activity.json`(카페별 글 수만, 본문 없음).
  8시간 넘게 갱신되지 않으면 이 항목은 빼고 판정한다.

결과는 `~/lab/fee-btc-note/btc_weather.json` 이고, 컨테이너가 읽어 `/api/v1/market/btc-weather` 로 내보낸다.
날짜별 기록(`daily`)이 기상도 달력이 된다.

설치(한 번만):

```bash
cp ~/fee/deploy/systemd/lab-fee-btc-weather.{service,timer} ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now lab-fee-btc-weather.timer
systemctl --user start lab-fee-btc-weather.service      # 바로 한 번 실행
python3 ~/fee/scripts/btc_weather.py --backfill 30      # 지난 30일 달력 채우기(가격·뉴스만, 기존 기록은 덮지 않음)
tail -n 20 ~/lab/logs/fee-btc-weather.log
```
