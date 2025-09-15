declare class ModelRouterServer {
    private app;
    private configManager;
    private router;
    private healthMonitor;
    private metricsCollector;
    private authMiddleware;
    private quotaMiddleware;
    constructor();
    private initializeProviders;
    private initializeMiddleware;
    private initializeRoutes;
    private initializeErrorHandling;
    private shutdown;
    start(): void;
}
export default ModelRouterServer;
//# sourceMappingURL=index.d.ts.map