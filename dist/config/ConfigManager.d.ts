import { TenantConfig, RouterConfig, ProviderConfig } from '../types';
export declare class ConfigManager {
    private static instance;
    private tenantConfigs;
    private routerConfig;
    private configPath;
    private constructor();
    static getInstance(): ConfigManager;
    private loadRouterConfig;
    private getDefaultProviders;
    private loadTenantConfigs;
    private createDefaultTenantConfig;
    getTenantConfig(tenantId: string): TenantConfig | undefined;
    getAllTenantConfigs(): TenantConfig[];
    getRouterConfig(): RouterConfig;
    getProviderConfig(providerName: string): ProviderConfig | undefined;
    getEnabledProviders(): ProviderConfig[];
    updateTenantConfig(tenantId: string, config: TenantConfig): void;
    private saveTenantConfig;
    reloadConfigs(): void;
    validateTenantApiKey(apiKey: string): string | null;
}
//# sourceMappingURL=ConfigManager.d.ts.map