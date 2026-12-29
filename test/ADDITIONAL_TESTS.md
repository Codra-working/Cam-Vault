<!-- AI-generated: 이 문서와 아래 실행 예시는 OpenAI Codex가 작성했습니다. -->

# 추가 통합·시스템 테스트

기존 소스, 테스트, 설정, 의존성 파일을 수정하지 않고 추가한 테스트입니다.
새 TypeScript 파일 첫 줄에는 `AI-generated` 주석이 있습니다.
제품 결함이나 실행 환경 부재로 실패하는 테스트도 삭제하거나 `skip`, `todo`,
`failing`으로 바꾸지 않습니다. 테스트는 의도한 동작을 계속 검증합니다.

## 범위

| 테스트 | 케이스 | 실제로 연결하는 구성 요소 |
| --- | ---: | --- |
| [인증 HTTP 통합](../gateway/src/auth/auth.http.integration.spec.ts) | 10 | AuthModule, UsersService, JWT 서명·검증, AuthGuard, HTTP 요청, 예외 필터 |
| [FFmpeg 영상 통합](../recording/test/integration/recording.service/ffmpegBuilder/FFMPEGBuilder-media.integration.spec.ts) | 3 | 기존 FFMPEGProcessBuilder, FFmpeg, ffprobe, MPEG-TS 파이프 |
| [로컬 설정·상태 시스템](camvault-control-plane.system.spec.ts) | 11 | 게이트웨이 RecordingModule → 실제 TCP ClientProxy → 녹화 ConfigModule·HealthzModule |
| [배포 시스템 HTTP 계약](camvault-deployed.system.spec.ts) | 3 | 별도로 실행 중인 Cam-Vault의 공개 HTTP API |

인증·로컬 설정 테스트는 `127.0.0.1`의 임의 포트에서 서버를 시작하고 종료합니다.
설정·사용자 서비스, JWT, HTTP/TCP 전송, FFmpeg 프로세스는 모킹하지 않습니다.
테스트별 녹화 설정은 새 배열과 객체로 초기화합니다. 실제 카메라나 운영 설정을
변경하지 않으며, FFmpeg 영상은 메모리 파이프로만 전달합니다.

로컬 시스템 테스트는 설정·상태 기능을 연결한 테스트입니다. 전체 AppModule을
시작하거나 RTSP 수신 → S3 저장 → RabbitMQ 인코딩 → DB 저장까지 검증하지는
않습니다. 배포 시스템 테스트도 상태·설정 조회 및 비인증 접근 거절을 확인하는
읽기 전용 스모크 테스트이며 전체 영상 처리 흐름의 검증을 대신하지 않습니다.

## 실행

저장소 루트에서 PowerShell로 실행합니다. 각 패키지의 기존 의존성이 필요하며,
영상 통합 테스트에는 `ffmpeg`, `ffprobe`, FFmpeg의 `libx264` 지원이 필요합니다.

```powershell
# 실제 HTTP 인증 통합 테스트
npm.cmd --prefix gateway test -- --runInBand --runTestsByPath src/auth/auth.http.integration.spec.ts --coverage=false

# 실제 영상 생성·복사·오류 입력 통합 테스트
npm.cmd --prefix recording test -- --runInBand --runTestsByPath test/integration/recording.service/ffmpegBuilder/FFMPEGBuilder-media.integration.spec.ts

# 외부 인프라 없이 실제 HTTP/TCP로 실행하는 로컬 시스템 테스트
npm.cmd --prefix test test -- --runInBand --runTestsByPath camvault-control-plane.system.spec.ts

# 별도 테스트 스택이 실행 중일 때 사용하는 배포 시스템 테스트
# 기본 주소는 http://127.0.0.1:3000 이며 필요하면 다음 환경 변수로 지정합니다.
$env:CAMVAULT_SYSTEM_BASE_URL = 'http://127.0.0.1:3000'
npm.cmd --prefix test test -- --runInBand --runTestsByPath camvault-deployed.system.spec.ts
```

서버 미실행, FFmpeg 미설치 등의 환경 문제도 명확한 실패로 보고합니다.
배포 시스템 테스트는 Docker를 자동으로 시작하거나 기존 스택을 종료하지 않습니다.

## 2026-10-23 로컬 실행 결과

추가한 27개 중 **19개 통과, 8개 실패**입니다.

| 테스트 | 통과 | 실패 |
| --- | ---: | ---: |
| 인증 HTTP 통합 | 8 | 2 |
| FFmpeg 영상 통합 | 3 | 0 |
| 로컬 설정·상태 시스템 | 8 | 3 |
| 배포 시스템 HTTP 계약 | 0 | 3 |

실패 테스트가 재현하는 기존 동작:

1. `john`의 로그인·프로필 응답에 `sub: 11`이 없습니다.
   [사용자 데이터](../gateway/src/users/users.service.ts)의 `userId`와
   [인증 서비스](../gateway/src/auth/auth.service.ts)의 `userID` 접근이 다릅니다.
2. 빈 로그인 요청 `{}`에 401 대신 500이 반환됩니다. 인증 서비스에서
   사용자와 비밀번호가 모두 없을 때 사용자 속성 접근까지 진행됩니다.
3. RTSP URL 추가 후 목록에 실제 URL 대신 `[object Object]`가 저장됩니다.
   [게이트웨이](../gateway/src/record/recording.controller.ts)는 `{ url }`을 보내지만
   [녹화 설정 컨트롤러](../recording/src/config/config.controller.ts)는 전체 payload를
   문자열로 변환합니다.
4. 세그먼트 길이 변경 후 조회가 500으로 실패합니다.
5. 저장 경로 변경 요청이 500으로 실패합니다.
   4·5번은 게이트웨이 자동 라우트 정의에 `bodyKeys`가 없어 요청 본문 필드가
   TCP payload에 전달되지 않는 흐름에서 재현됩니다.

나머지 실패 3개는 실행 환경 문제입니다. 로컬에 Docker와 실행 중인 Cam-Vault
스택이 없어 `127.0.0.1:3000` 연결이 `ECONNREFUSED`로 실패했습니다.

새 TypeScript 파일의 ESLint 검사는 통과했습니다. 게이트웨이 전체 타입 검사에는
기존 파일의 Express 타입 선언 누락과 암시적 `any` 오류가 남아 있습니다.
위 제품 코드 및 기존 설정은 수정하지 않았습니다.
