import { z } from 'zod';
import { ROUTINE_CATEGORIES, ROUTINE_UNITS, TIME_SLOTS } from '../db/schema/routines.js';
import { CATALOG_EXAMPLE } from './routines.catalog-example.js';

export const CatalogCodeSchema = z.string().min(1).max(64).meta({
  description: '추천 루틴 코드',
  example: 'body_walk',
});
export const RoutineCategorySchema = z.enum(ROUTINE_CATEGORIES).describe('웰니스 영역');
export const RoutineUnitSchema = z.enum(ROUTINE_UNITS).describe('하루 목표 방식');
export const RoutineUnitLabelSchema = z.string().max(16).nullable().meta({
  description: '목표량 뒤에 붙는 단위 글자. 체크형은 null',
  example: '분',
});
export const TimeSlotSchema = z
  .enum(TIME_SLOTS)
  .describe('아침(morning), 점심(afternoon), 저녁(evening), 밤(night), 상관없어요(any)');
export const IsMedicationLikeSchema = z.boolean().describe('영양제·약 복용류인지');

const CatalogItemSchema = z.object({
  catalogCode: CatalogCodeSchema,
  category: RoutineCategorySchema,
  shortName: z.string().meta({ description: '선택 화면에 표시하는 짧은 이름', example: '영양제' }),
  fullName: z.string().meta({ description: '루틴을 저장할 때 쓰는 전체 이름', example: '영양제 챙기기' }),
  unit: RoutineUnitSchema,
  unitLabel: RoutineUnitLabelSchema,
  defaultTarget: z.int().meta({ description: '목표량 설정 화면에서 처음 제시하는 값', example: 20 }),
  suggestedTimeSlot: TimeSlotSchema,
  isMedicationLike: IsMedicationLikeSchema,
});
export const RoutineCatalogSchema = z.object({
  items: z.array(CatalogItemSchema).meta({
    description: '몸, 마음, 수면, 관계, 취미, 공간 순서의 추천 루틴 24개',
    example: CATALOG_EXAMPLE,
  }),
});
export type RoutineCatalog = z.infer<typeof RoutineCatalogSchema>;
