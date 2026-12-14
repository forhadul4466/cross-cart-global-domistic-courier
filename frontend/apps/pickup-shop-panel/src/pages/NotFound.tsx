import React from 'react';
import { Link } from 'react-router-dom';
import { Button, Card } from '@crosscart/ui';

export default function NotFound() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center p-4">
      <Card className="w-full max-w-md text-center">
        <p className="text-5xl font-bold text-primary">404</p>
        <h1 className="mt-3 text-xl font-semibold text-foreground">Page not found</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          The page you are looking for does not exist in the pickup shop panel.
        </p>
        <Link to="/dashboard" className="inline-block mt-5">
          <Button>Back to dashboard</Button>
        </Link>
      </Card>
    </div>
  );
}
