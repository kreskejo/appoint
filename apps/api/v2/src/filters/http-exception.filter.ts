import { extractUserContext } from "@/lib/extract-user-context";
import { filterReqHeaders } from "@/lib/filterReqHeaders";
import { redactDeep, redactedJson, redactUrl } from "@/lib/redact";
import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from "@nestjs/common";
import { Request } from "express";

import { ERROR_STATUS } from "@calcom/platform-constants";
import { Response } from "@calcom/platform-types";

@Catch(HttpException)
export class HttpExceptionFilter implements ExceptionFilter<HttpException> {
  private readonly logger = new Logger("HttpExceptionFilter");

  catch(exception: HttpException, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const statusCode = exception.getStatus();
    const requestId = request.headers["X-Request-Id"] ?? "unknown-request-id";
    response.setHeader("X-Request-Id", requestId.toString());
    const userContext = extractUserContext(request);
    // The exception's response repeats request input (validation errors do), so it is redacted like the
    // body, and both are logged with a bounded length.
    this.logger.error(`Http Exception Filter: ${redactDeep(exception?.message)}`, {
      exception: {
        name: exception.name,
        status: statusCode,
        response: redactedJson(exception.getResponse()),
        stack: exception.stack,
      },
      body: redactedJson(request.body),
      headers: filterReqHeaders(request.headers),
      url: redactUrl(request.url),
      method: request.method,
      requestId,
      ...userContext,
    });

    response.status(statusCode).json({
      status: ERROR_STATUS,
      timestamp: new Date().toISOString(),
      path: request.url,
      error: { code: exception.name, message: exception.message, details: exception.getResponse() },
    });
  }
}
