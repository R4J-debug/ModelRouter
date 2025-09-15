"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.QuotaMiddleware = exports.AuthMiddleware = void 0;
const types_1 = require("../types");
const logger_1 = require("../utils/logger");
class AuthMiddleware {
    constructor(configManager) {
        this.authenticate = async (req, res, next) => {
            try {
                const authHeader = req.headers.authorization;
                if (!authHeader) {
                    this.sendError(res, types_1.ErrorCodes.INVALID_API_KEY, 'Authorization header is required', 401);
                    return;
                }
                let apiKey;
                if (authHeader.startsWith('Bearer ')) {
                    apiKey = authHeader.substring(7);
                }
                else if (authHeader.startsWith('sk-')) {
                    apiKey = authHeader;
                }
                else {
                    this.sendError(res, types_1.ErrorCodes.INVALID_API_KEY, 'Invalid authorization format', 401);
                    return;
                }
                const tenantId = this.configManager.validateTenantApiKey(apiKey);
                if (!tenantId) {
                    this.sendError(res, types_1.ErrorCodes.INVALID_API_KEY, 'Invalid API key', 401);
                    return;
                }
                const tenantConfig = this.configManager.getTenantConfig(tenantId);
                if (!tenantConfig) {
                    this.sendError(res, types_1.ErrorCodes.INVALID_API_KEY, 'Tenant configuration not found', 401);
                    return;
                }
                if (!tenantConfig.enabled) {
                    this.sendError(res, types_1.ErrorCodes.INVALID_API_KEY, 'Tenant account is disabled', 403);
                    return;
                }
                req.tenantId = tenantId;
                req.tenantConfig = tenantConfig;
                logger_1.logger.debug('Request authenticated', {
                    tenantId,
                    path: req.path,
                    method: req.method,
                });
                next();
            }
            catch (error) {
                logger_1.logger.error('Authentication error', { error });
                this.sendError(res, types_1.ErrorCodes.INTERNAL_ERROR, 'Internal authentication error', 500);
            }
        };
        this.authorize = (req, res, next) => {
            try {
                const tenantConfig = req.tenantConfig;
                if (!tenantConfig) {
                    this.sendError(res, types_1.ErrorCodes.INVALID_API_KEY, 'No tenant configuration found', 401);
                    return;
                }
                const path = req.path;
                const method = req.method;
                if (path === '/v1/chat/completions' && method === 'POST') {
                    next();
                    return;
                }
                if (path.startsWith('/admin/') || path.startsWith('/metrics')) {
                    if (tenantConfig.id === 'admin' || this.hasAdminPermissions(tenantConfig)) {
                        next();
                        return;
                    }
                    else {
                        this.sendError(res, types_1.ErrorCodes.INVALID_API_KEY, 'Insufficient permissions', 403);
                        return;
                    }
                }
                next();
            }
            catch (error) {
                logger_1.logger.error('Authorization error', { error });
                this.sendError(res, types_1.ErrorCodes.INTERNAL_ERROR, 'Internal authorization error', 500);
            }
        };
        this.configManager = configManager;
    }
    hasAdminPermissions(tenantConfig) {
        return tenantConfig.name.toLowerCase().includes('admin') ||
            tenantConfig.id === 'default' ||
            tenantConfig.id === 'test';
    }
    sendError(res, code, message, statusCode) {
        res.status(statusCode).json({
            error: {
                code,
                message,
                type: 'authentication_error',
            },
        });
    }
}
exports.AuthMiddleware = AuthMiddleware;
class QuotaMiddleware {
    constructor(configManager) {
        this.quotaUsage = new Map();
        this.enforceQuota = (req, res, next) => {
            try {
                const tenantConfig = req.tenantConfig;
                if (!tenantConfig) {
                    this.sendError(res, types_1.ErrorCodes.INVALID_API_KEY, 'No tenant configuration found', 401);
                    return;
                }
                const tenantId = tenantConfig.id;
                const now = Date.now();
                const hourInMs = 60 * 60 * 1000;
                let usage = this.quotaUsage.get(tenantId);
                if (!usage) {
                    usage = {
                        requests: { count: 0, resetTime: now + hourInMs },
                        tokens: { count: 0, resetTime: now + hourInMs },
                        cost: { amount: 0, resetTime: now + hourInMs },
                    };
                    this.quotaUsage.set(tenantId, usage);
                }
                if (now >= usage.requests.resetTime) {
                    usage.requests = { count: 0, resetTime: now + hourInMs };
                }
                if (now >= usage.tokens.resetTime) {
                    usage.tokens = { count: 0, resetTime: now + hourInMs };
                }
                if (now >= usage.cost.resetTime) {
                    usage.cost = { amount: 0, resetTime: now + hourInMs };
                }
                if (usage.requests.count >= tenantConfig.quotas.requestsPerHour) {
                    this.sendQuotaError(res, 'Request quota exceeded', usage.requests.resetTime);
                    return;
                }
                usage.requests.count++;
                req.quotaUsage = usage;
                logger_1.logger.debug('Quota checked', {
                    tenantId,
                    requestCount: usage.requests.count,
                    requestLimit: tenantConfig.quotas.requestsPerHour,
                });
                next();
            }
            catch (error) {
                logger_1.logger.error('Quota enforcement error', { error });
                this.sendError(res, types_1.ErrorCodes.INTERNAL_ERROR, 'Internal quota error', 500);
            }
        };
        this.trackTokenUsage = (tenantId, tokensUsed) => {
            try {
                const tenantConfig = this.configManager.getTenantConfig(tenantId);
                if (!tenantConfig) {
                    return false;
                }
                const usage = this.quotaUsage.get(tenantId);
                if (!usage) {
                    return false;
                }
                if (usage.tokens.count + tokensUsed > tenantConfig.quotas.tokensPerHour) {
                    logger_1.logger.warn('Token quota would be exceeded', {
                        tenantId,
                        currentUsage: usage.tokens.count,
                        additionalTokens: tokensUsed,
                        limit: tenantConfig.quotas.tokensPerHour,
                    });
                    return false;
                }
                usage.tokens.count += tokensUsed;
                return true;
            }
            catch (error) {
                logger_1.logger.error('Token usage tracking error', { error, tenantId });
                return false;
            }
        };
        this.configManager = configManager;
    }
    sendQuotaError(res, message, resetTime) {
        const resetTimeSeconds = Math.ceil(resetTime / 1000);
        res.status(429)
            .header('X-RateLimit-Reset', resetTimeSeconds.toString())
            .header('Retry-After', Math.ceil((resetTime - Date.now()) / 1000).toString())
            .json({
            error: {
                code: types_1.ErrorCodes.QUOTA_EXCEEDED,
                message,
                type: 'quota_exceeded',
                details: {
                    reset_time: resetTimeSeconds,
                },
            },
        });
    }
    sendError(res, code, message, statusCode) {
        res.status(statusCode).json({
            error: {
                code,
                message,
                type: 'quota_error',
            },
        });
    }
    getQuotaUsage(tenantId) {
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
exports.QuotaMiddleware = QuotaMiddleware;
//# sourceMappingURL=auth.js.map