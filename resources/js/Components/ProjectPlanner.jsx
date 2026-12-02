import '../skilllink.css';
import React, { useId, useState } from 'react';
import AiProviderSuggestion from './AiProviderSuggestion';
import AiToolResult from './AiToolResult';
import { AccentIcon, MobilePageHeader } from './MobileUi';
import { FiClipboard } from 'react-icons/fi';

const ProjectPlanner = ({ onBack, onFindFixer, catalogCategories, onSelectCategory, embedded = false }) => {
    const descriptionId = useId();
    const [projectIdea, setProjectIdea] = useState("");
    const [isPlanning, setIsPlanning] = useState(false);
    const [planResult, setPlanResult] = useState("");
    const [planSucceeded, setPlanSucceeded] = useState(false);

    const handleBack = () => {
        setProjectIdea("");
        setPlanResult("");
        setPlanSucceeded(false);
        onBack();
    };

    const generatePlan = async () => {
        if (!projectIdea.trim()) return;
        setIsPlanning(true);
        setPlanResult("");
        setPlanSucceeded(false);

        try {
            // We call your Laravel backend route we defined in api.php
            const response = await fetch('/api/plan-project', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json',
                    'X-CSRF-TOKEN': document.querySelector('meta[name="csrf-token"]')?.content ?? ''
                },
                body: JSON.stringify({ project: projectIdea })
            });

            const data = await response.json();

            if (!response.ok || data.error) {
                setPlanResult(response.status === 401 ? 'Please sign in again to use the planner.'
                    : response.status === 419 ? 'Your session expired. Refresh the page and try again.'
                    : response.status === 429 ? 'Too many requests right now. Wait a minute and try again.'
                    : 'The AI service is temporarily unavailable. Please try again later.');
                return;
            }

            // Extract text from Google's response structure
            const resultText = data.candidates?.[0]?.content?.parts
                ?.filter(part => !part.thought && typeof part.text === 'string')
                .map(part => part.text).join('\n').trim();
            if (!resultText) {
                setPlanResult("No plan was returned. Please try again.");
                return;
            }
            setPlanResult(resultText);
            setPlanSucceeded(true);

        } catch {
            setPlanResult("System busy. Please try again in a moment.");
        } finally {
            setIsPlanning(false);
        }
    };

    return <div className="skilllink-ai sl-tool" data-tone="indigo">
        {!embedded && <MobilePageHeader title="AI Project Planner" onBack={handleBack} />}
        <form className="sl-tool-card" onSubmit={event => { event.preventDefault(); generatePlan(); }} aria-busy={isPlanning}>
            <div className="sl-tool-info" data-tone="indigo">
                <AccentIcon Icon={FiClipboard} tone="indigo" />
                <div><h2>Describe your project</h2><p>Include what you want to change and any important details. The planner can suggest next steps and relevant trades.</p></div>
            </div>
            <label className="sl-tool-label" htmlFor={descriptionId}>Project description</label>
            <textarea id={descriptionId} value={projectIdea} onChange={event => setProjectIdea(event.target.value)}
                maxLength={2000} rows={6} placeholder="For example, I want to turn my garage into a guest bedroom with a small bathroom." />
            <button className="sl-tone-action sl-tool-action" type="submit" disabled={isPlanning || !projectIdea.trim()}>
                {isPlanning ? 'Generating your plan…' : 'Generate Project Blueprint'}
            </button>
            {isPlanning && <p className="sl-tool-progress" role="status">Preparing your project plan…</p>}
        </form>
        <AiToolResult text={planResult} succeeded={planSucceeded} title="Project plan">
            {planSucceeded && (catalogCategories
                ? <AiProviderSuggestion categories={catalogCategories} resultText={planResult} onSelectCategory={onSelectCategory} />
                : <button type="button" className="sl-tone-action sl-tool-action" onClick={onFindFixer}>Find providers</button>)}
        </AiToolResult>
    </div>;
};

export default ProjectPlanner;
