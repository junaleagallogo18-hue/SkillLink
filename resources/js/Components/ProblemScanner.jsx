import '../skilllink.css';
import React, { useState, useRef } from 'react';
import AiProviderSuggestion from './AiProviderSuggestion';
import AiToolResult from './AiToolResult';
import { AccentIcon, MobilePageHeader } from './MobileUi';
import { FiCamera, FiUploadCloud } from 'react-icons/fi';


const ProblemScanner = ({ onBack, onFindFixer, catalogCategories, onSelectCategory, embedded = false }) => {
    const [imageFile, setImageFile] = useState(null);
    const [imagePreview, setImagePreview] = useState(null);
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const [analysisResult, setAnalysisResult] = useState("");
    const [analysisSucceeded, setAnalysisSucceeded] = useState(false);
    const fileInputRef = useRef(null);

    const handleBack = () => {
        setImageFile(null);
        setImagePreview(null);
        setAnalysisResult("");
        setAnalysisSucceeded(false);
        onBack();
    };

    const handleImageChange = (e) => {
        const file = e.target.files?.[0];
        if (file) {
            if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 5 * 1024 * 1024) {
                setImageFile(null);
                setImagePreview(null);
                setAnalysisResult('Choose a JPEG or PNG photo up to 5 MB.');
                setAnalysisSucceeded(false);
                e.target.value = '';
                return;
            }
            setImageFile(file);
            const reader = new FileReader();
            reader.onloadend = () => setImagePreview(reader.result);
            reader.readAsDataURL(file);
            setAnalysisResult("");
            setAnalysisSucceeded(false);
        }
    };

    const analyzeImage = async () => {
        if (!imageFile || isAnalyzing) return;
        setIsAnalyzing(true);
        setAnalysisResult("");
        setAnalysisSucceeded(false);

        try {
            // Convert file to base64
            const base64Data = await new Promise((resolve) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(reader.result.split(',')[1]);
                reader.readAsDataURL(imageFile);
            });

            // Call your Laravel backend instead of Google
            const response = await fetch('/api/scan-problem', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json',
                    'X-CSRF-TOKEN': document.querySelector('meta[name="csrf-token"]')?.content ?? '',
                },
                body: JSON.stringify({ image: base64Data, mime_type: imageFile.type })
            });

            const data = await response.json();

            if (!response.ok || data.error) {
                const message = response.status === 422
                    ? (data.errors?.image?.[0] || data.errors?.mime_type?.[0] || 'Choose a valid JPEG or PNG photo up to 5 MB.')
                    : response.status === 401 ? 'Please sign in again to use the scanner.'
                    : response.status === 419 ? 'Your session expired. Refresh the page and try again.'
                    : response.status === 429 ? 'Too many scans right now. Wait a minute and try again.'
                    : 'The AI service is temporarily unavailable. Please try again later.';
                setAnalysisResult(message);
                return;
            }

            const resultText = data.candidates?.[0]?.content?.parts
                ?.filter(part => !part.thought && typeof part.text === 'string')
                .map(part => part.text).join('\n').trim();
            if (!resultText) {
                setAnalysisResult("No assessment was returned. Please try again.");
                return;
            }
            setAnalysisResult(resultText);
            setAnalysisSucceeded(true);

        } catch {
            setAnalysisResult("System busy. Please try again in a moment.");
        } finally {
            setIsAnalyzing(false);
        }
    };

    return <div className="skilllink-ai sl-tool" data-tone="teal">
        {!embedded && <MobilePageHeader title="AI Problem Scanner" onBack={handleBack} />}
        <section className="sl-tool-card" aria-busy={isAnalyzing}>
            <div className="sl-tool-info" data-tone="teal">
                <AccentIcon Icon={FiCamera} tone="teal" />
                <div><h2>Photograph the issue</h2><p>Use a clear, well-lit photo. The assessment can help identify the type of service you may need.</p></div>
            </div>
            <div className="sl-tool-upload">
                {imagePreview && <img src={imagePreview} alt="Selected problem photo" />}
                <button type="button" onClick={() => fileInputRef.current?.click()} disabled={isAnalyzing}>
                    <FiUploadCloud aria-hidden="true" />{imagePreview ? 'Replace photo' : 'Choose a photo'}
                </button>
                <p>JPEG or PNG, up to 5 MB</p>
            </div>
            <input type="file" accept="image/jpeg,image/png" capture="environment" ref={fileInputRef}
                onChange={handleImageChange} className="hidden" aria-label="Problem photo" />
            <button type="button" className="sl-tone-action sl-tool-action" onClick={analyzeImage} disabled={!imageFile || isAnalyzing}>
                {isAnalyzing ? 'Analyzing photo…' : analysisResult && !analysisSucceeded ? 'Retry scan' : 'Scan Problem'}
            </button>
            {isAnalyzing && <p className="sl-tool-progress" role="status">Preparing the assessment…</p>}
        </section>
        <AiToolResult text={analysisResult} succeeded={analysisSucceeded} title="Photo assessment">
            {analysisSucceeded && (catalogCategories
                ? <AiProviderSuggestion categories={catalogCategories} resultText={analysisResult} onSelectCategory={onSelectCategory} />
                : <button type="button" className="sl-tone-action sl-tool-action" onClick={onFindFixer}>Find providers</button>)}
        </AiToolResult>
    </div>;
};

export default ProblemScanner;
