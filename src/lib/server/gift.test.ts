import { beforeEach, describe, expect, it, vi } from 'vitest';
const db = vi.hoisted(() => {
  const queue: unknown[][] = [];
  const sql = Object.assign(vi.fn(() => Promise.resolve(queue.shift() ?? [])), {
    begin: async <T>(fn: (tx: unknown) => Promise<T>) => fn(sql),
  });
  return { sql, queue };
});
vi.mock('./db.server', () => ({ sql: db.sql, maybeOne: async (r: Promise<unknown[]>) => (await r)[0] ?? null }));
vi.mock('./telegram.server', () => ({ tg: vi.fn() }));
vi.mock('./settings.server', () => ({ getSettings: vi.fn(), publicBase: vi.fn() }));
vi.mock('./broadcast.server', () => ({ startBroadcast: vi.fn() }));
vi.mock('./notify.server', () => ({ inBackground: vi.fn() }));
import { claimGift } from './gift.server';
const id = '12345678-1234-1234-1234-123456789012';
beforeEach(() => { db.queue.length = 0; db.sql.mockClear(); });
describe('gift claims', () => {
  it('does not give the same gift to a customer twice', async () => {
    db.queue.push([{ kind: 'money', amount: 5000, claimed: 1, max_people: 10 }], [{ exists: 1 }]);
    expect(await claimGift(id, 123)).toEqual({ kind: 'already' });
    expect(db.sql).toHaveBeenCalledTimes(2);
  });
  it('does not give an eleventh gift when the admin chose ten people', async () => {
    db.queue.push([{ kind: 'money', amount: 5000, claimed: 10, max_people: 10 }], []);
    expect(await claimGift(id, 123)).toEqual({ kind: 'over' });
    expect(db.sql).toHaveBeenCalledTimes(2);
  });
  it('credits the chosen amount and writes a claim and transaction', async () => {
    db.queue.push([{ kind: 'money', amount: 5000, claimed: 0, max_people: 10 }], [], [], [], [{ balance: 11000 }], []);
    expect(await claimGift(id, 123)).toEqual({ kind: 'money', amount: 5000, balance: 11000 });
    const calls = db.sql.mock.calls as unknown as [TemplateStringsArray, ...unknown[]][];
    expect(calls.some(([sql, ...params]) => sql.join('').includes('balance = balance +') && params.includes(5000))).toBe(true);
    expect(calls.some(([sql]) => sql.join('').includes('insert into public.gift_claims'))).toBe(true);
    expect(calls.some(([sql]) => sql.join('').includes('insert into public.transactions'))).toBe(true);
  });
  it('gives a promo code without changing the bonus balance', async () => {
    db.queue.push([{ kind: 'promo', code: 'BONUS50', claimed: 0, max_people: 10 }], [], [], []);
    expect(await claimGift(id, 123)).toEqual({ kind: 'promo', code: 'BONUS50' });
    expect(db.sql).toHaveBeenCalledTimes(4);
  });
});
