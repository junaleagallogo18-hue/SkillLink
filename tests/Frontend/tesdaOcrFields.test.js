import assert from 'node:assert/strict';
import test from 'node:test';
import { extractCertificateFields } from '../../resources/js/tesdaOcrFields.js';

test('extracts National Certificate details and normalizes printed dates', () => {
    assert.deepEqual(extractCertificateFields([
        'NATIONAL CERTIFICATE',
        'This is to certify that',
        'Maria L. Dela Cruz',
        'Driving NC II',
        'Certificate No. TES-2025-00142',
        'Date of Issue: 17 February 2025',
        'Valid Until: February 16, 2030',
        'Issuing Office: TESDA Cagayan Provincial Office',
    ].join('\n')), {
        holder_name: 'Maria L. Dela Cruz',
        qualification_title: 'Driving NC II',
        certificate_number: 'TES-2025-00142',
        issue_date: '2025-02-17',
        expiry_date: '2030-02-16',
        document_type: 'NC',
        nc_level: 'II',
    });
});

test('keeps COC competency and omits conflicting, invalid or ambiguous fields', () => {
    assert.deepEqual(extractCertificateFields([
        'CERTIFICATE OF COMPETENCY',
        'Holder Name: Alex Santos',
        'Qualification: Computer Systems Servicing NC II',
        'Unit of Competency: Set up computer networks',
        'Certificate No. COC-2025-004',
        'Certificate Number: COC-2025-005',
        'Issuing Office: https://example.test',
        'Issue Date: 04/05/2025',
        'Expiry Date: 2030-02-31',
    ].join('\n')), {
        holder_name: 'Alex Santos',
        qualification_title: 'Computer Systems Servicing NC II',
        coc_competency: 'Set up computer networks',
        document_type: 'COC',
    });
});

test('leaves a title blank when its printed NC suffix looks misread', () => {
    assert.deepEqual(extractCertificateFields([
        'CERTIFICATE OF COMPETENCY',
        'Qualification: Computer Systems Servicing NC IT',
        'Unit of Competency: Set up computer networks',
    ].join('\n')), { document_type: 'COC', coc_competency: 'Set up computer networks' });
});

test('reads a TESDA award layout and excludes the ULI from the certificate number', () => {
    assert.deepEqual(extractCertificateFields([
        'NATIONAL CERTIFICATE II',
        'in',
        'AQUACULTURE',
        'is hereby awarded to',
        'Alicia D. Reyes',
        'ULI: LEARNER-2024-100',
        'Certificate No. NC-2024-1234 ULI: LEARNER-2024-100',
        'Given this 28th day of February, 2024',
        'Valid Until: February 27, 2029',
        'Issued By: TESDA Cagayan Provincial Office',
    ].join('\n')), {
        document_type: 'NC', nc_level: 'II', qualification_title: 'AQUACULTURE',
        holder_name: 'Alicia D. Reyes', certificate_number: 'NC-2024-1234',
        issue_date: '2024-02-28', expiry_date: '2029-02-27',
    });
});

test('reads a different award layout with an inline holder and a multi-line qualification', () => {
    assert.deepEqual(extractCertificateFields([
        'NATIONAL CERTIFICATE Ill in',
        'Electrical Installation',
        'and Maintenance',
        'is hereby awarded to Benito de la Cruz',
        'Date Issued:',
        '12 August 2025',
        'Date of Expiration: August 11, 2030',
        'Unique Learner Identifier: LEARNER-7781',
    ].join('\n')), {
        document_type: 'NC', nc_level: 'III', qualification_title: 'Electrical Installation and Maintenance',
        holder_name: 'Benito de la Cruz', issue_date: '2025-08-12', expiry_date: '2030-08-11',
    });
});

test('omits a qualification URL, non-certificate identifier and conflicting NC levels', () => {
    assert.deepEqual(extractCertificateFields([
        'NATIONAL CERTIFICATE IV',
        'in',
        'https://t2mis.tesda.gov.ph/example',
        'is hereby awarded to Denise Cruz',
        'Qualification: www.tesda.gov.ph',
        'NC Level: III',
        'Certificate No:',
        'ULI: LEARNER-001',
        'Issuing Office: t2mis.tesda.gov.ph',
    ].join('\n')), { document_type: 'NC', holder_name: 'Denise Cruz' });
});

test('keeps a COC award title as competency distinct from the labelled qualification', () => {
    assert.deepEqual(extractCertificateFields([
        'CERTIFICATE OF COMPETENCY IN',
        'Prepare and cook hot meals',
        'is hereby awarded to Don Ramon',
        'Qualification: Cookery NC II',
    ].join('\n')), {
        document_type: 'COC', coc_competency: 'Prepare and cook hot meals',
        qualification_title: 'Cookery NC II', holder_name: 'Don Ramon',
    });
});

test('normalizes a pipe read as the Roman numeral in an explicit NC suffix', () => {
    assert.deepEqual(extractCertificateFields('NATIONAL CERTIFICATE\nQualification: Horticulture NC |'), {
        document_type: 'NC', qualification_title: 'Horticulture NC I', nc_level: 'I',
    });
});
