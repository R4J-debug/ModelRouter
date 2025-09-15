import { Request, Response } from 'express';
import { MetricsCollector } from '../metrics/MetricsCollector';
export declare class MetricsController {
    private metricsCollector;
    constructor(metricsCollector: MetricsCollector);
    getMetrics: (req: Request, res: Response) => Promise<void>;
}
//# sourceMappingURL=MetricsController.d.ts.map