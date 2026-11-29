import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { hashS, uuid, type SaltedHash } from '../lib/crypto.ts';

import type { TableChat, TableUser } from './schema.d.ts';


export interface User {
    username: string;
    password: SaltedHash;
    activeChats: Chat[];
}

export interface Chat {
    id: string;
    name: string;
    owner: string;
}

export interface DBChatMessage {
    username: string;
    message: string;
    timestamp: number;
}


/** `SQLITE_CONSTRAINT_FOREIGNKEY` from SQLite's result codes. */
const SQLITE_CONSTRAINT_FOREIGNKEY = 787;


export class DBClient
{
    /**
     * @param dbPath path to the SQLite database file.
     */
    constructor(dbPath: string)
    {
        if (dbPath !== ':memory:')
        {
            mkdirSync(dirname(dbPath), { recursive: true });
        }

        const SCHEMA = readFileSync(join(import.meta.dirname, 'schema.sql'), 'utf-8');

        this.db = new DatabaseSync(dbPath);

        this.db.exec('PRAGMA journal_mode = WAL;');
        this.db.exec('PRAGMA foreign_keys = ON;');
        this.db.exec('PRAGMA busy_timeout = 5000;');
        this.db.exec(SCHEMA);
    }


    public readonly db: DatabaseSync;


    /**
     * Executes `fn` in `BEGIN .. COMMIT` block so if any errors occures,
     * `COMMIT` gets replaced with `ROLLBACK`.
     */
    private transaction(fn: () => void)
    {
        this.db.exec('BEGIN');

        try
        {
            fn();
            this.db.exec('COMMIT');
        }
        catch (err)
        {
            this.db.exec('ROLLBACK');
        }
    }


    public isUserExists(username: string): boolean
    {
        const v = this.db
            .prepare('SELECT EXISTS(SELECT 1 FROM Users WHERE Username = ?) AS Ok')
            .get(username);

        if (v === undefined)
        {
            console.warn(`isUserExists(${username}) --> empty query output (undefined).`);
            return false;
        }

        const ok = v['Ok']

        if (ok === undefined)
        {
            console.warn(`isUserExists(${username}) --> query output does not contain "Ok" field.`);
        }

        return Boolean(ok);
    }

    /**
     * Adds new user row to the Users table.
     *
     * @returns `true` on success, `false` otherwise.
     */
    public addUser(username: string, password: string): boolean
    {
        try
        {
            const hashedPassword = hashS(password);

            this.db
                .prepare('INSERT INTO Users (Username, Password, Salt) VALUES (?, ?, ?)')
                .run(username, hashedPassword.hash, hashedPassword.salt);

            return true;
        }
        catch (err)
        {
            console.error(`addUser(${username}) -->`, err);
            return false;
        }
    }

    public getUser(username: string): TableUser | null
    {
        const user = this.db
            .prepare('SELECT * FROM Users WHERE Username = ?')
            .get(username) as TableUser | undefined;

        return user ?? null;
    }

    /**
     * Updates specified field of the user entry. If user does not exists,
     * does nothing.
     */
    public updateUser(username: string, key: keyof TableUser, value: any)
    {
        if (!this.isUserExists(username))
        {
            return;
        }

        switch (key)
        {
            case 'Username':
            {
                this.db
                    .prepare('UPDATE Users SET Username = ? WHERE Username = ?')
                    .run(String(value), username);
                break;
            }
            case 'Password':
            {
                this.db
                    .prepare('UPDATE Users SET Password = ? WHERE Username = ?')
                    .run(String(value), username);
                break;
            }
            case 'Salt':
            {
                this.db
                    .prepare('UPDATE Users SET Salt = ? WHERE Username = ?')
                    .run(String(value), username);
                break;
            }

            default:
            {
                // no such field exists in table
            }
        }
    }


    public isChatExists(chatId: string): boolean
    {
        const v = this.db
            .prepare('SELECT EXISTS(SELECT 1 FROM Chats WHERE Id = ?) AS Ok')
            .get(chatId);

        if (v === undefined)
        {
            console.warn(`isChatExists(${chatId}) --> empty query output (undefined).`);
            return false;
        }

        const ok = v['Ok']

        if (ok === undefined)
        {
            console.warn(`isChatExists(${chatId}) --> query output does not contain "Ok" field.`);
        }

        return Boolean(ok);
    }

