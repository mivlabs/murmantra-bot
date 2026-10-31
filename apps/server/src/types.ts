import type { Logger } from 'pino';
import type { User } from './modules/users/users';

export type AppEnv = {
  Variables: {
    requestId: string;
    log: Logger;
    user: User;
  };
};
