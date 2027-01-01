import { Transform } from 'class-transformer';
import { IsRealAccountNumber } from '../common/bank-account';
import { IsDateString, IsOptional, IsString, IsUUID, Length, Matches, MaxLength } from 'class-validator';

const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

export class AddBankAccountDto {
  @trim() @IsString() @Length(2, 80) bankName!: string;
  @trim() @IsString() @Length(2, 120) holderName!: string;
  @trim() @IsString() @Matches(/^[0-9 -]{6,25}$/, { message: 'Enter the account number using digits only.' }) @IsRealAccountNumber() accountNumber!: string;
  @trim() @Matches(/^\d{6}$/, { message: 'Enter the 6-digit code from your email.' }) code!: string;
}

export class CreateWithdrawalDto {
  @IsUUID() bankAccountId!: string;
  @Matches(/^\d{1,13}(\.\d{1,2})?$/, { message: 'Enter an amount in RM with up to two decimals.' }) amount!: string;
  @trim() @Matches(/^\d{6}$/, { message: 'Enter the 6-digit code from your email.' }) code!: string;
}

export class NoteDto {
  @IsOptional() @trim() @IsString() @MaxLength(500) note?: string;
}

export class MarkPaidDto {
  @trim() @IsString() @Length(3, 100) paymentReference!: string;
  @IsDateString({ strict: true }) paymentDate!: string;
  @trim() @IsString() @MaxLength(200) proofKey!: string;
}
