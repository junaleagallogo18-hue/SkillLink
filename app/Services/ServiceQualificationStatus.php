<?php

namespace App\Services;

use App\Models\RepairerProfile;
use App\Models\TesdaQualification;
use App\Support\TesdaCertificatePrivacy;

final class ServiceQualificationStatus
{
    public const STATUSES = ['reviewed', 'pending', 'none'];

    public static function relations(): array
    {
        return ['tesdaQualifications' => static fn ($query) => $query->where('awaiting_provider_confirmation', false)
            ->whereIn('verification_status', ['pending', 'follow_up', 'registry_match'])
            ->whereDoesntHave('replacementFor')
            ->with('latestConsent', 'latestReview', 'clarificationResponse.replacement.latestConsent')];
    }

    public function forProfile(RepairerProfile $profile): array
    {
        $profile->loadMissing(self::relations());
        $today = now('Asia/Manila')->toDateString();
        $statuses = [];

        foreach ($profile->tesdaQualifications as $case) {
            $document = $case->reviewDocument();
            if (! $case->hasConsent('qualification_review') || ! $document->hasConsent('qualification_review')) {
                continue;
            }
            $qualification = $this->listingCredential($case, $document, $today);
            if ($qualification === null) {
                continue;
            }
            [$state, $credential] = $qualification;
            foreach ($this->services($credential) as $service) {
                $statuses[$service] ??= $this->empty();
                if ($state === 'reviewed') {
                    $statuses[$service]['status'] = 'reviewed';
                    $statuses[$service]['titles'][] = $this->label($credential);
                } elseif ($statuses[$service]['status'] === 'none') {
                    $statuses[$service]['status'] = 'pending';
                }
            }
        }

        return array_map(function ($entry) {
            $entry['titles'] = array_values(array_unique($entry['titles']));
            sort($entry['titles'], SORT_NATURAL | SORT_FLAG_CASE);
            return $entry;
        }, $statuses);
    }

    public function empty(): array
    {
        return ['status' => 'none', 'titles' => []];
    }

    public function forRegisteredServices(RepairerProfile $profile): array
    {
        $statuses = $this->forProfile($profile);

        return $profile->skills->map(fn ($skill) => $skill->only(['id', 'name', 'slug'])
            + ($statuses[$skill->slug] ?? $this->empty()))->all();
    }

    private function listingCredential(TesdaQualification $case, TesdaQualification $document, string $today): ?array
    {
        $details = $document->provider_confirmed_details ?? [];
        $expiry = $details['expiry_date'] ?? null;
        if (in_array($case->verification_status, ['pending', 'follow_up'], true)) {
            if (! in_array($document->latestConsent->notice_version, TesdaCertificatePrivacy::PUBLIC_PENDING_VERSIONS, true)
                || $document->provider_confirmed_at === null || ($expiry && $expiry < $today)
                || ($case->id === $document->id && $case->registry_result === 'expired')
                || (($details['issue_date'] ?? '') > $today)) {
                return null;
            }

            return ['pending', [
                $details['qualification_title'] ?? '', $details['document_type'] ?? '',
                ($details['document_type'] ?? '') === 'NC' ? ($details['nc_level'] ?? '') : ($details['coc_competency'] ?? ''),
            ]];
        }

        $review = $case->latestReview;
        $evidence = $review?->qualification_evidence ?? [];
        if ($case->registry_result !== 'match_found' || $review?->outcome !== 'registry_match'
            || $review->registry_result !== 'match_found' || ! $review->reviewer_id || ! $review->reviewed_at
            || (int) ($evidence['document_id'] ?? $case->id) !== $document->id
            || ! ($evidence['holder_and_issuance_confirmed'] ?? false)
            || ! in_array($evidence['validity'] ?? '', ['current', 'renewal_confirmed'], true)) {
            return null;
        }
        $expiry = $evidence['valid_until'] ?? (($evidence['validity'] === 'current') ? $expiry : null);
        if (! $expiry || $expiry < $today || (($details['issue_date'] ?? '') > $today)) {
            return null;
        }

        return ['reviewed', [$evidence['credential_title'] ?? '', $evidence['credential_type'] ?? '', $evidence['credential_scope'] ?? '']];
    }

    private function services(array $credential): array
    {
        [$title, $type, $scope] = $credential;
        $name = self::normalize($title);
        preg_match('/\bnc (i|ii|iii|iv|v)$/', $name, $suffix);
        $name = preg_replace('/\s+(?:nc (?:i|ii|iii|iv|v)|coc)$/', '', $name);
        foreach (config('tesda_service_mappings', []) as $canonical => $mapping) {
            if ($name !== self::normalize($canonical)) {
                continue;
            }
            if ($type === 'NC') {
                $level = preg_replace('/^nc /', '', self::normalize($scope));
                return isset($suffix[1]) && $suffix[1] !== $level ? [] : ($mapping['nc'][strtoupper($level)] ?? []);
            }
            if ($type === 'COC') {
                if (isset($suffix[1]) && ! isset($mapping['nc'][strtoupper($suffix[1])])) {
                    return [];
                }
                foreach ($mapping['coc'] ?? [] as $unit => $services) {
                    if (self::normalize($unit) === self::normalize($scope)) {
                        return $services;
                    }
                }
            }
        }

        return [];
    }

    private function label(array $credential): string
    {
        [$title, $type, $scope] = $credential;
        $title = trim(preg_replace('/\s+(?:NC\s+(?:I|II|III|IV|V)|COC)\)?$/i', '', str_replace('(COC)', 'COC', $title)));

        return $type === 'NC'
            ? $title.' NC '.strtoupper(preg_replace('/^nc /', '', self::normalize($scope)))
            : $title.' (COC) · '.trim($scope);
    }

    private static function normalize(string $value): string
    {
        return trim(preg_replace('/[^\p{L}\p{N}]+/u', ' ', mb_strtolower(str_replace('&', ' and ', $value))));
    }
}
