import { Navigate } from 'react-router-dom';

export function ProfilePage() {
  return <Navigate to="/library?tab=profile" replace />;
}
