import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { env } from '../config/env';
import { PrismaClient } from '../generated/prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    super({
      adapter: new PrismaPg(
        // Tests only: run in their own schema, for the generated queries and for raw SQL alike.
        env.dbSchema ? { connectionString: env.databaseUrl, options: `-c search_path=${env.dbSchema}` } : { connectionString: env.databaseUrl },
        env.dbSchema ? { schema: env.dbSchema } : undefined,
      ),
    });
  }
  async onModuleInit() {
    await this.$connect();
  }
  async onModuleDestroy() {
    await this.$disconnect();
  }
}
