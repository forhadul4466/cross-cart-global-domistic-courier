import { useParams, useNavigate } from 'react-router-dom';
import { PageHeader } from '@crosscart/ui';
import { UserDetailPanel } from '../components/users/UserDetailPanel';

/**
 * Full-screen user details. Desktop and tablet open the same content in a
 * right-side drawer from the list; this route serves mobile and deep links.
 */
export default function UserDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  if (!id) return null;

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5">
      <PageHeader
        title="User details"
        subtitle="Profile, activity and permissions"
        onBack={() => navigate('/users')}
      />
      <UserDetailPanel userId={id} variant="page" onDeleted={() => navigate('/users')} />
    </div>
  );
}
