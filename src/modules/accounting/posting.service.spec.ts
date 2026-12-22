import { BadRequestException } from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/library';
import { Test } from '@nestjs/testing';
import { PostingService } from './posting.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { NumberingService } from './numbering.service';

const mkTx = (overrides: Record<string, unknown> = {}) => ({
  posting_registry: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn() },
  account: {
    findMany: jest.fn().mockResolvedValue([
      { id: 'a1', code: '1-1100', name: 'Kas', is_posting: true, is_active: true, normal_balance: 'D' },
      { id: 'a2', code: '4-1100', name: 'Pendapatan', is_posting: true, is_active: true, normal_balance: 'C' },
    ]),
  },
  accounting_period: { findFirst: jest.fn().mockResolvedValue({ id: 'p1', status: 'open' }) },
  journal_entry: { create: jest.fn().mockImplementation((args) => Promise.resolve({ id: 'j1', posting_date: args.data.posting_date })), update: jest.fn(), findUnique: jest.fn(), findUniqueOrThrow: jest.fn() },
  account_balance: { upsert: jest.fn() },
  ...overrides,
});

const params = (lines: unknown[]): Parameters<PostingService['post']>[1] => ({
  tenantId: 't1',
  companyId: 'c1',
  sourceType: 'sales_invoice',
  sourceId: 's1',
  txnDate: new Date('2025-11-15'),
  lines: lines as never,
});

describe('PostingService (journal engine)', () => {
  let svc: PostingService;
  const prisma = {} as PrismaService;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [
        PostingService,
        { provide: PrismaService, useValue: prisma },
        { provide: NumberingService, useValue: { next: jest.fn().mockResolvedValue('JE-2025-00001') } },
      ],
    }).compile();
    svc = module.get(PostingService);
  });

  it('rejects unbalanced journal (V-01)', async () => {
    const tx = mkTx();
    await expect(
      svc.post(tx as never, params([
        { account_id: 'a1', debit: 100 },
        { account_id: 'a2', credit: 50 },
      ])),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects < 2 lines (V-02)', async () => {
    const tx = mkTx();
    await expect(svc.post(tx as never, params([{ account_id: 'a1', debit: 100 }]))).rejects.toThrow(BadRequestException);
  });

  it('rejects line with both debit & credit, or both zero (V-05)', async () => {
    const tx = mkTx();
    await expect(
      svc.post(tx as never, params([
        { account_id: 'a1', debit: 100, credit: 100 },
        { account_id: 'a2', credit: 100 },
      ])),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects non-posting account (V-03)', async () => {
    const tx = mkTx({
      account: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'a1', code: '1-1100', name: 'Kas', is_posting: true, is_active: true },
          { id: 'a2', code: '4-1000', name: 'Header', is_posting: false, is_active: true },
        ]),
      },
    });
    await expect(
      svc.post(tx as never, params([
        { account_id: 'a1', debit: 100 },
        { account_id: 'a2', credit: 100 },
      ])),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects closed period (V-04)', async () => {
    const tx = mkTx({
      accounting_period: { findFirst: jest.fn().mockResolvedValue({ id: 'p1', status: 'hard', start_date: new Date('2025-01-01'), end_date: new Date('2025-12-31') }) },
    });
    await expect(
      svc.post(tx as never, params([
        { account_id: 'a1', debit: 100 },
        { account_id: 'a2', credit: 100 },
      ])),
    ).rejects.toThrow(BadRequestException);
  });

  it('returns existing journal on repost — idempotent (V-06)', async () => {
    const existing = { id: 'j-existing' };
    const tx = mkTx({
      posting_registry: { findUnique: jest.fn().mockResolvedValue({ journal_id: 'j-existing' }) },
      journal_entry: { findUniqueOrThrow: jest.fn().mockResolvedValue(existing), create: jest.fn(), update: jest.fn(), findUnique: jest.fn() },
    });
    const result = await svc.post(tx as never, params([
      { account_id: 'a1', debit: 100 },
      { account_id: 'a2', credit: 100 },
    ]));
    expect(result).toBe(existing);
  });

  it('posts balanced journal → writes entry, registry, balances', async () => {
    const tx = mkTx();
    const journal = await svc.post(tx as never, params([
      { account_id: 'a1', debit: 100 },
      { account_id: 'a2', credit: 100 },
    ]));
    expect(journal.id).toBe('j1');
    expect(tx.journal_entry.create).toHaveBeenCalled();
    expect(tx.posting_registry.create).toHaveBeenCalled();
    expect(tx.account_balance.upsert).toHaveBeenCalledTimes(2);
  });

  it('reversal mirrors every line (D↔C)', async () => {
    const original = {
      id: 'j0',
      tenant_id: 't1',
      company_id: 'c1',
      doc_no: 'JE-1',
      status: 'posted',
      reversed_by_id: null,
      lines: [
        { account_id: 'a1', debit: new Decimal(100), credit: new Decimal(0), description: null, contact_id: null },
        { account_id: 'a2', debit: new Decimal(0), credit: new Decimal(100), description: null, contact_id: null },
      ],
    };
    const postSpy = jest.spyOn(svc, 'post').mockResolvedValue({ id: 'jr' } as never);
    const tx = mkTx({
      journal_entry: {
        findUnique: jest.fn().mockResolvedValue(original),
        update: jest.fn(),
        create: jest.fn(),
        findUniqueOrThrow: jest.fn(),
      },
    });
    await svc.reverse(tx as never, 'j0', 'u1');
    const call = postSpy.mock.calls[0][1];
    expect(call.journalType).toBe('reversal');
    expect(call.lines[0].debit!.toString()).toBe('0');
    expect(call.lines[0].credit!.toString()).toBe('100');
    expect(call.lines[1].debit!.toString()).toBe('100');
  });
});
