import { Request, Response } from 'express';
import { ConfigManager } from '../config/ConfigManager';
import { HealthMonitor } from '../routing/HealthMonitor';
import { MetricsCollector } from '../metrics/MetricsCollector';
import { QuotaMiddleware } from '../middleware/auth';
export declare class AdminController {
    private configManager;
    private healthMonitor;
    private metricsCollector;
    private quotaMiddleware;
    constructor(configManager: ConfigManager, healthMonitor: HealthMonitor, metricsCollector: MetricsCollector, quotaMiddleware: QuotaMiddleware);
    getProviders: (req: Request, res: Response) => void;
    getTenants: (req: Request, res: Response) => void;
    getDetailedHealth: (req: Request, res: Response) => void;
    getStatistics: (req: Request, res: Response) => Promise<void>;
    getModels: (req: Request, res: Response) => void;
}
//# sourceMappingURL=AdminController.d.ts.map