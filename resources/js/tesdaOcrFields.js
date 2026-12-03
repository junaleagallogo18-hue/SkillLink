const labels = {
    holder_name: /^(?:certificate holder(?: name)?|name of (?:holder|awardee)|holder name|full name|name)\b/i,
    document_type: /^(?:credential|document|certificate) type\b/i,
    qualification_title: /^(?:qualification(?: title)?|trade qualification)\b/i,
    nc_level: /^(?:NC level|national certificate level)\b/i,
    coc_competency: /^(?:unit of competency|coc competency|competency(?: title)?)\b/i,
    certificate_number: /^(?:certificate|registration|cert\.?)\s*(?:no\.?|number|#)(?=\W|$)/i,
    issue_date: /^(?:date (?:of (?:issue|issuance)|issued)|issuance date|issue date|issued on|given (?:on|this))\b/i,
    expiry_date: /^(?:date of expir(?:y|ation)|date of validity|expir(?:y|ation) date|valid (?:until|through)|expires on)\b/i,
};

const months = ['january', 'february', 'march', 'april', 'may', 'june',
    'july', 'august', 'september', 'october', 'november', 'december'];

function calendarDate(value) {
    value = value.replace(/^the\s+/i, '').replace(/^(\d{1,2})(?:st|nd|rd|th)\b/i, '$1')
        .replace(/\s+day of\s+/i, ' ').replace(/,\s*/g, ' ').replace(/\s+/g, ' ').trim();
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    const dayFirst = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(value);
    const monthFirst = /^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/.exec(value);
    const named = dayFirst ? [dayFirst[3], dayFirst[2], dayFirst[1]]
        : monthFirst && [monthFirst[3], monthFirst[1], monthFirst[2]];
    const month = named ? months.findIndex(name => [name, name.slice(0, 3)].includes(named[1].toLowerCase())) + 1 : 0;
    const parts = iso?.slice(1) ?? (month && [named[0], month, named[2]]);
    if (!parts) return '';
    const [year, m, day] = parts.map(Number);
    if (year < 1000 || m < 1 || m > 12 || day < 1 || day > 31) return '';
    const date = new Date(Date.UTC(year, m - 1, day));
    return date.getUTCMonth() === m - 1 ? date.toISOString().slice(0, 10) : '';
}

const unrelated = /(?:[a-z][a-z0-9+.-]*:\/\/|www\.|@\S+|\b[a-z\d-]+(?:\.[a-z\d-]+)*\.(?:gov|edu|com|org|net|ph)\b)/i;
const textValue = value => value?.length <= 255 && !unrelated.test(value) ? value : '';
const nationalHeader = /^(?:national certificate|NC)(?:\s+(?<level>[Il1|]{1,3}|[Il1|]V|V))?(?:\s+in(?:\s+(?<title>.+))?)?$/i;
const competencyHeader = /^(?:certificate of competency|COC)(?:\s+in(?:\s+(?<title>.+))?)?$/i;
const award = /\b(?:hereby awarded to|certif(?:y|ies) that)\s*[:.]?\s*/i;
const identityLabel = /^(?:ULI\b|unique learner (?:identifier|identification)\b)/i;
const normalizeNcLevel = value => {
    const level = value?.replace(/[l1|]/g, 'I').toUpperCase();
    return ['I', 'II', 'III', 'IV', 'V'].includes(level) ? level : '';
};
const isName = value => /^[\p{L}][\p{L} .,’'\u2013-]+$/u.test(value) && value.split(/\s+/).length >= 2
    && !/^(?:this|who|the|republic of|technical education|national certificate|certificate of)\b/i.test(value);

function uniqueValue(values) {
    const unique = new Map(values.filter(Boolean).map(value => [value.toLowerCase(), value]));
    return unique.size === 1 ? unique.values().next().value : '';
}

function isTitle(value) {
    return /^[\p{L}\p{N}][\p{L}\p{N} &(),./'’+:–-]*$/u.test(value) && /\p{L}/u.test(value)
        && !Object.values(labels).some(label => label.test(value)) && !identityLabel.test(value)
        && !/^(?:this|the|given|technical education|republic of|national certificate|certificate of|scan|verify|valid)\b/i.test(value);
}

function normalizeQualificationTitle(value) {
    const suffix = /\bNC\s+([IVXLT01|]{1,4})$/i.exec(value);
    if (suffix) {
        const level = normalizeNcLevel(suffix[1]);
        if (!level) return '';
        value = value.slice(0, suffix.index) + 'NC ' + level;
    }
    return isTitle(value) ? value : '';
}

function awardTitle(lines, headers) {
    const titles = [];
    for (const { index, match } of headers) {
        const connector = /^in\b\s*(.*)$/i.exec(lines[index + 1] ?? '');
        if (!/\bin(?:\s|$)/i.test(match[0]) && !connector) continue;
        const start = connector ? index + 2 : index + 1;
        const title = [match.groups.title || connector?.[1] || ''].filter(Boolean);
        for (const line of lines.slice(start, start + 4)) {
            const match = award.exec(line);
            if (match) {
                const finalTitleLine = line.slice(0, match.index).replace(/\bis\s*$/i, '').trim();
                if (finalTitleLine) title.push(finalTitleLine);
                if (title.length && title.every(text => isTitle(text) && textValue(text))) titles.push(title.join(' '));
                break;
            }
            if (!line || !isTitle(line)) break;
            title.push(line);
        }
    }
    return uniqueValue(titles);
}

function certificateNumber(value) {
    const number = value.split(/\s+(?:ULI\b|Unique Learner (?:Identifier|Identification)\b)/i)[0].trim();
    return !identityLabel.test(number) && /^[A-Z0-9][A-Z0-9 ./-]*\d[A-Z0-9 ./-]*$/i.test(number) ? number : '';
}

export function extractCertificateFields(text) {
    const lines = text.split(/\r?\n/).map(line => line.trim().replace(/\s+/g, ' '));
    const valueFor = pattern => {
        const matches = lines.flatMap((line, index) => {
            if (!pattern.test(line)) return [];
            const remainder = line.replace(pattern, '').trim();
            const inline = remainder.replace(/^[:#\-]\s*/, '').trim();
            const next = lines[index + 1] ?? '';
            const value = inline || (!Object.values(labels).some(label => label.test(next)) && !identityLabel.test(next) ? next : '');
            return value ? [textValue(value)] : [];
        });
        return uniqueValue(matches);
    };
    const result = Object.fromEntries(Object.entries(labels).map(([field, pattern]) => [field, valueFor(pattern)]));
    const headers = lines.flatMap((line, index) => {
        const match = nationalHeader.exec(line);
        return match ? [{ index, match }] : [];
    });
    const nc = headers.length > 0 || nationalHeader.test(result.document_type);
    const competencyHeaders = lines.flatMap((line, index) => {
        const match = competencyHeader.exec(line);
        return match ? [{ index, match }] : [];
    });
    const coc = competencyHeaders.length > 0 || competencyHeader.test(result.document_type);
    const explicitLevel = nationalHeader.exec(result.document_type)?.groups.level;
    result.document_type = nc === coc ? '' : nc ? 'NC' : 'COC';

    const standaloneTrade = lines.filter(line => /^[\p{L}][\p{L} &(),./'-]+\s+NC\s+(?:[Il1|]{1,3}|[Il1|]V|V)$/iu.test(line)
        && !/^qualification\b/i.test(line));
    result.qualification_title = normalizeQualificationTitle(result.qualification_title);
    if (!result.qualification_title && result.document_type === 'NC') {
        result.qualification_title = normalizeQualificationTitle(awardTitle(lines, headers))
            || uniqueValue(standaloneTrade.map(line => normalizeQualificationTitle(textValue(line))));
    }
    const titledLevel = /\bNC (I{1,3}|IV|V)$/.exec(result.qualification_title)?.[1];
    const labeledLevel = normalizeNcLevel(result.nc_level.replace(/^NC\s*/i, ''));
    const headingLevels = [...headers.map(({ match }) => match.groups.level), explicitLevel];
    result.nc_level = result.document_type === 'NC' ? uniqueValue([titledLevel, labeledLevel, ...headingLevels.map(normalizeNcLevel)]) : '';
    result.coc_competency = result.document_type === 'COC'
        ? (isTitle(result.coc_competency) ? result.coc_competency : awardTitle(lines, competencyHeaders)) : '';

    if (!result.holder_name) {
        result.holder_name = uniqueValue(lines.flatMap((line, index) => {
            const match = award.exec(line);
            if (!match) return [];
            const name = textValue(line.slice(match.index + match[0].length) || lines[index + 1]);
            return isName(name) ? [name] : [];
        }));
    }
    if (!isName(result.holder_name)) result.holder_name = '';
    result.certificate_number = certificateNumber(result.certificate_number);
    result.issue_date = calendarDate(result.issue_date);
    result.expiry_date = calendarDate(result.expiry_date);
    if (result.issue_date && result.expiry_date && result.expiry_date < result.issue_date) {
        result.issue_date = '';
        result.expiry_date = '';
    }
    return Object.fromEntries(Object.entries(result).filter(([, value]) => value));
}