    /** Checks if user is a member of the specified chat. */
    public isUserInChat(username: string, chatId: string): boolean
    {
        const v = this.db
            .prepare('SELECT EXISTS(SELECT 1 FROM Chat_Members WHERE Username = ? AND Chat_Id = ?) AS Ok')
            .get(username, chatId);

        if (v === undefined)
        {
            console.warn(`isUserInChat(${username}, ${chatId}) --> empty query output (undefined).`);
            return false;
        }

        const ok = v['Ok']

        if (ok === undefined)
        {
            console.warn(`isUserInChat(${username}, ${chatId}) --> query output does not contain "Ok" field.`);
        }

        return Boolean(ok);
    }

    /**
     * @returns generated chat ID (or `null` if error).
     */
    public addChat(name: string, owner: string): string | null
    {
        if (!this.isUserExists(owner))
        {
            return null;
        }

        const chatId = uuid();

        try
        {
            this.transaction(() =>
            {
                this.db
                    .prepare('INSERT INTO Chats (Id, Name, Owner) VALUES (?, ?, ?)')
                    .run(chatId, name, owner);

                this.db
                    .prepare('INSERT INTO Chat_Members (Username, Chat_Id, Is_Owner) VALUES (?, ?, 1)')
                    .run(owner, chatId);
            });
        }
        catch (err)
        {
            console.error(`addChat(${name}, ${owner}) -->`, err);
            return null;
        }

        return chatId;
    }

    public getChat(chatId: string): TableChat | null
    {
        try
        {
            const chat = this.db
                .prepare('SELECT * FROM Chats WHERE Id = ?')
                .get(chatId) as TableChat | undefined;

            return chat ?? null;
        }
        catch (err)
        {
            console.error(`getChat() -->`, err);
            return null;
        }
    }





    public async addChatMessage(chatId: string, message: DBChatMessage)
    {
        try
        {
            this.db.prepare(
                'INSERT INTO messages (chat_id, username, message, timestamp) VALUES (?, ?, ?, ?)'
            ).run(chatId, message.username, message.message, message.timestamp);
        }
        catch (err)
        {
            if ((err as { errcode?: number; }).errcode === SQLITE_CONSTRAINT_FOREIGNKEY)
            {
                console.debug(`Unable to add a message: chat "${chatId}" does not exist.`);
            }
            else
            {
                console.error(err);
            }
        }
    }

    public async getChatMessages(chatId: string): Promise<DBChatMessage[] | null>
    {
        if (!await this.isChatExists(chatId))
        {
            console.debug(`Unable to get chat "${chatId}".`);
            return null;
        }

        try
        {
            const rows = this.db.prepare(
                'SELECT username, message, timestamp FROM messages WHERE chat_id = ? ORDER BY id'
            ).all(chatId);

            return rows.map((row) => ({
                username: row['username'] as string,
                message: row['message'] as string,
                timestamp: row['timestamp'] as number,
            }));
        }
        catch (err)
        {
            console.error(err);
            return null;
        }
    }


    /// Helpers
    //#region Helpers



    private parseChatIds(value: unknown): string[]
    {
        const ids = typeof value === 'string' ? JSON.parse(value) : value;
        if (!Array.isArray(ids))
        {
            throw new TypeError('Expected an array of chat IDs.');
        }

        return ids.map(String);
    }

    private setActiveChats(username: string, chatIds: string[])
    {
        if (chatIds.length === 0)
        {
            this.db.prepare('DELETE FROM chat_members WHERE username = ?').run(username);
            return;
        }

        const placeholders = chatIds.map(() => '?').join(', ');
        this.db.prepare(
            `DELETE FROM chat_members WHERE username = ? AND chat_id NOT IN (${placeholders})`
        ).run(username, ...chatIds);

        for (const chatId of chatIds)
        {
            this.db.prepare(
                'INSERT OR IGNORE INTO chat_members (username, chat_id, is_owner) VALUES (?, ?, 0)'
            ).run(username, chatId);
        }
    }

    private setOwnChats(username: string, chatIds: string[])
    {
        this.db.prepare('UPDATE chat_members SET is_owner = 0 WHERE username = ?').run(username);

        for (const chatId of chatIds)
        {
            this.db.prepare(`
                INSERT INTO chat_members (username, chat_id, is_owner) VALUES (?, ?, 1)
                ON CONFLICT (username, chat_id) DO UPDATE SET is_owner = 1
            `).run(username, chatId);
        }
    }
}
