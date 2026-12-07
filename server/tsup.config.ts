import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node20',
  platform: 'node',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  splitting: false,
  // Bundle the shared workspace package (TS sources) into the output.
  noExternal: ['@clinic/shared'],
  // Prisma client must stay external and be resolved at runtime.
  external: ['@prisma/client', '.prisma'],
});
