"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MetricsController = void 0;
const logger_1 = require("../utils/logger");
class MetricsController {
    constructor(metricsCollector) {
        this.getMetrics = async (req, res) => {
            try {
                const metrics = await this.metricsCollector.getMetrics();
                res.set('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
                res.send(metrics);
            }
            catch (error) {
                logger_1.logger.error('Failed to get metrics', { error });
                res.status(500).json({
                    error: 'Failed to retrieve metrics',
                });
            }
        };
        this.metricsCollector = metricsCollector;
    }
}
exports.MetricsController = MetricsController;
//# sourceMappingURL=MetricsController.js.map