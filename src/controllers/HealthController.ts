import { Request, Response } from 'express';
import { HealthMonitor } from '../routing/HealthMonitor';

export class HealthController {
  private healthMonitor: HealthMonitor;

  constructor(healthMonitor: HealthMonitor) {
    this.healthMonitor = healthMonitor;
  }

  public getHealth = (req: Request, res: Response): void => {
    try {
      const healthyProviders = this.healthMonitor.getHealthyProviders();
      const unhealthyProviders = this.healthMonitor.getUnhealthyProviders();
      const stats = this.healthMonitor.getStatistics();

      const overallHealth = unhealthyProviders.length === 0 && healthyProviders.length > 0;

      res.json({
        status: overallHealth ? 'healthy' : 'unhealthy',
        timestamp: new Date().toISOString(),
        version: '1.0.0',
        providers: {
          healthy: healthyProviders,
          unhealthy: unhealthyProviders,
          total: stats.totalProviders,
        },
        statistics: stats,
      });
    } catch (error) {
      res.status(500).json({
        status: 'error',
        timestamp: new Date().toISOString(),
        error: 'Failed to get health status',
      });
    }
  };
}
