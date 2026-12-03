import { useCallback, useEffect, useRef, useState } from 'react';

// Keep mobile dashboard views in browser history without changing backend routes.
export default function useMobileTab(defaultTab, aliases = {}) {
    const [tab, updateTab] = useState(() => aliases[new URLSearchParams(window.location.search).get('tab')] || new URLSearchParams(window.location.search).get('tab') || defaultTab);
    const currentTab = useRef(tab);

    useEffect(() => {
        const onBack = () => {
            const requested = new URLSearchParams(window.location.search).get('tab');
            const value = aliases[requested] || requested || defaultTab;
            currentTab.current = value;
            updateTab(value);
        };
        window.addEventListener('popstate', onBack);
        return () => window.removeEventListener('popstate', onBack);
    }, [defaultTab]);

    const setTab = useCallback((next, state = {}) => {
        const value = typeof next === 'function' ? next(currentTab.current) : next;
        if (value === currentTab.current && !Object.keys(state).length) return;
        const url = new URL(window.location.href);
        if (value === defaultTab) url.searchParams.delete('tab');
        else url.searchParams.set('tab', value);
        if (state.skilllinkServiceStep?.categorySlug) url.searchParams.set('service', state.skilllinkServiceStep.categorySlug);
        else url.searchParams.delete('service');
        if (state.skilllinkProviderId) url.searchParams.set('provider', state.skilllinkProviderId);
        else url.searchParams.delete('provider');
        const { skilllinkServiceStep, skilllinkJobStatus, skilllinkBookingView, ...previousState } = window.history.state || {};
        window.history.pushState({ ...previousState, ...state, skilllinkMobileNavigation: true }, '', url);
        currentTab.current = value;
        updateTab(value);
    }, [defaultTab]);

    const backTo = useCallback(fallback => {
        if (window.history.length > 1 && window.history.state?.skilllinkMobileNavigation) window.history.back();
        else setTab(fallback);
    }, [setTab]);

    const syncTab = useCallback(value => {
        currentTab.current = value;
        updateTab(value);
    }, []);

    return [tab, setTab, backTo, syncTab];
}
