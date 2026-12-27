# 🎾 한울랭킹 카카오톡 단체방 자동 알림 시스템 구축 가이드

> **작성일**: 2026-12-27  
> **목적**: 매주 일요일 저녁 7시(19:00 KST)에 최신 **ATP 최근 1년 롤링 기준 한울랭킹 TOP 10** 및 전체 랭킹 웹 링크를 카카오톡 단체방에 완전 자동으로 발송하는 시스템 구성 및 운영 매뉴얼

---

## 1. 전체 아키텍처 및 동작 흐름

카카오톡 공식 API는 일반 단체 채팅방에 외부 서버가 직접 메시지를 발송하는 기능을 제공하지 않으므로, **클라우드 자동 집계(GitHub Actions + GitHub Pages)**와 **갤럭시탭 메신저봇R(알림 답장 세션)**을 결합한 2단계 무인 자동화 아키텍처로 구축했습니다.

```mermaid
flowchart LR
    A["Firestore DB<br/>(members / sessions)"] -->|"매주 일요일 17:30 KST<br/>GitHub Actions 자동 실행"| B["generate_ranking_feed.ts<br/>(ATP 최근 1년 롤링 집계)"]
    B -->|"gh-pages 배포<br/>(keep_files: true)"| C["GitHub Pages 피드<br/>latest_ranking.txt / .json"]
    C -->|"매주 일요일 19:00 KST<br/>HTTP GET 조회"| D["갤럭시탭 메신저봇R<br/>(+ Wear OS 알림 세션)"]
    D -->|"자동 발송"| E["카카오톡 단체방<br/>(한울랭킹 TOP 10 + 링크)"]
```

- **PC 전원 불필요**: 클라우드(GitHub Actions, 무료)와 상시 충전 중인 갤럭시탭만으로 1년 52주 무인 동작
- **ATP 1년 롤링 반영**: 기준일(오늘)로부터 직전 1년 이내 리그(`L.PT`), 전국대회(`R.PT`), 간식(`G.PT`) 점수만 자동 합산 (1년 경과 기록 자동 만료 제외)

---

## 2. 서버(클라우드) 구성 요소

### 2-1. 주요 파일 목록
| 파일 경로 | 역할 |
| :--- | :--- |
| `scripts/generate_ranking_feed.ts` | Firestore에서 최신 `members`/`sessions`를 조회해 ATP 최근 1년 롤링 TOP 10 집계 및 피드 파일 생성 |
| `.github/workflows/weekly_ranking_feed.yml` | 매주 일요일 **17:30 KST (`cron: '30 8 * * 0'`)** 자동 실행 및 `gh-pages` 배포 워크플로우 (GitHub 크론 지연 대비 여유 확보) |
| `src/utils/rankingPeriod.ts` | ATP 최근 1년 롤링 기간 계산 및 세션 필터링 공통 유틸리티 (웹앱 `App.tsx`와 100% 동일 로직) |
| `public/latest_ranking.txt` | 카카오톡 발송용 평문 메시지 파일 |
| `public/latest_ranking.json` | 구조화된 JSON 피드 파일 (순위 배열·집계기간·세션수 포함) |

### 2-2. 실시간 피드 URL
- **평문 메시지 (메신저봇R 조회용)**:  
  https://edongju.github.io/hanultari-league/latest_ranking.txt
- **JSON 데이터**:  
  https://edongju.github.io/hanultari-league/latest_ranking.json
- **전체 랭킹 웹페이지**:  
  https://edongju.github.io/hanultari-league/?tab=members

### 2-3. 출력 메시지 포맷 (TOP 10)
```text
🎾 한울타리 주말리그 한울랭킹 (ATP 최근 1년)
📅 집계 기간: 2025-12-28 ~ 2026-12-27

🏆 TOP 10 랭킹
🥇 1위: 박성규 (833점)
🥈 2위: 이동주 (736점)
🥉 3위: 정종원 (629점)
4위: 김종혁 (625점)
5위: 송송암 (460점)
6위: 정현돈 (450점)
7위: 황봉연 (378점)
8위: 성경훈 (352점)
9위: 이서현 (320점)
10위: 김영훈 (304점)

👉 전체 랭킹 확인하기
https://edongju.github.io/hanultari-league/?tab=members
```

---

## 3. 갤럭시탭(클라이언트) 설치 및 설정

### 3-1. 사전 앱 설치
1. **카카오톡**: 갤럭시탭에 설치 후 **보조 기기(태블릿) 동시 로그인** *(스마트폰 본계정 유지됨)*
2. **Wear OS by Google** *(설치만 하면 되며, 앱 실행 및 워치 연결 불필요)*
   - Play 스토어에서 태블릿 호환성 제한으로 보이지 않을 경우 **APKMirror**에서 직접 설치:
     - 주소: https://www.apkmirror.com/apk/google-inc/android-wear/
     - 선택 규격: **`arm64-v8a` (64비트, 일반 APK 파일)** *(구형 32비트 태블릿은 `armeabi-v7a`)*
