import { openDatabaseAsync, SQLiteDatabase } from 'expo-sqlite';

let opening: Promise<SQLiteDatabase> | undefined;

function database() {
    opening ??= (async () => {
        const db = await openDatabaseAsync('cineshelf.db');
        try {
            await db.execAsync(`
                PRAGMA journal_mode = WAL;
                PRAGMA synchronous = FULL;
                CREATE TABLE IF NOT EXISTS records_v1 (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
            `);
            return db;
        } catch (error) {
            await db.closeAsync();
            throw error;
        }
    })().catch(error => {
        opening = undefined;
        throw error;
    });
    return opening;
}

export const localStorage = {
    async getItem(key: string) {
        const row = await (await database()).getFirstAsync<{ value: string }>(
            'SELECT value FROM records_v1 WHERE key = ?', key,
        );
        return row?.value ?? null;
    },
    async setItem(key: string, value: string) {
        await (await database()).runAsync(
            'INSERT INTO records_v1 (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
            key, value,
        );
    },
};
