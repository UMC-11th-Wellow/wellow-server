ALTER TABLE "consent_documents" ADD COLUMN "content" text;--> statement-breakpoint
-- 초안 버전의 전문. Figma V2의 F7-10a(이용약관)와 F7-10b(개인정보처리방침)에 있는 검토용 문구입니다.
-- 최종 문구가 정해지면 이 글을 고치지 말고, 0001에 적은 대로 새 버전을 넣습니다.
UPDATE "consent_documents" SET "content" = '## 서비스 이용

웰로우는 웰리와의 AI 대화, 루틴 관리와 회고를 제공해요. 소셜 계정으로 로그인해 이용할 수 있어요.

## 계정 관리

본인의 계정을 사용해 주세요. 다른 사람이 계정을 사용한 것 같다면 고객지원에 알려 주세요.

## 플러스 구독

월 12,900원 또는 연 118,800원으로 이용할 수 있어요. 해지하지 않으면 같은 기간으로 자동 갱신돼요.

## 해지와 환불

App Store에서 구독을 관리하고 Apple에 환불을 요청할 수 있어요. 웰로우를 탈퇴해도 구독은 유지돼요.' WHERE "consent_type" = 'terms' AND "version" = '2026-12-29-draft';--> statement-breakpoint
UPDATE "consent_documents" SET "content" = '## 어떤 정보를 이용하나요?

로그인 정보는 계정 확인에, 루틴과 실천 기록은 진행 상황을 보여 주는 데 사용해요.

## 웰리와의 대화

대화와 기억은 맞춤 대화와 목표 제안에 쓰여요. 음성 원본의 저장 여부와 처리 업체는 확인이 필요해요.

## 보관과 삭제

탈퇴하면 루틴과 대화 기록을 복구할 수 없어요. 항목별 보관 기간과 별도 보존 항목은 확인 중이에요.

## 내 정보에 관한 요청

정보 열람, 정정, 삭제 요청은 고객지원으로 보내 주세요. 담당자와 연락처는 확정 후 기재해요.' WHERE "consent_type" = 'privacy' AND "version" = '2026-12-29-draft';
