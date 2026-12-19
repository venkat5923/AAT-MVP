import { Pool } from 'pg';
import path from 'path';
import fs from 'fs';
import { config } from '@aat/config';
import { logger } from '@aat/observability';

export interface DatabaseClient {
  query<T = any>(sql: string, params?: any[]): Promise<T[]>;
  queryOne<T = any>(sql: string, params?: any[]): Promise<T | null>;
  execute(sql: string, params?: any[]): Promise<{ changes: number; lastInsertRowid?: number | string }>;
  transaction<T>(callback: (client: DatabaseClient) => Promise<T> | T): Promise<T>;
  close(): Promise<void>;
  isPostgres(): boolean;
}

interface NodeSqliteStatement {
  all(...params: any[]): any[];
  get(...params: any[]): any;
  run(...params: any[]): { changes: number | bigint; lastInsertRowid: number | bigint };
}

interface NodeSqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): NodeSqliteStatement;
  close(): void;
}

function normalizeParam(val: any): any {
  if (val === undefined) return null;
  if (typeof val === 'boolean') return val ? 1 : 0;
  return val;
}

class NodeSqliteDatabaseClient implements DatabaseClient {
  private db: NodeSqliteDatabase;
  private filePath: string;
  private txChain: Promise<void> = Promise.resolve();

  constructor(filePath: string) {
    this.filePath = path.isAbsolute(filePath) ? filePath : path.resolve(process.cwd(), filePath);
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    // Node 22.5+/24 built-in SQLite engine: WAL mode, cross-process safe, zero native compile
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { DatabaseSync } = require('node:sqlite');
    this.db = new DatabaseSync(this.filePath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA synchronous = NORMAL;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
    this.db.exec('PRAGMA foreign_keys = ON;');
  }

  async query<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    try {
      const stmt = this.db.prepare(sql);
      const rows = stmt.all(...params.map(normalizeParam));
      return rows.map(r => ({ ...r })) as T[];
    } catch (err: any) {
      logger.error('SQLite query error', err, { sql: sql.slice(0, 200) });
      throw new Error('Database query failed');
    }
  }

  async queryOne<T = any>(sql: string, params: any[] = []): Promise<T | null> {
    try {
      const stmt = this.db.prepare(sql);
      const row = stmt.get(...params.map(normalizeParam));
      return row ? ({ ...row } as T) : null;
    } catch (err: any) {
      logger.error('SQLite queryOne error', err, { sql: sql.slice(0, 200) });
      throw new Error('Database query failed');
    }
  }

  async execute(sql: string, params: any[] = []): Promise<{ changes: number; lastInsertRowid?: number | string }> {
    try {
      const stmt = this.db.prepare(sql);
      const res = stmt.run(...params.map(normalizeParam));
      return {
        changes: Number(res.changes ?? 0),
        lastInsertRowid: res.lastInsertRowid !== undefined ? Number(res.lastInsertRowid) : undefined,
      };
    } catch (err: any) {
      logger.error('SQLite execute error', err, { sql: sql.slice(0, 200) });
      throw err;
    }
  }

  async transaction<T>(callback: (client: DatabaseClient) => Promise<T> | T): Promise<T> {
    // Serialize async transactions on the single SQLite connection to prevent interleaved BEGIN/COMMIT
    const previous = this.txChain;
    let release!: () => void;
    this.txChain = new Promise<void>(resolve => {
      release = resolve;
    });

    await previous;
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const scoped: DatabaseClient = {
        query: (sql, params) => this.query(sql, params),
        queryOne: (sql, params) => this.queryOne(sql, params),
        execute: (sql, params) => this.execute(sql, params),
        transaction: () => {
          throw new Error('Nested transactions are not supported');
        },
        close: async () => {},
        isPostgres: () => false,
      };
      const result = await callback(scoped);
      this.db.exec('COMMIT;');
      return result;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK;');
      } catch {
        // Already rolled back
      }
      throw err;
    } finally {
      release();
    }
  }

  async close(): Promise<void> {
    try {
      this.db.close();
    } catch {
      // ignore close errors
    }
  }

  isPostgres(): boolean {
    return false;
  }
}

class PostgresDatabaseClient implements DatabaseClient {
  private pool: Pool;

  constructor(connectionString: string, ssl: boolean) {
    this.pool = new Pool({
      connectionString,
      ssl: ssl ? { rejectUnauthorized: false } : undefined,
      max: 15,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    });
    this.pool.on('error', err => {
      logger.error('Unexpected PostgreSQL pool error', err);
    });
  }

  private convertPlaceholders(sql: string): string {
    // Convert ? placeholders outside single-quoted SQL string literals
    let out = '';
    let index = 1;
    let inSingleQuote = false;
    for (let i = 0; i < sql.length; i++) {
      const ch = sql[i];
      if (ch === "'") {
        if (inSingleQuote && sql[i + 1] === "'") {
          out += "''";
          i++;
          continue;
        }
        inSingleQuote = !inSingleQuote;
        out += ch;
      } else if (ch === '?' && !inSingleQuote) {
        out += `$${index++}`;
      } else {
        out += ch;
      }
    }
    return out;
  }

  async query<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    const pgSql = this.convertPlaceholders(sql);
    const res = await this.pool.query(pgSql, params);
    return res.rows as T[];
  }

  async queryOne<T = any>(sql: string, params: any[] = []): Promise<T | null> {
    const rows = await this.query<T>(sql, params);
    return rows.length > 0 ? rows[0] : null;
  }

  async execute(sql: string, params: any[] = []): Promise<{ changes: number; lastInsertRowid?: number | string }> {
    const pgSql = this.convertPlaceholders(sql);
    const res = await this.pool.query(pgSql, params);
    return { changes: res.rowCount || 0 };
  }

  async transaction<T>(callback: (client: DatabaseClient) => Promise<T> | T): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const scopedClient: DatabaseClient = {
        query: async <K = any>(sql: string, params: any[] = []) => {
          const pgSql = this.convertPlaceholders(sql);
          const res = await client.query(pgSql, params);
          return res.rows as K[];
        },
        queryOne: async <K = any>(sql: string, params: any[] = []) => {
          const rows = await scopedClient.query<K>(sql, params);
          return rows.length > 0 ? rows[0] : null;
        },
        execute: async (sql: string, params: any[] = []) => {
          const pgSql = this.convertPlaceholders(sql);
          const res = await client.query(pgSql, params);
          return { changes: res.rowCount || 0 };
        },
        transaction: () => {
          throw new Error('Nested transactions are not supported');
        },
        close: async () => {},
        isPostgres: () => true,
      };
      const result = await callback(scopedClient);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  isPostgres(): boolean {
    return true;
  }
}

let dbInstance: DatabaseClient | null = null;

export function getDatabase(): DatabaseClient {
  if (!dbInstance) {
    if (config.database.type === 'postgres' && config.database.url) {
      logger.info('Initializing PostgreSQL connection pool');
      dbInstance = new PostgresDatabaseClient(config.database.url, config.database.ssl);
    } else {
      logger.info('Initializing Node SQLite database engine (WAL + FK enabled)', { file: config.database.file });
      dbInstance = new NodeSqliteDatabaseClient(config.database.file);
    }
  }
  return dbInstance;
}

export async function closeDatabase(): Promise<void> {
  if (dbInstance) {
    await dbInstance.close();
    dbInstance = null;
  }
}
