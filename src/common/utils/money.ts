import { Decimal } from '@prisma/client/runtime/library';

export const dec = (v: number | string | Decimal): Decimal => new Decimal(v);

export const decSum = (values: (Decimal | number | string)[]): Decimal =>
  values.reduce<Decimal>((acc, v) => acc.plus(new Decimal(v)), new Decimal(0));
