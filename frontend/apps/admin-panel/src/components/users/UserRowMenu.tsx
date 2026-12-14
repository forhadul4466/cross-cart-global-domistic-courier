import { useEffect, useRef, useState } from 'react';
import type React from 'react';
import { Eye, Pencil, KeyRound, Shield, Ban, CheckCircle2, Trash2, MoreVertical } from 'lucide-react';
import { cn } from '@crosscart/utils';

export type UserAction = 'view' | 'edit' | 'reset' | 'role' | 'toggle' | 'delete';

interface UserRowMenuProps {
  isActive: boolean;
  /** Whether the actor may manage this account at all (super-admin guard). */
  canManage: boolean;
  /** Reason shown when the account is protected (e.g. super admin, or self). */
  protectedReason?: string;
  /** Own account: deactivate and delete are blocked, role changes too. */
  isSelf: boolean;
  onAction: (action: UserAction) => void;
  label: string;
}

interface Item {
  action: UserAction;
  label: string;
  icon: React.ReactNode;
  danger?: boolean;
  blocked?: string;
}

export function UserRowMenu({ isActive, canManage, protectedReason, isSelf, onAction, label }: UserRowMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const selfNote = 'This is your own account';
  const items: Item[] = [
    { action: 'view', label: 'View details', icon: <Eye className="h-4 w-4" /> },
    { action: 'edit', label: 'Edit user', icon: <Pencil className="h-4 w-4" />, blocked: !canManage ? protectedReason : undefined },
    { action: 'reset', label: 'Reset password', icon: <KeyRound className="h-4 w-4" />, blocked: !canManage ? protectedReason : undefined },
    { action: 'role', label: 'Change role', icon: <Shield className="h-4 w-4" />, blocked: !canManage ? protectedReason : isSelf ? selfNote : undefined },
    {
      action: 'toggle',
      label: isActive ? 'Deactivate account' : 'Activate account',
      icon: isActive ? <Ban className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />,
      danger: isActive,
      blocked: !canManage ? protectedReason : isSelf && isActive ? selfNote : undefined,
    },
    { action: 'delete', label: 'Delete user', icon: <Trash2 className="h-4 w-4" />, danger: true, blocked: !canManage ? protectedReason : isSelf ? selfNote : undefined },
  ];

  return (
    <div ref={rootRef} className="relative inline-flex" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        aria-label={`Actions for ${label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <MoreVertical className="h-4 w-4" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-30 mt-1 w-60 overflow-hidden rounded-xl border border-border bg-card py-1 shadow-card"
        >
          {items.map((item, index) => (
            <div key={item.action}>
              {index === items.length - 1 && <div className="my-1 h-px bg-border" />}
              <button
                type="button"
                role="menuitem"
                disabled={!!item.blocked}
                title={item.blocked}
                onClick={() => {
                  setOpen(false);
                  onAction(item.action);
                }}
                className={cn(
                  'flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm transition-colors',
                  item.blocked
                    ? 'cursor-not-allowed text-muted-foreground/60'
                    : item.danger
                      ? 'text-destructive hover:bg-destructive/10'
                      : 'text-foreground hover:bg-accent',
                )}
              >
                {item.icon}
                <span className="flex-1">{item.label}</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
