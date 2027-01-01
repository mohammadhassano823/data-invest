import { Transform, Type } from 'class-transformer';
import { IsRealAccountNumber } from '../common/bank-account';
import { IsBoolean, IsDateString, IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, MinLength } from 'class-validator';

const MONEY = /^\d{1,13}(\.\d{1,2})?$/;
const msgMoney = { message: 'Enter an amount in RM with up to two decimals.' };
const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

export class CreateDepositDto {
  @IsUUID() methodId!: string;
  @Matches(MONEY, msgMoney) amount!: string;
}

export class SubmitReceiptDto {
  @trim() @IsString() @MinLength(3) @MaxLength(64) bankReference!: string;
  @IsDateString({ strict: true }) transferDate!: string;
  @trim() @IsString() @MaxLength(200) receiptKey!: string;
}

export class DecisionDto {
  @IsOptional() @trim() @IsString() @MaxLength(500) note?: string;
}

export class PaymentMethodDto {
  @trim() @IsString() @MinLength(2) @MaxLength(80) name!: string;
  @trim() @IsString() @MinLength(2) @MaxLength(80) bankName!: string;
  @trim() @IsString() @MinLength(2) @MaxLength(120) accountName!: string;
  @trim() @IsString() @IsRealAccountNumber() accountNumber!: string;
  @trim() @IsString() @MinLength(5) @MaxLength(1000) instructions!: string;
  @Matches(MONEY, msgMoney) minAmount!: string;
  @Matches(MONEY, msgMoney) maxAmount!: string;
  @Type(() => Number) @IsInt() @Min(0) displayOrder!: number;
  @IsBoolean() enabled!: boolean;
}

export class HistoryQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @IsString() type?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
}
