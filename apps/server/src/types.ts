import type { Logger } from 'pino';
import type { User } from './modules/users/users';

export type AppEnv = {
  Variables: {
    requestId: string;
    log: Logger;
    user: User;
    /** `start_param` из initData этого запроса (null в dev-режиме и без параметра). */
    startParam: string | null;
  };
};
