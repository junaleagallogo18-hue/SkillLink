import React from 'react';
import { FiAlertCircle, FiCheckCircle } from 'react-icons/fi';
import { AccentIcon } from './MobileUi';

export default function AiToolResult({ text, succeeded, title, children }) {
    if (!text) return null;
    if (!succeeded) return <div className="sl-tool-error" role="alert">
        <FiAlertCircle aria-hidden="true" /><p>{text}</p>
    </div>;

    const paragraphs = text.trim().split(/\n\s*\n/).flatMap(paragraph =>
        paragraph.split(/\n(?=\s*(?:#{1,6}\s|(?:\*\*)?(?:Diagnosis|Problem|Project Overview|Preparation|DIY(?: Steps)?|Recommended|Need an expert|Next Steps)[^\n]*[:?]))/i)
    );
    return <section className="sl-tool-result" aria-label={title} aria-live="polite">
        <div className="sl-tool-heading"><AccentIcon Icon={FiCheckCircle} tone="green" /><h2>{title}</h2></div>
        {paragraphs.map((paragraph, index) => {
            const [first, ...lines] = paragraph.trim().split('\n');
            const heading = first.match(/^(?:#{1,6}\s+|\*\*)(.+?)(?:\*\*)?$/) || first.match(/^([^:!?]{3,48}[:?])\s*$/);
            return <div className="sl-tool-result-part" key={index}>
                {heading ? <><h3>{heading[1]}</h3>{lines.length > 0 && <p>{lines.join('\n')}</p>}</> : <p>{paragraph}</p>}
            </div>;
        })}
        {children}
    </section>;
}
