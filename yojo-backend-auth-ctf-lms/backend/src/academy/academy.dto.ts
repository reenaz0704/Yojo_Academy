import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  NotEquals,
} from 'class-validator';
import { QUESTION_COUNT as ONBOARDING_QUESTIONS } from './onboarding-quiz';

/** City campaign: what the student has been shown (celebrations), so it is not shown again on another device. */
export class CampaignSeenDto {
  @ApiPropertyOptional({ description: 'Number of saved cities whose travel scene was shown' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(15)
  saved?: number;

  @ApiPropertyOptional({ description: 'Clearance index whose promotion was shown' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(5)
  clearance?: number;

  @ApiPropertyOptional({ description: 'Week the field-op celebrations belong to' })
  @IsOptional()
  @IsString()
  @Length(1, 40)
  fieldOpsWeek?: string;

  @ApiPropertyOptional({ type: [String], description: 'Field ops (and "*all") already celebrated this week' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  fieldOps?: string[];
}

export class StreakDecisionDto {
  @ApiProperty() @IsUUID() breakId!: string;
  @ApiProperty({ enum: ['keep', 'reset'] }) @IsIn(['keep', 'reset']) decision!: 'keep' | 'reset';
}

export class OnboardingDto {
  @ApiProperty({ description: 'One entry per scenario question: option index, or "skip"', type: [Object] })
  @IsArray()
  @ArrayMinSize(ONBOARDING_QUESTIONS) // the scenario questionnaire (onboarding-quiz.ts); was 18 before 6 Nov
  @ArrayMaxSize(ONBOARDING_QUESTIONS)
  answers!: (number | 'skip')[];
}

export class LeaderboardQuery {
  @ApiPropertyOptional({ enum: ['week', 'all', 'college'] }) @IsOptional() @IsIn(['week', 'all', 'college']) tab?:
    | 'week'
    | 'all'
    | 'college';
}

export class XpCorrectionDto {
  @ApiProperty({ description: 'Positive or negative whole number' })
  @Type(() => Number)
  @IsInt()
  @Min(-100_000)
  @Max(100_000)
  @NotEquals(0)
  delta!: number;
  @ApiProperty() @IsString() @Length(5, 300) reason!: string;
}

export class LedgerQuery {
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
  @ApiPropertyOptional() @IsOptional() @IsISO8601() before?: string;
}

export class CloseWeekDto {
  @ApiProperty({ example: '2026-10-19', description: 'Monday (IST) of the week to close' })
  @IsString()
  @Length(10, 10)
  week!: string;
}

export class CareerQuizDto {
  @ApiProperty({ description: 'One option id per question, in question order (10)', type: [String] })
  @IsArray()
  @ArrayMinSize(10)
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(4, { each: true })
  answers!: string[];
}

export class CareerPathDto {
  @ApiProperty({ enum: ['Offensive', 'Defensive', 'GRC'] }) @IsIn(['Offensive', 'Defensive', 'GRC']) path!:
    | 'Offensive'
    | 'Defensive'
    | 'GRC';
}
