import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { ApiError } from '@sonara/shared';
import type { FastifyReply } from 'fastify';

const REASON: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Conflict',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
};

/** Every error leaves the API as { statusCode, error, message, code?, details? }. Never leaks stacks. */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost): void {
    const reply = host.switchToHttp().getResponse<FastifyReply>();
    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Something went wrong';
    let code: string | undefined;
    let details: unknown;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();
      if (typeof res === 'string') message = res;
      else if (res && typeof res === 'object') {
        const r = res as { message?: unknown; code?: unknown; details?: unknown };
        if (typeof r.message === 'string') message = r.message;
        else if (Array.isArray(r.message)) message = r.message.join(', ');
        if (typeof r.code === 'string') code = r.code;
        details = r.details;
      }
    } else if (
      exception &&
      typeof exception === 'object' &&
      'statusCode' in exception &&
      typeof exception.statusCode === 'number'
    ) {
      // Fastify-native errors (e.g. rate limit, payload too large).
      const e = exception as { statusCode: number; message?: string; code?: string };
      status = e.statusCode;
      message = e.message ?? message;
      code = e.code;
    } else {
      this.logger.error(
        exception instanceof Error ? (exception.stack ?? exception.message) : String(exception),
      );
    }

    const body: ApiError & { code?: string } = {
      statusCode: status,
      error: REASON[status] ?? 'Error',
      message,
      ...(code ? { code } : {}),
      ...(details !== undefined ? { details } : {}),
    };
    void reply.status(status).send(body);
  }
}
