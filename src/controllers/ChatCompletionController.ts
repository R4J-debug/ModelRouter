import { Request, Response } from 'express';
import Joi from 'joi';
import { Router } from '../routing/Router';
import { QuotaMiddleware } from '../middleware/auth';
import { ChatCompletionRequest, ErrorCodes } from '../types';
import { logger, createRequestLogger } from '../utils/logger';
import { v4 as uuidv4 } from 'uuid';

// Validation schema for chat completion requests
const chatCompletionSchema = Joi.object({
  model: Joi.string().required(),
  messages: Joi.array().items(
    Joi.object({
      role: Joi.string().valid('system', 'user', 'assistant').required(),
      content: Joi.string().required(),
    })
  ).min(1).required(),
  max_tokens: Joi.number().integer().min(1).max(4096).optional(),
  temperature: Joi.number().min(0).max(2).optional(),
  top_p: Joi.number().min(0).max(1).optional(),
  n: Joi.number().integer().min(1).max(1).optional(), // Currently only support n=1
  stream: Joi.boolean().optional().default(false),
  stop: Joi.alternatives().try(
    Joi.string(),
    Joi.array().items(Joi.string()).max(4)
  ).optional(),
  presence_penalty: Joi.number().min(-2).max(2).optional(),
  frequency_penalty: Joi.number().min(-2).max(2).optional(),
  user: Joi.string().optional(),
});

export class ChatCompletionController {
  private router: Router;
  private quotaMiddleware: QuotaMiddleware;

  constructor(router: Router, quotaMiddleware: QuotaMiddleware) {
    this.router = router;
    this.quotaMiddleware = quotaMiddleware;
  }

  public createChatCompletion = async (req: Request, res: Response): Promise<void> => {
    const requestId = uuidv4();
    const tenantId = req.tenantId!;
    const tenantConfig = req.tenantConfig!;
    const requestLogger = createRequestLogger(requestId, tenantId);

    try {
      // Validate request body
      const { error, value } = chatCompletionSchema.validate(req.body);
      if (error) {
        this.sendError(res, ErrorCodes.INVALID_REQUEST, `Invalid request: ${error.details[0]?.message}`, 400);
        return;
      }

      const chatRequest: ChatCompletionRequest = value;

      // Handle streaming requests
      if (chatRequest.stream) {
        await this.handleStreamingRequest(chatRequest, req, res, requestLogger, tenantConfig, requestId);
        return;
      }

      requestLogger.info('Processing chat completion request', {
        model: chatRequest.model,
        messageCount: chatRequest.messages.length,
        maxTokens: chatRequest.max_tokens,
      });

      // Route the request
      const startTime = Date.now();
      const response = await this.router.routeRequest(chatRequest, tenantConfig, requestId);
      const duration = Date.now() - startTime;

      // Track token usage for quota management
      const tokensUsed = response.usage.total_tokens;
      const tokenQuotaOk = this.quotaMiddleware.trackTokenUsage(tenantId, tokensUsed);
      
      if (!tokenQuotaOk) {
        requestLogger.warn('Token quota exceeded after request completion', {
          tokensUsed,
          tenantId,
        });
        // Note: In a production system, you might want to handle this more gracefully
        // For now, we'll still return the response but log the warning
      }

      // Add usage information to response
      response.usage = {
        ...response.usage,
        // Add any custom usage tracking here
      };

      requestLogger.info('Chat completion successful', {
        provider: response.provider,
        tokensUsed,
        duration,
        model: response.model,
      });

      res.json(response);
    } catch (error) {
      requestLogger.error('Chat completion failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });

      if (error && typeof error === 'object' && 'statusCode' in error) {
        const apiError = error as { code: string; message: string; statusCode: number };
        this.sendError(res, apiError.code as ErrorCodes, apiError.message, apiError.statusCode);
      } else {
        this.sendError(res, ErrorCodes.INTERNAL_ERROR, 'Internal server error', 500);
      }
    }
  };

  private async handleStreamingRequest(
    chatRequest: ChatCompletionRequest,
    req: Request,
    res: Response,
    requestLogger: any,
    tenantConfig: any,
    requestId: string
  ): Promise<void> {
    try {
      requestLogger.info('Processing streaming chat completion request', {
        model: chatRequest.model,
        messageCount: chatRequest.messages.length,
        maxTokens: chatRequest.max_tokens,
      });

      // Set up Server-Sent Events headers
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Cache-Control',
      });

      const startTime = Date.now();
      
      try {
        // Get the stream from the router
        const stream = await this.router.streamRequest(chatRequest, tenantConfig, requestId);
        
        let totalTokens = 0;
        let completionContent = '';

        // Handle incoming stream data
        stream.on('data', (chunk: Buffer) => {
          const chunkStr = chunk.toString();
          const lines = chunkStr.split('\n');
          
          for (const line of lines) {
            if (line.startsWith('data: ')) {
              const data = line.slice(6);
              
              if (data === '[DONE]') {
                // Stream finished
                res.write('data: [DONE]\n\n');
                res.end();
                
                // Track final token usage
                const tokenQuotaOk = this.quotaMiddleware.trackTokenUsage(req.tenantId!, totalTokens);
                
                if (!tokenQuotaOk) {
                  requestLogger.warn('Token quota exceeded after streaming completion', {
                    tokensUsed: totalTokens,
                    tenantId: req.tenantId,
                  });
                }

                requestLogger.info('Streaming chat completion successful', {
                  provider: 'stream', // Will be updated with actual provider
                  tokensUsed: totalTokens,
                  duration: Date.now() - startTime,
                  model: chatRequest.model,
                });
                return;
              }
              
              try {
                const chunkData = JSON.parse(data);
                
                // Estimate token usage (rough approximation)
                if (chunkData.choices?.[0]?.delta?.content) {
                  const content = chunkData.choices[0].delta.content;
                  completionContent += content;
                  totalTokens += Math.ceil(content.split(' ').length * 1.3); // Rough estimate
                }
                
                // Forward the chunk to the client
                res.write(`data: ${data}\n\n`);
              } catch (parseError) {
                requestLogger.warn('Failed to parse streaming chunk', { data, error: parseError });
              }
            }
          }
        });

        stream.on('error', (error: Error) => {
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

      } catch (routingError) {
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

    } catch (error) {
      requestLogger.error('Streaming request setup failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });

      if (!res.headersSent) {
        this.sendError(res, ErrorCodes.INTERNAL_ERROR, 'Failed to setup streaming', 500);
      }
    }
  }

  private sendError(res: Response, code: ErrorCodes, message: string, statusCode: number): void {
    res.status(statusCode).json({
      error: {
        message,
        type: 'invalid_request_error',
        code,
      },
    });
  }
}
