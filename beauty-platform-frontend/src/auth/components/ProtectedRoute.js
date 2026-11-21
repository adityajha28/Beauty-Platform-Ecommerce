// src/auth/components/ProtectedRoute.js
import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import useSession from '../hooks/useSession';
import OnboardingGate from './OnboardingGate';

export default function ProtectedRoute({ children }) {
  const location = useLocation();

  const { token } = useSession('customer');

  const fullPath = location.pathname + location.search;

  /* Not logged in */
  if (!token) {
    return (
      <Navigate
        to={`/auth?redirect=${encodeURIComponent(fullPath)}`}
        replace
      />
    );
  }

  return <OnboardingGate>{children}</OnboardingGate>;
}