3. **메신저봇R (MessengerBotR)**: 설치 후 봇 이름 `한울랭킹` 생성

### 3-2. 필수 권한 및 알림 설정
- **메신저봇R 권한**:
  - 안드로이드 **알림 접근 권한(Notification Access)** 허용
  - **배터리 최적화 제외**: `설정 > 애플리케이션 > 메신저봇R > 배터리 > 제한 없음` (카카오톡도 동일 적용)
  - **삼성 절전 예외 앱 등록**: `설정 > 배터리 > 백그라운드 사용 제한 > 절전 예외 앱`에 `메신저봇R`, `카카오톡` 추가
  - **포그라운드 유지**: 메신저봇R 설정에서 상단바 알림(포그라운드 서비스) 켜기
  - **Doze 완전 해제 팁 (갤럭시탭 `모드 및 루틴`)**: `설정 > 모드 및 루틴 > 루틴 추가` ➔ 조건: **매주 일요일 18:59** / 동작: **`메신저봇R` 앱 열기**로 설정하면 18:59에 시스템 알람이 태블릿을 깨워 19:00 정각 발송을 100% 보장합니다.
- **갤럭시탭 카카오톡 알림 설정**:
  - `카카오톡 설정 > 알림 > 메시지 알림` **ON**
  - `카카오톡 설정 > 알림 > 알림 표시` ➔ **`이름 + 메시지`** 선택
  - **발송 대상 단체방 개별 알림(🔔) 반드시 ON** *(채팅방 우측 상단 `≡` ➔ 하단 종 아이콘 켜짐 확인)*
  - **운영 팁**: 갤럭시탭 알림 소리가 거슬릴 경우, **채팅방 알림(🔔)은 켜둔 채 갤럭시탭 기기 자체를 무음 모드**로 설정하면 소리 없이 백그라운드 알림 수신 유지

---

## 4. 메신저봇R 최종 검증 스크립트 (v2 — 안드로이드 절전/세션 유실 보완판)

> **v2 핵심 보완 사항**
> - **절전(Doze) 지연 대응**: 발송 허용 창을 `19:00 ~ 19:59` (`hour === 19`)로 확대 (19:03~19:30에 깨어나도 당일 1회 자동 발송 보장)
> - **방 이름 영구 저장 (`DataBase.setData`)**: 앱 재시작/컴파일 후에도 `!한울봇등록` 방 이름 유지
> - **중복 발송 방지 영구 저장 (`last_sent_date.txt`)**: 당일 이미 발송했으면 중복 발송 차단
> - **이중 안전장치 (`response()` 트리거)**: 타이머가 Doze로 지연되더라도 일요일 19~20시 사이에 단톡방 메시지가 1건 수신되면 즉시 미발송분 발송
> - **진단 명령어 `!상태확인` 추가**: 현재 시각, 등록된 방, 자동 전송 가능 여부, 마지막 발송일 즉시 확인

