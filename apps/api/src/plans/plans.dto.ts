import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, MaxLength, Min, MinLength, IsDateString,
} from 'class-validator';

const MONEY = /^\d{1,13}(\.\d{1,2})?$/;
const PERCENT = /^\d{1,3}(\.\d{1,4})?$/;
const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
const msgMoney = { message: 'Enter an amount in RM with up to two decimals.' };

export class PlanDto {
  @trim() @IsString() @MinLength(2) @MaxLength(120) name!: string;
  @trim() @IsString() @MinLength(2) @MaxLength(2000) description!: string;
  @IsOptional() @trim() @IsString() @MaxLength(60) category?: string;
  @IsOptional() @trim() @IsString() @MaxLength(300) imageKey?: string;
  @IsBoolean() isPublic!: boolean;

  @IsBoolean() amountFixed!: boolean;
  @Matches(MONEY, msgMoney) minAmount!: string;
  @Matches(MONEY, msgMoney) maxAmount!: string;
  @IsOptional() @Matches(MONEY, msgMoney) amountStep?: string;

  @IsIn(['FIXED_AMOUNT', 'PERCENT_FULL_TERM', 'PERCENT_PER_PERIOD']) profitMethod!: 'FIXED_AMOUNT' | 'PERCENT_FULL_TERM' | 'PERCENT_PER_PERIOD';
  @IsOptional() @Matches(PERCENT, { message: 'Enter ROI as a percentage, for example 80 or 7.5.' }) roiPercent?: string;
  @IsOptional() @Matches(MONEY, msgMoney) fixedProfit?: string;
  @IsOptional() @IsIn(['DAILY', 'WEEKLY', 'MONTHLY']) profitPeriod?: 'DAILY' | 'WEEKLY' | 'MONTHLY';

  @Type(() => Number) @IsInt() @Min(1) durationValue!: number;
  @IsIn(['DAYS', 'MONTHS']) durationUnit!: 'DAYS' | 'MONTHS';
  @IsIn(['ON_APPROVAL', 'ON_PAYMENT_VERIFICATION', 'FIXED_DATE']) startRule!: 'ON_APPROVAL' | 'ON_PAYMENT_VERIFICATION' | 'FIXED_DATE';
  @IsOptional() @IsDateString({ strict: true }) fixedStartDate?: string;
  @IsIn(['DAILY', 'WEEKLY', 'MONTHLY', 'AT_MATURITY']) payoutTiming!: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'AT_MATURITY';
  @IsIn(['WITH_LAST_PROFIT', 'SEPARATE']) principalRule!: 'WITH_LAST_PROFIT' | 'SEPARATE';

  @Matches(MONEY, msgMoney) totalCapacity!: string;
  @Matches(MONEY, msgMoney) perInvestorLimit!: string;
  @IsOptional() @IsDateString() opensAt?: string;
  @IsOptional() @IsDateString() closesAt?: string;
  @IsArray() @ArrayMaxSize(250) @IsString({ each: true }) allowedCountries!: string[];
  @trim() @IsString() @MinLength(10) planTerms!: string;
  @trim() @IsString() @MinLength(10) riskDisclosure!: string;
}

export class PlanStatusDto {
  @IsIn(['ACTIVE', 'PAUSED', 'CLOSED']) status!: 'ACTIVE' | 'PAUSED' | 'CLOSED';
  @IsOptional() @trim() @IsString() @MaxLength(500) reason?: string;
}

export class PreviewDto {
  @Matches(MONEY, msgMoney) amount!: string;
  @IsOptional() @IsDateString({ strict: true }) startDate?: string;
}
