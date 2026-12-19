import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsDateString, IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, MinLength } from 'class-validator';

const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
const MONEY = /^\d{1,13}(\.\d{1,2})?$/;
const msgMoney = { message: 'Enter an amount in RM with up to two decimals.' };

export class ShareCategoryDto {
  @trim() @IsString() @MinLength(2) @MaxLength(80) name!: string;
  @trim() @IsString() @MinLength(10) @MaxLength(2000) rights!: string;
  @Matches(MONEY, msgMoney) pricePerShare!: string;
  @Type(() => Number) @IsInt() @Min(1) authorizedQuantity!: number;
  @Type(() => Number) @IsInt() @Min(1) minQuantity!: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) maxPerInvestor?: number;
  @IsBoolean() active!: boolean;
}

export class SharePriceDto {
  @Matches(MONEY, msgMoney) price!: string;
  @trim() @IsString() @MinLength(5) @MaxLength(300) reason!: string;
}

export class CreateShareOrderDto {
  @IsUUID() categoryId!: string;
  @Type(() => Number) @IsInt() @Min(1) quantity!: number;
  @IsBoolean() acceptTerms!: boolean;
}

export class ShareDecisionDto {
  @IsOptional() @trim() @IsString() @MaxLength(500) note?: string;
}

export class SharesSwitchDto {
  @IsBoolean() enabled!: boolean;
  @trim() @IsString() @MinLength(5) @MaxLength(300) reason!: string;
}

export class DeclareDividendDto {
  @IsUUID() categoryId!: string;
  @Matches(/^\d{1,9}(\.\d{1,4})?$/, { message: 'Enter the amount per share, for example 0.0500.' }) amountPerShare!: string;
  @IsDateString({ strict: true }) recordDate!: string;
  @IsDateString({ strict: true }) paymentDate!: string;
  @IsUUID() receiptId!: string;
}
