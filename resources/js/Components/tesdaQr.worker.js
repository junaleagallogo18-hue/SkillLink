import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';

prepareZXingModule({ overrides: { locateFile: () => new URL(wasmUrl, import.meta.url).href } });

const options = {
    formats: ['QRCode'], tryRotate: true, tryHarder: true, tryInvert: true,
    returnErrors: true, maxNumberOfSymbols: 8,
};

async function decode(bitmap, { x = 0, y = 0, width = bitmap.width, height = bitmap.height } = {}, scale = 1) {
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(bitmap, x, y, width, height, 0, 0, canvas.width, canvas.height);
    return readBarcodes(context.getImageData(0, 0, canvas.width, canvas.height), options);
}

function* tiles(bitmap) {
    const size = 1800;
    const stride = 1350;
    for (let y = 0; y < bitmap.height; y += stride) {
        for (let x = 0; x < bitmap.width; x += stride) {
            yield { x, y, width: Math.min(size, bitmap.width - x), height: Math.min(size, bitmap.height - y) };
        }
    }
}

function* attempts(bitmap, region) {
    if (region) {
        const [x, y, width, height] = [
            region.x * bitmap.width, region.y * bitmap.height,
            region.width * bitmap.width, region.height * bitmap.height,
        ].map(value => Math.round(value / 100));
        if (!width || !height) return;
        const cropped = { x, y, width: Math.min(width, bitmap.width - x), height: Math.min(height, bitmap.height - y) };
        yield [cropped, Math.min(3, 2200 / Math.max(width, height))];
        yield [cropped, Math.min(1, 3200 / Math.max(width, height))];
        return;
    }
    const scale = Math.min(1, 2100 / Math.max(bitmap.width, bitmap.height));
    yield [{}, scale];
    if (scale === 1) return;
    if (bitmap.width * bitmap.height <= 10_000_000) yield [{}, 1];
    for (const tile of tiles(bitmap)) yield [tile, Math.min(2, 2400 / Math.max(tile.width, tile.height))];
}

self.onmessage = async ({ data: { image, region } }) => {
    let bitmap;
    let stage = 'image_error';
    try {
        bitmap = await createImageBitmap(image);
        stage = 'decoder_error';
        let invalid = false;
        for (const [crop, scale] of attempts(bitmap, region)) {
            const results = await decode(bitmap, crop, scale);
            const destinations = [...new Set(results.filter(result => result.isValid).map(result => result.text))];
            if (destinations.length) {
                self.postMessage({ destinations });
                return;
            }
            invalid ||= results.some(result => !result.isValid);
        }
        self.postMessage({ status: invalid ? 'unreadable' : 'none' });
    } catch {
        self.postMessage({ status: stage });
    } finally {
        bitmap?.close();
    }
};
