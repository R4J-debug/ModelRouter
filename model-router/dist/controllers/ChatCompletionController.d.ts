import { Request, Response } from 'express';
import { Router } from '../routing/Router';
import { QuotaMiddleware } from '../middleware/auth';
export declare class ChatCompletionController {
    private router;
    private quotaMiddleware;
    constructor(router: Router, quotaMiddleware: QuotaMiddleware);
    createChatCompletion: (req: Request, res: Response) => Promise<void>;
    private handleStreamingRequest;
    private sendError;
}
//# sourceMappingURL=ChatCompletionController.d.ts.map