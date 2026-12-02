<?php

namespace App\Services;

use App\Models\User;
use DomainException;
use Illuminate\Support\Facades\DB;

class AdministratorAccess
{
    public function change(string $action, int $id, ?int $replacementId, string $operator, string $reason, bool $apply): void
    {
        DB::transaction(function () use ($action, $id, $replacementId, $operator, $reason, $apply) {
            $accounts = User::whereKey(array_filter([$id, $replacementId]))
                ->orderBy('user_id')->lockForUpdate()->get()->keyBy('user_id');
            $user = $accounts->get($id);
            $replacement = $accounts->get($replacementId);
            $bootstrapped = DB::table('admin_designations')->exists()
                || DB::table('admin_access_events')->exists()
                || User::where('is_admin', true)->exists();

            if ($action === 'first' && $bootstrapped) {
                throw new DomainException('Administrator access has already been initialized. Use the lifecycle commands.');
            }
            if ($action === 'grant' && ! $bootstrapped) {
                throw new DomainException('Use skilllink:designate-first-admin to initialize administrator access.');
            }
            if (in_array($action, ['first', 'grant'], true)) {
                $this->ensureEligible($user);
            } elseif (! $user?->is_admin) {
                throw new DomainException('The target account does not currently have administrator access.');
            }
            if ($action === 'replace') {
                $this->ensureEligible($replacement);
            }
            if (! $apply) {
                return;
            }

            $audit = ['user_id' => $id, 'operator' => $operator, 'reason' => $reason, 'created_at' => now()];
            if ($action === 'first') {
                DB::table('admin_designations')->insert($audit + ['bootstrap_key' => 'first_admin']);
            } else {
                DB::table('admin_access_events')->insert($audit + ['action' => $action, 'replacement_user_id' => $replacementId]);
            }
            $user->forceFill(['is_admin' => in_array($action, ['first', 'grant'], true)])->save();
            if ($replacement) {
                $replacement->forceFill(['is_admin' => true])->save();
            }
        }, 3);
    }

    private function ensureEligible(?User $user): void
    {
        if (! $user?->hasVerifiedEmail() || ! $user->google_subject || $user->is_admin) {
            throw new DomainException('The recipient must be verified, linked to Google, and currently lack administrator access.');
        }
    }
}
