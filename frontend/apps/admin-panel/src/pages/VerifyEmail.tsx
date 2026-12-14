import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useVerifyEmail, useResendVerification } from '@crosscart/hooks';
import { Button, Card, CardHeader, CardContent, Input, Spinner, toast } from '@crosscart/ui';
import { MailCheck, MailPlus, MailWarning } from 'lucide-react';

type Status = 'verifying' | 'verified' | 'failed' | 'idle';

/**
 * Email verification landing page.
 *
 * Reached from the link in the verification email:
 *   /verify-email?token=<single-use token>
 *
 * With a token it verifies automatically on mount. Without a token (or after
 * a failure) it offers a resend form.
 */
export default function VerifyEmail() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';

  const verifyEmail = useVerifyEmail();
  const resend = useResendVerification();

  const [status, setStatus] = useState<Status>(token ? 'verifying' : 'idle');
  const [identifier, setIdentifier] = useState('');
  const [sent, setSent] = useState(false);
  const attempted = useRef(false);

  useEffect(() => {
    if (!token || attempted.current) return;
    attempted.current = true;

    verifyEmail
      .mutateAsync(token)
      .then(() => {
        setStatus('verified');
        toast({ title: 'Email verified', description: 'Your email address has been confirmed.', type: 'success' });
      })
      .catch((err: any) => {
        setStatus('failed');
        toast({
          title: 'Verification failed',
          description: err?.message || 'Invalid or expired verification token',
          type: 'error',
        });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim()) return;
    try {
      const result = await resend.mutateAsync(identifier.trim());
      if (result.reason === 'ALREADY_VERIFIED') {
        toast({ title: 'Already verified', description: 'This email address is already verified.', type: 'success' });
      } else {
        setSent(true);
        toast({ title: 'Verification email sent', description: 'Check your inbox for the confirmation link.', type: 'success' });
      }
    } catch (err: any) {
      toast({ title: 'Could not send email', description: err?.message || 'Please try again later', type: 'error' });
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-muted via-muted to-muted flex items-center justify-center p-4">
      <div className="max-w-md w-full">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-primary rounded-2xl mb-4 shadow-lg">
            {status === 'verified' ? (
              <MailCheck className="w-8 h-8 text-white" />
            ) : status === 'failed' ? (
              <MailWarning className="w-8 h-8 text-white" />
            ) : (
              <MailPlus className="w-8 h-8 text-white" />
            )}
          </div>
          <h1 className="text-3xl font-bold text-foreground">Cross Cart</h1>
          <p className="text-muted-foreground mt-2">Local Courier & Logistics</p>
        </div>

        <Card className="shadow-xl">
          <CardHeader>
            <h2 className="text-xl font-bold text-foreground">Email Verification</h2>
            <p className="text-sm text-muted-foreground">
              {status === 'verifying' && 'Confirming your email address…'}
              {status === 'verified' && 'Your email address has been verified.'}
              {status === 'failed' && 'The verification link is invalid or has expired.'}
              {status === 'idle' && 'Enter your email address and we will send you a verification link.'}
            </p>
          </CardHeader>
          <CardContent>
            {status === 'verifying' && (
              <div className="flex justify-center py-8">
                <Spinner size="lg" />
              </div>
            )}

            {status === 'verified' && (
              <div className="text-center py-4 space-y-4">
                <p className="text-sm text-muted-foreground">You can now sign in with your account.</p>
                <Link to="/login">
                  <Button className="w-full" size="lg">
                    Go to Login
                  </Button>
                </Link>
              </div>
            )}

            {(status === 'failed' || status === 'idle') && (
              <form onSubmit={handleResend} className="space-y-4">
                {sent && (
                  <p className="text-sm text-success bg-soft-green border border-success/20 rounded-md px-3 py-2">
                    Verification email sent — check your inbox and spam folder.
                  </p>
                )}
                <Input
                  label="Email address"
                  type="email"
                  placeholder="you@example.com"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  error={status === 'failed' && !identifier ? 'Enter the email you registered with' : undefined}
                />
                <Button type="submit" disabled={resend.isPending || !identifier.trim()} className="w-full" size="lg">
                  {resend.isPending ? 'Sending…' : 'Resend verification email'}
                </Button>
                <div className="text-center">
                  <Link to="/login" className="text-sm text-primary hover:underline">
                    Back to login
                  </Link>
                </div>
              </form>
            )}
          </CardContent>
        </Card>

        <p className="text-center text-xs text-muted-foreground/70 mt-6">
          The verification link expires 24 hours after it is sent.
        </p>
      </div>
    </div>
  );
}
