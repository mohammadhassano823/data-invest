import { Transform } from 'class-transformer';
import { IsDateString, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';

const MONEY = /^\d{1,13}(\.\d{1,2})?$/;
const msgMoney = { message: 'Enter an amount in RM with up to two decimals.' };
const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

export class ProfitReceiptDto {
  @IsIn(['BUSINESS_ACTIVITY', 'OWNER_CONTRIBUTION']) source!: 'BUSINESS_ACTIVITY' | 'OWNER_CONTRIBUTION';
  @trim() @IsString() @MinLength(5) @MaxLength(500) description!: string;
  @Matches(MONEY, msgMoney) amount!: string;
  @IsDateString({ strict: true }) receivedOn!: string;
  @trim() @IsString() @MaxLength(200) proofKey!: string;
}

export class AllocateDto {
  @IsUUID() receiptId!: string;
  @Matches(MONEY, msgMoney) amount!: string;
}

export class ReasonDto {
  @IsOptional() @trim() @IsString() @MaxLength(500) reason?: string;
}

export class CapitalDto {
  @Matches(MONEY, msgMoney) amount!: string;
  @trim() @IsString() @MinLength(5) @MaxLength(500) purpose!: string;
  @IsDateString({ strict: true }) movedOn!: string;
  @IsOptional() @trim() @IsString() @MaxLength(200) proofKey?: string;
}
