import React from 'react';
import { Navigate } from 'react-router-dom';

interface ProtectedRouteProps {
  children: React.ReactNode;
  requiredRole?: 'admin' | 'teacher' | 'any';
}

export default function ProtectedRoute({ children, requiredRole = 'any' }: ProtectedRouteProps) {
  const token = localStorage.getItem('ae_token');
  const role = localStorage.getItem('ae_role');

  if (!token) {
    return <Navigate to="/" replace />;
  }

  if (requiredRole === 'admin' && role !== 'admin') {
    return <Navigate to="/" replace />;
  }

  if (requiredRole === 'teacher' && role !== 'teacher' && role !== 'admin') {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
