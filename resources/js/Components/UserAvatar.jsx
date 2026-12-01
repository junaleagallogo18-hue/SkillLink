import React from 'react';

export default function UserAvatar({ name }) {
    const initials = (name || '').trim().split(/\s+/).slice(0, 2)
        .map(word => Array.from(word)[0] || '').join('').toLocaleUpperCase();

    return <span aria-hidden="true" className="flex h-full w-full select-none items-center justify-center rounded-full bg-[#eaf2ff] font-semibold text-[#174b88]">{initials || '?'}</span>;
}
