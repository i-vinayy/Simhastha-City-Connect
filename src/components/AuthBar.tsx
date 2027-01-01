import React from 'react';
import { ExternalLink, LogOut } from 'lucide-react';
import type { User } from 'firebase/auth';
import { getStandaloneSignInUrl, isEmbeddedPreview } from '../firebase';

interface AuthBarProps {
  user: User | null;
  authError: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function AuthBar({ user, authError, onSignIn, onSignOut }: AuthBarProps) {
  const showOpenBrowser = isEmbeddedPreview() || Boolean(authError);
  const standaloneUrl = getStandaloneSignInUrl();

  if (user) {
    return (
      <div className="flex items-center gap-2">
        <div className="hidden items-center gap-2 rounded-full border border-[#E5DDD1] bg-white py-1 pl-1 pr-3 sm:flex">
          {user.photoURL ? (
            <img
              src={user.photoURL}
              alt=""
              className="h-6 w-6 rounded-full object-cover"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="flex h-6 w-6 items-center justify-center rounded-full bg-[#2E5E72] text-[11px] font-semibold text-white">
              {(user.displayName || user.email || 'U').slice(0, 1).toUpperCase()}
            </div>
          )}
          <span className="max-w-[110px] truncate text-xs font-medium text-[#1E242B]">
            {user.displayName || user.email}
          </span>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center gap-1 rounded-full border border-[#DFD7CB] bg-white px-2.5 py-1.5 text-xs font-medium text-[#4B5563] transition hover:bg-[#F3EEE7]"
          title="Sign out"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Sign out</span>
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={onSignIn}
        className="inline-flex items-center gap-1.5 rounded-full bg-[#2E5E72] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#234A5A]"
      >
        Sign in with Google
      </button>
      {showOpenBrowser && (
        <a
          href={standaloneUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="hidden items-center gap-1 rounded-full border border-[#DFD7CB] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#2E5E72] hover:bg-[#F3EEE7] lg:inline-flex"
        >
          Open in Browser <ExternalLink className="h-3 w-3" />
        </a>
      )}
    </div>
  );
}
