import { describe, expect, it } from 'vitest';
import { isReadOnlySql } from '../../src/kernel/data/sql';

describe('isReadOnlySql (query read-only guard)', () => {
  it.each([
    ['SELECT * FROM t WHERE a = ?', true],
    ['  select count(*) AS n FROM entity_needs', true],
    ["SELECT 'please delete me' AS note", true], // keywords inside string literals are data
    ['WITH x AS (SELECT 1) SELECT * FROM x', true],
    ['PRAGMA foreign_keys', true],
    ['WITH x AS (SELECT 1) DELETE FROM t', false],
    ['INSERT INTO t VALUES (1) RETURNING id', false],
    ['UPDATE t SET a = 1', false],
    ['SELECT 1; DROP TABLE t', false],
    ['PRAGMA query_only = OFF', false],
    ['SELECT 1 -- harmless\n; DELETE FROM t', false],
  ])('%s → %s', (sql, expected) => expect(isReadOnlySql(sql)).toBe(expected));
});
