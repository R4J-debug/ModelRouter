import { Request, Response } from 'express';
import { MetricsCollector } from '../metrics/MetricsCollector';
import { logger } from '../utils/logger';

export class MetricsController {
  private metricsCollector: MetricsCollector;

  constructor(metricsCollector: MetricsCollector) {
    this.metricsCollector = metricsCollector;
  }

  public getMetrics = async (req: Request, res: Response): Promise<void> => {
    try {
      const metrics = await this.metricsCollector.getMetrics();
      
      res.set('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
      res.send(metrics);
    } catch (error) {
      logger.error('Failed to get metrics', { error });
      res.status(500).json({
        error: 'Failed to retrieve metrics',
      });
    }
  };
}
