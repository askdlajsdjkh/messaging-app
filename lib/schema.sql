CREATE TABLE IF NOT EXISTS Users (
    Username TEXT PRIMARY KEY,
    Password TEXT NOT NULL,
    Salt     TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS Chats (
    Id    TEXT PRIMARY KEY,
    Name  TEXT NOT NULL,
    Owner TEXT NOT NULL
        REFERENCES Users(Username)
            -- should be [ON DELETE] instead of [ON UPDATE] since if owner
            -- deletes chat, it should be deleted for everyone (or not?)
            ON UPDATE CASCADE
) STRICT;

CREATE TABLE IF NOT EXISTS Chat_Members (
    Username TEXT NOT NULL
        REFERENCES Users(Username)
            ON DELETE CASCADE
            ON UPDATE CASCADE,
    Chat_Id TEXT NOT NULL
        REFERENCES Chats(Id)
            ON DELETE CASCADE,
    Is_Owner INTEGER NOT NULL
        -- does check even needed here?
        CHECK (Is_Owner IN (0, 1))
        DEFAULT 0,

    PRIMARY KEY (Username, Chat_Id)
) STRICT;

CREATE TABLE IF NOT EXISTS Messages (
    Id      INTEGER PRIMARY KEY AUTOINCREMENT,
    Chat_Id TEXT NOT NULL
        REFERENCES Chats(Id)
            ON DELETE CASCADE,
    Username  TEXT NOT NULL,
    Message   TEXT NOT NULL,
    Timestamp INTEGER NOT NULL
) STRICT;

-- again, does indexes needed?
CREATE INDEX IF NOT EXISTS idx_messages_chat_id ON Messages(Chat_Id, Id);
CREATE INDEX IF NOT EXISTS idx_chat_members_chat_id ON Chat_Members(Chat_Id);
CREATE INDEX IF NOT EXISTS idx_chats_owner ON Chats(Owner);
