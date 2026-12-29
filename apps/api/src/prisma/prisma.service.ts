import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { env } from '../config/env';
import { PrismaClient } from '../generated/prisma/client';

/** The database host closes idle connections. Keep them alive and drop idle ones early, so a request never lands on a dead connection. */
const POOL = { keepAlive: true, idleTimeoutMillis: 20_000, connectionTimeoutMillis: 15_000 };

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    super({
      adapter: new PrismaPg(
        // Tests only: run in their own schema, for the generated queries and for raw SQL alike.
        env.dbSchema ? { ...POOL, connectionString: env.databaseUrl, options: `-c search_path=${env.dbSchema}` } : { ...POOL, connectionString: env.databaseUrl },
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
