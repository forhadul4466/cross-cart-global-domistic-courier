import { EventEmitter } from 'events';
import pino from 'pino';

const logger = pino({ name: 'event-bus' });

export interface DomainEvent {
  eventName: string;
  aggregateId: string;
  aggregateType: string;
  payload: Record<string, unknown>;
  occurredAt: Date;
  correlationId?: string;
  causationId?: string;
}

export interface EventHandler<T extends DomainEvent = DomainEvent> {
  eventName: string;
  handle(event: T): Promise<void>;
  priority?: number;
}

class EventBus {
  private emitter: EventEmitter;
  private handlers: Map<string, EventHandler[]>;

  constructor() {
    this.emitter = new EventEmitter();
    this.emitter.setMaxListeners(200);
    this.handlers = new Map();
  }

  publish<T extends DomainEvent>(event: T): void {
    logger.info({ event: event.eventName, aggregateId: event.aggregateId }, 'Event published');
    this.emitter.emit(event.eventName, event);
    this.emitter.emit('*', event);
  }

  subscribe(handler: EventHandler): void {
    const handlers = this.handlers.get(handler.eventName) || [];
    handlers.push(handler);
    handlers.sort((a, b) => (b.priority || 0) - (a.priority || 0));
    this.handlers.set(handler.eventName, handlers);

    this.emitter.on(handler.eventName, async (event: DomainEvent) => {
      try {
        await handler.handle(event);
      } catch (error) {
        logger.error({
          event: event.eventName,
          handler: handler.constructor.name,
          error: (error as Error).message,
        }, 'Event handler failed');
      }
    });
  }

  subscribeAll(handler: (event: DomainEvent) => Promise<void>): void {
    this.emitter.on('*', handler);
  }

  removeHandler(handler: EventHandler): void {
    const handlers = this.handlers.get(handler.eventName);
    if (handlers) {
      const idx = handlers.indexOf(handler);
      if (idx >= 0) {
        handlers.splice(idx, 1);
      }
    }
    this.emitter.removeListener(handler.eventName, handler.handle);
  }
}

export const eventBus = new EventBus();
