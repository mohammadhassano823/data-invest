import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';

const MONEY = /^\d{1,13}(\.\d{1,2})?$/;
const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

export class CreateInvestmentDto {
  @IsUUID() planId!: string;
  @Matches(MONEY, { message: 'Enter an amount in RM with up to two decimals.' }) amount!: string;
  /** The investor must tick the box that says they read the plan terms and the risk text. */
  @IsBoolean() acceptTerms!: boolean;
  /** The plan version the investor was looking at. If the plan changed since, the request is refused. */
  @IsUUID() planVersionId!: string;
}

export class InvestmentDecisionDto {
  @IsOptional() @trim() @IsString() @MaxLength(500) note?: string;
}
