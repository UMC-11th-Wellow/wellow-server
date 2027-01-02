import { AppError } from '../common/errors.js';

const segmenter = new Intl.Segmenter('ko', { granularity: 'grapheme' });

export function fitsRoutineText(value: string, maxGraphemes: number): boolean {
  return (
    !/[\p{Cc}\p{Cs}]/u.test(value) &&
    Array.from(value).length <= 32 &&
    [...segmenter.segment(value)].length <= maxGraphemes
  );
}

// 짧은 키워드는 앞 단어의 끝 음절부터 일치하지 않도록 입력의 공백을 유지합니다.
const CRISIS_WORD = /(?<![\p{L}\p{M}\p{N}])자\s*[해살]/u;
const CRISIS_PHRASE =
  /극단적선택|죽고싶|죽어버리|목숨을끊|스스로목숨|손목을긋|손목을그|killmyself|suicid|self[-_]?harm/iu;
const SENSITIVE_CONTEXT =
  /주민등록번호|전화번호|계좌번호|카드번호|우편번호|실명[:：]|(시|구|군)[가-힣0-9]+(로|길)\d|진단|치료|처방|통증|증상|병원|정신과|상담이력|당뇨|고혈압|우울증|공황장애|암환자|검사수치|혈당|혈압|항우울제|인슐린|항생제|\d+(mg|mcg|μg|㎎|밀리그램)|연봉|소득|대출|빚상환/iu;
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/u;
const LONG_NUMBER = /(?:\d[\s().-]*){8,}/u;

function normalizeText(value: string): string {
  return value.normalize('NFKC').replace(/\p{Cf}/gu, '');
}

export function validateRoutineText(...values: (string | null | undefined)[]): void {
  const texts = values.filter((value): value is string => Boolean(value)).map(normalizeText);
  const compactTexts = texts.map((text) => text.replace(/\s/gu, ''));
  if (texts.some((text) => CRISIS_WORD.test(text)) || compactTexts.some((text) => CRISIS_PHRASE.test(text))) {
    throw new AppError('CRISIS_CONTENT_DETECTED');
  }
  if (
    texts.some((text) => EMAIL.test(text) || LONG_NUMBER.test(text)) ||
    compactTexts.some((text) => SENSITIVE_CONTEXT.test(text))
  ) {
    throw new AppError('SENSITIVE_CONTENT_REJECTED');
  }
}

export function isMedicationRoutineName(name: string): boolean {
  const text = normalizeText(name);
  const compact = text.replace(/\s/gu, '');
  return /영양제|비타민|유산균|수면제/u.test(compact) || /(?<![\p{L}\p{M}\p{N}])약\s*(먹|챙기|복용)/u.test(text);
}
