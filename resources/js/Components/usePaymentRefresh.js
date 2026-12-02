import { useEffect } from 'react';
import { router, usePage } from '@inertiajs/react';

const pollHeader = 'X-SkillLink-Payment-Refresh';

export default function usePaymentRefresh(only, paused = false) {
    const { url } = usePage();

    useEffect(() => {
        if (paused) return;
        let cancelRequest = null;
        let visiting = false;
        const refresh = () => {
            if (visiting || cancelRequest || document.visibilityState === 'hidden') return;
            router.reload({
                only,
                showProgress: false,
                headers: { [pollHeader]: '1' },
                onCancelToken: token => { cancelRequest = token.cancel; },
                onFinish: () => { cancelRequest = null; },
            });
        };
        // An older poll must not land over a new filter, booking, or form submission.
        const stopOnVisit = router.on('start', ({ detail: { visit } }) => {
            if (visit.headers?.[pollHeader]) return;
            visiting = true;
            cancelRequest?.();
        });
        const resumeAfterVisit = router.on('finish', ({ detail: { visit } }) => {
            if (!visit.headers?.[pollHeader]) visiting = false;
        });
        const timer = window.setInterval(refresh, 8000);
        document.addEventListener('visibilitychange', refresh);
        return () => {
            window.clearInterval(timer);
            document.removeEventListener('visibilitychange', refresh);
            stopOnVisit();
            resumeAfterVisit();
            cancelRequest?.();
        };
    }, [only, paused, url]);
}
