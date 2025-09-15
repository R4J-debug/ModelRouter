import { Request, Response, NextFunction } from 'express';
import { ConfigManager } from '../config/ConfigManager';
import { TenantConfig } from '../types';
declare global {
    namespace Express {
        interface Request {
            tenantId?: string;
            tenantConfig?: TenantConfig;
        }
    }
}
export declare class AuthMiddleware {
    private configManager;
    constructor(configManager: ConfigManager);
    authenticate: (req: Request, res: Response, next: NextFunction) => Promise<void>;
    authorize: (req: Request, res: Response, next: NextFunction) => void;
    private hasAdminPermissions;
    private sendError;
}
export declare class QuotaMiddleware {
    private quotaUsage;
    private configManager;
    constructor(configManager: ConfigManager);
    enforceQuota: (req: Request, res: Response, next: NextFunction) => void;
    trackTokenUsage: (tenantId: string, tokensUsed: number) => boolean;
    private sendQuotaError;
    private sendError;
    getQuotaUsage(tenantId: string): {
        requests: {
            used: number;
            limit: number;
            resetTime: number;
        };
        tokens: {
            used: number;
            limit: number;
            resetTime: number;
        };
        cost: {
            used: number;
            limit: number;
            resetTime: number;
        };
    } | null;
}
declare global {
    namespace Express {
        interface Request {
            quotaUsage?: {
                requests: {
                    count: number;
                    resetTime: number;
                };
                tokens: {
                    count: number;
                    resetTime: number;
                };
                cost: {
                    amount: number;
                    resetTime: number;
                };
            };
        }
    }
}
//# sourceMappingURL=auth.d.ts.map