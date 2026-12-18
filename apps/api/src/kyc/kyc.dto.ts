import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsDateString, IsIn, IsOptional, IsString, Length, MaxLength, MinLength, ValidateNested } from 'class-validator';

const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

export class KycDocDto {
  @IsIn(['ID_FRONT', 'ID_BACK', 'SELFIE', 'PROOF_OF_ADDRESS']) type!: 'ID_FRONT' | 'ID_BACK' | 'SELFIE' | 'PROOF_OF_ADDRESS';
  @trim() @IsString() @MaxLength(200) key!: string;
}

export class SubmitKycDto {
  @trim() @IsString() @Length(2, 120) legalName!: string;
  @IsIn(['NRIC', 'PASSPORT', 'DRIVING_LICENCE', 'OTHER_ID']) idType!: 'NRIC' | 'PASSPORT' | 'DRIVING_LICENCE' | 'OTHER_ID';
  @trim() @IsString() @Length(5, 30) idNumber!: string;
  @IsDateString({ strict: true }) dateOfBirth!: string;
  @trim() @IsString() @MinLength(8) @MaxLength(400) address!: string;
  @IsArray() @ArrayMinSize(2) @ArrayMaxSize(4) @ValidateNested({ each: true }) @Type(() => KycDocDto) documents!: KycDocDto[];
}

export class KycDecisionDto {
  @IsOptional() @trim() @IsString() @MaxLength(500) note?: string;
}
