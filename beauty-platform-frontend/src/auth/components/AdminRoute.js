// src/auth/components/AdminRoute.js
import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import useSession from '../hooks/useSession';

/** Requires the admin session; customer credentials never authorize this route. */
export default function AdminRoute({ children }) {
  const location = useLocation();

  const { token } = useSession('admin');

  /* Not logged in at all */
  if (!token) {
    return (
      <Navigate
        to={`/admin/login?redirect=${encodeURIComponent(location.pathname)}`}
        replace
      />
    );
  }

  return children;
}
