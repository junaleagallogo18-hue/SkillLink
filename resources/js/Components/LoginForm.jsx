import React from "react";
import { FcGoogle } from "react-icons/fc";
import { Link, useForm } from "@inertiajs/react";
import SkillLinkLogo from './SkillLinkLogo';

export default function LoginForm() {
  const { data, setData, post, processing, errors } = useForm({
    email: "",
    password: "",
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    post("/login");
  };

  return (
    <div className="w-full bg-white border border-gray-200 rounded-xl shadow-sm p-6 sm:p-8">
        {/* Logo */}
        <div className="mb-4 flex justify-center lg:hidden">
            <SkillLinkLogo className="w-36" />
        </div>

        {/* Title */}
        <h2 className="text-2xl font-bold text-center text-[#172335] mb-2">
            Welcome Back
        </h2>
        <p className="text-sm text-gray-500 text-center mb-6">
            Login to access your dashboard.
        </p>

        {/* Google Login Button - Main Action */}
        <a
            href="/auth/google"
            className="flex items-center justify-center w-full border border-[#0965e8] bg-[#0965e8] py-3 rounded-xl hover:bg-[#0753be] transition shadow-sm group"
        >
            <FcGoogle className="mr-3 text-2xl bg-white rounded-full p-0.5 group-hover:scale-110 transition-transform" />
            <span className="font-semibold text-white text-sm">Continue with Google</span>
        </a>

        {/* Divider */}
        <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-gray-200" />
            <span className="text-xs font-medium uppercase tracking-wide text-gray-400">
                or sign in with email
            </span>
            <div className="h-px flex-1 bg-gray-200" />
        </div>

        {/* Email & Password Login Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
            <div>
                <label htmlFor="login-email" className="block text-sm font-medium text-gray-700 mb-1">
                    Email
                </label>
                <input
                    id="login-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={data.email}
                    onChange={(e) => setData("email", e.target.value)}
                    placeholder="client@skilllink.test"
                    className="w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-sm text-[#172335] focus:border-[#0965e8] focus:outline-none focus:ring-2 focus:ring-[#0965e8]/20"
                />
                {errors.email && (
                    <p className="mt-1 text-xs text-red-600">{errors.email}</p>
                )}
            </div>

            <div>
                <label htmlFor="login-password" className="block text-sm font-medium text-gray-700 mb-1">
                    Password
                </label>
                <input
                    id="login-password"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={data.password}
                    onChange={(e) => setData("password", e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-sm text-[#172335] focus:border-[#0965e8] focus:outline-none focus:ring-2 focus:ring-[#0965e8]/20"
                />
                {errors.password && (
                    <p className="mt-1 text-xs text-red-600">{errors.password}</p>
                )}
            </div>

            <button
                type="submit"
                disabled={processing}
                className="w-full rounded-xl bg-[#172335] py-2.5 text-sm font-semibold text-white hover:bg-[#24344d] disabled:opacity-60 transition"
            >
                {processing ? "Signing in..." : "Sign In with Email"}
            </button>
        </form>

        {/* Link to Signup Page */}
        <p className="mt-6 text-sm text-center text-gray-600">
            Don’t have an account?{" "}
            <Link href="/signup" className="text-blue-600 font-medium hover:underline">
                Sign Up
            </Link>
        </p>
    </div>
  );
}
