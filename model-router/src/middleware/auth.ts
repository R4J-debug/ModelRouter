import { Request, Response, NextFunction } from 'express';
import { ConfigManager } from '../config/ConfigManager';
import { TenantConfig, ErrorCodes } from '../types';
import { logger } from '../utils/logger';

// Extend Express Request to include tenant information
declare global {
  namespace Express {
    interface Request {
      tenantId?: string;
      tenantConfig?: TenantConfig;
    }
  }
}

export class AuthMiddleware {
  private configManager: ConfigManager;

  constructor(configManager: ConfigManager) {
    this.configManager = configManager;
  }

  public authenticate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const authHeader = req.headers.authorization;
      
      if (!authHeader) {
        this.sendError(res, ErrorCodes.INVALID_API_KEY, 'Authorization header is required', 401);
        return;
      }

      // Extract API key from Bearer token or direct API key
      let apiKey: string;
      if (authHeader.startsWith('Bearer ')) {
        apiKey = authHeader.substring(7);
      } else if (authHeader.startsWith('sk-')) {
        apiKey = authHeader;
      } else {
        this.sendError(res, ErrorCodes.INVALID_API_KEY, 'Invalid authorization format', 401);
        return;
      }

      // Validate API key and get tenant
      const tenantId = this.configManager.validateTenantApiKey(apiKey);
      if (!tenantId) {
        this.sendError(res, ErrorCodes.INVALID_API_KEY, 'Invalid API key', 401);
        return;
      }

      // Get tenant configuration
      const tenantConfig = this.configManager.getTenantConfig(tenantId);
      if (!tenantConfig) {
        this.sendError(res, ErrorCodes.INVALID_API_KEY, 'Tenant configuration not found', 401);
        return;
      }

      // Check if tenant is enabled
      if (!tenantConfig.enabled) {
        this.sendError(res, ErrorCodes.INVALID_API_KEY, 'Tenant account is disabled', 403);
        return;
      }

      // Attach tenant information to request
      req.tenantId = tenantId;
      req.tenantConfig = tenantConfig;

      logger.debug('Request authenticated', {
        tenantId,
        path: req.path,
        method: req.method,
      });

      next();
    } catch (error) {
      logger.error('Authentication error', { error });
      this.sendError(res, ErrorCodes.INTERNAL_ERROR, 'Internal authentication error', 500);
    }
  };

  public authorize = (req: Request, res: Response, next: NextFunction): void => {
    try {
      const tenantConfig = req.tenantConfig;
      if (!tenantConfig) {
        this.sendError(res, ErrorCodes.INVALID_API_KEY, 'No tenant configuration found', 401);
        return;
      }

      // Check specific endpoint permissions
      const path = req.path;
      const method = req.method;

      // For now, all authenticated tenants can access chat completions
      // In a more complex system, you might have role-based access control
      if (path === '/v1/chat/completions' && method === 'POST') {
        next();
        return;
      }

      // Admin endpoints (metrics, health) require specific permissions
      if (path.startsWith('/admin/') || path.startsWith('/metrics')) {
        // Check if tenant has admin permissions (could be added to tenant config)
        if (tenantConfig.id === 'admin' || this.hasAdminPermissions(tenantConfig)) {
          next();
          return;
        } else {
          this.sendError(res, ErrorCodes.INVALID_API_KEY, 'Insufficient permissions', 403);
          return;
        }
      }

      // Default: allow if authenticated
      next();
    } catch (error) {
      logger.error('Authorization error', { error });
      this.sendError(res, ErrorCodes.INTERNAL_ERROR, 'Internal authorization error', 500);
    }
  };

  private hasAdminPermissions(tenantConfig: TenantConfig): boolean {
    // Check if tenant has admin permissions
    // This could be implemented through roles or specific flags
    return tenantConfig.name.toLowerCase().includes('admin') || 
           tenantConfig.id === 'default' ||
           tenantConfig.id === 'test'; // Test tenant has admin access for testing
  }

  private sendError(res: Response, code: ErrorCodes, message: string, statusCode: number): void {
    res.status(statusCode).json({
      error: {
        code,
        message,
        type: 'authentication_error',
      },
    });
  }
}

// Quota enforcement middleware
export class QuotaMiddleware {
  private quotaUsage: Map<string, {
    requests: { count: number; resetTime: number };
    tokens: { count: number; resetTime: number };
    cost: { amount: number; resetTime: number };
  }> = new Map();

  private configManager: ConfigManager;

  constructor(configManager: ConfigManager) {
    this.configManager = configManager;
  }

