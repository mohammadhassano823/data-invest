import { Transform } from 'class-transformer';
import { IsBoolean, IsDateString, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

const MONEY = /^\d{1,13}(\.\d{1,2})?$/;
const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

export class UnitDto {
  @trim() @IsString() @MinLength(2) @MaxLength(100) name!: string;
  @IsIn(['ONLINE', 'OFFLINE']) mode!: 'ONLINE' | 'OFFLINE';
  @IsOptional() @trim() @IsString() @MaxLength(1000) description?: string;
  @IsOptional() @trim() @IsString() @MaxLength(300) location?: string;
  @IsOptional() @trim() @IsString() @MaxLength(300) website?: string;
  @IsOptional() @IsBoolean() active?: boolean;
}

export class EntryDto {
  @IsString() unitId!: string;
  @IsIn(['INCOME', 'EXPENSE', 'LOSS']) kind!: 'INCOME' | 'EXPENSE' | 'LOSS';
  @trim() @IsString() @MinLength(2) @MaxLength(80) category!: string;
  @trim() @IsString() @MinLength(5) @MaxLength(500) description!: string;
  @Matches(MONEY, { message: 'Enter an amount in RM with up to two decimals.' }) amount!: string;
  @IsDateString({ strict: true }) entryDate!: string;
  @trim() @IsString() @MaxLength(200) proofKey!: string;
}

export class ReverseDto {
  @trim() @IsString() @MinLength(10) @MaxLength(500) reason!: string;
}
