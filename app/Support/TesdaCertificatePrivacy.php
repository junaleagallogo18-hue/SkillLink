<?php

namespace App\Support;

class TesdaCertificatePrivacy
{
    public const VERSION = 'tesda-privacy-v6';
    public const ACCEPTED_REVIEW_VERSIONS = ['tesda-privacy-v2', 'tesda-privacy-v3', 'tesda-privacy-v4', 'tesda-privacy-v5', self::VERSION];
    public const PUBLIC_PENDING_VERSIONS = [self::VERSION];

    public static function notice(): array
    {
        return [
            'version' => self::VERSION,
            'sections' => [
                'Certificate and purpose' => 'SkillLink uses your uploaded certificate and relevant TESDA record details to review this qualification. The image may contain your name, credential number, qualification, dates, and issuing office. SkillLink does not request the issuing office as a separate field for new submissions. Customers may see a pending review indicator for a related service. A current, recorded match may display the mapped qualification title and its NC level or COC competency for that service. Reviewers may request an explanation or replacement certificate. Your response and previous decisions are kept with the qualification. Submitting a certificate is optional for marketplace access.',
                'Private storage and review' => 'Your image is stored in private application storage. You can view your own image. When you submit the certificate and confirm its details, designated reviewers can inspect both, decode the QR locally, and open an approved TESDA site to compare the credential. A reviewer records the outcome. The decoded learner link is kept out of your results and public listings.',
                'On-device text extraction' => 'When you select an image, SkillLink runs optical character recognition (OCR) in your browser. The image and suggested fields stay in this browser until you review the details, accept this notice, and submit them. SkillLink then stores the image, suggested fields, and confirmed details together for review. The scan sends no image or text to Gemini or any external OCR service. The full text read by the scanner is not saved. Previously recorded Gemini transcriptions remain labelled separately.',
                'Retention and withdrawal' => config('services.gemini.certificate_retention_notice')
                    ?: 'You can remove eligible images, withdraw consent, or request deletion from your submission. Withdrawal stops new review for this submission. Prior processing and necessary records may remain. The project team must confirm the retention schedule and deletion procedure.',
                'Privacy contact and rights' => config('services.gemini.certificate_privacy_contact')
                    ?: 'Contact the SkillLink research team through your existing project contact to ask who controls this data, request access or correction, object, withdraw consent, or request deletion. The team must confirm its designated privacy contact. You may contact the National Privacy Commission about a privacy concern.',
            ],
            'basis' => 'Philippine Data Privacy Act of 2012 (RA 10173), its implementing rules and the NPC Guidelines on Consent.',
        ];
    }
}
