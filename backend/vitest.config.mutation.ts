import { mergeConfig } from 'vitest/config';
import integrationConfig from './vitest.config.e2e.js';
import unitConfig from './vitest.config.js';

export default mergeConfig(unitConfig, integrationConfig);
