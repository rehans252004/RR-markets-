import { useEffect, useRef, useState } from 'react';
import type { MarketQuote, NotificationItem } from '../../shared/types';

export type StreamConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'offline';

export function useMarketStream(options: {
  userId?: string;
  browserPushEnabled?: boolean;
  onQuoteTick: (quote: MarketQuote) => void;
  onNotification: (notification: NotificationItem) => void;
}) {
  const [connectionState, setConnectionState] =
    useState<StreamConnectionState>('connecting');
  const onQuoteRef = useRef(options.onQuoteTick);
  const onNotifRef = useRef(options.onNotification);
  const pushRef = useRef(Boolean(options.browserPushEnabled));
  const wsRef = useRef<WebSocket | null>(null);

  onQuoteRef.current = options.onQuoteTick;
  onNotifRef.current = options.onNotification;
  pushRef.current = Boolean(options.browserPushEnabled);

  useEffect(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && options.userId) {
      wsRef.current.send(JSON.stringify({ type: 'identify', userId: options.userId }));
    }
  }, [options.userId]);

  useEffect(() => {
    let cancelled = false;
    let attempt = 0;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;

    const connect = () => {
      if (cancelled) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${proto}//${window.location.host}/ws`;

      try {
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;
        setConnectionState(attempt > 0 ? 'reconnecting' : 'connecting');

        ws.onopen = () => {
          attempt = 0;
          setConnectionState('connected');
          if (options.userId) {
            ws.send(JSON.stringify({ type: 'identify', userId: options.userId }));
          }
          pingTimer = window.setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'ping' }));
            }
          }, 25000);
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);
            if (msg.type === 'quote:tick' && msg.quote) {
              onQuoteRef.current(msg.quote as MarketQuote);
            } else if (msg.type === 'notification:new' && msg.notification) {
              const notif = msg.notification as NotificationItem;
              onNotifRef.current(notif);
              if (
                pushRef.current &&
                typeof Notification !== 'undefined' &&
                Notification.permission === 'granted'
              ) {
                new Notification(notif.title, { body: notif.message });
              }
            }
          } catch {
            // ignore malformed message
          }
        };

        ws.onclose = () => {
          if (pingTimer) {
            clearInterval(pingTimer);
            pingTimer = null;
          }
          if (cancelled) return;
          setConnectionState('reconnecting');
          const delay = Math.min(15000, 1000 * Math.pow(1.6, attempt));
          attempt += 1;
          reconnectTimer = window.setTimeout(connect, delay);
        };

        ws.onerror = () => {
          ws.close();
        };
      } catch {
        setConnectionState('offline');
      }
    };

    connect();

    return () => {
      cancelled = true;
      if (pingTimer) clearInterval(pingTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (wsRef.current) wsRef.current.close();
    };
  }, [options.userId]);

  return { connectionState };
}
