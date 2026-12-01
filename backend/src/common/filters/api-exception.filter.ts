import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';

type ApiErrorMessage = string | string[];

interface ExceptionResponse {
  code?: unknown;
  message?: unknown;
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;
    const rawResponse =
      exception instanceof HttpException ? exception.getResponse() : undefined;
    const responseBody = isRecord(rawResponse) ? rawResponse : {};
    const message = getMessage(rawResponse, responseBody, status);
    const code =
      typeof responseBody.code === 'string'
        ? responseBody.code
        : getDefaultCode(status, message);

    response.status(status).json({
      statusCode: status,
      code,
      message,
    });
  }
}

function getMessage(
  rawResponse: unknown,
  responseBody: ExceptionResponse,
  status: number,
): ApiErrorMessage {
  if (isApiErrorMessage(rawResponse)) return rawResponse;
  if (isApiErrorMessage(responseBody.message)) return responseBody.message;
  return getDefaultMessage(status);
}

function getDefaultCode(status: number, message: ApiErrorMessage): string {
  if (Array.isArray(message)) return 'validation_error';

  switch (status) {
    case HttpStatus.BAD_REQUEST:
      return 'bad_request';
    case HttpStatus.CONFLICT:
      return 'conflict';
    case HttpStatus.NOT_FOUND:
      return 'not_found';
    case HttpStatus.TOO_MANY_REQUESTS:
      return 'too_many_requests';
    case HttpStatus.UNAUTHORIZED:
      return 'unauthorized';
    case HttpStatus.FORBIDDEN:
      return 'forbidden';
    default:
      return status >= 500 ? 'internal_server_error' : 'http_error';
  }
}

function getDefaultMessage(status: number): string {
  switch (status) {
    case HttpStatus.BAD_REQUEST:
      return 'Bad request.';
    case HttpStatus.CONFLICT:
      return 'Conflict.';
    case HttpStatus.NOT_FOUND:
      return 'Not found.';
    case HttpStatus.TOO_MANY_REQUESTS:
      return 'Too many requests.';
    case HttpStatus.UNAUTHORIZED:
      return 'Unauthorized.';
    case HttpStatus.FORBIDDEN:
      return 'Forbidden.';
    default:
      return 'Internal server error.';
  }
}

function isApiErrorMessage(value: unknown): value is ApiErrorMessage {
  return (
    typeof value === 'string' ||
    (Array.isArray(value) && value.every((item) => typeof item === 'string'))
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
