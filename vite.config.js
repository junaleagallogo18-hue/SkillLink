import { defineConfig } from 'vite';
import laravel from 'laravel-vite-plugin';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
    optimizeDeps: { include: ['zxing-wasm/reader'] },
    worker: { format: 'es' },
    build: {
        rollupOptions: {
            output: {
                assetFileNames: asset => asset.names.includes('eng.traineddata.gz')
                    ? 'assets/tesda-ocr-[hash]/eng.traineddata.gz'
                    : 'assets/[name]-[hash][extname]',
            },
        },
    },
    plugins: [
        laravel({
            input: ['resources/css/app.css', 'resources/js/app.jsx'],
            refresh: true,
        }),
        tailwindcss(),
    ],
});
