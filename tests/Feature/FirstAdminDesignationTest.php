<?php

namespace Tests\Feature;

use App\Models\Location;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class FirstAdminDesignationTest extends TestCase
{
    use RefreshDatabase;

    private function eligibleUser(): User
    {
        $location = Location::create(['address' => 'Test area']);
        $user = User::create([
            'name' => 'Test Account', 'email' => uniqid().'@example.test', 'password' => 'password',
            'gender' => 'Other', 'date_of_birth' => '1990-01-01', 'location_id' => $location->id,
        ]);
        $user->forceFill(['email_verified_at' => now(), 'google_subject' => 'reviewer-'.$user->user_id])->save();
        return $user;
    }

    public function test_admin_flag_cannot_be_mass_assigned_or_set_by_profile_input(): void
    {
        $user = $this->eligibleUser();
        $user->fill(['is_admin' => true])->save();
        $this->assertFalse((bool) $user->fresh()->is_admin);
        $this->actingAs($user)->put('/settings/profile', ['name' => 'Updated', 'is_admin' => true]);
        $this->assertFalse((bool) $user->fresh()->is_admin);
    }

    public function test_first_admin_requires_explicit_apply_and_saves_audit_record_once(): void
    {
        $target = $this->eligibleUser();
        $target->update(['gender' => null, 'date_of_birth' => null, 'location_id' => null]);
        $this->assertFalse($target->profileIsComplete());
        $other = $this->eligibleUser();
        $options = ['user_id' => $target->user_id, '--operator' => 'thesis-owner', '--reason' => 'Approved initial reviewer for thesis pilot'];

        $this->artisan('skilllink:designate-first-admin', $options)->assertExitCode(0);
        $this->assertFalse((bool) $target->fresh()->is_admin);
        $this->assertDatabaseCount('admin_designations', 0);

        $this->artisan('skilllink:designate-first-admin', [...$options, '--apply' => true])->assertExitCode(0);
        $this->assertTrue((bool) $target->fresh()->is_admin);
        $this->assertDatabaseHas('admin_designations', [
            'bootstrap_key' => 'first_admin', 'user_id' => $target->user_id,
            'operator' => 'thesis-owner', 'reason' => 'Approved initial reviewer for thesis pilot',
        ]);
        $this->artisan('skilllink:designate-first-admin', [
            'user_id' => $other->user_id, '--operator' => 'thesis-owner',
            '--reason' => 'Attempted second bootstrap designation', '--apply' => true,
        ])->assertExitCode(1);
        $this->assertFalse((bool) $other->fresh()->is_admin);
        $this->assertDatabaseCount('admin_designations', 1);
    }

    public function test_unverified_or_unlinked_accounts_cannot_be_designated(): void
    {
        $unverified = User::create(['name' => 'Unverified', 'email' => 'unverified@example.test', 'password' => 'password']);
        $this->artisan('skilllink:designate-first-admin', [
            'user_id' => $unverified->user_id, '--operator' => 'thesis-owner',
            '--reason' => 'Attempted incomplete account designation', '--apply' => true,
        ])->assertExitCode(1);
        $this->assertDatabaseCount('admin_designations', 0);
        $unverified->forceFill(['email_verified_at' => now()])->save();
        $this->artisan('skilllink:designate-first-admin', [
            'user_id' => $unverified->user_id, '--operator' => 'thesis-owner',
            '--reason' => 'Attempted unlinked account designation', '--apply' => true,
        ])->assertExitCode(1);
        $this->assertDatabaseCount('admin_designations', 0);
    }

    public function test_grant_revoke_replace_and_recovery_preserve_audit_records(): void
    {
        $one = $this->eligibleUser();
        $two = $this->eligibleUser();
        $three = $this->eligibleUser();
        $options = ['--operator' => 'thesis-owner', '--reason' => 'Approved reviewer access during the pilot', '--apply' => true];
        $this->artisan('skilllink:designate-first-admin', $options + ['user_id' => $one->user_id])->assertExitCode(0);
        $this->artisan('skilllink:grant-admin', $options + ['user_id' => $two->user_id])->assertExitCode(0);
        $this->artisan('skilllink:replace-admin', $options + [
            'user_id' => $one->user_id, 'replacement_user_id' => $two->user_id,
        ])->assertExitCode(1);
        $this->assertTrue($one->fresh()->is_admin);
        $replace = ['user_id' => $one->user_id, 'replacement_user_id' => $three->user_id] + $options;
        $this->artisan('skilllink:replace-admin', array_diff_key($replace, ['--apply' => true]))->assertExitCode(0);
        $this->assertFalse($three->fresh()->is_admin);
        $this->artisan('skilllink:replace-admin', $replace)->assertExitCode(0);
        $this->assertFalse($one->fresh()->is_admin);
        $this->assertTrue($three->fresh()->is_admin);
        $this->actingAs($one->fresh())->get('/admin')->assertForbidden();
        $this->artisan('skilllink:revoke-admin', $options + ['user_id' => $two->user_id])->assertExitCode(0);
        $this->artisan('skilllink:revoke-admin', $options + ['user_id' => $three->user_id])->assertExitCode(0);
        $this->artisan('skilllink:grant-admin', $options + ['user_id' => $one->user_id])->assertExitCode(0);
        $this->assertTrue($one->fresh()->is_admin);
        $this->assertDatabaseCount('admin_designations', 1);
        $this->assertDatabaseCount('admin_access_events', 5);
        $this->assertDatabaseHas('admin_access_events', [
            'action' => 'replace', 'user_id' => $one->user_id, 'replacement_user_id' => $three->user_id,
        ]);
    }
}