```javascript
var TARGET_ROOM = "여기에_최종_단체방_이름_입력"; // 예: 실제 한울타리 단체방 이름
var FEED_URL = "https://edongju.github.io/hanultari-league/latest_ranking.txt";
var AUTO_SEND_ENABLED = true;

var ROOM_DB_KEY = "hanul_registered_room.txt";
var SENT_DB_KEY = "hanul_last_sent_date.txt";

var timer = null;
var registeredRoom = "";
var registeredReplier = null;
var lastSentDate = "";

// 저장된 방 이름 / 마지막 발송일 복원
try {
  var savedRoom = DataBase.getData(ROOM_DB_KEY);
  if (savedRoom && String(savedRoom).trim() !== "") {
    registeredRoom = String(savedRoom).trim();
  }
  var savedSent = DataBase.getData(SENT_DB_KEY);
  if (savedSent && String(savedSent).trim() !== "") {
    lastSentDate = String(savedSent).trim();
  }
} catch (e) {
  Log.e("초기 설정 복원 오류: " + e);
}

function getTodayKey(now) {
  return now.getFullYear() + "-" + (now.getMonth() + 1) + "-" + now.getDate();
}

function saveLastSentDate(key) {
  lastSentDate = key;
  try {
    DataBase.setData(SENT_DB_KEY, key);
  } catch (e) {}
}

function saveRegisteredRoom(roomName) {
  registeredRoom = roomName;
  try {
    DataBase.setData(ROOM_DB_KEY, roomName);
  } catch (e) {}
}

function fetchRankingMessage() {
  var body = org.jsoup.Jsoup.connect(FEED_URL + "?t=" + Date.now())
    .ignoreContentType(true)
    .timeout(15000)
    .execute()
    .body();
  return String(body).trim();
}

function sendViaTimer(text) {
  // 1순위: 등록된 방 키로 Api.replyRoom 전송
  if (registeredRoom !== "" && Api.canReply(registeredRoom)) {
    if (Api.replyRoom(registeredRoom, text)) {
      return true;
    }
  }
  // 2순위: TARGET_ROOM 이름으로 직접 Api.replyRoom 전송
  if (TARGET_ROOM !== "" && Api.canReply(TARGET_ROOM)) {
    if (Api.replyRoom(TARGET_ROOM, text)) {
      return true;
    }
  }
  // 3순위: response()에서 최신으로 저장해 둔 replier 객체로 직접 전송
  if (registeredReplier !== null) {
    try {
      registeredReplier.reply(text);
      return true;
    } catch (e) {
      Log.e("replier 직접 전송 오류: " + e);
    }
  }
  return false;
}

function trySendWeeklyRanking(triggerSource) {
  if (!AUTO_SEND_ENABLED) return;
  var now = new Date();
  var isSunday = now.getDay() === 0;
  var hour = now.getHours();
  var todayKey = getTodayKey(now);

  // 매주 일요일 19:00 ~ 19:59 (Doze 지연 시 20:59까지 response 트리거 허용) 사이 1회 자동 발송
  var inTimerWindow = (triggerSource === "timer" && hour === 19);
  var inFallbackWindow = (triggerSource === "response" && (hour === 19 || hour === 20));

  if (isSunday && (inTimerWindow || inFallbackWindow) && lastSentDate !== todayKey) {
    try {
      var text = fetchRankingMessage();
      if (text && text.indexOf("한울랭킹") !== -1) {
        var sent = sendViaTimer(text);
        if (sent) {
          saveLastSentDate(todayKey);
          Log.i("✅ 한울랭킹 자동 전송 성공 (" + triggerSource + "): " + (registeredRoom || TARGET_ROOM));
        } else {
          Log.e("전송 실패 (" + triggerSource + " - 방 세션 없음 / 대상방에서 !한울봇등록 또는 메시지 1건 필요)");
        }
      }
    } catch (e) {
      Log.e("한울랭킹 자동 전송 오류 (" + triggerSource + "): " + e);
    }
  }
}

function response(room, msg, sender, isGroupChat, replier, imageDB, packageName) {
  Log.i("[수신] 방=[" + room + "] / 보낸이=" + sender + " / 단체방=" + isGroupChat);

  // TARGET_ROOM과 일치하거나 이미 등록된 방이면 매번 최신 replier 세션으로 자동 갱신
  if (room === TARGET_ROOM || (registeredRoom !== "" && room === registeredRoom)) {
    registeredRoom = room;
    registeredReplier = replier;
    // 일요일 19~20시 사이에 Doze로 타이머가 놓쳤다면 메시지 수신 즉시 보완 발송
    trySendWeeklyRanking("response");
  }

  // 명령어 1: 이 방을 자동 발송 방으로 영구 등록 (다른 사람이 1번만 입력)
  if (msg === "!한울봇등록") {
    saveRegisteredRoom(room);
    registeredReplier = replier;
    replier.reply(
      "✅ 자동 발송 방 영구 등록 완료!\n" +
      "- 인식된 방: [" + room + "]\n" +
      "- 단체방 여부: " + isGroupChat + "\n" +
      "- 자동 전송 가능: " + Api.canReply(room) + "\n" +
      "- 마지막 발송일: " + (lastSentDate || "없음")
    );
    return;
  }

  // 명령어 2: 봇 상태 및 세션 진단
  if (msg === "!상태확인") {
    var now = new Date();
    var target = registeredRoom || TARGET_ROOM;
    replier.reply(
      "📊 한울봇 상태 점검\n" +
      "- 태블릿 시각: " + now.toLocaleString() + "\n" +
      "- 등록된 방: [" + target + "]\n" +
      "- Api.canReply: " + Api.canReply(target) + "\n" +
      "- replier 보유: " + (registeredReplier !== null) + "\n" +
      "- 마지막 발송일: " + (lastSentDate || "없음") + "\n" +
      "- 자동 발송 활성화: " + AUTO_SEND_ENABLED
    );
    return;
  }

  // 명령어 3: 5초 뒤 타이머 자동 발송 즉시 테스트
  if (msg === "!자동전송테스트") {
    saveRegisteredRoom(room);
    registeredReplier = replier;
    replier.reply("⏳ 5초 뒤에 타이머로 한울랭킹을 자동 전송합니다...");
    var testTimer = new java.util.Timer(true);
    testTimer.schedule(new java.util.TimerTask({
      run: function () {
        try {
          var text = fetchRankingMessage();
          var sent = sendViaTimer(text);
          Log.i("5초 자동전송 테스트 결과: " + sent);
        } catch (e) {
          Log.e("5초 자동전송 테스트 오류: " + e);
        }
      }
    }), 5000);
    return;
  }

  // 명령어 4: 즉시 랭킹 조회
  if (msg === "!랭킹테스트") {
    try {
      replier.reply(fetchRankingMessage());
    } catch (e) {
      replier.reply("랭킹 조회 오류: " + e);
    }
    return;
  }
}

function startWeeklyTimer() {
  if (timer !== null) {
    timer.cancel();
    timer = null;
  }
  timer = new java.util.Timer(true);
  var task = new java.util.TimerTask({
    run: function () {
      trySendWeeklyRanking("timer");
    }
  });
  timer.schedule(task, 5000, 30000);
}

function onStartCompile() {
  if (timer !== null) {
    timer.cancel();
    timer = null;
  }
}

startWeeklyTimer();
```

