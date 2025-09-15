"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createRequestLogger = exports.logger = void 0;
const winston_1 = __importDefault(require("winston"));
const logLevel = process.env.LOG_LEVEL || 'info';
const logFormat = process.env.LOG_FORMAT || 'json';
const customFormat = winston_1.default.format.combine(winston_1.default.format.timestamp(), winston_1.default.format.errors({ stack: true }), winston_1.default.format.json(), winston_1.default.format.printf(({ timestamp, level, message, ...meta }) => {
    return JSON.stringify({
        timestamp,
        level,
        message,
        ...meta,
    });
}));
const simpleFormat = winston_1.default.format.combine(winston_1.default.format.colorize(), winston_1.default.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }), winston_1.default.format.printf(({ timestamp, level, message, ...meta }) => {
    const metaStr = Object.keys(meta).length > 0 ? JSON.stringify(meta) : '';
    return `${timestamp} [${level}]: ${message} ${metaStr}`;
}));
exports.logger = winston_1.default.createLogger({
    level: logLevel,
    format: logFormat === 'json' ? customFormat : simpleFormat,
    defaultMeta: { service: 'model-router' },
    transports: [
        new winston_1.default.transports.Console({
            format: logFormat === 'json' ? customFormat : simpleFormat,
        }),
    ],
});
if (process.env.NODE_ENV === 'production') {
    exports.logger.add(new winston_1.default.transports.File({
        filename: 'logs/error.log',
        level: 'error',
        format: customFormat,
    }));
    exports.logger.add(new winston_1.default.transports.File({
        filename: 'logs/combined.log',
        format: customFormat,
    }));
}
const createRequestLogger = (requestId, tenantId) => {
    return exports.logger.child({
        requestId,
        tenantId,
    });
};
exports.createRequestLogger = createRequestLogger;
exports.default = exports.logger;
//# sourceMappingURL=logger.js.map