<?php

namespace App\Services;

use App\Models\User;
use DomainException;
use Illuminate\Support\Facades\DB;

class AdministratorAccess
{
    public const GOOGLE_LINK_WINDOW_MINUTES = 15;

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

    public function approveGoogleLink(int $id, string $operator, string $reason, bool $apply): void
    {
        DB::transaction(function () use ($id, $operator, $reason, $apply) {
            $user = User::lockForUpdate()->find($id);
            if (! $user?->is_admin || ! $user->hasVerifiedEmail() || $user->google_subject ||
                ! str_ends_with(strtolower($user->email), '@gmail.com')) {
                throw new DomainException('The account must be an existing verified administrator with an unlinked Gmail address.');
            }
            if ($apply) {
                DB::table('admin_access_events')->insert([
                    'user_id' => $id, 'action' => 'link_allow', 'operator' => $operator,
                    'reason' => $reason, 'created_at' => now(),
                ]);
            }
        }, 3);
    }

    public function linkApprovedGoogleAccount(string $email, string $subject): ?User
    {
        if (! str_ends_with($email, '@gmail.com')) {
            return null;
        }

        return DB::transaction(function () use ($email, $subject) {
            $user = User::where('email', $email)->lockForUpdate()->first();
            if (! $user?->is_admin || ! $user->hasVerifiedEmail() || $user->google_subject ||
                strtolower($user->email) !== $email) {
                return null;
            }

            // A role change or a completed link supersedes any earlier approval.
            $approval = DB::table('admin_access_events')
                ->where(fn ($events) => $events->where('user_id', $user->user_id)
                    ->orWhere('replacement_user_id', $user->user_id))
                ->latest('id')->first();
            if ($approval?->action !== 'link_allow' ||
                now()->subMinutes(self::GOOGLE_LINK_WINDOW_MINUTES)->gte($approval->created_at)) {
                return null;
            }

            $user->forceFill(['google_subject' => $subject])->save();
            DB::table('admin_access_events')->insert([
                'user_id' => $user->user_id, 'action' => 'link_google', 'operator' => $approval->operator,
                'reason' => 'Verified Gmail linked using approval #'.$approval->id.'.', 'created_at' => now(),
            ]);

            return $user;
        }, 3);
    }
}
