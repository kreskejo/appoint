import { extractUserContext } from "@/lib/extract-user-context";
import { redactedJson, redactUrl } from "@/lib/redact";
import { CallHandler, ExecutionContext, Injectable, NestInterceptor, Logger } from "@nestjs/common";
import { Request, Response } from "express";
import { tap } from "rxjs/operators";

@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  private readonly logger = new Logger("ResponseInterceptor - NestInterceptor");

  intercept(context: ExecutionContext, next: CallHandler) {
    const ctx = context.switchToHttp();
    const request = ctx.getRequest<Request>();
    const response = ctx.getResponse<Response>();

    const requestId = request.headers["X-Request-Id"] ?? "unknown-request-id";
    response.setHeader("X-Request-Id", requestId.toString());
    const { method, url } = request;
    const userContext = extractUserContext(request);
    const startTime = Date.now();

    return next.handle().pipe(
      tap((data) => {
        const { statusCode } = response;
        const responseTime = Date.now() - startTime;

        // Responses carry client secrets, access and refresh tokens and API keys.
        const jsonBodyString = data && typeof data === "object" ? redactedJson(data) : "{}";

        this.logger.log("Outgoing Response", {
          requestId,
          method,
          url: redactUrl(url),
          statusCode,
          responseTime,
          responseBody: jsonBodyString,
          timestamp: new Date().toISOString(),
          ...userContext,
        });
      })
    );
  }
}
