import React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSocket, useSocketEvent } from '@crosscart/socket';
import { toast } from '@crosscart/ui';
import { useAuth } from '@crosscart/auth';

interface TicketEventPayload {
  ticketId: string;
  ticketNumber?: string;
  subject?: string;
  priority?: string;
  assignedToId?: string;
}

export function RealtimeTickets() {
  const qc = useQueryClient();
  const user = useAuth((s) => s.user);
  const socket = useSocket();

  const refresh = React.useCallback(() => {
    qc.invalidateQueries({ queryKey: ['tickets'] });
    qc.invalidateQueries({ queryKey: ['support', 'stats'] });
    qc.invalidateQueries({ queryKey: ['support', 'reports'] });
  }, [qc]);

  React.useEffect(() => {
    if (!socket?.connected) return;
    if (user?.role && ['SUPPORT_AGENT', 'SUPPORT_MANAGER', 'ADMIN', 'SUPER_ADMIN'].includes(user.role)) {
      socket.emit('join:support');
    }
  }, [socket, user]);

  const onCreated = React.useCallback((data: { payload?: TicketEventPayload }) => {
    const p = data?.payload;
    refresh();
    toast.info('New support ticket', p?.ticketNumber ? `#${p.ticketNumber}${p.subject ? ` - ${p.subject}` : ''}` : 'A new ticket has been created');
  }, [refresh]);

  const onAssigned = React.useCallback((data: { payload?: TicketEventPayload }) => {
    const p = data?.payload;
    refresh();
    if (p?.assignedToId && user?.id && p.assignedToId === user.id) {
      toast.warning('Ticket assigned to you', p?.ticketNumber ? `#${p.ticketNumber}` : undefined);
    } else {
      toast.info('Ticket assigned', p?.ticketNumber ? `#${p.ticketNumber}` : undefined);
    }
  }, [refresh, user]);

  const onMessage = React.useCallback((data: { payload?: TicketEventPayload }) => {
    const p = data?.payload;
    refresh();
    toast.info('New ticket activity', p?.ticketNumber ? `#${p.ticketNumber}` : undefined);
  }, [refresh]);

  useSocketEvent('support.ticket.created', onCreated);
  useSocketEvent('support.ticket.assigned', onAssigned);
  useSocketEvent('support.ticket.message', onMessage);

  return null;
}
