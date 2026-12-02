<!DOCTYPE html>
<html lang="{{ str_replace('_', '-', app()->getLocale()) }}">

<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="csrf-token" content="{{ csrf_token() }}">
  <meta name="application-name" content="SkillLink">
  <meta name="apple-mobile-web-app-title" content="SkillLink">
  <meta name="theme-color" content="#0965e8">
  <title inertia>SkillLink</title>
  <link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48">
  <link rel="apple-touch-icon" href="/branding/apple-touch-icon.png" sizes="180x180">
  <link rel="manifest" href="/manifest.webmanifest">

  @vite(['resources/css/app.css', 'resources/js/app.jsx'])

  @inertiaHead
</head>

<body class="bg-gray-100">
  @inertia
</body>

</html>