  public enforceQuota = (req: Request, res: Response, next: NextFunction): void => {
    try {
      const tenantConfig = req.tenantConfig;
      if (!tenantConfig) {
        this.sendError(res, ErrorCodes.INVALID_API_KEY, 'No tenant configuration found', 401);
        return;
      }

      const tenantId = tenantConfig.id;
      const now = Date.now();
      const hourInMs = 60 * 60 * 1000;

      // Get or create quota usage for tenant
      let usage = this.quotaUsage.get(tenantId);
      if (!usage) {
        usage = {
          requests: { count: 0, resetTime: now + hourInMs },
          tokens: { count: 0, resetTime: now + hourInMs },
          cost: { amount: 0, resetTime: now + hourInMs },
        };
        this.quotaUsage.set(tenantId, usage);
      }

      // Reset counters if hour has passed
      if (now >= usage.requests.resetTime) {
        usage.requests = { count: 0, resetTime: now + hourInMs };
      }
      if (now >= usage.tokens.resetTime) {
        usage.tokens = { count: 0, resetTime: now + hourInMs };
      }
      if (now >= usage.cost.resetTime) {
        usage.cost = { amount: 0, resetTime: now + hourInMs };
      }

      // Check request quota
      if (usage.requests.count >= tenantConfig.quotas.requestsPerHour) {
        this.sendQuotaError(res, 'Request quota exceeded', usage.requests.resetTime);
        return;
      }

      // Increment request count
      usage.requests.count++;

      // Store usage for potential token/cost tracking after request
      req.quotaUsage = usage;

      logger.debug('Quota checked', {
        tenantId,
        requestCount: usage.requests.count,
        requestLimit: tenantConfig.quotas.requestsPerHour,
      });

      next();
    } catch (error) {
      logger.error('Quota enforcement error', { error });
      this.sendError(res, ErrorCodes.INTERNAL_ERROR, 'Internal quota error', 500);
    }
  };

  public trackTokenUsage = (tenantId: string, tokensUsed: number): boolean => {
    try {
      const tenantConfig = this.configManager.getTenantConfig(tenantId);
      if (!tenantConfig) {
        return false;
      }

      const usage = this.quotaUsage.get(tenantId);
      if (!usage) {
        return false;
      }

      // Check if adding tokens would exceed quota
      if (usage.tokens.count + tokensUsed > tenantConfig.quotas.tokensPerHour) {
        logger.warn('Token quota would be exceeded', {
          tenantId,
          currentUsage: usage.tokens.count,
          additionalTokens: tokensUsed,
          limit: tenantConfig.quotas.tokensPerHour,
        });
        return false;
      }

      // Update token usage
      usage.tokens.count += tokensUsed;
      return true;
    } catch (error) {
      logger.error('Token usage tracking error', { error, tenantId });
      return false;
    }
  };

  private sendQuotaError(res: Response, message: string, resetTime: number): void {
    const resetTimeSeconds = Math.ceil(resetTime / 1000);
    
    res.status(429)
      .header('X-RateLimit-Reset', resetTimeSeconds.toString())
      .header('Retry-After', Math.ceil((resetTime - Date.now()) / 1000).toString())
      .json({
        error: {
          code: ErrorCodes.QUOTA_EXCEEDED,
          message,
          type: 'quota_exceeded',
          details: {
            reset_time: resetTimeSeconds,
          },
        },
      });
  }

  private sendError(res: Response, code: ErrorCodes, message: string, statusCode: number): void {
    res.status(statusCode).json({
      error: {
        code,
        message,
        type: 'quota_error',
      },
    });
  }

  public getQuotaUsage(tenantId: string): {
    requests: { used: number; limit: number; resetTime: number };
    tokens: { used: number; limit: number; resetTime: number };
    cost: { used: number; limit: number; resetTime: number };
  } | null {
    const tenantConfig = this.configManager.getTenantConfig(tenantId);
    const usage = this.quotaUsage.get(tenantId);
    
    if (!tenantConfig || !usage) {
      return null;
    }

    return {
      requests: {
        used: usage.requests.count,
        limit: tenantConfig.quotas.requestsPerHour,
        resetTime: usage.requests.resetTime,
      },
      tokens: {
        used: usage.tokens.count,
        limit: tenantConfig.quotas.tokensPerHour,
        resetTime: usage.tokens.resetTime,
      },
      cost: {
        used: usage.cost.amount,
        limit: tenantConfig.quotas.costPerHour || 0,
        resetTime: usage.cost.resetTime,
      },
    };
  }
}

// Extend Express Request to include quota usage
declare global {
  namespace Express {
    interface Request {
      quotaUsage?: {
        requests: { count: number; resetTime: number };
        tokens: { count: number; resetTime: number };
        cost: { amount: number; resetTime: number };
      };
    }
  }
}
