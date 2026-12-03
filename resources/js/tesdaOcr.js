import { createWorker, OEM, PSM } from 'tesseract.js';
import workerPath from 'tesseract.js/dist/worker.min.js?url';
import corePath from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url';
import englishModel from '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url';
import { extractCertificateFields } from './tesdaOcrFields';

class CertificateScanError extends Error {
    constructor(code, cause) {
        super('Certificate OCR failed during ' + code, { cause });
        this.code = code;
    }
}

function orientedImage(bitmap, angle) {
    const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = angle % 180 === 0 ? [width, height] : [height, width];
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = 'white';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.translate(canvas.width / 2, canvas.height / 2);
    context.rotate(angle * Math.PI / 180);
    context.drawImage(bitmap, -width / 2, -height / 2, width, height);
    return canvas;
}

function enhancedHeader(page) {
    const header = document.createElement('canvas');
    const height = Math.max(1, Math.round(page.height * 0.65));
    const scale = Math.min(1.5, 2400 / page.width);
    header.width = Math.max(1, Math.round(page.width * scale));
    header.height = Math.max(1, Math.round(height * scale));
    const context = header.getContext('2d', { alpha: false });
    context.filter = 'grayscale(1) contrast(1.25)';
    context.drawImage(page, 0, 0, page.width, height, 0, 0, header.width, header.height);
    return header;
}

export async function scanCertificate(file, onProgress, signal) {
    let worker;
    let workerBlobUrl;
    let bitmap;
    let finished = false;
    let phase = 'initialization';
    let reportFailure;
    const failures = new Promise((_, reject) => { reportFailure = reject; });
    const stop = () => reportFailure(signal.reason);
    signal.addEventListener('abort', stop, { once: true });
    const timeout = setTimeout(() => reportFailure(new CertificateScanError('timeout')), 45000);
    const guard = work => Promise.race([work, failures]);
    let rotationIndex = 0;
    try {
        signal.throwIfAborted();
        if (typeof Worker !== 'function' || typeof WebAssembly !== 'object') {
            throw new CertificateScanError('initialization');
        }
        onProgress(0);
        phase = 'image';
        bitmap = await guard(createImageBitmap(file).then(image => {
            if (finished) image.close();
            return image;
        }));
        phase = 'assets';
        const workerAsset = new URL(workerPath, import.meta.url);
        // A classic worker must start on the page's origin. In Vite dev, load its script inside a page-origin worker.
        if (import.meta.env.DEV && workerAsset.origin !== window.location.origin) {
            const bootstrap = 'importScripts(' + JSON.stringify(workerAsset.href) + ');';
            workerBlobUrl = URL.createObjectURL(new Blob([bootstrap], { type: 'text/javascript' }));
        }
        worker = await guard(createWorker('eng', OEM.LSTM_ONLY, {
            workerPath: workerBlobUrl ?? workerAsset.href,
            corePath: new URL(corePath, import.meta.url).href,
            langPath: new URL('.', new URL(englishModel, import.meta.url)).href,
            workerBlobURL: false,
            cachePath: 'skilllink-tesda-eng-v1',
            logger: event => {
                if (event.status === 'recognizing text') onProgress(20 + Math.round(19 * (rotationIndex + event.progress)));
                if (event.status === 'initializing api') {
                    phase = 'initialization';
                    onProgress(15);
                }
            },
            errorHandler: reportFailure,
        }).then(instance => {
            if (finished) void instance.terminate();
            return instance;
        }));
        await guard(worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT }));
        phase = 'recognition';
        let best = {};
        const angles = [0, 90, 270, 180];
        const recognize = async image => {
            const { data } = await guard(worker.recognize(image, { rotateAuto: true }, { blocks: true }));
            const text = (data.blocks ?? []).flatMap(block => block.paragraphs)
                .flatMap(paragraph => paragraph.lines)
                .map(line => line.confidence >= 65 ? line.text.trim() : '').join('\n');
            return extractCertificateFields(text);
        };
        for (const angle of angles) {
            const page = orientedImage(bitmap, angle);
            let fields = await recognize(page);
            if (Object.keys(fields).length >= 3 && (!fields.document_type || !fields.qualification_title || !fields.holder_name)) {
                const header = await recognize(enhancedHeader(page));
                if (!header.document_type || !fields.document_type || header.document_type === fields.document_type) {
                    const { document_type, holder_name, qualification_title, nc_level, coc_competency } = header;
                    const details = { document_type, holder_name, qualification_title, nc_level, coc_competency };
                    fields = { ...Object.fromEntries(Object.entries(details).filter(([, value]) => value)), ...fields };
                }
            }
            if (Object.keys(fields).length > Object.keys(best).length) best = fields;
            if (best.holder_name && best.certificate_number && Object.keys(best).length >= 7) break;
            rotationIndex += 1;
        }
        onProgress(100);
        return best;
    } catch (error) {
        if (signal.aborted || error instanceof CertificateScanError) throw error;
        throw new CertificateScanError(error?.name === 'SecurityError' ? 'initialization' : phase, error);
    } finally {
        finished = true;
        signal.removeEventListener('abort', stop);
        clearTimeout(timeout);
        bitmap?.close();
        if (worker) await worker.terminate();
        if (workerBlobUrl) URL.revokeObjectURL(workerBlobUrl);
    }
}
