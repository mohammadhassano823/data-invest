import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { fromSen, toSen, type Sen } from '@datainvest/shared';
import { Prisma } from '../generated/prisma/client';
import type { JournalType, LedgerAccountType } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { ReferenceService } from '../common/services/reference.service';

/** One side of a move. Platform accounts (bank, return pool...) have no userId. */
export interface AccountRef {
  type: LedgerAccountType;
  userId?: string | null;
}

/** Money leaves `from` and arrives in `to`. Every move is one DEBIT line and one CREDIT line. */
export interface Move {
  from: AccountRef;
  to: AccountRef;
  amount: Sen;
}

export interface PostInput {
  type: JournalType;
  idempotencyKey: string;
  moves: Move[];
  description?: string;
  reason?: string;
  linkedType?: string;
  linkedId?: string;
  createdById?: string | null;
  reversalOfId?: string;
}

/**
 * The only way money moves (rules 1, 2, 3 and 6).
 *  - Double entry: each move debits one account and credits another by the same amount.
 *  - No account goes below zero (the outside account is the only exception), checked in the same transaction.
 *  - Accounts are locked in a fixed order, so two requests on the same balance cannot both succeed.
 *  - The same idempotency key returns the first entry instead of posting again.
 *  - Entries are never edited; a mistake is fixed with a reversing entry.
 */
@Injectable()
export class LedgerService {
  constructor(private readonly prisma: PrismaService, private readonly refs: ReferenceService) {}

