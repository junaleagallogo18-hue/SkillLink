import './bootstrap';
import '../css/app.css'; // <--- This line connects your CSS!
import './authenticated.css';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { createInertiaApp } from '@inertiajs/react';
import { resolvePageComponent } from 'laravel-vite-plugin/inertia-helpers';
import { WorkspaceRoute } from './Layouts/DesktopWorkspace';

const appName = 'SkillLink';
const workspacePages = new Set([
    'BookingDetails', 'PaymentHistory', 'Settings', 'TesdaQualifications',
    'Chat/TestChat', 'RepairerRegister',
]);
const pages = import.meta.glob('./Pages/**/*.jsx');

window.addEventListener('pageshow', event => {
    if (event.persisted) window.location.reload();
});

createInertiaApp({
    title: (title) => `${title} - ${appName}`,
    resolve: async name => {
        const page = await resolvePageComponent(`./Pages/${name}.jsx`, pages);
        if (workspacePages.has(name)) page.default.layout = content => <WorkspaceRoute>{content}</WorkspaceRoute>;
        return page;
    },
    setup({ el, App, props }) {
        const root = createRoot(el);
        root.render(<App {...props} />);
    },
    progress: {
        color: '#4B5563',
    },
});
