import React from 'react';

const variants = {
    horizontal: { file: 'skilllink-horizontal.png', width: 1280, height: 297 },
    light: { file: 'skilllink-light.png', width: 1280, height: 297 },
    symbol: { file: 'skilllink-symbol.png', width: 128, height: 127 },
};

export default function SkillLinkLogo({ variant = 'horizontal', className = '', alt = 'SkillLink' }) {
    const { file, width, height } = variants[variant];

    return <img src={`/branding/${file}`} width={width} height={height} alt={alt}
        className={`block h-auto max-w-full ${className}`} />;
}
