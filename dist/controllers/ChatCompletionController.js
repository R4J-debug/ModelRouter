"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ChatCompletionController = void 0;
const joi_1 = __importDefault(require("joi"));
const types_1 = require("../types");
const logger_1 = require("../utils/logger");
const uuid_1 = require("uuid");
const chatCompletionSchema = joi_1.default.object({
    model: joi_1.default.string().required(),
    messages: joi_1.default.array().items(joi_1.default.object({
        role: joi_1.default.string().valid('system', 'user', 'assistant').required(),
        content: joi_1.default.string().required(),
    })).min(1).required(),
    max_tokens: joi_1.default.number().integer().min(1).max(4096).optional(),
    temperature: joi_1.default.number().min(0).max(2).optional(),
    top_p: joi_1.default.number().min(0).max(1).optional(),
    n: joi_1.default.number().integer().min(1).max(1).optional(),
    stream: joi_1.default.boolean().optional().default(false),
    stop: joi_1.default.alternatives().try(joi_1.default.string(), joi_1.default.array().items(joi_1.default.string()).max(4)).optional(),
    presence_penalty: joi_1.default.number().min(-2).max(2).optional(),
    frequency_penalty: joi_1.default.number().min(-2).max(2).optional(),
    user: joi_1.default.string().optional(),
});
class ChatCompletionController {
    constructor(router, quotaMiddleware) {
        this.createChatCompletion = async (req, res) => {
            const requestId = (0, uuid_1.v4)();
            const tenantId = req.tenantId;
            const tenantConfig = req.tenantConfig;
            const requestLogger = (0, logger_1.createRequestLogger)(requestId, tenantId);
            try {
                const { error, value } = chatCompletionSchema.validate(req.body);
                if (error) {
                    this.sendError(res, types_1.ErrorCodes.INVALID_REQUEST, `Invalid request: ${error.details[0]?.message}`, 400);
                    return;
                }
                const chatRequest = value;
                if (chatRequest.stream) {
                    await this.handleStreamingRequest(chatRequest, req, res, requestLogger, tenantConfig, requestId);
                    return;
                }
                requestLogger.info('Processing chat completion request', {
                    model: chatRequest.model,
                    messageCount: chatRequest.messages.length,
                    maxTokens: chatRequest.max_tokens,
                });
                const startTime = Date.now();
                const response = await this.router.routeRequest(chatRequest, tenantConfig, requestId);
                const duration = Date.now() - startTime;
                const tokensUsed = response.usage.total_tokens;
                const tokenQuotaOk = this.quotaMiddleware.trackTokenUsage(tenantId, tokensUsed);
                if (!tokenQuotaOk) {
                    requestLogger.warn('Token quota exceeded after request completion', {
                        tokensUsed,
                        tenantId,
                    });
                }
                response.usage = {
                    ...response.usage,
                };
                requestLogger.info('Chat completion successful', {
                    provider: response.provider,
                    tokensUsed,
                    duration,
                    model: response.model,
                });
                res.json(response);
            }
            catch (error) {
                requestLogger.error('Chat completion failed', {
                    error: error instanceof Error ? error.message : 'Unknown error',
                });
                if (error && typeof error === 'object' && 'statusCode' in error) {
                    const apiError = error;
                    this.sendError(res, apiError.code, apiError.message, apiError.statusCode);
                }
                else {
                    this.sendError(res, types_1.ErrorCodes.INTERNAL_ERROR, 'Internal server error', 500);
                }
            }
        };
        this.router = router;
        this.quotaMiddleware = quotaMiddleware;
    }
    async handleStreamingRequest(chatRequest, req, res, requestLogger, tenantConfig, requestId) {
        try {
            requestLogger.info('Processing streaming chat completion request', {
                model: chatRequest.model,
                messageCount: chatRequest.messages.length,
                maxTokens: chatRequest.max_tokens,
            });
            res.writeHead(200, {
                'Content-Type': 'text/event-stream',
                'Cache-Control': 'no-cache',
                'Connection': 'keep-alive',
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Allow-Headers': 'Cache-Control',
            });
            const startTime = Date.now();
            try {
                const stream = await this.router.streamRequest(chatRequest, tenantConfig, requestId);
                let totalTokens = 0;
                let completionContent = '';
                stream.on('data', (chunk) => {
                    const chunkStr = chunk.toString();
                    const lines = chunkStr.split('\n');
                    for (const line of lines) {
                        if (line.startsWith('data: ')) {
                            const data = line.slice(6);
                            if (data === '[DONE]') {
                                res.write('data: [DONE]\n\n');
                                res.end();
                                const tokenQuotaOk = this.quotaMiddleware.trackTokenUsage(req.tenantId, totalTokens);
                                if (!tokenQuotaOk) {
                                    requestLogger.warn('Token quota exceeded after streaming completion', {
                                        tokensUsed: totalTokens,
                                        tenantId: req.tenantId,
                                    });
                                }
                                requestLogger.info('Streaming chat completion successful', {
                                    provider: 'stream',
                                    tokensUsed: totalTokens,
                                    duration: Date.now() - startTime,
                                    model: chatRequest.model,
                                });
                                return;
                            }
                            try {
                                const chunkData = JSON.parse(data);
                                if (chunkData.choices?.[0]?.delta?.content) {
                                    const content = chunkData.choices[0].delta.content;
                                    completionContent += content;
                                    totalTokens += Math.ceil(content.split(' ').length * 1.3);
                                }
                                res.write(`data: ${data}\n\n`);
                            }
                            catch (parseError) {
                                requestLogger.warn('Failed to parse streaming chunk', { data, error: parseError });
                            }
                        }
                    }
                });
                stream.on('error', (error) => {
                    requestLogger.error('Streaming error', { error: error.message });
                    res.write(`data: ${JSON.stringify({
                        error: {
                            message: 'Streaming error occurred',
                            type: 'stream_error',
                            code: 'STREAM_ERROR',
                        }
                    })}\n\n`);
                    res.end();
                });
                stream.on('end', () => {
                    if (!res.headersSent) {
                        res.write('data: [DONE]\n\n');
                        res.end();
                    }
                });
            }
            catch (routingError) {
                requestLogger.error('Streaming routing failed', {
                    error: routingError instanceof Error ? routingError.message : 'Unknown error',
                });
                const errorResponse = {
                    error: {
                        message: 'Failed to initiate streaming',
                        type: 'stream_error',
                        code: 'STREAM_ROUTING_ERROR',
                    }
                };
                res.write(`data: ${JSON.stringify(errorResponse)}\n\n`);
                res.end();
            }
        }
        catch (error) {
            requestLogger.error('Streaming request setup failed', {
                error: error instanceof Error ? error.message : 'Unknown error',
            });
            if (!res.headersSent) {
                this.sendError(res, types_1.ErrorCodes.INTERNAL_ERROR, 'Failed to setup streaming', 500);
            }
        }
    }
    sendError(res, code, message, statusCode) {
        res.status(statusCode).json({
            error: {
                message,
                type: 'invalid_request_error',
                code,
            },
        });
    }
}
exports.ChatCompletionController = ChatCompletionController;
//# sourceMappingURL=ChatCompletionController.js.map