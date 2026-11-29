export interface TableUser {
    Username: string;
    Password: string;
    Salt: string;
}

export interface TableChat {
    Id: string;
    Name: string;
    Owner: string;
}

export interface TableChatMember {
    Username: string;
    Chat_Id: string;
    Is_Owner: boolean;
}

export interface TableMessage {
    Id: number;
    Chat_Id: string;
    Username: string;
    Message: string;
    Timestamp: number;
}
