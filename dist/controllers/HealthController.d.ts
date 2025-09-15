import { Request, Response } from 'express';
import { HealthMonitor } from '../routing/HealthMonitor';
export declare class HealthController {
    private healthMonitor;
    constructor(healthMonitor: HealthMonitor);
    getHealth: (req: Request, res: Response) => void;
}
//# sourceMappingURL=HealthController.d.ts.map