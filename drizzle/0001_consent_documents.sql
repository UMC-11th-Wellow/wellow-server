-- 동의 문서의 첫 버전. 약관의 실제 주소와 시행일이 정해지기 전이라 버전에 draft를 붙였습니다.
-- 정해지면 이 행을 고치지 말고, 새 버전을 넣고 draft의 retired_at을 채우는 마이그레이션을 추가합니다. 그러면 draft에 동의한 사용자는 다시 동의합니다.
INSERT INTO "consent_documents" ("consent_type", "version", "title", "url", "required", "effective_from") VALUES
	('terms', '2026-12-29-draft', '서비스 이용약관', NULL, true, '2026-12-29'),
	('privacy', '2026-12-29-draft', '개인정보 수집·이용', NULL, true, '2026-12-29'),
	('age_19_plus', '2026-12-29-draft', '만 19세 이상입니다', NULL, true, '2026-12-29'),
	('voice_processing', '2026-12-29-draft', '음성 처리', NULL, false, '2026-12-29'),
	('memory_storage', '2026-12-29-draft', '메모리 저장', NULL, false, '2026-12-29'),
	('calendar_read', '2026-12-29-draft', '캘린더 읽기', NULL, false, '2026-12-29'),
	('marketing_push', '2026-12-29-draft', '마케팅 정보 수신', NULL, false, '2026-12-29');
