<?php

namespace App\Http\Middleware;

use Illuminate\Http\Request;
use App\Models\UserNotification;
use Inertia\Inertia;
use Inertia\Middleware;

class HandleInertiaRequests extends Middleware
{
    public function handle(Request $request, \Closure $next)
    {
        Inertia::encryptHistory();
        $response = parent::handle($request, $next);
        if ($request->user() && ($response->headers->has('X-Inertia') || str_starts_with($response->headers->get('Content-Type', ''), 'text/html'))) {
            $response->headers->set('Cache-Control', 'private, no-store');
        }

        return $response;
    }

    /**
     * The root template that is loaded on the first page visit.
     *
     * @var string
     */
    protected $rootView = 'app';

    /**
     * Determine the current asset version.
     */
    public function version(Request $request): ?string
    {
        return parent::version($request);
    }

    /**
     * Define the props that are shared by default.
     *
     * @return array<string, mixed>
     */
    public function share(Request $request): array
    {
        return [
            ...parent::share($request),
            // THIS IS THE MISSING PART
            'auth' => [
                'user' => $request->routeIs('admin.*')
                    ? $request->user()?->only(['user_id', 'name', 'email', 'is_admin'])
                    : $request->user(),
            ],
            'pilotAreas' => config('pilot_areas.areas'),
            'workspaceUnread' => fn () => $request->user() && !$request->routeIs('dashboard')
                ? UserNotification::where('user_id', $request->user()->user_id)->whereNull('read_at')->count() : 0,
            'workspaceBusinessName' => fn () => !$request->routeIs('dashboard')
                ? $request->user()?->repairerProfile()->value('business_name') : null,
            // We can also share flash messages for errors/success later
            'flash' => [
                'message' => fn() => $request->session()->get('message'),
                'error' => fn() => $request->session()->get('error'),
            ],
        ];
    }
}
