import { Prisma } from '@prisma/client';

type TxOrClient = Prisma.TransactionClient | { audit_log: Prisma.TransactionClient['audit_log'] };

/** Append-only audit record — called inside the same tx as the business write. */
export async function writeAudit(
  tx: TxOrClient,
  entry: {
    tenant_id: string;
    company_id?: string | null;
    user_id?: string | null;
    action: string;
    entity: string;
    entity_id?: string | null;
    summary?: string;
    changes?: Prisma.InputJsonValue;
  },
) {
  return tx.audit_log.create({
    data: {
      tenant_id: entry.tenant_id,
      company_id: entry.company_id ?? null,
      user_id: entry.user_id ?? null,
      action: entry.action,
      entity: entry.entity,
      entity_id: entry.entity_id ?? null,
      summary: entry.summary,
      changes: entry.changes,
    },
  });
}
