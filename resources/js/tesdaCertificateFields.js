export const certificateFields = {
    holder_name: 'Certificate holder name',
    document_type: 'Document type',
    qualification_title: 'Qualification title',
    nc_level: 'NC level',
    coc_competency: 'COC competency',
    certificate_number: 'Certificate number',
    issue_date: 'Issue date',
    expiry_date: 'Expiry date',
};

export function applicableCertificateField(key, documentType) {
    if (key === 'nc_level') return documentType === 'NC';
    if (key === 'coc_competency') return documentType === 'COC';
    return true;
}

export function prefillCertificate(transcription) {
    const details = Object.fromEntries(Object.keys(certificateFields).map(key => [key, transcription?.[key] ?? '']));
    const level = details.nc_level.trim().toUpperCase().replace(/^NC\s*/, '');
    details.nc_level = ['I', 'II', 'III', 'IV', 'V'].includes(level) ? level : '';
    return details;
}

export function normalizeHolderName(name) {
    return (name ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}
