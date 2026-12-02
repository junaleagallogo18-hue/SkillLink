<?php

use App\Services\AdministratorAccess;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

foreach ([
    'first' => 'designate-first-admin {user_id}',
    'grant' => 'grant-admin {user_id}',
    'revoke' => 'revoke-admin {user_id}',
    'replace' => 'replace-admin {user_id} {replacement_user_id}',
    'link' => 'approve-admin-google-link {user_id}',
] as $action => $signature) {
    Artisan::command('skilllink:'.$signature.' {--operator=} {--reason=} {--apply}', function () use ($action) {
        $userId = filter_var($this->argument('user_id'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        $replacementId = $action === 'replace'
            ? filter_var($this->argument('replacement_user_id'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]])
            : null;
        $operator = trim((string) $this->option('operator'));
        $reason = trim((string) $this->option('reason'));

        if (! $userId || $replacementId === false || $replacementId === $userId ||
            mb_strlen($operator) < 2 || mb_strlen($operator) > 120 || mb_strlen($reason) < 10 || mb_strlen($reason) > 1000) {
            $this->error('Provide valid, distinct account IDs, an operator identifier (2–120 characters), and a reason (10–1000 characters).');
            return 1;
        }

        $apply = (bool) $this->option('apply');
        try {
            $access = app(AdministratorAccess::class);
            if ($action === 'link') {
                $access->approveGoogleLink($userId, $operator, $reason, $apply);
            } else {
                $access->change($action, $userId, $replacementId, $operator, $reason, $apply);
            }
        } catch (DomainException $error) {
            $this->error($error->getMessage());
            return 1;
        } catch (Throwable $error) {
            report($error);
            $this->error('Administrator access was not changed. Check the migration status and try again.');
            return 1;
        }

        if ($apply && $action === 'link') {
            $this->info('One-time Gmail linking approved for '.AdministratorAccess::GOOGLE_LINK_WINDOW_MINUTES.' minutes. Use Continue with Google on the administrator sign-in page.');
            return 0;
        }
        $this->info($apply
            ? 'Administrator access updated. Audit record saved.'
            : "Eligible operation for account ID {$userId}. No change made. Rerun with --apply after authorization.");
        return 0;
    })->purpose('Manage SkillLink administrator access through an audited console operation');
}
