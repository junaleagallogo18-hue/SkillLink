import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { mergeMessages, isIncomingForBooking } from './messageState';

const emptyMessages = [];

export default function ChatThread({ booking, currentUser, initialMessages = emptyMessages, onMessageSent }) {
    const bookingId = Number(booking.id);
    const myUserId = Number(currentUser.user_id || currentUser.id);
    const [chatState, setChatState] = useState({ bookingId, items: initialMessages });
    const messages = chatState.bookingId === bookingId ? chatState.items : initialMessages;
    const messageListRef = useRef(null);
    const nearBottomRef = useRef(true);

    const [draft, setDraft] = useState('');
    const [sending, setSending] = useState(false);
    const [sendError, setSendError] = useState('');
    const [sendSuccess, setSendSuccess] = useState('');
    const [historyStatus, setHistoryStatus] = useState(initialMessages === emptyMessages ? 'loading' : 'ready');
    useEffect(() => {
        if (!sendSuccess) return;
        const timer = window.setTimeout(() => setSendSuccess(''), 5000);
        return () => window.clearTimeout(timer);
    }, [sendSuccess]);

    useEffect(() => {
        nearBottomRef.current = true;
        setChatState({ bookingId, items: initialMessages });
    }, [bookingId]);

    useEffect(() => {
        setChatState(current => current.bookingId === bookingId
            ? { ...current, items: mergeMessages(current.items, initialMessages) }
            : current);
    }, [bookingId, initialMessages]);

    useLayoutEffect(() => {
        const list = messageListRef.current;
        if (list && nearBottomRef.current) list.scrollTop = list.scrollHeight;
    }, [bookingId, messages]);

    useEffect(() => {
        let active = true;
        let requestController = null;
        const refreshMessages = async () => {
            if (!active || requestController) return;
            const request = new AbortController();
            requestController = request;
            try {
                const response = await fetch(`/api/messages/${bookingId}`, {
                    headers: { Accept: 'application/json' },
                    signal: request.signal,
                });
                if (!response.ok) throw new Error('Conversation unavailable');
                const incoming = await response.json();
                if (active && Array.isArray(incoming)) {
                    setHistoryStatus('ready');
                    setChatState(current => current.bookingId === bookingId
                        ? { ...current, items: mergeMessages(current.items, incoming) }
                        : current);
                }
            } catch {
                if (active) setHistoryStatus(current => current === 'ready' ? current : 'unavailable');
                // A later poll can recover from a temporary network failure.
            } finally {
                if (requestController === request) requestController = null;
            }
        };

        refreshMessages();
        const timer = setInterval(refreshMessages, 5000);
        return () => {
            active = false;
            clearInterval(timer);
            requestController?.abort();
        };
    }, [bookingId]);

    useEffect(() => {
        if (!window.Echo) return;
        const channel = `messages.${myUserId}`;
        const subscription = window.Echo.private(channel);
        const receive = (event) => {
            if (!isIncomingForBooking(event, bookingId, myUserId)) return;
            setChatState(current => current.bookingId === bookingId
                ? { ...current, items: mergeMessages(current.items, [event.message]) }
                : current);
        };
        subscription.listen('.message.sent', receive);
        return () => { subscription.stopListening('.message.sent', receive); };
    }, [bookingId, myUserId]);

    const submit = async (e) => {
        e.preventDefault();
        const submittedDraft = draft;
        const content = submittedDraft.trim();
        if (!content || sending) return;

        setSending(true);
        setSendError('');
        setSendSuccess('');
        try {
            const response = await fetch(`/api/messages/${bookingId}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                    'X-CSRF-TOKEN': document.querySelector('meta[name="csrf-token"]')?.content ?? '',
                },
                credentials: 'same-origin',
                body: JSON.stringify({ message: content }),
            });
            if (!response.ok) throw new Error('Message send failed');

            const { message } = await response.json();
            if (!message?.id) throw new Error('Saved message ID missing');
            setChatState(current => current.bookingId === bookingId
                ? { ...current, items: mergeMessages(current.items, [message]) }
                : current);
            setDraft(current => current === submittedDraft ? '' : current);
            onMessageSent?.(message);
            setSendSuccess('Message sent.');
        } catch {
            setSendError('Message could not be sent. Check the conversation before retrying.');
        } finally {
            setSending(false);
        }
    };

    return (
        <>
            <div ref={messageListRef} onScroll={event => {
                const list = event.currentTarget;
                nearBottomRef.current = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
            }} className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 bg-gray-50">
                {messages.length === 0 && (
                    <div className="text-center py-10">
                        <p className="text-sm text-[var(--sl-text-muted)]" role="status">
                            {{ loading: 'Loading messages…', unavailable: 'Messages are temporarily unavailable. Retrying…', ready: 'This is the start of your conversation.' }[historyStatus]}
                        </p>
                    </div>
                )}

                {messages.map((msg, index) => {
                    // Check ID match carefully
                    const myId = currentUser.id || currentUser.user_id;
                    const isMe = msg.sender_id == myId;

                    return (
                        <div key={msg.id || index} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                            <div className={`sl-chat-bubble max-w-[75%] px-4 py-2 rounded-2xl shadow-sm text-sm ${
                                isMe
                                    ? 'bg-[#0965e8] text-white rounded-br-none'
                                    : 'bg-[var(--sl-messages)] text-[#39255d] border border-[var(--sl-border)] rounded-bl-none'
                            }`}>
                                {!isMe && msg.sender && (
                                    <p className="text-[10px] font-bold text-gray-400 mb-1">{msg.sender.name}</p>
                                )}
                                <p className="leading-relaxed [overflow-wrap:anywhere]">{msg.content}</p>
                                <p className={`text-[10px] mt-1 text-right ${isMe ? 'text-blue-200' : 'text-gray-400'}`}>
                                    {new Date(msg.created_at).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                                </p>
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* ==============================================
                3. INPUT AREA
               ============================================== */}
            <div className="bg-white border-t border-[var(--sl-border)] p-3 pb-safe">
                <form onSubmit={submit} className="flex gap-2 items-center">
                    <input
                        type="text"
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        className="flex-1 min-w-0 p-3 bg-[var(--sl-page)] border rounded-full focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all text-sm"
                        aria-label="Message"
                        placeholder="Type a message..."
                        disabled={sending}
                    />
                    <button
                        aria-label="Send message" type="submit"
                        disabled={sending || !draft.trim()}
                        className="bg-[#0965e8] text-white p-3 rounded-full hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed shadow-sm transition-transform active:scale-95"
                    >
                        <svg className="w-5 h-5 translate-x-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" /></svg>
                    </button>
                </form>
                {sendError && <p role="alert" className="mt-2 text-xs text-red-600">{sendError}</p>}
                {sendSuccess && <p role="status" className="mt-2 text-xs text-green-700">{sendSuccess}</p>}
            </div>
        </>
    );
}
