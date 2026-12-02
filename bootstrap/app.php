<?php

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use App\Http\Middleware\HandleInertiaRequests;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        channels: __DIR__ . '/../routes/channels.php',
        web: __DIR__ . '/../routes/web.php',
        commands: __DIR__ . '/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware) {

        // This tells Laravel: "If Railway says the connection is HTTPS, believe it."
        $middleware->trustProxies(at: '*');
        $middleware->redirectGuestsTo(fn (\Illuminate\Http\Request $request) => route(
            $request->routeIs('admin.*') ? 'admin.login' : 'login',
        ));

        // Register Inertia Middleware
        $middleware->web(append: [
            HandleInertiaRequests::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions) {
        //
    })->create();
