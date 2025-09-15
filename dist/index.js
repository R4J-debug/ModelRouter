"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const dotenv_1 = __importDefault(require("dotenv"));
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const helmet_1 = __importDefault(require("helmet"));
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const ConfigManager_1 = require("./config/ConfigManager");
const OpenAIProvider_1 = require("./providers/OpenAIProvider");
const AnthropicProvider_1 = require("./providers/AnthropicProvider");
const Router_1 = require("./routing/Router");
const HealthMonitor_1 = require("./routing/HealthMonitor");
const MetricsCollector_1 = require("./metrics/MetricsCollector");
const auth_1 = require("./middleware/auth");
const ChatCompletionController_1 = require("./controllers/ChatCompletionController");
const HealthController_1 = require("./controllers/HealthController");
const MetricsController_1 = require("./controllers/MetricsController");
const AdminController_1 = require("./controllers/AdminController");
const logger_1 = require("./utils/logger");
dotenv_1.default.config();
class ModelRouterServer {
    constructor() {
        this.app = (0, express_1.default)();
        this.configManager = ConfigManager_1.ConfigManager.getInstance();
        this.metricsCollector = new MetricsCollector_1.MetricsCollector();
        this.initializeProviders();
        this.initializeMiddleware();
        this.initializeRoutes();
        this.initializeErrorHandling();
    }
    initializeProviders() {
        const providers = [];
        const routerConfig = this.configManager.getRouterConfig();
        for (const providerConfig of routerConfig.providers) {
            if (!providerConfig.enabled || !providerConfig.apiKey) {
                logger_1.logger.warn('Skipping disabled or unconfigured provider', { provider: providerConfig.name });
                continue;
            }
            try {
                let provider;
                switch (providerConfig.type) {
                    case 'openai':
                        provider = new OpenAIProvider_1.OpenAIProvider(providerConfig);
                        break;
                    case 'anthropic':
                        provider = new AnthropicProvider_1.AnthropicProvider(providerConfig);
                        break;
                    default:
                        logger_1.logger.warn('Unknown provider type', { provider: providerConfig.name, type: providerConfig.type });
                        continue;
                }
                providers.push(provider);
                logger_1.logger.info('Provider initialized', { provider: provider.name });
            }
            catch (error) {
                logger_1.logger.error('Failed to initialize provider', {
                    provider: providerConfig.name,
                    error: error instanceof Error ? error.message : 'Unknown error'
                });
            }
        }
        if (providers.length === 0) {
            throw new Error('No providers available. Please check your configuration.');
        }
        this.healthMonitor = new HealthMonitor_1.HealthMonitor(providers, routerConfig.healthCheckInterval);
        this.router = new Router_1.Router(providers, this.configManager, this.healthMonitor, this.metricsCollector);
        logger_1.logger.info('Model router initialized', { providersCount: providers.length });
    }
    initializeMiddleware() {
        this.app.use((0, helmet_1.default)());
        this.app.use((0, cors_1.default)({
            origin: process.env.CORS_ORIGIN || '*',
            credentials: true,
        }));
        const limiter = (0, express_rate_limit_1.default)({
            windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '60000'),
            max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '100'),
            message: {
                error: {
                    code: 'RATE_LIMIT_EXCEEDED',
                    message: 'Too many requests, please try again later.',
                },
            },
            standardHeaders: true,
            legacyHeaders: false,
        });
        this.app.use(limiter);
        this.app.use(express_1.default.json({ limit: '10mb' }));
        this.app.use(express_1.default.urlencoded({ extended: true, limit: '10mb' }));
        this.app.use((req, res, next) => {
            this.metricsCollector.incrementActiveConnections();
            res.on('finish', () => {
                this.metricsCollector.decrementActiveConnections();
            });
            logger_1.logger.info('Request received', {
                method: req.method,
                path: req.path,
                userAgent: req.get('User-Agent'),
                ip: req.ip,
            });
            next();
        });
        this.authMiddleware = new auth_1.AuthMiddleware(this.configManager);
        this.quotaMiddleware = new auth_1.QuotaMiddleware(this.configManager);
    }
    initializeRoutes() {
        this.app.get('/health', new HealthController_1.HealthController(this.healthMonitor).getHealth);
        const metricsController = new MetricsController_1.MetricsController(this.metricsCollector);
        this.app.get('/metrics', this.authMiddleware.authenticate, this.authMiddleware.authorize, metricsController.getMetrics);
        const chatController = new ChatCompletionController_1.ChatCompletionController(this.router, this.quotaMiddleware);
        this.app.post('/v1/chat/completions', this.authMiddleware.authenticate, this.authMiddleware.authorize, this.quotaMiddleware.enforceQuota, chatController.createChatCompletion);
        const adminController = new AdminController_1.AdminController(this.configManager, this.healthMonitor, this.metricsCollector, this.quotaMiddleware);
        this.app.get('/admin/providers', this.authMiddleware.authenticate, this.authMiddleware.authorize, adminController.getProviders);
        this.app.get('/admin/tenants', this.authMiddleware.authenticate, this.authMiddleware.authorize, adminController.getTenants);
        this.app.get('/admin/health', this.authMiddleware.authenticate, this.authMiddleware.authorize, adminController.getDetailedHealth);
        this.app.get('/admin/stats', this.authMiddleware.authenticate, this.authMiddleware.authorize, adminController.getStatistics);
        this.app.get('/v1/models', this.authMiddleware.authenticate, adminController.getModels);
        this.app.get('/', (req, res) => {
            res.json({
                name: 'Model Router',
                version: '1.0.0',
                description: 'A unified API router for multiple large language model providers',
                endpoints: {
                    chat_completions: '/v1/chat/completions',
                    models: '/v1/models',
                    health: '/health',
                    metrics: '/metrics',
                    admin: '/admin/*',
                },
            });
        });
        this.app.use('*', (req, res) => {
            res.status(404).json({
                error: {
                    code: 'NOT_FOUND',
                    message: `Endpoint ${req.method} ${req.originalUrl} not found`,
                },
            });
        });
    }
    initializeErrorHandling() {
        this.app.use((error, req, res, next) => {
            logger_1.logger.error('Unhandled error', {
                error: error.message,
                stack: error.stack,
                path: req.path,
                method: req.method,
            });
            if (res.headersSent) {
                return next(error);
            }
            res.status(500).json({
                error: {
                    code: 'INTERNAL_ERROR',
                    message: 'An internal server error occurred',
                },
            });
        });
        process.on('SIGINT', () => this.shutdown('SIGINT'));
        process.on('SIGTERM', () => this.shutdown('SIGTERM'));
        process.on('uncaughtException', (error) => {
            logger_1.logger.error('Uncaught exception', { error });
            this.shutdown('uncaughtException');
        });
        process.on('unhandledRejection', (reason) => {
            logger_1.logger.error('Unhandled rejection', { reason });
            this.shutdown('unhandledRejection');
        });
    }
    shutdown(signal) {
        logger_1.logger.info('Shutting down server', { signal });
        if (this.healthMonitor) {
            this.healthMonitor.stop();
        }
        process.exit(0);
    }
    start() {
        const port = parseInt(process.env.PORT || '3000');
        this.app.listen(port, () => {
            logger_1.logger.info('Model Router server started', {
                port,
                environment: process.env.NODE_ENV || 'development',
                providersCount: this.router.getProviders().length,
            });
        });
    }
}
if (require.main === module) {
    try {
        const server = new ModelRouterServer();
        server.start();
    }
    catch (error) {
        logger_1.logger.error('Failed to start server', { error });
        process.exit(1);
    }
}
exports.default = ModelRouterServer;
//# sourceMappingURL=index.js.map