  async account(ref: AccountRef, tx: Prisma.TransactionClient) {
    const userId = ref.userId ?? null;
    const found = await tx.ledgerAccount.findFirst({ where: { type: ref.type, userId } });
    if (found) return found;
    try {
      return await tx.ledgerAccount.create({ data: { type: ref.type, userId } });
    } catch (e) {
      // Two requests created the same account at once: use the one that won.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        return tx.ledgerAccount.findFirstOrThrow({ where: { type: ref.type, userId } });
      }
      throw e;
    }
  }

  /** Current balance in sen. Safe to call outside a transaction. */
  async balance(ref: AccountRef): Promise<Sen> {
    const a = await this.prisma.ledgerAccount.findFirst({ where: { type: ref.type, userId: ref.userId ?? null } });
    return a ? toSen(a.balance.toString()) : 0n;
  }

  /** Posts inside the caller's transaction, or opens its own. */
  async post(input: PostInput, tx?: Prisma.TransactionClient) {
    if (tx) return this.postIn(input, tx);
    return this.prisma.$transaction((t) => this.postIn(input, t), { timeout: 20_000 });
  }

  private async postIn(input: PostInput, tx: Prisma.TransactionClient) {
    const done = await tx.journalEntry.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (done) return done;

    if (input.moves.length === 0) throw new Error('A journal entry needs at least one move');
    for (const m of input.moves) {
      if (m.amount <= 0n) throw new UnprocessableEntityException({ code: 'INVALID_AMOUNT', message: 'Amount must be more than zero.' });
    }

    // Find or create every account, then lock them in one fixed order.
    const cache = new Map<string, Awaited<ReturnType<LedgerService['account']>>>();
    const key = (r: AccountRef) => `${r.type}:${r.userId ?? ''}`;
    for (const m of input.moves) {
      for (const r of [m.from, m.to]) if (!cache.has(key(r))) cache.set(key(r), await this.account(r, tx));
    }
    const ids = [...new Set([...cache.values()].map((a) => a.id))].sort();
    const locked = await tx.$queryRaw<{ id: string; balance: Prisma.Decimal; type: string }[]>(
      Prisma.sql`SELECT id, balance, type::text AS type FROM "LedgerAccount" WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`,
    );
    const running = new Map(locked.map((r) => [r.id, { type: r.type, bal: toSen(r.balance.toString()) }]));

    const lines: { accountId: string; direction: 'DEBIT' | 'CREDIT'; amount: string; balanceAfter: string }[] = [];
    for (const m of input.moves) {
      const from = cache.get(key(m.from))!;
      const to = cache.get(key(m.to))!;
      const f = running.get(from.id)!;
      const t = running.get(to.id)!;
      f.bal -= m.amount;
      lines.push({ accountId: from.id, direction: 'DEBIT', amount: fromSen(m.amount), balanceAfter: fromSen(f.bal) });
      t.bal += m.amount;
      lines.push({ accountId: to.id, direction: 'CREDIT', amount: fromSen(m.amount), balanceAfter: fromSen(t.bal) });
    }

    for (const [id, r] of running) {
      if (r.type !== 'EXTERNAL' && r.bal < 0n) {
        const acct = [...cache.values()].find((a) => a.id === id)!;
        throw new UnprocessableEntityException({
          code: 'INSUFFICIENT_FUNDS',
          message: acct.type === 'INVESTOR_AVAILABLE' ? 'Your available balance is not enough for this.' : 'This money is not available right now.',
        });
      }
    }

    const reference = await this.refs.next('JRN', tx);
    const entry = await tx.journalEntry.create({
      data: {
        reference, type: input.type, idempotencyKey: input.idempotencyKey,
        description: input.description, reason: input.reason,
        linkedType: input.linkedType, linkedId: input.linkedId, createdById: input.createdById ?? null,
        reversalOfId: input.reversalOfId,
        lines: { create: lines },
      },
    });
    for (const [id, r] of running) {
      await tx.ledgerAccount.update({ where: { id }, data: { balance: fromSen(r.bal), version: { increment: 1 } } });
    }
    return entry;
  }

  /**
   * Fix a mistake by posting the exact opposite (rule 3). Needs a reason.
   * Refuses when the reversal would take an account below zero.
   */
  async reverse(journalId: string, reason: string, actorId: string, tx?: Prisma.TransactionClient) {
    const run = async (t: Prisma.TransactionClient) => {
      const orig = await t.journalEntry.findUniqueOrThrow({ where: { id: journalId }, include: { lines: { include: { account: true } }, reversedBy: true } });
      if (orig.reversedBy) throw new UnprocessableEntityException({ code: 'ALREADY_REVERSED', message: 'This entry was already reversed.' });
      if (orig.type === 'REVERSAL') throw new UnprocessableEntityException({ code: 'CANNOT_REVERSE_REVERSAL', message: 'A reversal cannot be reversed.' });
      // Net effect of the original on each account, then send it back the other way.
      const net = new Map<string, { ref: AccountRef; amt: Sen }>();
      for (const l of orig.lines) {
        const k = l.accountId;
        const cur = net.get(k) ?? { ref: { type: l.account.type, userId: l.account.userId }, amt: 0n };
        cur.amt += (l.direction === 'CREDIT' ? 1n : -1n) * toSen(l.amount.toString());
        net.set(k, cur);
      }
      const gained = [...net.values()].filter((n) => n.amt > 0n).map((n) => ({ ...n }));
      const lost = [...net.values()].filter((n) => n.amt < 0n).map((n) => ({ ref: n.ref, amt: -n.amt }));
      const moves: Move[] = [];
      let li = 0;
      for (const g of gained) {
        let left = g.amt;
        while (left > 0n) {
          const l = lost[li]!;
          const take = left < l.amt ? left : l.amt;
          moves.push({ from: g.ref, to: l.ref, amount: take });
          left -= take;
          l.amt -= take;
          if (l.amt === 0n) li++;
        }
      }
      const entry = await this.postIn(
        { type: 'REVERSAL', idempotencyKey: `reversal:${journalId}`, moves, reason, description: `Reversal of ${orig.reference}`, linkedType: orig.linkedType ?? undefined, linkedId: orig.linkedId ?? undefined, createdById: actorId, reversalOfId: journalId },
        t,
      );
      return entry;
    };
    return tx ? run(tx) : this.prisma.$transaction(run, { timeout: 20_000 });
  }
}
