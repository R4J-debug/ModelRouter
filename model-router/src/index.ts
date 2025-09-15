import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { ConfigManager } from './config/ConfigManager';
import { OpenAIProvider } from './providers/OpenAIProvider';
import { AnthropicProvider } from './providers/AnthropicProvider';
import { Router } from './routing/Router';
import { HealthMonitor } from './routing/HealthMonitor';
import { MetricsCollector } from './metrics/MetricsCollector';
import { AuthMiddleware, QuotaMiddleware } from './middleware/auth';
import { ChatCompletionController } from './controllers/ChatCompletionController';
import { HealthController } from './controllers/HealthController';
import { MetricsController } from './controllers/MetricsController';
import { AdminController } from './controllers/AdminController';
import { logger } from './utils/logger';
import { ProviderAdapter } from './types';

// Load environment variables
dotenv.config();

class ModelRouterServer {
  private app: express.Application;
  private configManager: ConfigManager;
  private router!: Router;
  private healthMonitor!: HealthMonitor;
  private metricsCollector: MetricsCollector;
  private authMiddleware!: AuthMiddleware;
  private quotaMiddleware!: QuotaMiddleware;

  constructor() {
    this.app = express();
    this.configManager = ConfigManager.getInstance();
    this.metricsCollector = new MetricsCollector();
    
    this.initializeProviders();
    this.initializeMiddleware();
    this.initializeRoutes();
    this.initializeErrorHandling();
  }

  private initializeProviders(): void {
    const providers: ProviderAdapter[] = [];
    const routerConfig = this.configManager.getRouterConfig();

    // Initialize providers based on configuration
    for (const providerConfig of routerConfig.providers) {
      if (!providerConfig.enabled || !providerConfig.apiKey) {
        logger.warn('Skipping disabled or unconfigured provider', { provider: providerConfig.name });
        continue;
      }

      try {
        let provider: ProviderAdapter;

        switch (providerConfig.type) {
          case 'openai':
            provider = new OpenAIProvider(providerConfig);
            break;
          case 'anthropic':
            provider = new AnthropicProvider(providerConfig);
            break;
          default:
            logger.warn('Unknown provider type', { provider: providerConfig.name, type: providerConfig.type });
            continue;
        }

        providers.push(provider);
        logger.info('Provider initialized', { provider: provider.name });
      } catch (error) {
        logger.error('Failed to initialize provider', { 
          provider: providerConfig.name, 
          error: error instanceof Error ? error.message : 'Unknown error' 
        });
      }
    }

    if (providers.length === 0) {
      throw new Error('No providers available. Please check your configuration.');
    }

    // Initialize health monitor and router
    this.healthMonitor = new HealthMonitor(providers, routerConfig.healthCheckInterval);
    this.router = new Router(providers, this.configManager, this.healthMonitor, this.metricsCollector);

    logger.info('Model router initialized', { providersCount: providers.length });
  }

  private initializeMiddleware(): void {
    // Security middleware
    this.app.use(helmet());
    this.app.use(cors({
      origin: process.env.CORS_ORIGIN || '*',
      credentials: true,
    }));

    // Rate limiting
    const limiter = rateLimit({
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

    // Body parsing
    this.app.use(express.json({ limit: '10mb' }));
    this.app.use(express.urlencoded({ extended: true, limit: '10mb' }));

    // Request logging and metrics
    this.app.use((req, res, next) => {
      this.metricsCollector.incrementActiveConnections();
      
      res.on('finish', () => {
        this.metricsCollector.decrementActiveConnections();
      });

      logger.info('Request received', {
        method: req.method,
        path: req.path,
        userAgent: req.get('User-Agent'),
        ip: req.ip,
      });

      next();
    });

    // Initialize auth middleware
    this.authMiddleware = new AuthMiddleware(this.configManager);
    this.quotaMiddleware = new QuotaMiddleware(this.configManager);
  }

  private initializeRoutes(): void {
    // Health check endpoint (no auth required)
    this.app.get('/health', new HealthController(this.healthMonitor).getHealth);

    // Metrics endpoint (requires admin auth)
    const metricsController = new MetricsController(this.metricsCollector);
    this.app.get('/metrics', 
      this.authMiddleware.authenticate,
      this.authMiddleware.authorize,
      metricsController.getMetrics
    );

    // Main API endpoints (require auth and quota)
    const chatController = new ChatCompletionController(this.router, this.quotaMiddleware);
    this.app.post('/v1/chat/completions',
      this.authMiddleware.authenticate,
      this.authMiddleware.authorize,
      this.quotaMiddleware.enforceQuota,
      chatController.createChatCompletion
    );

    // Admin endpoints
    const adminController = new AdminController(
      this.configManager, 
      this.healthMonitor, 
      this.metricsCollector,
      this.quotaMiddleware
    );

    this.app.get('/admin/providers',
      this.authMiddleware.authenticate,
      this.authMiddleware.authorize,
      adminController.getProviders
    );

    this.app.get('/admin/tenants',
      this.authMiddleware.authenticate,
      this.authMiddleware.authorize,
      adminController.getTenants
    );

    this.app.get('/admin/health',
      this.authMiddleware.authenticate,
      this.authMiddleware.authorize,
      adminController.getDetailedHealth
    );

    this.app.get('/admin/stats',
      this.authMiddleware.authenticate,
      this.authMiddleware.authorize,
      adminController.getStatistics
    );

    // OpenAI compatibility endpoints
    this.app.get('/v1/models', 
      this.authMiddleware.authenticate,
      adminController.getModels
    );

    // Root endpoint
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

    // 404 handler
    this.app.use('*', (req, res) => {
      res.status(404).json({
        error: {
          code: 'NOT_FOUND',
          message: `Endpoint ${req.method} ${req.originalUrl} not found`,
        },
      });
    });
  }

  private initializeErrorHandling(): void {
    // Global error handler
    this.app.use((error: Error, req: express.Request, res: express.Response, next: express.NextFunction) => {
      logger.error('Unhandled error', {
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

    // Graceful shutdown handling
    process.on('SIGINT', () => this.shutdown('SIGINT'));
    process.on('SIGTERM', () => this.shutdown('SIGTERM'));
    process.on('uncaughtException', (error) => {
      logger.error('Uncaught exception', { error });
      this.shutdown('uncaughtException');
    });
    process.on('unhandledRejection', (reason) => {
      logger.error('Unhandled rejection', { reason });
      this.shutdown('unhandledRejection');
    });
  }

  private shutdown(signal: string): void {
    logger.info('Shutting down server', { signal });

    // Stop health monitoring
    if (this.healthMonitor) {
      this.healthMonitor.stop();
    }

    // Close server
    process.exit(0);
  }

  public start(): void {
    const port = parseInt(process.env.PORT || '3000');
    
    this.app.listen(port, () => {
      logger.info('Model Router server started', {
        port,
        environment: process.env.NODE_ENV || 'development',
        providersCount: this.router.getProviders().length,
      });
    });
  }
}

// Start the server
if (require.main === module) {
  try {
    const server = new ModelRouterServer();
    server.start();
  } catch (error) {
    logger.error('Failed to start server', { error });
    process.exit(1);
  }
}

export default ModelRouterServer;