### 지원 명령어 요약
| 명령어 | 동작 | 비고 |
| :--- | :--- | :--- |
| **`!랭킹테스트`** | 최신 한울랭킹 TOP 10 + 전체 링크 즉시 전송 | 회원 공개용으로 `msg === "!랭킹"` 추가 가능 |
| **`!한울봇등록`** | 입력된 채팅방을 일요일 19시 자동 발송 방으로 영구 등록 | 파일에 저장되어 재시작 후에도 유지 |
| **`!상태확인`** | 태블릿 시각, 등록 방, 답장 가능 여부, 마지막 발송일 점검 | 발송 누락 원인 즉시 확인용 |
| **`!자동전송테스트`** | 5초 뒤 백그라운드 타이머로 자동 발송 테스트 | 일요일 19시 타이머와 동일한 전송 경로 검증 |

---

## 5. 구축 중 해결한 주요 트러블슈팅 기록

1. **`ReferenceError: "오케이" is not defined`**
   - **원인**: 브라우저 자동 번역/키보드 자동완성으로 영어 변수명 `ok`가 한글 `오케이`로 변형됨.
   - **해결**: `sent` 등 번역 오인 가능성이 없는 변수명 사용.
2. **본인 계정에서 입력 시 무반응 (타인 입력 시 정상 동작)**
   - **원인**: 메신저봇R은 안드로이드 푸시 알림을 감지하며, 본인이 보낸 메시지는 카카오톡이 알림을 발송하지 않음.
   - **해결**: 정상 동작 확인. 본인 단독 테스트는 메신저봇R 내장 **디버그 룸(말풍선)** 사용, 실제 카톡 테스트는 다른 사람 계정으로 입력.
3. **갤럭시탭 단체방 알림 꺼짐으로 인한 세션 미수신**
   - **원인**: 스마트폰 알림과 별개로 갤럭시탭의 해당 단체방 알림(🔔)이 꺼져 있었음.
   - **해결**: 갤럭시탭 단체방 알림 ON + 태블릿 기기 자체를 무음 모드로 운영.
4. **안드로이드 13/14 단톡방 `room` 파싱 이슈 및 `onNotificationPosted` 미호출**
   - **원인**: 단톡방 알림에서 `room`이 발신자 이름으로 파싱되거나 `onNotificationPosted`가 호출되지 않는 환경 차이 발생.
   - **해결**: 검증된 `response()` 이벤트 내부에서 `registeredRoom`과 `registeredReplier`를 직접 캡처하고, 3단 폴백(`Api.replyRoom(registeredRoom)` ➔ `Api.replyRoom(TARGET_ROOM)` ➔ `registeredReplier.reply`)으로 전송하여 최종 단체방 자동 발송 성공 확인.

---

## 6. 운영 및 유지보수 체크리스트

- **갤럭시탭 상시 유지**: 충전 케이블 연결 · Wi-Fi 유지 · 카카오톡 앱을 닫고 홈 화면(또는 화면 꺼짐) 상태 유지
- **갤럭시탭 재부팅/앱 재시작 시**: 메모리 내 세션이 초기화되므로, 대상 단체방에서 다른 회원분 메시지가 1건 수신되거나 `!한울봇등록`을 1회 입력하면 세션이 즉시 복구됩니다.
- **피드 수동 즉시 갱신**:
  - **GitHub 웹**: `eDongju/hanultari-league` ➔ `Actions` ➔ `Weekly Hanul Ranking Feed` ➔ `Run workflow` 클릭
  - **로컬 PC**: `D:\00_AI_Agent\hanultari-web`에서 `npx tsx scripts/generate_ranking_feed.ts` 실행 후 배포
