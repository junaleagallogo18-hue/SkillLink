<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Verify your SkillLink email address</title>
</head>
<body style="margin:0;padding:24px;background:#eef3f8;color:#172335;font:16px/1.5 Arial,sans-serif">
    <main style="max-width:480px;margin:auto;padding:24px;background:#fff;border:1px solid #d0d9e5;border-radius:12px">
        <img src="{{ asset('branding/skilllink-horizontal.png') }}" width="144" height="33" alt="SkillLink" style="display:block;width:144px;height:auto">
        <h1 style="font-size:24px">Verify your email address</h1>
        <p>Confirm your email address to finish setting up your SkillLink account.</p>
        <p><a href="{{ $actionUrl }}" style="display:inline-block;padding:10px 16px;border-radius:8px;background:#0965e8;color:#fff;text-decoration:none;font-weight:bold">{{ $actionText }}</a></p>
        <p>If you did not create a SkillLink account, you can ignore this email.</p>
    </main>
</body>
</html>
