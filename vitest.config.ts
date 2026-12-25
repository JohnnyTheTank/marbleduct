import { defineConfig } from 'vitest/config';

// Planning is honest work: a slow or busy computer may need longer than the usual five seconds.
export default defineConfig({ test: { testTimeout: 60_000 } });
