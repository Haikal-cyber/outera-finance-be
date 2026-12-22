import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';

type Tx = Prisma.TransactionClient;

/** Document numbering per numbering_sequence — atomic next_number increment, never reused. */
@Injectable()
export class NumberingService {
  constructor(private readonly prisma: PrismaService) {}

  /** Next doc number inside an existing transaction. Auto-creates the sequence if missing. */
  async next(tx: Tx, companyId: string, tenantId: string, docType: string, prefix?: string): Promise<string> {
    const seq = await tx.numbering_sequence.upsert({
      where: { company_id_doc_type: { company_id: companyId, doc_type: docType } },
      create: {
        tenant_id: tenantId,
        company_id: companyId,
        doc_type: docType,
        prefix: prefix ?? `${docType.toUpperCase().slice(0, 3)}-`,
        next_number: 2,
      },
      update: { next_number: { increment: 1 } },
    });
    const used = seq.next_number - 1;
    return `${seq.prefix}${String(used).padStart(seq.padding, '0')}`;
  }

  list(companyId: string) {
    return this.prisma.numbering_sequence.findMany({ where: { company_id: companyId }, orderBy: { doc_type: 'asc' } });
  }

  update(companyId: string, docType: string, data: { prefix?: string; next_number?: number; padding?: number; reset_policy?: string }) {
    return this.prisma.numbering_sequence.update({
      where: { company_id_doc_type: { company_id: companyId, doc_type: docType } },
      data,
    });
  }
}
