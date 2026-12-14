/// <reference types="vite/client" />
import { useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { useAuth } from '@crosscart/auth';
import { config } from '@crosscart/config';

let socketInstance: Socket | null = null;

export function getSocket(): Socket | null {
  return socketInstance;
}

export function useSocket(): Socket | null {
  const user = useAuth((s) => s.user);
  const accessToken = useAuth((s) => s.accessToken);
  const initialized = useRef(false);

  useEffect(() => {
    if (!user || !accessToken || initialized.current) return;

    const socketUrl = config.socketUrl;

    socketInstance = io(socketUrl, {
      auth: { token: accessToken },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });

    socketInstance.on('connect', () => {
      console.log('[Socket] Connected');
      socketInstance?.emit('join:user', user.id);
      if (user.merchantId) socketInstance?.emit('join:merchant', user.merchantId);
      if (user.hubId) socketInstance?.emit('join:hub', user.hubId);
    });

    socketInstance.on('disconnect', (reason) => {
      console.log('[Socket] Disconnected:', reason);
    });

    socketInstance.on('connect_error', (error) => {
      console.error('[Socket] Connection error:', error.message);
    });

    initialized.current = true;

    return () => {
      if (socketInstance) {
        socketInstance.disconnect();
        socketInstance = null;
        initialized.current = false;
      }
    };
  }, [user, accessToken]);

  return socketInstance;
}

export function useSocketEvent(event: string, handler: (...args: any[]) => void) {
  const socket = useSocket();

  useEffect(() => {
    if (!socket) return;
    socket.on(event, handler);
    return () => { socket.off(event, handler); };
  }, [socket, event, handler]);
}

export function emitEvent(event: string, ...args: any[]) {
  if (socketInstance?.connected) {
    socketInstance.emit(event, ...args);
  }
}
