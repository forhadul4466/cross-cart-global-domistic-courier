import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, EmptyState } from '@crosscart/ui';
import { FileQuestion } from 'lucide-react';

export default function NotFound() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-muted/50 flex items-center justify-center">
      <EmptyState
        icon={<FileQuestion className="h-16 w-16" />}
        title="404 - Page Not Found"
        description="The page you are looking for does not exist or has been moved."
        action={
          <div className="flex gap-3">
            <Button variant="primary" onClick={() => navigate('/dashboard')}>
              Go to Dashboard
            </Button>
            <Button variant="outline" onClick={() => navigate(-1)}>
              Go Back
            </Button>
          </div>
        }
      />
    </div>
  );
}
